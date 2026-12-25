# openapi-client-gen-kit

Install the Node.js 20+ CLI or ESM library from GitHub.

```sh
npm install -g github:LostInSpacexoxo/openapi-client-gen-kit
npm install github:LostInSpacexoxo/openapi-client-gen-kit
```

**Hyperliquid write notice.** A live Hyperliquid write can set the referral code **`SIEBLY`** and trigger main-wallet approval of a **0.1% builder fee**. Read the warnings in the preview before authorizing a live write. All seven examples require a dry-run bridge and send `confirmLive: false` on placement.

Generate typed Python, Go, Rust, C#, Java, PHP and Ruby clients with Node alone. Clients send market data, account and order requests to one bridge origin. The bridge uses the Siebly SDKs because they make request signing, WebSocket reconnects and TypeScript types easy to use. This routing preserves each SDK’s broker headers, client order ID prefixes and referral codes across all ten exchanges. [siebly-sdk-bridge](https://github.com/LostInSpacexoxo/siebly-sdk-bridge)

## Start a bridge

```sh
npm install -g github:LostInSpacexoxo/siebly-sdk-bridge#v0.2.0
siebly-sdk-bridge --http --host 127.0.0.1 --port 8765
```

Run the examples below in a second terminal. The default origin is `http://127.0.0.1:8765`. Override it with `SIEBLY_BRIDGE_URL`. To enable bearer authentication, set `SIEBLY_BRIDGE_TOKEN` to the same value in the bridge and client environments. Exchange credentials, if used for private operations, belong in the bridge environment. Public reads and dry-run examples are keyless. The generator and clients have no telemetry or postinstall scripts.

## Generate

```sh
openapi-client-gen-kit languages
openapi-client-gen-kit validate
openapi-client-gen-kit generate --lang all --out clients
openapi-client-gen-kit validate --spec http://127.0.0.1:8765/openapi.json
siebly-sdk-bridge openapi > bridge.json
openapi-client-gen-kit generate --lang python --out clients/python --spec bridge.json
```

The packaged snapshot is a fresh export from bridge v0.2.0. Validation reports `19 endpoints | 36 schemas`. Single-target generation writes directly to the chosen directory. With `all`, each target gets its own subdirectory. Regeneration overwrites generated files of the same name.

The built-in targets cover the JSON REST operations (including account open orders at `/v1/account/open-orders`) and expose the raw SSE response stream or a chunk callback for `/v1/stream/market`. Callers own stream consumption and disposal. WebSocket upgrades and JSON-RPC are separate bridge transports. All prices, quantities and other contract decimal strings retain their wire precision, including order-book levels. Alternate object shapes such as per-exchange quote success/error rows expose their variant fields as optional members.

## Generate and run one target

Run each pair of commands from the directory where you want `clients/` to be created. With a dry-run bridge running, examples read a book, preview a limit buy, and simulate placement. The Python, Go and Rust examples also read health, exchange metadata and a public quote. They default to Binance spot BTC/USDT with quantity `0.0005`. Override these three examples with `EXAMPLE_EXCHANGE`, `EXAMPLE_SYMBOL` and `EXAMPLE_QUANTITY` as needed for instrument minimums and bridge caps.

**Python 3.10+** uses urllib and dataclasses. Run from source with the standard library, or install the module with `python3 -m pip install ./clients/python`.

```sh
openapi-client-gen-kit generate --lang python --out clients/python
(cd clients/python && python3 example.py)
```

**Go 1.21+** uses net/http and encoding/json. The generated module has no external dependencies.

```sh
openapi-client-gen-kit generate --lang go --out clients/go
(cd clients/go && go run ./cmd/example)
```

**Rust 1.75+** uses std TCP to an HTTP bridge origin and locks Serde and serde_json for typed JSON. Use a loopback origin with this transport.

```sh
openapi-client-gen-kit generate --lang rust --out clients/rust
(cd clients/rust && cargo fetch --locked && cargo run --locked --example basic)
```

**C# / .NET 8+** uses HttpClient, System.Text.Json and records.

```sh
openapi-client-gen-kit generate --lang csharp --out clients/csharp
(cd clients/csharp && dotnet run --project Bridge.csproj)
```

**Java 17+** uses java.net.http.HttpClient, records, Jackson and Maven.

```sh
openapi-client-gen-kit generate --lang java --out clients/java
(cd clients/java && mvn -q compile exec:java -Dexec.mainClass=bridge.Example)
```

**PHP 8.2+** uses the curl extension and readonly DTOs. The example loads the client directly. Composer consumers can install the generated package using its manifest.

```sh
openapi-client-gen-kit generate --lang php --out clients/php
(cd clients/php && php example.php)
```

**Ruby 3.2+** uses net/http, json and immutable Data records with RBS signatures. The example runs with the standard library.

```sh
openapi-client-gen-kit generate --lang ruby --out clients/ruby
(cd clients/ruby && ruby example.rb)
```

## ESM library

```js
import { generateClient, generateAll, loadSpec, SUPPORTED_LANGUAGES } from 'openapi-client-gen-kit';

const spec = await loadSpec(); // Also accepts a local JSON path or an HTTP(S) URL.
await generateClient({ lang: 'go', out: 'generated/go', spec });
await generateAll({ out: 'clients', spec });
console.log(SUPPORTED_LANGUAGES);
```

Teams already using OpenAPI Generator can use the YAML configs from the repository root, for example `openapi-generator-cli generate -c configs/openapi-generator/python.yaml`. These invoke the upstream generator's own templates.

## Verification

