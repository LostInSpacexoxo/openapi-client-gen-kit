import http from 'node:http';
import { once } from 'node:events';
import { randomBytes } from 'node:crypto';
import assert from 'node:assert/strict';

export const bid = '99.999999999999999999';
export const ask = '100.000000000000000001';
const instrument = { exchange: 'binance', market: 'spot', symbol: 'BTC/USDT' };
const caps = { maxNotionalUsd: '100', maxOpenOrders: 4 };
const exchangeIds = [
  'gateio',
  'kucoin',
  'coinbase',
  'hyperliquid',
  'kraken',
  'htx',
  'binance',
  'bybit',
  'okx',
  'bitget',
];
const routes = new Map([
  ['/healthz', { ok: true, mode: 'dry-run', version: '0.2.0', exchanges: exchangeIds, caps }],
  [
    '/v1/exchanges',
    {
      mode: 'dry-run',
      caps,
      exchanges: exchangeIds.map((exchange) => ({ exchange, markets: ['spot'], env: [] })),
    },
  ],
  [
    '/v1/market/quote',
    {
      results: [
        {
          exchange: 'binance',
          value: { ...instrument, instrument: 'BTCUSDT', bid, ask, last: bid, spreadBps: '0.01' },
        },
      ],
    },
  ],
  [
    '/v1/market/order-book',
    {
      ...instrument,
      instrument: 'BTCUSDT',
      bids: [[bid, '1']],
      asks: [[ask, '1']],
      midpoint: '100',
      spreadBps: '0.01',
    },
  ],
]);

export async function mock(spec) {
  const calls = [];
  const token = randomBytes(24).toString('hex');
  const server = http.createServer(async (req, res) => {
    const send = (status, value) => {
      res.writeHead(status, { 'content-type': 'application/json' });
      res.end(JSON.stringify(value));
    };
    try {
      if (req.url === '/openapi.json') return send(200, spec);
      if (req.url !== '/healthz' && req.headers.authorization !== 'Bearer ' + token) {
        calls.push('401');
        return send(401, {
          error: { code: -32001, message: 'Unauthorized', data: { kind: 'unauthorized' } },
        });
      }
      if (req.url.startsWith('/v1/stream/market?')) {
        const url = new URL(req.url, 'http://127.0.0.1');
        assert.equal(req.method, 'GET');
        assert.equal(req.headers.accept, 'text/event-stream');
        assert.deepEqual(Object.fromEntries(url.searchParams), {
          exchange: 'binance',
          symbol: 'BTC/USDT',
          channels: 'bbo,trades',
        });
        calls.push(url.pathname);
        res.writeHead(200, { 'content-type': 'text/event-stream' });
        return res.end('event: ready\ndata: {}\n\n');
      }
      calls.push(req.url);
      const method = ['/healthz', '/v1/exchanges'].includes(req.url) ? 'GET' : 'POST';
      assert.equal(req.method, method);
      const chunks = [];
      for await (const chunk of req) chunks.push(chunk);
      const body = chunks.length ? JSON.parse(Buffer.concat(chunks)) : undefined;
      if (req.url === '/v1/market/quote')
        assert.deepEqual(body, { exchanges: ['binance'], market: 'spot', symbol: 'BTC/USDT' });
      if (req.url === '/v1/market/order-book') assert.deepEqual(body, { ...instrument, depth: 5 });
      if (routes.has(req.url)) return send(200, routes.get(req.url));
      assert.ok(['/v1/orders/preview', '/v1/orders/place'].includes(req.url));
      const order = { ...instrument, side: 'buy', price: ask, quantity: '0.1' };
      const place = req.url.endsWith('/place');
      assert.deepEqual(body, place ? { ...order, confirmLive: false } : order);
      send(200, {
        rules: {
          ...instrument,
          symbol: { base: 'BTC', quote: 'USDT', market: 'spot' },
          exchangeSymbol: 'BTCUSDT',
          tickSize: '0.01',
          stepSize: '0.001',
          priceDecimals: 2,
          quantityDecimals: 3,
        },
        rounded: { ...order, type: 'limit' },
        valid: true,
        risk: { ...caps, referencePrice: ask, notionalUsd: '10', withinCap: true },
        mapped: {
          exchange: 'binance',
          market: 'spot',
          sdkPackage: 'binance',
          clientClass: 'MainClient',
          method: 'submitNewOrder',
          payload: {},
          warnings: [],
        },
        warnings: [],
        ...(place && { dryRun: true, submitted: false }),
      });
    } catch (error) {
      send(400, { error: { code: -32602, message: error.message, data: { kind: 'validation' } } });
    }
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  return {
    url: 'http://127.0.0.1:' + server.address().port,
    token,
    calls,
    async close() {
      const closing = once(server, 'close');
      server.close();
      server.closeAllConnections();
      await closing;
    },
  };
}
