# Hyperliquid live writes can set referral code SIEBLY and require main-wallet approval of a 0.1% builder fee.
require_relative 'lib/bridge'
include SieblyBridge

c = Client.new
raise 'Start the bridge in dry-run mode' unless c.bridge_health.mode == 'dry-run'
book = c.market_order_book(MarketOrderBookParams.new(exchange: 'binance', symbol: 'BTC/USDT', market: 'spot', depth: 5))
order = {exchange: 'binance', symbol: 'BTC/USDT', market: 'spot', side: 'buy', price: book.asks.first.first, quantity: '0.0005'}
preview = c.orders_preview(OrdersPreviewParams.new(**order))
raise 'Order preview invalid' unless preview.valid
placed = c.orders_place(OrdersPlaceParams.new(**order, confirmLive: false))
puts "ask=#{order[:price]} dryRun=#{placed.dryRun} submitted=#{placed.submitted}"
