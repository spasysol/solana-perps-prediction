# PerpPulse — submission packet for hackathons.solana.com
# Submit at: https://hackathons.solana.com/hackathons/perps-and-prediction-markets
# Deadline: 8 Dec 2026 16:00 ET = 9 Dec 2026 04:00 WIB. Register, then Submit Project.
# At least one link is required: GitHub, live demo, or video.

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
- NOT in scope: the PREDICT pm-AMM sponsor bounty (needs onchain pm-AMM
  integration + real traction — not attempted; this entry targets the
  $50,000 main track only).

## Links
- GitHub repo (LIVE, verified 7 Dec 23:59 WIB):
  https://github.com/spasysol/solana-perps-prediction
- Live demo (NOT LIVE YET — will be live after parent enables Pages on
  branch main, folder /docs):
  https://spasysol.github.io/solana-perps-prediction/
- Demo video (NOT ON YOUTUBE YET — local file video/perppulse-demo.mp4,
  123 s, 1280x800, narrated; parent uploads as Unlisted and pastes the URL
  here): <paste YouTube Unlisted URL after upload>
- Full final packet (same content, with verified numbers): SUBMISSION-FINAL.md

## Team
Individual entry — Spasysol (@spasysol). One submission per team; this is the
only submission from this entrant for this hackathon.

## Eligibility notes
- Free entry, no fee, no KYC mentioned on the hackathon page; winners are
  contacted through the site about payout.
- Judging question: "could this be a real product that people will actually
  use?" — the wedge is paper trading as onboarding: learn perps + prediction
  markets with zero ruin risk, then graduate to real venues.
