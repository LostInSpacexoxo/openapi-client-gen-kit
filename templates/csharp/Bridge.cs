using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using System.Text.Json.Serialization;

namespace SieblyBridge;

__MODELS__

public sealed class BridgeException : Exception
{
    public int Status { get; }
    public BridgeErrorDetail Detail { get; }

    public BridgeException(int status, BridgeErrorDetail detail) : base(detail.Message)
    {
        Status = status;
        Detail = detail;
    }
}

public sealed class Client : IDisposable
{
    private readonly HttpClient http = new(new HttpClientHandler { AllowAutoRedirect = false });
    private static readonly JsonSerializerOptions json = new() {
        DefaultIgnoreCondition = JsonIgnoreCondition.WhenWritingNull
    };

    public Client()
    {
        http.BaseAddress = new Uri(Environment.GetEnvironmentVariable("SIEBLY_BRIDGE_URL") ?? "http://127.0.0.1:8765");
        var token = Environment.GetEnvironmentVariable("SIEBLY_BRIDGE_TOKEN");
        if (!string.IsNullOrEmpty(token))
            http.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", token);
    }

    private async Task<HttpResponseMessage> Open(string method, string path, object? args, bool stream, CancellationToken ct)
    {
        if (stream) {
            var fields = JsonSerializer.SerializeToElement(args, json).EnumerateObject();
            path += "?" + string.Join("&", fields.Select(f => Uri.EscapeDataString(f.Name) + "=" + Uri.EscapeDataString(f.Value.ToString())));
        }
        using var req = new HttpRequestMessage(new HttpMethod(method), path);
        if (stream) req.Headers.Accept.ParseAdd("text/event-stream");
        else if (args is not null) req.Content = JsonContent.Create(args, options: json);
        var res = await http.SendAsync(req, HttpCompletionOption.ResponseHeadersRead, ct);
        if (!res.IsSuccessStatusCode) {
            using (res) {
                var error = await res.Content.ReadFromJsonAsync<ErrorResponse>(json, ct);
                throw new BridgeException((int)res.StatusCode, error!.Error);
            }
        }
        return res;
    }

    private async Task<T> Send<T>(string method, string path, object? args, CancellationToken ct)
    {
        using var res = await Open(method, path, args, false, ct);
        return (await res.Content.ReadFromJsonAsync<T>(json, ct))!;
    }

    private async Task<Stream> OpenStream(string method, string path, object args, CancellationToken ct)
    {
        var res = await Open(method, path, args, true, ct);
        return await res.Content.ReadAsStreamAsync(ct);
    }

    public void Dispose() => http.Dispose();

__METHODS__
}
