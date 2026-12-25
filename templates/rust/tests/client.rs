use siebly_bridge_client::*;

mod example {
    include!("../examples/basic.rs");
    pub fn exercise() {
        main().expect("bridge example");
    }
}

#[test]
fn preserves_decimal_strings() {
    let order = OrdersPreviewParams {
        price: "1.000000000000000001".into(),
        ..Default::default()
    };
    assert_eq!(serde_json::to_value(&order).unwrap()["price"], order.price);
}

#[test]
fn bridge_integration() {
    let Ok(url) = std::env::var("SIEBLY_TEST_BRIDGE_URL") else {
        return;
    };
    let c = Client {
        base_url: url.clone(),
        token: None,
    };
    match c.bridge_exchanges() {
        Err(ClientError::Http(401, detail)) => assert_eq!(detail.data.kind, "unauthorized"),
        _ => panic!("expected structured authentication error"),
    }
    std::env::set_var("SIEBLY_BRIDGE_URL", url);
    use std::io::BufRead;
    let params = StreamMarketParams {
        exchange: "binance".into(),
        symbol: "BTC/USDT".into(),
        channels: Some("bbo,trades".into()),
        ..Default::default()
    };
    let stream = Client::default()
        .stream_market(&params)
        .expect("market stream");
    assert_eq!(stream.lines().next().unwrap().unwrap(), "event: ready");
    example::exercise();
}
