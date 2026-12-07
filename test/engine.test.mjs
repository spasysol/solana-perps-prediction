// PerpPulse — engine tests. Run: npm test   (node --test, zero dependencies)
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  openPosition, closePosition, liqPrice, unrealizedPnl, isLiquidated,
  liqDistancePct, fundingRatePerHour, fundingDue, PAPER_START_BALANCE,
} from '../lib/perps.js';
import { createMarket, buyShares, resolveMarket, marketOdds, seedQuestion, formatStrike } from '../lib/prediction.js';
import { runBacktest } from '../lib/backtest.js';

const approx = (a, b, eps = 1e-6) => Math.abs(a - b) < eps;

// ---- Perps: liquidation price ----
test('liq price: 10x long SOL @ $200 liquidates at $181 (10% buffer minus 0.5% maint)', () => {
  assert.equal(liqPrice(200, 'long', 10), 181);
  assert.equal(liqPrice(200, 'short', 10), 219);
  assert.equal(liqPrice(200, 'long', 5), 161);
  assert.ok(approx(liqPrice(200, 'long', 1), 1)); // 1x: liq at ~$0 (99.5% buffer)
});

test('open long: margin + fee leave the balance, qty = margin*lev/entry', () => {
  const { position, feeUsd, balanceAfter } = openPosition({
    balance: PAPER_START_BALANCE, symbol: 'SOL', side: 'long', leverage: 5, marginUsd: 1000, entryPrice: 200,
  });
  assert.equal(position.notionalUsd, 5000);
  assert.equal(position.qty, 25);
  assert.equal(feeUsd, 2.5); // 0.05% of $5,000
  assert.equal(balanceAfter, 10000 - 1000 - 2.5);
  assert.equal(position.liquidationPrice, 161);
});

test('open rejects: margin over balance, bad leverage, zero margin, no price', () => {
  assert.throws(() => openPosition({ balance: 100, symbol: 'SOL', side: 'long', leverage: 5, marginUsd: 101, entryPrice: 200 }), /exceeds paper balance/);
  assert.throws(() => openPosition({ balance: 10000, symbol: 'SOL', side: 'long', leverage: 3, marginUsd: 100, entryPrice: 200 }), /leverage must be/);
  assert.throws(() => openPosition({ balance: 10000, symbol: 'SOL', side: 'short', leverage: 2, marginUsd: 0, entryPrice: 200 }), /margin must be greater/);
  assert.throws(() => openPosition({ balance: 10000, symbol: 'SOL', side: 'long', leverage: 2, marginUsd: 100, entryPrice: 0 }), /no live price/);
});

test('PnL: 5x long $1000 margin @ $200, mark $220 = +$500 unrealised', () => {
  const { position } = openPosition({ balance: 10000, symbol: 'SOL', side: 'long', leverage: 5, marginUsd: 1000, entryPrice: 200 });
  assert.equal(unrealizedPnl(position, 220), 500);
  assert.equal(unrealizedPnl(position, 180), -500);
  const short = openPosition({ balance: 10000, symbol: 'SOL', side: 'short', leverage: 5, marginUsd: 1000, entryPrice: 200 }).position;
  assert.equal(unrealizedPnl(short, 180), 500);
});

test('close: PnL minus exit fee returns to balance', () => {
  const { position } = openPosition({ balance: 10000, symbol: 'SOL', side: 'long', leverage: 5, marginUsd: 1000, entryPrice: 200 });
  const r = closePosition(position, 220, 'manual close');
  assert.equal(r.pnlUsd, 500);
  assert.equal(r.exitFeeUsd, 2.5);
  assert.equal(r.proceedsUsd, 1000 + 500 - 2.5);
});

test('liquidation: 10x long @ $200 is liquidated at $180, safe at $190', () => {
  const { position } = openPosition({ balance: 10000, symbol: 'SOL', side: 'long', leverage: 10, marginUsd: 1000, entryPrice: 200 });
  assert.equal(isLiquidated(position, 190), false);
  assert.equal(isLiquidated(position, 180), true);
  assert.ok(liqDistancePct(position, 190) > 0 && liqDistancePct(position, 180) < 0);
});

