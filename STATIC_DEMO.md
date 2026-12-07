# PerpPulse — static demo (GitHub Pages) verification

## UI polish + re-verification — 8 Dec 2026 ~00:15 WIB
Baseline-ui polish applied to `public/` (then re-mirrored to `docs/`):
tabular numbers on every price/PnL figure, balanced headings, section
spacing 16→20px, single orange accent (badge changed red → orange),
`letter-spacing` removed, `:focus-visible` outlines, ≤200ms press feedback,
`prefers-reduced-motion` support, inline error line next to the prediction
actions (no more `alert()` for bets/resolves/creates), backtest empty state
now names its next action. No gradients, no purple, no glow. Engines and
data logic untouched.
- `npm test` re-run after polish: **13/13 PASS**.
- Static verification re-run after polish: **7/9 PASS** (same 2 VM-egress
  misses as before, unchanged).
- Demo video re-recorded against the polished UI (see `video/`).
- **Parent must re-upload these changed files** (in addition to `docs/`):
  `public/app.js`, `public/index.html`, `public/styles.css` — the GitHub
  repo currently holds the pre-polish versions.

## What `docs/` is
`docs/` is a byte-identical mirror of `public/` (verified with `diff -r`).
GitHub Pages can only serve from repo root or `/docs`, so Pages must be
pointed at `/docs` on branch `main`. The UI in `docs/` is the same code the
tests verify — `docs/lib/` is the same copy of `lib/` as `public/lib/`.

## How to enable Pages (parent, via browser)
1. Upload the `docs/` folder to the repo (same browser-upload flow as before).
2. Repo → Settings → Pages → Build and deployment → Source: **Deploy from a branch** → Branch: **main**, Folder: **/docs** → Save.
3. Wait ~1–2 min, then open https://spasysol.github.io/solana-perps-prediction/
   (takes a few minutes the first time; a 404 right after enabling is normal).

## Verification — static serve, 8 Dec 2026 ~00:10 WIB
Served `docs/` with `python3 -m http.server 8001` and drove it in headless
Chromium (Playwright). Result: **7/9 checks PASS**.

| Check | Result |
|---|---|
| Page renders, title PerpPulse | PASS |
| Price source label shown | PASS — "SAMPLE prices — live feed unreachable" (see note) |
| Tickers show prices | PASS — SOL $60.20, BONK $0.000002, JUP $0.2035, WIF $0.1237 |
| Balance $10,000.00 | PASS |
| Open perp SOL long 5x $500 | PASS — balance $9,498.75, liq $48.46, fee $1.25, position row live |
| Seeded markets render | PASS — "Will SOL close above $61.40 in 24h?" |
| Bet $50 YES updates odds | PASS — YES 50% → 60%, $0.60/share |
| Backtest renders 3 strategies | **FAIL in this VM only** (see note) |
| Zero console/page errors | **FAIL in this VM only** — 2× 404 for `/api/*` (by design on static hosting) + tunnel error to CoinGecko |

## Notes — read before judging the two FAILs
- **Live feed from this VM's headless Chromium is blocked by the VM's own
  egress proxy** (`ERR_TUNNEL_CONNECTION_FAILED` on direct CoinGecko calls;
  `curl` from the shell reaches CoinGecko fine, HTTP 200). A normal visitor
  browser on GitHub Pages reaches `api.coingecko.com` directly with no proxy,
  so the live-price path is expected to work there. This could NOT be fully
  proven from this VM.
- **SAMPLE fallback was genuinely broken and is now fixed** (the only code
  change in this task, `public/app.js` + mirrored to `docs/app.js`, engines
  untouched): the old fallback only set the label "SAMPLE prices" but left
  prices empty, so tickers showed dashes and nothing could be opened. It now
  populates clearly-labelled sample prices (SOL $60.20, BONK $0.00000193,
  JUP $0.2035, WIF $0.1237 — the live prices verified at build time,
  7 Dec 2026 ~23:45 WIB). If a judge's browser ever can't reach CoinGecko,
  the demo still works end-to-end except the backtest.
- **Backtest on static hosting** needs the CoinGecko `market_chart` endpoint
  from the visitor's browser. It works against the Node server (proven:
  14/14 E2E, 10/10 smoke) and is shown working in the demo video. It could
  not be re-proven from this VM's Chromium for the same egress reason above.
  No sample candles were fabricated — inventing price history would be
  dishonest data.
- **Parent must re-upload `public/app.js`** (changed by the SAMPLE fix) as
  well as the new `docs/` folder — the GitHub repo currently holds the old
  `app.js` without the sample fallback.
