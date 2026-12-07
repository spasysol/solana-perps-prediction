# PerpPulse — demo video script (≤ 3 minutes, record from the live demo)

Total ~2:30. No narration mumbling — one action per beat, say the number out loud.

## 0:00–0:15 — The problem (show the tickers)
"Perps and prediction markets are where Solana traders actually live — but
learning them with real money is how people get liquidated on day one.
PerpPulse is paper trading for both, on live prices."
[Show the 4 live tickers: SOL, BONK, JUP, WIF with 24h changes.]

## 0:15–1:00 — Paper perps (open + live PnL)
"Ten thousand dollars of paper money. I go long SOL, 5x, five hundred dollars
margin. The engine shows my liquidation price before I click — $48.46.
Fee, one dollar twenty-five."
[Click Open. Point at the position row: entry, mark, liquidation, live PnL.]
"TP and stop-loss are optional. Liquidation and funding are checked on every
price tick — this is the same engine the test suite verifies."

## 1:00–1:45 — Prediction markets (bet + resolve)
"Same balance, second product. Will SOL close above $61.40 in 24 hours?
The price comes from the pool — sixty percent YES after my bet, forty NO.
A winning share pays one dollar."
[Bet $50 YES. Then click "Resolve now (demo)" — explain on camera:]
"This is the demo shortcut — it resolves with the current live price.
At expiry it resolves the same way, automatically."

## 1:45–2:20 — Backtest first
"Before you trade it, backtest it. Thirty days of live SOL candles, three
strategies, fees and slippage included. Momentum made zero trades in this
crash, mean reversion lost sixteen percent — the app shows that honestly
instead of cherry-picking a winning backtest."

## 2:20–2:30 — Close
"PerpPulse. Real prices, fake money, real risk engine. Paper only — no wallet,
no real funds. Built for the Solana Perps & Prediction Markets hackathon."
[Show the decision log scrolling, then the README link.]

## Recording notes
- Record at 1280x800, the demo running on http://localhost:3000 (or the
  deployed demo URL). Reset the paper account first (button top-right) so the
  video starts at a clean $10,000.00.
- Do NOT show any API key — there is none; the app needs no key.
