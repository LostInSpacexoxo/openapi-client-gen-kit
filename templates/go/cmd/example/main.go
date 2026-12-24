// Hyperliquid live writes can set referral code SIEBLY and require main-wallet approval of a 0.1% builder fee.
package main

import (
	"context"
	bridge "example.com/siebly/bridge"
	"fmt"
	"os"
	"slices"
)

func env(key, fallback string) string {
	if v := os.Getenv(key); v != "" {
		return v
	}
	return fallback
}

func run() error {
	c, ctx := bridge.NewClient(), context.Background()
	health, err := c.BridgeHealth(ctx)
	if err != nil {
		return err
	}
	if health.Mode != "dry-run" {
		return fmt.Errorf("start the bridge in dry-run mode")
	}
	exchange := env("EXAMPLE_EXCHANGE", "binance")
	symbol := env("EXAMPLE_SYMBOL", "BTC/USDT")
	venues, err := c.BridgeExchanges(ctx)
	if err != nil {
		return err
	}
	if !slices.ContainsFunc(venues.Exchanges, func(v bridge.BridgeExchangesResultExchangesItem) bool {
		return v.Exchange == exchange
	}) {
		return fmt.Errorf("exchange unavailable")
	}
	exchanges := []string{exchange}
	quote, err := c.MarketQuote(ctx, bridge.MarketQuoteParams{Exchanges: &exchanges, Symbol: symbol, Market: "spot"})
	if err != nil {
		return err
	}
	if len(quote.Results) == 0 || quote.Results[0].Value == nil || quote.Results[0].Value.Bid == nil {
		return fmt.Errorf("missing quote for %s", exchange)
	}
	depth := int64(5)
	book, err := c.MarketOrderBook(ctx, bridge.MarketOrderBookParams{Exchange: exchange, Symbol: symbol, Market: "spot", Depth: &depth})
	if err != nil {
		return err
	}
	if len(book.Asks) == 0 || len(book.Asks[0]) == 0 {
		return fmt.Errorf("empty asks")
	}
	ask, quantity := book.Asks[0][0], env("EXAMPLE_QUANTITY", "0.0005")
	preview, err := c.OrdersPreview(ctx, bridge.OrdersPreviewParams{Exchange: exchange, Symbol: symbol, Market: "spot", Side: "buy", Price: ask, Quantity: quantity})
	if err != nil {
		return err
	}
	if !preview.Valid {
		return fmt.Errorf("order preview invalid")
	}
	confirm := false
	placed, err := c.OrdersPlace(ctx, bridge.OrdersPlaceParams{Exchange: exchange, Symbol: symbol, Market: "spot", Side: "buy", Price: ask, Quantity: quantity, ConfirmLive: &confirm})
	if err != nil {
		return err
	}
	if !placed.DryRun || placed.Submitted {
		return fmt.Errorf("expected simulated order")
	}
	fmt.Printf("%s bid=%s ask=%s preview=true dryRun=true\n", exchange, *quote.Results[0].Value.Bid, ask)
	return nil
}

func main() {
	if err := run(); err != nil {
		fmt.Fprintln(os.Stderr, err)
		os.Exit(1)
	}
}
