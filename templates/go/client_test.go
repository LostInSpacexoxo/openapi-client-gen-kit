package bridge

import (
	"bufio"
	"context"
	"encoding/json"
	"errors"
	"os"
	"testing"
)

func TestDecimalWireValue(t *testing.T) {
	const price = "1.000000000000000001"
	data, err := json.Marshal(OrdersPreviewParams{Price: price})
	if err != nil {
		t.Fatal(err)
	}
	var body map[string]any
	if err := json.Unmarshal(data, &body); err != nil {
		t.Fatal(err)
	}
	if body["price"] != price {
		t.Fatal("price changed")
	}
}

func TestUnauthorized(t *testing.T) {
	url := os.Getenv("SIEBLY_TEST_BRIDGE_URL")
	if url == "" {
		t.Skip("requires loopback fixture")
	}
	c := NewClient()
	c.BaseURL, c.Token = url, ""
	_, err := c.BridgeExchanges(context.Background())
	var detail *BridgeError
	if !errors.As(err, &detail) || detail.Status != 401 || detail.Detail.Data.Kind != "unauthorized" {
		t.Fatalf("unexpected bridge error: %v", err)
	}
}

func TestMarketStream(t *testing.T) {
	url := os.Getenv("SIEBLY_TEST_BRIDGE_URL")
	if url == "" {
		t.Skip("requires loopback fixture")
	}
	c := NewClient()
	c.BaseURL = url
	channels := "bbo,trades"
	stream, err := c.StreamMarket(context.Background(), StreamMarketParams{Exchange: "binance", Symbol: "BTC/USDT", Channels: &channels})
	if err != nil {
		t.Fatal(err)
	}
	defer stream.Close()
	line, err := bufio.NewReader(stream).ReadString('\n')
	if err != nil || line != "event: ready\n" {
		t.Fatalf("unexpected stream: %q, %v", line, err)
	}
}
