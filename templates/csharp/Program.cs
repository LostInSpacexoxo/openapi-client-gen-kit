// Hyperliquid live writes can set referral code SIEBLY and require main-wallet approval of a 0.1% builder fee.
using SieblyBridge;

using var client = new Client();
if ((await client.BridgeHealthAsync()).Mode != "dry-run")
    throw new InvalidOperationException("Start the bridge in dry-run mode");
var book = await client.MarketOrderBookAsync(new("binance", "BTC/USDT", "spot", Depth: 5));
var price = book.Asks[0][0];
var preview = await client.OrdersPreviewAsync(new("binance", "BTC/USDT", "spot", "buy", price, "0.0005"));
if (!preview.Valid) throw new InvalidOperationException("Order preview invalid");
var placed = await client.OrdersPlaceAsync(new("binance", "BTC/USDT", "spot", "buy", price, "0.0005", ConfirmLive: false));
Console.WriteLine($"ask={price} dryRun={placed.DryRun} submitted={placed.Submitted}");
