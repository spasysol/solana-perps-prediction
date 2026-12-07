# PerpPulse — TEST_LOG (real results, 7–8 Dec 2026)

All tests were run against the live price feed on 7 Dec 2026 ~23:40–23:50 WIB.
Live prices at test time: SOL $60.19–$60.21, BONK $0.00000193, JUP $0.2035,
WIF $0.1237 (CoinGecko public API, cross-checked: SOL $60.27 on Finnhub/Binance,
JUP $0.2037 on Finnhub — both match).

## 1. Unit tests — `npm test` — 13/13 PASS

```
node --test test/engine.test.mjs — 13 pass, 0 fail
```

Covered: liquidation price at 1x/5x/10x long & short; open (margin + fee
accounting, qty, rejection of over-balance / bad leverage / zero margin /
no price); PnL long & short; close (PnL − exit fee); liquidation boundary
(10x long safe at −5%, liquidated at −10%, only $22.50 of $500 margin returned);
funding rate cap + hourly accrual ($0.40 on $5k notional at max rate);
prediction pool pricing (50/50 seed, YES price rises after a YES bet, equal
bets return to 50/50); resolution payouts ($1/winning share, $0/losing);
backtest engine smoke on synthetic candles.

## 2. End-to-end flow test — `/tmp/perppulse-e2e.mjs` — 14/14 PASS

Simulates exactly what the UI does, against the live SOL price:
open 5x long $500 → +10% → TP fires → close +$250 PnL, balance $10,247.50;
10x long liquidated at −10%; funding accrual; prediction market full cycle
(bet YES $100 + NO $100 → resolve above strike → $200 payout);
`/api/chart` returns 31 live SOL candles; backtest on live candles:
momentum 0 trades / 0.0%, mean reversion 4 trades / −16.0%,
buy-the-dip 7 trades / −32.5% (buy & hold −32.5% — SOL fell from ~$89 to ~$60
in 30 days; the strategies honestly lose in a crash and the UI shows that).

## 3. Browser smoke test — Playwright, headless Chromium — 10/10 PASS

`/tmp/pptr-test/smoke.mjs` drives the real UI at http://localhost:3000:
tickers show live prices (SOL $60.18, source "CoinGecko live"); 3 seeded
prediction markets render; opening a LONG SOL 5x $500 perp moves the balance
$10,000.00 → $9,498.75 and the position row appears; betting $50 YES deducts
the stake; demo-resolve moves the market to Resolved; backtest renders all 3
strategies; the decision log records open + bet + resolve + backtest; closing
the position removes it. **Zero console errors, zero page errors.**
Screenshots: `screenshots/01-tickers.png`, `02-perp-open.png`,
`03-prediction-bet.png`, `04-full.png` (visually inspected).

## 4. Server checks — all 200

- `GET /api/status` → `{"app":"PerpPulse","paperOnly":true,...}`
- `GET /api/prices` → `source: "coingecko-live"` with all 4 assets
- `GET /api/chart?coin=solana&days=30` → `source: "coingecko-market-chart-live"`, 31 candles
- `GET /`, `/app.js`, `/lib/perps.js` → 200

## 5. Bugs found during verification (all fixed, with regression tests)

1. **Prediction YES price was inverted** (`price(YES) = poolNO/total`) and a
   one-sided pool priced YES at $0 → shares = Infinity. Fixed to
   `poolYES/total` with $100/side virtual seed liquidity.
2. **Wrong CoinGecko id for JUP** — `jupiter` is a different token ("Jupiter
   Project", $0.00013). Real JUP is `jupiter-exchange-solana` ($0.2035,
   matches Finnhub). Fixed in server + UI.
3. **BONK strike rounded to $0** — `Math.round(price*1.02*100)/100` on
   $0.00000193 gives $0, and `createMarket` rejected it (page error, markets
   never seeded). Fixed with 4-significant-figure strikes + per-market
   try/catch in the seeder + regression test.
4. **BONK question read "above $0"** — `toLocaleString()` defaults to 3
   fraction digits. Fixed with `formatStrike()` (significant figures below $1).

## 6. Not verified (honest gaps)

- No real-browser click-through by a human — only the Playwright smoke test
  above. A human should click through once on the demo link before submitting.
- No demo video recorded in this session (no narration/screen-recording setup
  here) — see DEMO_SCRIPT.md; record from the live demo.
- Funding accrues from the user's own open interest only (single-user paper
  sim) — labelled as simulated in the UI and README.
- GitHub push + hackathon form submit NOT done by this build (parent does it
  via browser after verification, per instructions).

## 6. Re-verification after baseline-ui polish — 8 Dec 2026 ~00:15 WIB
- `npm test` re-run: 13/13 PASS (engines untouched by the polish).
- Static Pages mirror re-verified: 7/9 PASS (same 2 VM-egress misses, see STATIC_DEMO.md).
- Demo video re-recorded against the polished UI: 123.24 s, 1280x800, narrated,
  numbers re-quoted from the new recording (SOL $60.14, liq $48.41, strike $61.34,
  mean reversion −15.8%, buy-the-dip −32.3%). Frames visually inspected.