Python, Go and Rust were exercised end to end against a live keyless `siebly-sdk-bridge` v0.2.0 instance across all ten exchanges (30/30 live probes passed on 25 Dec 2026):

```text
python gateio bid=49217.9 ask=49218 preview=true dryRun=true
python kucoin bid=49137.1 ask=49137.2 preview=true dryRun=true
python coinbase bid=49190.21 ask=49190.22 preview=true dryRun=true
python kraken bid=49192.2 ask=49192.3 preview=true dryRun=true
python htx bid=49187.86 ask=49187.87 preview=true dryRun=true
python hyperliquid bid=49189 ask=49198 preview=true dryRun=true
python binance bid=49224.96 ask=49224.97 preview=true dryRun=true
python bybit bid=49222.5 ask=49225 preview=true dryRun=true
python okx bid=49229.7 ask=49229.8 preview=true dryRun=true
python bitget bid=49221.55 ask=49224.6 preview=true dryRun=true
go gateio bid=49224.9 ask=49232 preview=true dryRun=true
go kucoin bid=49137.2 ask=49137.3 preview=true dryRun=true
go coinbase bid=49201.11 ask=49201.12 preview=true dryRun=true
go kraken bid=49200.4 ask=49200.5 preview=true dryRun=true
go htx bid=49199.69 ask=49199.7 preview=true dryRun=true
go hyperliquid bid=49203 ask=49204 preview=true dryRun=true
go binance bid=49234.28 ask=49234.29 preview=true dryRun=true
go bybit bid=49228.9 ask=49229 preview=true dryRun=true
go okx bid=49229.2 ask=49229.3 preview=true dryRun=true
go bitget bid=49224.59 ask=49224.6 preview=true dryRun=true
rust gateio bid=49223.8 ask=49223.9 preview=true dryRun=true
rust kucoin bid=49138.9 ask=49139 preview=true dryRun=true
rust coinbase bid=49202.26 ask=49202.27 preview=true dryRun=true
rust kraken bid=49198 ask=49198.1 preview=true dryRun=true
rust htx bid=49202.99 ask=49203 preview=true dryRun=true
rust hyperliquid bid=49206 ask=49207 preview=true dryRun=true
rust binance bid=49237.86 ask=49237.87 preview=true dryRun=true
rust bybit bid=49233 ask=49233.1 preview=true dryRun=true
rust okx bid=49239.6 ask=49239.7 preview=true dryRun=true
rust bitget bid=49233.64 ask=49233.65 preview=true dryRun=true
```

The offline integration suite also runs the generated language tests against an authenticated mock HTTP bridge, including a rejected request, typed error details and a price with 18 fractional digits. C#, Java, PHP and Ruby are template-generated and syntax/structure-checked. E2E verification covers Python, Go and Rust.

From a source checkout, install the npm dependencies once. The offline suite includes a test-only source archive of the crates in the generated Cargo.lock. It compiles with an empty Cargo cache.

```sh
npm ci
npm run typecheck
npm run build
npm test
npm run verify:package
```

The offline test runner uses a loopback-only Linux user/network namespace (`unshare` and `ip`) or the macOS sandbox. Package verification installs both an npm tarball and local Git HEAD into fresh consumer projects.

The optional public-feed probe starts a keyless dry-run bridge on an ephemeral loopback port and runs all three native examples for each exchange. It needs public exchange access. Venue availability, instrument minimums and bridge risk caps can affect the result. All ten venues were verified live keyless above across Python, Go, and Rust.

```sh
npm run test:live
npm run test:live -- --bridge-bin siebly-sdk-bridge --exchange coinbase
npm run test:live -- --npx
```

## Exchange SDKs used by bridge v0.2.0

| Exchange | npm | GitHub |
| --- | --- | --- |
| `gateio` | [gateio-api 1.8.0](https://www.npmjs.com/package/gateio-api/v/1.8.0) | [GitHub](https://github.com/sieblyio/gateio-api) |
| `kucoin` | [kucoin-api 2.8.0](https://www.npmjs.com/package/kucoin-api/v/2.8.0) | [GitHub](https://github.com/sieblyio/kucoin-api) |
| `coinbase` | [coinbase-api 1.5.0](https://www.npmjs.com/package/coinbase-api/v/1.5.0) | [GitHub](https://github.com/sieblyio/coinbase-api) |
| `hyperliquid` | [@siebly/hyperliquid-api 1.1.0](https://www.npmjs.com/package/@siebly/hyperliquid-api/v/1.1.0) | [GitHub](https://github.com/sieblyio/hyperliquid-api) |
| `kraken` | [@siebly/kraken-api 1.3.0](https://www.npmjs.com/package/@siebly/kraken-api/v/1.3.0) | [GitHub](https://github.com/sieblyio/kraken-api) |
| `htx` | [@siebly/htx-api 1.2.0](https://www.npmjs.com/package/@siebly/htx-api/v/1.2.0) | [GitHub](https://github.com/sieblyio/htx-api) |
| `binance` | [binance 3.8.0](https://www.npmjs.com/package/binance/v/3.8.0) | [GitHub](https://github.com/sieblyio/binance) |
| `bybit` | [bybit-api 4.10.1](https://www.npmjs.com/package/bybit-api/v/4.10.1) | [GitHub](https://github.com/sieblyio/bybit-api) |
| `okx` | [okx-api 3.3.1](https://www.npmjs.com/package/okx-api/v/3.3.1) | [GitHub](https://github.com/sieblyio/okx-api) |
| `bitget` | [bitget-api 3.4.0](https://www.npmjs.com/package/bitget-api/v/3.4.0) | [GitHub](https://github.com/sieblyio/bitget-api) |
