import os
import unittest
from unittest.mock import patch
from bridge import Client, BridgeError, StreamMarketParams, OrdersPreviewParams, _encode
from example import main


class ClientTest(unittest.TestCase):
    def test_typed_order(self):
        params = OrdersPreviewParams(exchange="binance", market="spot", symbol="BTC/USDT",
                                    side="buy", price="1.000000000000000001", quantity="2")
        self.assertEqual(_encode(OrdersPreviewParams, params)["price"], "1.000000000000000001")
        with self.assertRaises(TypeError):
            OrdersPreviewParams(**{"apiKey": ""})

    @unittest.skipUnless(os.getenv("SIEBLY_TEST_BRIDGE_URL"), "requires loopback fixture")
    def test_bridge(self):
        url = os.environ["SIEBLY_TEST_BRIDGE_URL"]
        with self.assertRaises(BridgeError) as error:
            Client(url, token="").bridge_exchanges()
        self.assertEqual((error.exception.status, error.exception.detail.data.kind), (401, "unauthorized"))
        with patch.dict(os.environ, SIEBLY_BRIDGE_URL=url):
            params = StreamMarketParams(exchange="binance", symbol="BTC/USDT", channels="bbo,trades")
            with Client().stream_market(params) as events:
                self.assertEqual(events.readline(), b"event: ready\n")
            main()
