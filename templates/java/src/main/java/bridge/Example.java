// Hyperliquid live writes can set referral code SIEBLY and require main-wallet approval of a 0.1% builder fee.
package bridge;

import bridge.Client.*;

public final class Example {
    public static void main(String[] args) throws Exception {
        var c = new Client();
        if (!c.bridgeHealth().mode().equals("dry-run")) throw new IllegalStateException("Start the bridge in dry-run mode");
        var book = c.marketOrderBook(new MarketOrderBookParams("binance", "BTC/USDT", "spot", 5L));
        var price = book.asks().get(0).get(0);
        var preview = c.ordersPreview(new OrdersPreviewParams("binance", "BTC/USDT", "spot", "buy", price, "0.0005", null, null, null, null));
        if (!preview.valid()) throw new IllegalStateException("Order preview invalid");
        var placed = c.ordersPlace(new OrdersPlaceParams("binance", "BTC/USDT", "spot", "buy", price, "0.0005", null, null, null, null, false));
        System.out.printf("ask=%s dryRun=%s submitted=%s%n", price, placed.dryRun(), placed.submitted());
    }
}
