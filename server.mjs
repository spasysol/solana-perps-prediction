// PerpPulse — tiny zero-dependency Node server.
// Serves the static UI and proxies CoinGecko public endpoints so the
// browser never needs an API key. No key is required to run: the public
// /simple/price and /coins/*/market_chart endpoints work without one.
// No secret is read, stored or sent anywhere in this repo.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC = path.join(__dirname, 'public');
const PORT = Number(process.env.PORT || 3000);

export const ASSETS = [
  { symbol: 'SOL', cgId: 'solana', name: 'Solana', decimals: 2 },
  { symbol: 'BONK', cgId: 'bonk', name: 'Bonk', decimals: 6 },
  { symbol: 'JUP', cgId: 'jupiter-exchange-solana', name: 'Jupiter', decimals: 4 }, // NOTE: cgId 'jupiter' is a different token ("Jupiter Project"); verified vs Finnhub 7 Dec 2026
  { symbol: 'WIF', cgId: 'dogwifcoin', name: 'dogwifhat', decimals: 4 },
];

const CG_BASE = 'https://api.coingecko.com/api/v3';
const cache = new Map(); // key -> { at, value }
function cached(key, ttlMs, fn) {
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < ttlMs) return Promise.resolve(hit.value);
  return fn().then((v) => { cache.set(key, { at: Date.now(), value: v }); return v; });
}

let lastPrices = null; // last good price snapshot, served as fallback with a label

async function fetchPrices() {
  const ids = ASSETS.map((a) => a.cgId).join(',');
  const res = await fetch(`${CG_BASE}/simple/price?ids=${ids}&vs_currencies=usd&include_24hr_change=true`, { headers: { accept: 'application/json' } });
  if (!res.ok) throw new Error(`CoinGecko HTTP ${res.status}`);
  const json = await res.json();
  const prices = {};
  for (const a of ASSETS) {
    const row = json[a.cgId];
    if (row && typeof row.usd === 'number') prices[a.symbol] = { price: row.usd, change24h: row.usd_24h_change ?? null };
  }
  if (Object.keys(prices).length === 0) throw new Error('CoinGecko returned no prices');
  return { source: 'coingecko-live', fetchedAt: new Date().toISOString(), prices };
}

function sendJson(res, code, obj) {
  res.writeHead(code, { 'content-type': 'application/json' });
  res.end(JSON.stringify(obj));
}

const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml' };

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, `http://localhost:${PORT}`);

    if (url.pathname === '/api/status') {
      return sendJson(res, 200, {
        app: 'PerpPulse', paperOnly: true, keyRequired: false,
        assets: ASSETS.map((a) => a.symbol),
        note: 'Paper trading only. Prices from CoinGecko public API (no key). No wallet, no real funds, no onchain transactions.',
      });
    }

    if (url.pathname === '/api/prices') {
      try {
        const data = await cached('prices', 15_000, fetchPrices);
        lastPrices = data;
        return sendJson(res, 200, data);
      } catch (err) {
        if (lastPrices) return sendJson(res, 200, { ...lastPrices, source: 'stale-cache', warning: `live fetch failed (${err.message}); showing last known prices` });
        return sendJson(res, 200, {
          source: 'sample', warning: `live fetch failed (${err.message}); showing labelled SAMPLE prices`,
          fetchedAt: new Date().toISOString(),
          prices: { SOL: { price: 200, change24h: 0 }, BONK: { price: 0.00002, change24h: 0 }, JUP: { price: 0.5, change24h: 0 }, WIF: { price: 1.2, change24h: 0 } },
        });
      }
    }

    if (url.pathname === '/api/chart') {
      const coin = url.searchParams.get('coin') || 'solana';
      const days = Number(url.searchParams.get('days') || 30);
      const data = await cached(`chart:${coin}:${days}`, 60_000, async () => {
        const r = await fetch(`${CG_BASE}/coins/${encodeURIComponent(coin)}/market_chart?vs_currency=usd&days=${days}`);
        if (!r.ok) return { source: 'sample', reason: `CoinGecko market_chart failed (HTTP ${r.status}).`, candles: [] };
        const json = await r.json();
        if (!Array.isArray(json?.prices)) return { source: 'sample', reason: 'CoinGecko returned no prices.', candles: [] };
        const byDay = new Map();
        for (const [t, price] of json.prices) {
          const day = new Date(t).toISOString().slice(0, 10);
          const d = byDay.get(day) || { t, o: price, h: price, l: price, c: price, v: 0 };
          d.h = Math.max(d.h, price); d.l = Math.min(d.l, price); d.c = price;
          byDay.set(day, d);
        }
        return { source: 'coingecko-market-chart-live', coin, candles: [...byDay.values()] };
      });
      return sendJson(res, 200, data);
    }

    let file = url.pathname === '/' ? 'index.html' : url.pathname.replace(/^\/+/, '');
    const filePath = path.join(PUBLIC, file);
    if (!filePath.startsWith(PUBLIC) || !fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
      res.writeHead(404, { 'content-type': 'text/plain' });
      return res.end('not found');
    }
    res.writeHead(200, { 'content-type': MIME[path.extname(filePath)] || 'application/octet-stream' });
    fs.createReadStream(filePath).pipe(res);
  } catch (err) {
    sendJson(res, 500, { error: String(err?.message || err) });
  }
});

server.listen(PORT, () => {
  console.log(`PerpPulse running at http://localhost:${PORT} — PAPER ONLY, no real funds`);
});
