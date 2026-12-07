// PerpPulse UI — wires the verified engines (lib/*.js) to the page.
// State is PAPER ONLY and lives in localStorage on this device.
import { openPosition, closePosition, unrealizedPnl, positionEquity, isLiquidated, liqDistancePct, tpSlTrigger, fundingRatePerHour, fundingDue, PAPER_START_BALANCE, ALLOWED_LEVERAGE, fmtUsd } from './lib/perps.js';
import { createMarket, buyShares, resolveMarket, marketOdds, seedQuestion, formatStrike, SEED_LIQUIDITY_USD } from './lib/prediction.js';
import { runBacktest, STRATEGIES } from './lib/backtest.js';

const ASSETS = [
  { symbol: 'SOL', cgId: 'solana', name: 'Solana' },
  { symbol: 'BONK', cgId: 'bonk', name: 'Bonk' },
  { symbol: 'JUP', cgId: 'jupiter-exchange-solana', name: 'Jupiter' }, // cgId 'jupiter' is a different token — verified 7 Dec 2026
  { symbol: 'WIF', cgId: 'dogwifcoin', name: 'dogwifhat' },
];
const LS_KEY = 'perppulse-v1';
const $ = (id) => document.getElementById(id);
// Inline error next to the prediction-market actions (baseline-ui: errors
// live where the action happens, not in an alert popup).
function setMktErr(msg) { const el = $('mktErr'); if (el) el.textContent = msg || ''; }

let prices = {}; // symbol -> { price, change24h }
let priceSource = 'connecting…';
let state = loadState();
let selSymbol = 'SOL';
let selSide = 'long';
let selLev = 5;

function defaultState() {
  return { balance: PAPER_START_BALANCE, positions: [], markets: [], log: [] };
}
function loadState() {
  try {
    const raw = localStorage.getItem(LS_KEY);
    if (!raw) return defaultState();
    const s = JSON.parse(raw);
    if (typeof s.balance !== 'number' || !Array.isArray(s.positions) || !Array.isArray(s.markets)) return defaultState();
    return { ...defaultState(), ...s };
  } catch { return defaultState(); }
}
function saveState() { localStorage.setItem(LS_KEY, JSON.stringify(state)); }

function log(msg) {
  state.log.unshift({ at: Date.now(), msg });
  state.log = state.log.slice(0, 100);
  saveState(); renderLog();
}
function fmtPrice(p) {
  if (p == null || !isFinite(p)) return '—';
  if (p >= 100) return '$' + p.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  if (p >= 1) return '$' + p.toFixed(4);
  return '$' + p.toFixed(6);
}
function esc(s) { return String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])); }

// ---------- price feed: server proxy -> direct CoinGecko -> labelled sample ----------
async function fetchPrices() {
  const urls = [
    { kind: 'server', url: '/api/prices' },
    { kind: 'direct', url: `https://api.coingecko.com/api/v3/simple/price?ids=${ASSETS.map((a) => a.cgId).join(',')}&vs_currencies=usd&include_24hr_change=true` },
  ];
  for (const u of urls) {
    try {
      const r = await fetch(u.url);
      if (!r.ok) continue;
      const j = await r.json();
      const next = {};
      if (u.kind === 'server') {
        if (j.prices) { prices = j.prices; priceSource = j.source === 'coingecko-live' ? 'CoinGecko live (via server)' : `CoinGecko (${esc(j.source)})`; }
      } else {
        for (const a of ASSETS) {
          const row = j[a.cgId];
          if (row) next[a.symbol] = { price: row.usd, change24h: row.usd_24h_change ?? null };
        }
        if (Object.keys(next).length) { prices = next; priceSource = 'CoinGecko live (direct)'; }
      }
      if (Object.keys(prices).length) { tick(); return; }
    } catch { /* try next source */ }
  }
  // Last resort: clearly-labelled SAMPLE prices (verified live at build time,
// 7 Dec 2026 ~23:45 WIB) so the demo stays usable when the feed is down.
// Never presented as live — the label above says SAMPLE.
  const SAMPLE_PRICES = {
    SOL: { price: 60.20, change24h: -3.9 },
    BONK: { price: 0.00000193, change24h: null },
    JUP: { price: 0.2035, change24h: null },
    WIF: { price: 0.1237, change24h: null },
  };
  prices = SAMPLE_PRICES;
  priceSource = 'SAMPLE prices — live feed unreachable';
  tick();
}

