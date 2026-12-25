# Bridge client generator v0.1.0

## Goal

Package a deterministic Node 20 ESM generator for Python, Go, Rust, C#, Java, PHP and Ruby clients of the v0.2.0 bridge. The bridge owns authentication to exchanges and all referral handling.

## Decisions

- Bundle the bridge's exported OpenAPI 3.1 document. Accept local or HTTP(S) overrides and derive operations and wire types from the document.
- Ship the CLI, library, target templates, runnable dry-run examples and optional OpenAPI Generator configurations together.
- Keep decimal values as strings and read bridge authentication from the environment. Document the Hyperliquid live write requirements in every example.

## Acceptance criteria

All targets regenerate identically and expose typed operations. Examples exercise public reads and simulated orders. The CLI reports supported files, runtime requirements and spec counts. Both Git and tarball consumers can generate clients.

## Test plan

Run typecheck, build and offline tests including Python, Go and Rust loopback integration with authentication, structured errors and dry-run orders. Check other templates with available tooling. Exercise package installs and run real bridge checks wherever the public feed and bridge are available. Record observed output and distinguish mock and real bridge verification.

## Verification details

The exported contract exposes open orders at `/v1/account/open-orders`. Generate JSON REST methods and a streaming SSE reader/callback. The bridge's alternate RPC and WebSocket transports stay outside the REST generator. Vendor locked Rust sources in a test-only archive for offline builds with an empty registry cache. Exercise the real bridge with its isolated public-data fixture during development; the opt-in live harness supports keyless public feeds.
