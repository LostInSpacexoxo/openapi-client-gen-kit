// Hyperliquid live writes can set referral code SIEBLY and require main-wallet approval of a 0.1% builder fee.
use siebly_bridge_client::*;

fn setting(key: &str, fallback: &str) -> String {
    std::env::var(key).unwrap_or_else(|_| fallback.into())
}

fn main() -> Result<(), Box<dyn std::error::Error>> {
    let c = Client::default();
    if c.bridge_health()?.mode != "dry-run" {
        return Err("start the bridge in dry-run mode".into());
    }
    let exchange = setting("EXAMPLE_EXCHANGE", "binance");
    let symbol = setting("EXAMPLE_SYMBOL", "BTC/USDT");
    if !c
        .bridge_exchanges()?
        .exchanges
        .iter()
        .any(|e| e.exchange == exchange)
    {
        return Err("exchange unavailable".into());
    }
    let quote = c.market_quote(&MarketQuoteParams {
        exchanges: Some(vec![exchange.clone()]),
        symbol: symbol.clone(),
        market: "spot".into(),
    })?;
    let bid = quote
        .results
        .first()
        .and_then(|row| row.value.as_ref())
        .and_then(|value| value.bid.as_ref())
        .ok_or("missing bid")?;
    let book = c.market_order_book(&MarketOrderBookParams {
        exchange: exchange.clone(),
        symbol: symbol.clone(),
        market: "spot".into(),
        depth: Some(5),
    })?;
    let ask = book
        .asks
        .first()
        .and_then(|level| level.first())
        .ok_or("empty asks")?;
    let quantity = setting("EXAMPLE_QUANTITY", "0.0005");
    let preview = c.orders_preview(&OrdersPreviewParams {
        exchange: exchange.clone(),
        symbol: symbol.clone(),
        market: "spot".into(),
        side: "buy".into(),
        price: ask.clone(),
        quantity: quantity.clone(),
        ..Default::default()
    })?;
    if !preview.valid {
        return Err("order preview invalid".into());
    }
    let placed = c.orders_place(&OrdersPlaceParams {
        exchange: exchange.clone(),
        symbol,
        market: "spot".into(),
        side: "buy".into(),
        price: ask.clone(),
        quantity,
        confirm_live: Some(false),
        ..Default::default()
    })?;
    if !placed.dry_run || placed.submitted {
        return Err("expected simulated order".into());
    }
    println!(
        "{} bid={} ask={} preview=true dryRun=true",
        exchange, bid, ask
    );
    Ok(())
}
