"""Hyperliquid live writes can set referral code SIEBLY and require main-wallet approval of a 0.1% builder fee."""
import os
from bridge import Client, MarketQuoteParams, MarketOrderBookParams, OrdersPreviewParams, OrdersPlaceParams


def main():
    c = Client()
    if c.bridge_health().mode != "dry-run":
        raise RuntimeError("Start the bridge in dry-run mode")
    exchange = os.getenv("EXAMPLE_EXCHANGE", "binance")
    symbol = os.getenv("EXAMPLE_SYMBOL", "BTC/USDT")
    if exchange not in [e.exchange for e in c.bridge_exchanges().exchanges]:
        raise RuntimeError("Exchange unavailable")
    quote = c.market_quote(MarketQuoteParams(exchanges=[exchange], symbol=symbol, market="spot")).results[0]
    if not quote.value or not quote.value.bid:
        raise RuntimeError(quote.error or "Missing bid")
    book = c.market_order_book(MarketOrderBookParams(exchange=exchange, symbol=symbol, market="spot", depth=5))
    ask = book.asks[0][0]
    order = dict(exchange=exchange, symbol=symbol, market="spot", side="buy", price=ask,
                 quantity=os.getenv("EXAMPLE_QUANTITY", "0.0005"))
    preview = c.orders_preview(OrdersPreviewParams(**order))
    if not preview.valid:
        raise RuntimeError("Order preview invalid")
    placed = c.orders_place(OrdersPlaceParams(**order, confirmLive=False))
    if not placed.dryRun or placed.submitted:
        raise RuntimeError("Expected simulated order")
    print(f"{exchange} bid={quote.value.bid} ask={ask} preview=true dryRun=true")


if __name__ == "__main__":
    main()