async function fetchChart(coin, days) {
  for (const url of [`/api/chart?coin=${coin}&days=${days}`, `https://api.coingecko.com/api/v3/coins/${coin}/market_chart?vs_currency=usd&days=${days}`]) {
    try {
      const r = await fetch(url);
      if (!r.ok) continue;
      const j = await r.json();
      if (url.startsWith('/api/')) {
        if (j.candles?.length) return j.candles;
      } else if (Array.isArray(j.prices)) {
        const byDay = new Map();
        for (const [t, price] of j.prices) {
          const day = new Date(t).toISOString().slice(0, 10);
          const d = byDay.get(day) || { t, o: price, h: price, l: price, c: price, v: 0 };
          d.h = Math.max(d.h, price); d.l = Math.min(d.l, price); d.c = price; byDay.set(day, d);
        }
        return [...byDay.values()];
      }
    } catch { /* next */ }
  }
  return [];
}

// ---------- per-tick engine: reprice, funding, TP/SL, liquidation, expiry ----------
function tick() {
  const now = Date.now();
  // Funding: crowded side pays (max 0.01%/h), accrued since last tick.
  const longN = state.positions.filter((p) => p.side === 'long').reduce((s, p) => s + p.notionalUsd, 0);
  const shortN = state.positions.filter((p) => p.side === 'short').reduce((s, p) => s + p.notionalUsd, 0);
  const rate = fundingRatePerHour(longN, shortN);
  for (const pos of state.positions) {
    const elapsed = now - (pos.lastFundingAt || pos.openedAt);
    if (elapsed > 0 && rate !== 0) {
      const due = fundingDue(pos.notionalUsd, rate, elapsed);
      if (pos.side === 'long') { state.balance -= due; pos.fundingPaidUsd = (pos.fundingPaidUsd || 0) + due; }
      else { state.balance += due; pos.fundingPaidUsd = (pos.fundingPaidUsd || 0) - due; }
    }
    pos.lastFundingAt = now;
  }
  // Liquidation + TP/SL, checked on every tick.
  for (const pos of [...state.positions]) {
    const mark = prices[pos.symbol]?.price;
    if (!mark) continue;
    if (isLiquidated(pos, mark)) {
      const r = closePosition(pos, pos.liquidationPrice, 'liquidated');
      state.balance = Math.round((state.balance + r.proceedsUsd) * 100) / 100;
      state.positions = state.positions.filter((p) => p.id !== pos.id);
      log(`LIQUIDATED ${pos.side.toUpperCase()} ${pos.symbol} ${pos.leverage}x — mark hit ${fmtPrice(mark)}, liq ${fmtPrice(pos.liquidationPrice)}. Returned ${fmtUsd(r.proceedsUsd)} of ${fmtUsd(pos.marginUsd)} margin.`);
      continue;
    }
    const trigger = tpSlTrigger(pos, mark);
    if (trigger) {
      const r = closePosition(pos, mark, trigger);
      state.balance = Math.round((state.balance + r.proceedsUsd) * 100) / 100;
      state.positions = state.positions.filter((p) => p.id !== pos.id);
      log(`${trigger === 'take-profit' ? 'TAKE-PROFIT' : 'STOP-LOSS'} ${pos.side.toUpperCase()} ${pos.symbol} ${pos.leverage}x @ ${fmtPrice(mark)} — PnL ${fmtUsd(r.pnlUsd)}, returned ${fmtUsd(r.proceedsUsd)}.`);
    }
  }
  // Prediction markets: auto-resolve at expiry against the live price.
  for (const m of state.markets) {
    if (m.status === 'open' && now > m.expiryMs) {
      const live = prices[m.symbol]?.price;
      if (live) resolveOne(m, live, 'expiry');
    }
  }
  saveState(); renderAll();
}

