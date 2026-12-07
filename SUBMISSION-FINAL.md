# PerpPulse — FINAL submission packet for hackathons.solana.com
# Submit at: https://hackathons.solana.com/hackathons/perps-and-prediction-markets
# Deadline: 8 Dec 2026 16:00 ET = 9 Dec 2026 04:00 WIB. Register, then Submit Project.
# At least one link is required: GitHub, live demo, or video.
# Status 8 Dec 2026 ~00:15 WIB: repo LIVE, docs/ + video READY locally.
# Parent still has to do via browser: upload docs/ + changed files, enable
# Pages, upload video to YouTube Unlisted, then fill the form below.

## Project name
PerpPulse

## One-liner
Paper perps & prediction markets on Solana — real live prices, fake money, real risk engine.

## Description (paste into the form)
PerpPulse is a paper-trading terminal for Solana perps and prediction markets
in one account. Paper perps: long/short SOL, BONK, JUP and WIF at 1x–10x on
live CoinGecko prices, with a real risk engine — margin, liquidation price,
simulated funding (crowded side pays), TP/SL, and a decision log for every
action. Prediction markets: parimutuel YES/NO markets seeded from the live
price (strike +2%, 24h), resolved against the live price at expiry, with the
pricing maths shown in the open. A backtest panel runs three strategies on
30 days of live SOL candles before you trade. Paper only: no wallet, no real
money, nothing onchain. Built for traders who want to learn perps and
prediction markets without blowing up real money — and for Solana, because
the whole loop (live prices, instant paper fills, fast resolution) only feels
instant on a fast, cheap chain.

## What was built during the hackathon (1–8 Dec 2026) — say this in the form
- NEW, built 7–8 Dec 2026: the perps engine (margin/leverage/liquidation/
  funding/TP/SL), the prediction-market engine (parimutuel pool, live-price
  resolution), the Node server, and the full UI.
- REUSED, disclosed open-source component: the backtest engine is the
  LongTail Backtester engine (built 6 Dec 2026 by the same author for the
  CoinGecko Long Tail hackathon, Trading track), reused unchanged.
- UI POLISH, 8 Dec 2026: baseline-ui pass (tabular numbers on all prices/
  PnL, balanced headings, single orange accent, no gradients/purple/glow,
  inline errors next to the action, clear empty-state next actions).
  Engines and data logic untouched; tests re-run 13/13 after the polish.
- NOT in scope: the PREDICT pm-AMM sponsor bounty (needs onchain pm-AMM
  integration + real traction — not attempted; this entry targets the
  $50,000 main track only).

## Links
- GitHub repo (LIVE, verified): https://github.com/spasysol/solana-perps-prediction
- Live demo (NOT LIVE YET — will be live after parent enables Pages on
  branch main, folder /docs):
  https://spasysol.github.io/solana-perps-prediction/
- Demo video (NOT ON YOUTUBE YET — local file video/perppulse-demo.mp4,
  123 s, 1280x800, narrated; parent uploads as Unlisted and pastes the URL
  here): <paste YouTube Unlisted URL after upload>

## Team
Individual entry — Spasysol (@spasysol). One submission per team; this is the
only submission from this entrant for this hackathon.

## Eligibility notes
- Free entry, no fee, no KYC mentioned on the hackathon page; winners are
  contacted through the site about payout.
- Judging question: "could this be a real product that people will actually
  use?" — the wedge is paper trading as onboarding: learn perps + prediction
  markets with zero ruin risk, then graduate to real venues.

## Verified results (do not change these claims)
- Unit tests 13/13 (npm test, re-run after UI polish 8 Dec).
- E2E flow checks 14/14 against live prices.
- Browser smoke 10/10 in headless Chromium, zero console/page errors
  (one benign favicon 404 in the recording run only).
- Static Pages mirror verified 7/9 (see STATIC_DEMO.md — the 2 misses are
  this VM's blocked direct CoinGecko access from headless Chromium, not the
  app; a normal visitor browser reaches CoinGecko directly).
- Demo video numbers (recorded 8 Dec ~00:11 WIB, live prices): SOL $60.14,
  long 5x $500 margin, notional $2,500, liquidation $48.41, fee $1.25;
  market "Will SOL close above $61.34 in 24h?", YES 50% → 60% after a $50
  bet, resolved NO @ $60.14; backtest on 31 live SOL candles — momentum
  0.0% (0 trades), mean reversion −15.8% (4 trades), buy-the-dip −32.3%
  (7 trades) vs buy-and-hold −32.4%.
