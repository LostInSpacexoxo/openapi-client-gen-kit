<?php
// Hyperliquid live writes can set referral code SIEBLY and require main-wallet approval of a 0.1% builder fee.
declare(strict_types=1);
require __DIR__ . '/Bridge.php';

use SieblyBridge\{Client, MarketOrderBookParams, OrdersPreviewParams, OrdersPlaceParams};

$c = new Client();
if ($c->bridgeHealth()->mode !== 'dry-run') throw new RuntimeException('Start the bridge in dry-run mode');
$book = $c->marketOrderBook(new MarketOrderBookParams('binance', 'BTC/USDT', 'spot', 5));
$order = ['exchange' => 'binance', 'symbol' => 'BTC/USDT', 'market' => 'spot', 'side' => 'buy',
          'price' => $book->asks[0][0], 'quantity' => '0.0005'];
$preview = $c->ordersPreview(new OrdersPreviewParams(...$order));
if (!$preview->valid) throw new RuntimeException('Order preview invalid');
$placed = $c->ordersPlace(new OrdersPlaceParams(...($order + ['confirmLive' => false])));
echo json_encode(['ask' => $order['price'], 'dryRun' => $placed->dryRun, 'submitted' => $placed->submitted]), PHP_EOL;