function resolveOne(market, livePrice, mode) {
  try {
    const { market: next, outcome, totalPayoutUsd } = resolveMarket(market, livePrice, mode);
    // Payouts go to the paper balance. Bets were already deducted when placed.
    state.balance = Math.round((state.balance + totalPayoutUsd) * 100) / 100;
    state.markets = state.markets.map((m) => (m.id === market.id ? next : m));
    log(`Market resolved (${mode === 'demo-now' ? 'DEMO — current live price' : 'expiry'}): "${market.question}" — ${outcome} wins @ ${fmtPrice(livePrice)} vs strike ${fmtPrice(market.strikePrice)}. Paid out ${fmtUsd(totalPayoutUsd)}.`);
  } catch (e) { log(`Resolve failed: ${e.message}`); }
}

// ---------- render ----------
function renderAll() { renderTickers(); renderBalance(); renderPositions(); renderMarkets(); renderLog(); renderPerpPreview(); }

function renderTickers() {
  $('tickers').innerHTML = ASSETS.map((a) => {
    const p = prices[a.symbol];
    const chg = p?.change24h;
    return `<div class="ticker ${a.symbol === selSymbol ? 'sel' : ''}" data-sym="${a.symbol}">
      <div class="sym">${a.symbol} <span style="color:var(--muted);font-weight:400;font-size:13px">${esc(a.name)}</span></div>
      <div class="price">${p ? fmtPrice(p.price) : '—'}</div>
      <div class="chg ${chg == null ? '' : chg >= 0 ? 'up' : 'down'}">${chg == null ? '' : (chg >= 0 ? '▲ ' : '▼ ') + Math.abs(chg).toFixed(2) + '% / 24h'}</div>
    </div>`;
  }).join('');
  document.querySelectorAll('.ticker').forEach((el) => el.addEventListener('click', () => {
    selSymbol = el.dataset.sym; $('perpSymbol').value = selSymbol; renderAll();
  }));
  $('priceSource').textContent = 'price feed: ' + priceSource;
}

function renderBalance() {
  $('balance').textContent = fmtUsd(state.balance);
  const locked = state.positions.reduce((s, p) => s + positionEquity(p, prices[p.symbol]?.price ?? p.entryPrice), 0);
  $('equityLine').textContent = `equity ${fmtUsd(state.balance + locked)} (${state.positions.length} open)`;
}

function renderPerpPreview() {
  const p = prices[selSymbol];
  const margin = Number($('perpMargin').value) || 0;
  if (!p) { $('perpPreview').innerHTML = 'Waiting for the live price feed…'; return; }
  try {
    const { position, feeUsd } = openPosition({ balance: state.balance, symbol: selSymbol, side: selSide, leverage: selLev, marginUsd: margin, entryPrice: p.price });
    $('perpPreview').innerHTML = `Entry (live mark) <b>${fmtPrice(p.price)}</b> &middot; Notional <b>${fmtUsd(position.notionalUsd)}</b> &middot; Qty <b>${position.qty.toFixed(4)} ${selSymbol}</b><br>Entry fee <b>${fmtUsd(feeUsd)}</b> &middot; Liquidation <b>${fmtPrice(position.liquidationPrice)}</b> (${selSide === 'long' ? 'below' : 'above'} entry)<br><span class="${margin + feeUsd > state.balance ? 'warn' : ''}">Balance after open: <b>${fmtUsd(state.balance - margin - feeUsd)}</b></span>`;
    $('openPerpBtn').disabled = false;
  } catch (e) {
    $('perpPreview').innerHTML = `<span class="warn">${esc(e.message)}</span>`;
    $('openPerpBtn').disabled = margin <= 0;
  }
}

