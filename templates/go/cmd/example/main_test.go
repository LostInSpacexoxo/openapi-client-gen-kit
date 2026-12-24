package main

import (
	"os"
	"testing"
)

func TestDryRun(t *testing.T) {
	url := os.Getenv("SIEBLY_TEST_BRIDGE_URL")
	if url == "" {
		t.Skip("requires loopback fixture")
	}
	t.Setenv("SIEBLY_BRIDGE_URL", url)
	if err := run(); err != nil {
		t.Fatal(err)
	}
}