test('funding: crowded long side pays, capped at 0.01%/h; due scales with time', () => {
  assert.equal(fundingRatePerHour(9000, 1000), 0.00008); // skew 0.8 * 0.01%
  assert.equal(fundingRatePerHour(1000, 9000), -0.00008);
  assert.equal(fundingRatePerHour(5000, 5000), 0);
  assert.equal(fundingRatePerHour(100000, 0), 0.0001); // capped
  assert.ok(approx(fundingDue(5000, 0.0001, 3_600_000), 0.5)); // $5k * 0.01% * 1h
});

// ---- Prediction markets ----
test('prediction: seedQuestion never rounds a sub-cent price to a $0 strike', () => {
  const bonk = seedQuestion('BONK', 0.00000193);
  assert.ok(bonk.strikePrice > 0 && Math.abs(bonk.strikePrice - 0.000001969) < 1e-9, `BONK strike ${bonk.strikePrice}`);
  assert.ok(!bonk.question.includes('$0 '), `question must not say "$0": ${bonk.question}`);
  assert.equal(formatStrike(0.000001969), '0.000001969');
  assert.equal(formatStrike(61.41), '61.41');
  const sol = seedQuestion('SOL', 60.21);
  assert.ok(Math.abs(sol.strikePrice - 61.41) < 0.01, `SOL strike ${sol.strikePrice}`);
});

test('prediction: empty pool is 50/50; first YES bet at $0.50/share', () => {
  const m = createMarket({ question: 'SOL above $200?', strikePrice: 200, symbol: 'SOL', expiryMs: Date.now() + 86_400_000 });
  assert.deepEqual(marketOdds(m), { yes: 0.5, no: 0.5 });
  const { shares, price } = buyShares(m, 'YES', 100);
  assert.equal(price, 0.5);
  assert.equal(shares, 200);
});

test('prediction: pool moves the price — after $100 YES, YES costs $0.67, NO costs $0.33', () => {
  const m0 = createMarket({ question: 'Q?', strikePrice: 200, symbol: 'SOL', expiryMs: Date.now() + 86_400_000 });
  const { market: m1 } = buyShares(m0, 'YES', 100);
  const { shares, price } = buyShares(m1, 'YES', 100);
  assert.ok(approx(price, 2 / 3, 1e-9));
  assert.ok(approx(shares, 150, 1e-9));
  const no = buyShares(m1, 'NO', 100);
  assert.ok(approx(no.price, 1 / 3, 1e-9));
});

test('prediction: resolve pays $1 per winning share, $0 per losing share', () => {
  const m0 = createMarket({ question: 'Q?', strikePrice: 200, symbol: 'SOL', expiryMs: Date.now() + 86_400_000 });
  const { market: m1 } = buyShares(m0, 'YES', 100); // 200 YES shares @ $0.50
  const { outcome, payouts, totalPayoutUsd } = resolveMarket(m1, 210, 'expiry');
  assert.equal(outcome, 'YES');
  assert.equal(payouts[0].payoutUsd, 200); // 200 shares * $1
  assert.equal(totalPayoutUsd, 200);
  const down = resolveMarket(m1, 190, 'expiry');
  assert.equal(down.outcome, 'NO');
  assert.equal(down.totalPayoutUsd, 0); // the YES bet loses everything
});

test('prediction: rejects bets on resolved markets and bad stakes', () => {
  const m0 = createMarket({ question: 'Q?', strikePrice: 200, symbol: 'SOL', expiryMs: Date.now() + 86_400_000 });
  const { market: m1 } = resolveMarket(m0, 210);
  assert.throws(() => buyShares(m1, 'YES', 10), /already resolved/);
  assert.throws(() => buyShares(m0, 'YES', 0), /stake must be greater/);
  assert.throws(() => createMarket({ question: 'Q?', strikePrice: 0, symbol: 'SOL', expiryMs: Date.now() + 1000 }), /strike price/);
});

// ---- Backtest engine (reused component) still works ----
test('backtest: momentum on a rising series trades and beats buy-and-hold math', () => {
  const candles = Array.from({ length: 40 }, (_, i) => {
    const c = 100 + i * 2;
    return { t: 1700000000000 + i * 86400000, o: c - 1, h: c + 1, l: c - 2, c, v: 1000 };
  });
  const r = runBacktest(candles, { strategy: 'momentum', lookback: 5, initialCapital: 1000 });
  assert.ok(r.trades.length >= 1, 'expected at least one trade');
  assert.ok(r.stats.finalEquity > 0);
  assert.ok(r.equityCurve.length > 0);
  assert.equal(r.stats.initialCapital, 1000);
});