function renderPositions() {
  if (!state.positions.length) { $('positions').innerHTML = '<p class="empty">No open positions. Open your first paper perp on the left.</p>'; return; }
  $('positions').innerHTML = `<table><tr><th>Pos</th><th>Entry</th><th>Mark</th><th>Liq</th><th>PnL</th><th></th></tr>${state.positions.map((pos) => {
    const mark = prices[pos.symbol]?.price ?? pos.entryPrice;
    const pnl = unrealizedPnl(pos, mark);
    const dist = liqDistancePct(pos, mark);
    return `<tr><td><b>${pos.side.toUpperCase()}</b> ${pos.symbol} ${pos.leverage}x<br><span style="color:var(--muted)">${fmtUsd(pos.marginUsd)} margin · ${fmtUsd(pos.notionalUsd)} notional</span></td>
    <td>${fmtPrice(pos.entryPrice)}</td><td>${fmtPrice(mark)}</td>
    <td>${fmtPrice(pos.liquidationPrice)}<br><span class="${dist < 5 ? 'warn' : ''}">${dist.toFixed(1)}% away</span></td>
    <td class="${pnl >= 0 ? 'up' : 'down'}">${fmtUsd(pnl)}<br><span style="color:var(--muted);font-size:12px">funding ${fmtUsd(-(pos.fundingPaidUsd || 0))}</span></td>
    <td><button class="danger small" data-close="${pos.id}">Close</button></td></tr>`;
  }).join('')}</table>`;
  document.querySelectorAll('[data-close]').forEach((b) => b.addEventListener('click', () => {
    const pos = state.positions.find((p) => p.id === b.dataset.close);
    if (!pos) return;
    const mark = prices[pos.symbol]?.price;
    if (!mark) { alert('No live price yet — try again in a few seconds.'); return; }
    const r = closePosition(pos, mark, 'manual close');
    state.balance = Math.round((state.balance + r.proceedsUsd) * 100) / 100;
    state.positions = state.positions.filter((p) => p.id !== pos.id);
    log(`Closed ${pos.side.toUpperCase()} ${pos.symbol} ${pos.leverage}x @ ${fmtPrice(mark)} — PnL ${fmtUsd(r.pnlUsd)}, fee ${fmtUsd(r.exitFeeUsd)}, returned ${fmtUsd(r.proceedsUsd)}.`);
    saveState(); renderAll();
  }));
}

function renderMarkets() {
  const open = state.markets.filter((m) => m.status === 'open');
  const done = state.markets.filter((m) => m.status === 'resolved');
  $('markets').innerHTML = open.length ? open.map((m) => {
    const odds = marketOdds(m);
    const live = prices[m.symbol]?.price;
    const mins = Math.max(0, Math.round((m.expiryMs - Date.now()) / 60000));
    return `<div class="market"><h3>${esc(m.question)}</h3>
      <div style="color:var(--muted);font-size:12px">Strike ${fmtPrice(m.strikePrice)} &middot; live ${live ? fmtPrice(live) : '—'} &middot; expires in ${mins >= 60 ? Math.floor(mins / 60) + 'h ' + (mins % 60) + 'm' : mins + 'm'} &middot; pool YES ${fmtUsd(m.poolYes - SEED_LIQUIDITY_USD)} / NO ${fmtUsd(m.poolNo - SEED_LIQUIDITY_USD)} (excl. $100/side seed)</div>
      <div class="odds"><div class="pill yes">YES ${(odds.yes * 100).toFixed(0)}% · $${odds.yes.toFixed(2)}/share</div><div class="pill no">NO ${(odds.no * 100).toFixed(0)}% · $${odds.no.toFixed(2)}/share</div></div>
      <div class="row"><input type="number" min="1" step="10" value="50" id="stake-${m.id}" aria-label="Stake in paper USD"><button class="primary small" style="width:auto;margin:0" data-bet="YES:${m.id}">Bet YES</button><button class="primary small" style="width:auto;margin:0;background:var(--red)" data-bet="NO:${m.id}">Bet NO</button></div>
      <div class="row" style="margin-top:8px"><button class="ghost small" data-resolve="${m.id}">Resolve now (demo — uses current live price)</button></div>
    </div>`;
  }).join('') : '<p class="empty">No open markets yet — markets are seeded automatically once the live price arrives, or create one.</p>';
  $('resolvedMarkets').innerHTML = done.length ? done.map((m) => `<div class="market"><h3>${esc(m.question)}</h3><div style="font-size:13px"><b>${m.outcome}</b> won — resolved @ ${fmtPrice(m.resolvedPrice)} vs strike ${fmtPrice(m.strikePrice)} (${m.resolveMode === 'demo-now' ? 'demo resolve' : 'at expiry'})</div></div>`).join('') : '<p class="empty">None yet.</p>';
  document.querySelectorAll('[data-bet]').forEach((b) => b.addEventListener('click', () => {
    const [side, id] = b.dataset.bet.split(':');
    const m = state.markets.find((x) => x.id === id);
    const stake = Number(document.getElementById(`stake-${id}`)?.value) || 0;
    if (!m) return;
    if (stake > state.balance) { setMktErr(`Stake ${fmtUsd(stake)} exceeds paper balance ${fmtUsd(state.balance)}.`); return; }
    try {
      const { market: next, shares, price } = buyShares(m, side, stake);
      state.balance = Math.round((state.balance - stake) * 100) / 100;
      state.markets = state.markets.map((x) => (x.id === id ? next : x));
      log(`Bet ${fmtUsd(stake)} on ${side} — "${m.question}" @ $${price.toFixed(2)}/share = ${shares.toFixed(1)} shares.`);
      setMktErr('');
      saveState(); renderAll();
    } catch (e) { setMktErr(e.message); }
  }));
  document.querySelectorAll('[data-resolve]').forEach((b) => b.addEventListener('click', () => {
    const m = state.markets.find((x) => x.id === b.dataset.resolve);
    const live = m && prices[m.symbol]?.price;
    if (!m || !live) { setMktErr('No live price yet — try again in a few seconds.'); return; }
    resolveOne(m, live, 'demo-now');
    saveState(); renderAll();
  }));
}

