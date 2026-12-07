# PerpPulse — Paper Perps & Prediction Markets on Solana

**Paper perpetuals and prediction markets on Solana. Real live prices, fake money, real risk engine.**

Built 7–8 Dec 2026 for the Solana **Perps & Prediction Markets** hackathon
([hackathons.solana.com](https://hackathons.solana.com/hackathons/perps-and-prediction-markets),
submissions close 8 Dec 2026 16:00 ET / 9 Dec 04:00 WIB, main-track prize pool $50,000).

![Tickers and perps](screenshots/01-tickers.png)
![Prediction markets](screenshots/03-prediction-bet.png)

## What it is

One paper account ($10,000 virtual, stored in your browser) across two products:

1. **Paper Perps** — long/short SOL, BONK, JUP, WIF with 1x/2x/5x/10x leverage on
   live CoinGecko prices. Margin, liquidation price, funding and TP/SL are computed
   by a tested engine and checked on every price tick (15 s).
2. **Prediction Markets** — bet paper USD on "Will SOL close above $X in 24h?"
   Markets are seeded from the live price (strike +2%, 24 h expiry) or created
   by the user. Prices come from a transparent parimutuel pool; markets resolve
   against the **live** price at expiry.
3. **Backtest first** — the strategy engine from the LongTail Backtester runs
   momentum / mean-reversion / buy-the-dip on 30 days of live SOL candles, so you
   see which strategy actually worked before you paper-trade it.

**Paper only:** no real funds, no wallet, no private keys, no onchain transactions.
Prices come from the CoinGecko public API — no API key needed, nothing secret
in this repo (see `.env.example`, which is intentionally almost empty).

## Run it

```bash
node server.mjs          # or: npm start   (Node >= 18, zero dependencies)
# open http://localhost:3000
npm test                 # 13 engine tests, zero dependencies
```

The server proxies CoinGecko so the browser needs no key. If the server is
unreachable (e.g. static hosting), the UI falls back to calling CoinGecko
directly, then to clearly-labelled SAMPLE prices.

## The maths (all verifiable in `lib/`)

**Perps** (`lib/perps.js`) — fee 0.05% of notional per side; maintenance margin
0.5% of notional; liquidation: long at `entry × (1 − 1/lev + 0.5%)`, short
mirrored. Example, verified by test: 10x long SOL @ $200 liquidates at $181.
Funding is simulated, max 0.01%/h, paid by the crowded side (long open interest
> short open interest → longs pay shorts).

**Prediction markets** (`lib/prediction.js`) — parimutuel pool, seeded with $100
of virtual liquidity per side so the first bet prices at 50/50:
`price(YES) = poolYES / (poolYES + poolNO)`, `shares = stake / price`, a winning
share pays **$1.00**, a losing share **$0.00**. The pool only sets the price;
payouts are paid by the paper house. Resolution: YES wins when the live price
at expiry is above the strike. "Resolve now" is a labelled demo shortcut that
resolves with the current live price.

**Backtest** (`lib/backtest.js`) — no look-ahead (signals fill at the next
candle open), fees + slippage charged per side.

## What is new vs. what is reused (hackathon rules)

- **NEW, built 7–8 Dec 2026 for this hackathon:** the perps engine, the
  prediction-market engine, the server, and the whole UI.
- **REUSED, disclosed:** the backtest engine (`lib/backtest.js`) is the LongTail
  Backtester engine (built 6 Dec 2026 by the same author for the CoinGecko Long
  Tail hackathon, Trading track; 7/7 tests passed there), reused unchanged as an
  open-source component. `public/lib/` is a generated copy of `lib/` (run
  `node scripts/sync-client.mjs` after any engine change) so the browser imports
  exactly the code the tests verify.
- **NOT attempted:** the $1,000 PREDICT pm-AMM sponsor bounty — it requires the
  pm-AMM as a core, onchain part of the product plus real user traction, which
  is not achievable in the remaining ~28 hours. This entry targets the $50,000
  main track only.

## Verified live prices at build time (7 Dec 2026 ~23:45 WIB)

SOL $60.20 (−3.9% / 24h), JUP $0.2035, BONK $0.00000193, WIF $0.1237 —
cross-checked against Finnhub/Binance. Note: CoinGecko id `jupiter` is a
different token ("Jupiter Project"); the real JUP is `jupiter-exchange-solana`.

## Test results

See [TEST_LOG.md](TEST_LOG.md): 13/13 unit tests, 14/14 end-to-end flow checks,
10/10 browser smoke checks in headless Chromium (open perp, bet, resolve,
backtest, close — zero console/page errors). Two real bugs were found and fixed
during verification: an inverted YES price and a $0 strike for sub-cent tokens.

## Submit

See [SUBMISSION.md](SUBMISSION.md) for the copy-paste packet (name, description,
links, what was built during the hackathon) and [DEMO_SCRIPT.md](DEMO_SCRIPT.md)
for the ≤3-minute demo video script.
