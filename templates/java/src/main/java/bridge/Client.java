package bridge;

import com.fasterxml.jackson.annotation.JsonInclude;
import com.fasterxml.jackson.databind.*;
import java.io.*;
import java.net.*;
import java.net.http.*;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.*;

public final class Client {
    private final HttpClient http = HttpClient.newHttpClient();
    private final ObjectMapper json = new ObjectMapper()
        .setSerializationInclusion(JsonInclude.Include.NON_NULL)
        .disable(DeserializationFeature.FAIL_ON_UNKNOWN_PROPERTIES);
    private final URI base = URI.create(System.getenv().getOrDefault("SIEBLY_BRIDGE_URL", "http://127.0.0.1:8765"));
    private final String token = System.getenv("SIEBLY_BRIDGE_TOKEN");

__MODELS__

    public static final class BridgeException extends IOException {
        public final int status;
        public final BridgeErrorDetail detail;
        BridgeException(int status, BridgeErrorDetail detail) {
            super(detail.message());
            this.status = status;
            this.detail = detail;
        }
    }

    private InputStream open(String method, String path, Object params, boolean stream) throws IOException, InterruptedException {
        var body = HttpRequest.BodyPublishers.noBody();
        if (stream) {
            var query = new StringJoiner("&");
            JsonNode fields = json.valueToTree(params);
            fields.fields().forEachRemaining(f -> query.add(f.getKey() + "=" + URLEncoder.encode(f.getValue().asText(), StandardCharsets.UTF_8)));
            path += "?" + query;
        } else if (params != null) {
            body = HttpRequest.BodyPublishers.ofByteArray(json.writeValueAsBytes(params));
        }
        var req = HttpRequest.newBuilder(base.resolve(path)).method(method, body)
            .timeout(Duration.ofSeconds(60)).header("Content-Type", "application/json")
            .header("Accept", stream ? "text/event-stream" : "application/json");
        if (token != null && !token.isEmpty()) req.header("Authorization", "Bearer " + token);
        var res = http.send(req.build(), HttpResponse.BodyHandlers.ofInputStream());
        if (res.statusCode() / 100 != 2) {
            try (var bytes = res.body()) {
                throw new BridgeException(res.statusCode(), json.readValue(bytes, ErrorResponse.class).error());
            }
        }
        return res.body();
    }

__METHODS__
}