function renderLog() {
  $('log').innerHTML = state.log.length ? state.log.map((e) => `<li><time>${new Date(e.at).toLocaleTimeString('en-GB')}</time>${esc(e.msg)}</li>`).join('') : '<li>No activity yet.</li>';
}

// ---------- seed prediction markets once prices arrive ----------
let seeded = state.markets.length > 0;
function maybeSeedMarkets() {
  if (seeded || !prices.SOL) return;
  seeded = true;
  const now = Date.now();
  for (const sym of ['SOL', 'BONK', 'JUP']) {
    try {
      const p = prices[sym]?.price;
      if (!p) continue;
      const q = seedQuestion(sym, p);
      state.markets.push(createMarket({ question: q.question, strikePrice: q.strikePrice, symbol: sym, expiryMs: now + 24 * 3600_000 }));
    } catch (e) { log(`Could not seed ${sym} market: ${e.message}`); }
  }
  log('Seeded 3 prediction markets from live prices (SOL / BONK / JUP, strike +2%, 24h).');
  saveState();
}

// ---------- wire up ----------
function init() {
  const opts = ASSETS.map((a) => `<option value="${a.symbol}">${a.symbol} — ${a.name}</option>`).join('');
  $('perpSymbol').innerHTML = opts; $('mktSymbol').innerHTML = opts;
  $('perpSymbol').value = 'SOL'; $('mktSymbol').value = 'SOL';
  $('levSeg').innerHTML = ALLOWED_LEVERAGE.map((l) => `<button type="button" data-lev="${l}" class="${l === selLev ? 'on' : ''}">${l}x</button>`).join('');
  $('perpSymbol').addEventListener('change', (e) => { selSymbol = e.target.value; renderAll(); });
  $('mktSymbol').addEventListener('change', () => {
    const p = prices[$('mktSymbol').value]?.price;
    if (p) $('mktStrike').value = Number((p * 1.02).toPrecision(4)); // 4 sig figs: sub-cent prices must not round to 0
  });
  $('sideLong').addEventListener('click', () => { selSide = 'long'; $('sideLong').className = 'on-long'; $('sideShort').className = ''; renderPerpPreview(); });
  $('sideShort').addEventListener('click', () => { selSide = 'short'; $('sideShort').className = 'on-short'; $('sideLong').className = ''; renderPerpPreview(); });
  document.querySelectorAll('[data-lev]').forEach((b) => b.addEventListener('click', () => {
    selLev = Number(b.dataset.lev);
    document.querySelectorAll('[data-lev]').forEach((x) => x.classList.toggle('on', x === b));
    renderPerpPreview();
  }));
  ['perpMargin', 'perpTp', 'perpSl'].forEach((id) => $(id).addEventListener('input', renderPerpPreview));
  $('openPerpBtn').addEventListener('click', () => {
    const mark = prices[selSymbol]?.price;
    const tp = $('perpTp').value ? Number($('perpTp').value) : null;
    const sl = $('perpSl').value ? Number($('perpSl').value) : null;
    try {
      const { position, feeUsd, balanceAfter } = openPosition({ balance: state.balance, symbol: selSymbol, side: selSide, leverage: selLev, marginUsd: Number($('perpMargin').value), entryPrice: mark, takeProfitPct: tp, stopLossPct: sl });
      state.positions.push(position);
      state.balance = balanceAfter;
      log(`Opened ${selSide.toUpperCase()} ${selSymbol} ${selLev}x — margin ${fmtUsd(position.marginUsd)}, notional ${fmtUsd(position.notionalUsd)}, entry ${fmtPrice(position.entryPrice)}, liq ${fmtPrice(position.liquidationPrice)}, fee ${fmtUsd(feeUsd)}${tp ? `, TP +${tp}%` : ''}${sl ? `, SL -${sl}%` : ''}.`);
      saveState(); renderAll();
    } catch (e) { /* preview already shows the error inline, next to the button */ }
    const sym = $('mktSymbol').value;
    const strike = Number($('mktStrike').value);
    const hours = Number($('mktHours').value);
    try {
      const m = createMarket({ question: `Will ${sym} close above $${formatStrike(strike)} in ${hours}h?`, strikePrice: strike, symbol: sym, expiryMs: Date.now() + hours * 3600_000 });
      state.markets.push(m);
      log(`Created market: "${m.question}" — strike ${fmtPrice(strike)}, expires in ${hours}h.`);
      setMktErr('');
      saveState(); renderAll();
    } catch (e) { setMktErr(e.message); }
  });
  $('runBtBtn').addEventListener('click', async () => {
    $('btResult').innerHTML = '<p class="empty">Fetching 30 days of live SOL candles…</p>';
    const candles = await fetchChart('solana', 30);
    if (candles.length < 15) { $('btResult').innerHTML = '<p class="empty">Could not fetch candles — price feed unreachable. Try again.</p>'; return; }
    const rows = ['momentum', 'mean_reversion', 'buy_dip'].map((strat) => {
      const r = runBacktest(candles, { strategy: strat, initialCapital: 1000 });
      return { strat, ...r.stats, trades: r.trades.length };
    });
    $('btResult').innerHTML = `<table><tr><th>Strategy</th><th>Return</th><th>Buy &amp; hold</th><th>Trades</th><th>Win</th><th>Max DD</th></tr>${rows.map((r) => `<tr><td>${esc(STRATEGIES[r.strat].name.split(' — ')[0])}</td><td class="${r.totalReturnPct >= 0 ? 'up' : 'down'}">${r.totalReturnPct.toFixed(1)}%</td><td>${r.buyHoldReturnPct.toFixed(1)}%</td><td>${r.trades}</td><td>${r.winRatePct.toFixed(0)}%</td><td>${r.maxDrawdownPct.toFixed(1)}%</td></tr>`).join('')}</table>
    <p class="hint" style="margin-top:10px">${candles.length} daily SOL candles, $1,000 starting capital, fees + slippage charged per side. This is the reused LongTail engine — a backtest is not a promise.</p>`;
    const best = rows.reduce((a, b) => (b.totalReturnPct > a.totalReturnPct ? b : a));
    log(`Backtest ran on ${candles.length} live SOL candles: best ${STRATEGIES[best.strat].name.split(' — ')[0]} ${best.totalReturnPct.toFixed(1)}% (${best.trades} trades) vs buy-hold ${best.buyHoldReturnPct.toFixed(1)}%.`);
  });
  $('resetBtn').addEventListener('click', () => {
    if (!confirm('Reset the paper account? Balance returns to $10,000 and all positions, markets and log entries are wiped.')) return;
    state = defaultState(); seeded = false; saveState(); renderAll();
    log('Paper account reset to $10,000.');
  });
  renderAll();
  fetchPrices().then(maybeSeedMarkets);
  setInterval(async () => { await fetchPrices(); maybeSeedMarkets(); }, 15_000);
}

init();
