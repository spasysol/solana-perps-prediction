// PerpPulse — prediction-market engine (pure, no DOM, no network).
// Built 7-8 Dec 2026 for the Solana "Perps & Prediction Markets" hackathon.
// Pricing is a transparent parimutuel pool, chosen because the maths can be
// verified by hand in the README:
//   price(YES) = poolYES / (poolYES + poolNO)   (0.50 when the pool is empty)
//   shares bought = stake / price
//   a winning share pays out $1.00, a losing share $0.00.
// The pool is SEEDED with $100 of virtual liquidity per side at creation,
// so the first bet prices at 0.50 instead of degenerating to 0 or 1.
// The pool only SETS THE PRICE (wisdom of the crowd). Payouts are paid
// $1/share by the paper house, not out of a pooled pot — this is paper
// money, so there is no insolvency question.
// All money is PAPER USD. Resolution uses the LIVE price feed, so any
// market can be resolved honestly at expiry — the "Resolve now (demo)"
// button in the UI resolves with the current live price and is labelled
// as a demo shortcut, not as the expiry resolution.

export const SEED_LIQUIDITY_USD = 100;

export function createMarket({ question, strikePrice, symbol, expiryMs, createdAt = Date.now() }) {
  if (!(strikePrice > 0)) throw new Error('strike price must be > 0');
  if (!(expiryMs > createdAt)) throw new Error('expiry must be in the future');
  return {
    id: `mkt-${Date.now().toString(36)}-${Math.floor(Math.random() * 1e6).toString(36)}`,
    question, strikePrice, symbol, createdAt, expiryMs,
    poolYes: SEED_LIQUIDITY_USD, poolNo: SEED_LIQUIDITY_USD, // virtual seed liquidity, see header
    bets: [], // { side, stakeUsd, shares, price, at }
    status: 'open', // open | resolved
    outcome: null, // 'YES' | 'NO' once resolved
    resolvedAt: null, resolvedPrice: null, resolveMode: null, // 'expiry' | 'demo-now'
  };
}

/** Implied probability of YES / NO from the pool. Seeded pool = 50/50. */
export function marketOdds(market) {
  const total = market.poolYes + market.poolNo;
  if (total <= 0) return { yes: 0.5, no: 0.5 };
  return { yes: market.poolYes / total, no: market.poolNo / total };
}

/** Price of one share of `side` in the current pool. */
export function sharePrice(market, side) {
  const odds = marketOdds(market);
  return side === 'YES' ? odds.yes : odds.no;
}

/**
 * Buy shares. Returns { market (mutated copy), shares, price }.
 * Throws on invalid input. Stake is PAPER USD from the shared paper balance.
 */
export function buyShares(market, side, stakeUsd) {
  if (market.status !== 'open') throw new Error('market is already resolved');
  if (Date.now() > market.expiryMs) throw new Error('market has expired — resolve it first');
  if (!['YES', 'NO'].includes(side)) throw new Error('side must be YES or NO');
  if (!(stakeUsd > 0)) throw new Error('stake must be greater than 0');
  const price = sharePrice(market, side);
  const shares = stakeUsd / price;
  const next = { ...market, bets: [...market.bets, { side, stakeUsd, shares, price, at: Date.now() }] };
  if (side === 'YES') next.poolYes += stakeUsd; else next.poolNo += stakeUsd;
  return { market: next, shares, price };
}

/**
 * Resolve a market against a final live price.
 * YES wins when finalPrice > strikePrice, otherwise NO wins.
 * Returns { market, outcome, payouts: [{ bet, payoutUsd }] }.
 * Payouts are computed per bet: winning shares pay $1 each.
 */
export function resolveMarket(market, finalPrice, mode = 'expiry') {
  if (market.status !== 'open') throw new Error('market is already resolved');
  if (!(finalPrice > 0)) throw new Error('need a live price to resolve');
  const outcome = finalPrice > market.strikePrice ? 'YES' : 'NO';
  const payouts = market.bets.map((bet) => ({
    bet,
    payoutUsd: bet.side === outcome ? bet.shares * 1 : 0,
  }));
  const resolved = {
    ...market, status: 'resolved', outcome,
    resolvedAt: Date.now(), resolvedPrice: finalPrice, resolveMode: mode,
  };
  return { market: resolved, outcome, payouts, totalPayoutUsd: payouts.reduce((s, p) => s + p.payoutUsd, 0) };
}

/** Seed question for a symbol at a live price: strike 2% above current price. */
export function seedQuestion(symbol, price) {
  // 4 significant figures — Math.round(x*100)/100 would round sub-cent
  // prices (BONK $0.00000193) to a $0 strike, which createMarket rejects.
  const strike = Number((price * 1.02).toPrecision(4));
  return {
    question: `Will ${symbol} close above $${formatStrike(strike)} in 24h?`,
    strikePrice: strike,
  };
}

/** Human-readable strike: toLocaleString() defaults to 3 fraction digits,
// which renders any sub-cent strike as "$0" — use significant figures instead. */
export function formatStrike(strike) {
  return strike < 1 ? strike.toPrecision(4) : strike.toLocaleString('en-US');
}
