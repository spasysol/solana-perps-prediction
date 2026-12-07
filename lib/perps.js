// PerpPulse — paper perps engine (pure, no DOM, no network).
// Built 7-8 Dec 2026 for the Solana "Perps & Prediction Markets" hackathon.
// Concepts adapted from the LongTail Backtester (own prior open-source work,
// built 6 Dec 2026 for Long Tail): fee + slippage per fill, decision log,
// no-look-ahead fills. The perps math here (margin / leverage / liquidation
// / funding) is NEW code written for this hackathon.
// All money is PAPER USD. No real funds, no wallet, no onchain transaction.

export const PAPER_START_BALANCE = 10000;
export const FEE_PCT = 0.05; // taker fee, % of notional, per side
export const MAINT_MARGIN_PCT = 0.5; // maintenance margin, % of notional
export const ALLOWED_LEVERAGE = [1, 2, 5, 10];

export const round2 = (n) => Math.round(n * 100) / 100;
export const fmtUsd = (n) => (n < 0 ? '-$' : '$') + Math.abs(n).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** Liquidation price for a position. Longs liquidate below entry, shorts above. */
export function liqPrice(entryPrice, side, leverage) {
  if (entryPrice <= 0) throw new Error('entry price must be > 0');
  if (!ALLOWED_LEVERAGE.includes(leverage)) throw new Error(`leverage must be one of ${ALLOWED_LEVERAGE.join('/')}`);
  const buffer = 1 / leverage - MAINT_MARGIN_PCT / 100; // fraction of entry price
  if (buffer <= 0) throw new Error('leverage too high for maintenance margin');
  return side === 'long' ? entryPrice * (1 - buffer) : entryPrice * (1 + buffer);
}

export function notional(marginUsd, leverage) { return marginUsd * leverage; }
export function qtyFor(marginUsd, leverage, entryPrice) { return notional(marginUsd, leverage) / entryPrice; }

/** Unrealised PnL of an open position at a mark price (before exit fee). */
export function unrealizedPnl(pos, markPrice) {
  const diff = markPrice - pos.entryPrice;
  return pos.side === 'long' ? pos.qty * diff : -pos.qty * diff;
}

/** Equity locked in the position: margin + unrealised PnL. */
export function positionEquity(pos, markPrice) { return pos.marginUsd + unrealizedPnl(pos, markPrice); }

/** Maintenance margin in USD for the position's notional. */
export function maintenanceMargin(pos) { return (notional(pos.marginUsd, pos.leverage) * MAINT_MARGIN_PCT) / 100; }

/** True when the position must be liquidated at this mark price. */
export function isLiquidated(pos, markPrice) {
  return positionEquity(pos, markPrice) <= maintenanceMargin(pos);
}

/** Distance from mark price to liquidation, in %. Positive = still safe. */
export function liqDistancePct(pos, markPrice) {
  const liq = liqPrice(pos.entryPrice, pos.side, pos.leverage);
  return pos.side === 'long'
    ? ((markPrice - liq) / pos.entryPrice) * 100
    : ((liq - markPrice) / pos.entryPrice) * 100;
}

let seq = 0;
export function nextId(prefix) { seq += 1; return `${prefix}-${Date.now().toString(36)}-${seq}`; }

/**
 * Open a paper perp position. Returns { position, feeUsd, balanceAfter }.
 * Throws on invalid input — the UI surfaces the message, never a crash.
 */
export function openPosition({ balance, symbol, side, leverage, marginUsd, entryPrice, takeProfitPct = null, stopLossPct = null }) {
  if (!['long', 'short'].includes(side)) throw new Error('side must be long or short');
  if (!ALLOWED_LEVERAGE.includes(leverage)) throw new Error(`leverage must be one of ${ALLOWED_LEVERAGE.join('/')}`);
  if (!(marginUsd > 0)) throw new Error('margin must be greater than 0');
  if (marginUsd > balance) throw new Error(`margin $${marginUsd} exceeds paper balance ${fmtUsd(balance)}`);
  if (!(entryPrice > 0)) throw new Error('no live price yet — wait for the price feed');
  if (takeProfitPct !== null && !(takeProfitPct > 0)) throw new Error('take-profit must be > 0%');
  if (stopLossPct !== null && !(stopLossPct > 0 && stopLossPct < 100)) throw new Error('stop-loss must be between 0% and 100%');
  const feeUsd = (notional(marginUsd, leverage) * FEE_PCT) / 100;
  if (marginUsd + feeUsd > balance) throw new Error(`margin + entry fee ${fmtUsd(feeUsd)} exceeds paper balance`);
  const position = {
    id: nextId('perp'),
    symbol, side, leverage,
    marginUsd: round2(marginUsd),
    entryPrice,
    qty: qtyFor(marginUsd, leverage, entryPrice),
    notionalUsd: round2(notional(marginUsd, leverage)),
    liquidationPrice: liqPrice(entryPrice, side, leverage),
    entryFeeUsd: round2(feeUsd),
    fundingPaidUsd: 0,
    takeProfitPct, stopLossPct,
    openedAt: Date.now(),
    lastFundingAt: Date.now(),
  };
  return { position, feeUsd: round2(feeUsd), balanceAfter: round2(balance - marginUsd - feeUsd) };
}

/**
 * Close a position at a mark price. Returns { pnlUsd, exitFeeUsd, proceedsUsd }.
 * proceedsUsd is what returns to the paper balance (margin + PnL - exit fee).
 */
export function closePosition(pos, markPrice, reason = 'manual close') {
  const pnl = unrealizedPnl(pos, markPrice);
  const exitFeeUsd = (pos.notionalUsd * FEE_PCT) / 100;
  const proceeds = pos.marginUsd + pnl - exitFeeUsd;
  return {
    pnlUsd: round2(pnl), exitFeeUsd: round2(exitFeeUsd),
    proceedsUsd: round2(Math.max(0, proceeds)), reason,
    closedAt: Date.now(),
  };
}

/** TP / SL trigger check. Returns 'take-profit' | 'stop-loss' | null. */
export function tpSlTrigger(pos, markPrice) {
  const movePct = ((markPrice - pos.entryPrice) / pos.entryPrice) * 100;
  const signed = pos.side === 'long' ? movePct : -movePct;
  if (pos.takeProfitPct !== null && signed >= pos.takeProfitPct) return 'take-profit';
  if (pos.stopLossPct !== null && signed <= -pos.stopLossPct) return 'stop-loss';
  return null;
}

/**
 * Simulated funding rate, per hour (decimal). Positive = longs pay shorts.
 * Driven by open-interest skew: the crowded side pays. Capped at 0.01%/h
 * (0.24%/day) so it stays in the range real perp venues charge.
 * This is a PAPER simulation — no real funding is paid to anyone.
 */
export function fundingRatePerHour(longNotional, shortNotional) {
  const total = longNotional + shortNotional;
  if (total <= 0) return 0;
  const skew = (longNotional - shortNotional) / total; // -1..1
  return Math.max(-0.0001, Math.min(0.0001, skew * 0.0001));
}

/** Funding owed over elapsedMs at a rate (decimal/hour), on notional. */
export function fundingDue(notionalUsd, ratePerHour, elapsedMs) {
  return (notionalUsd * ratePerHour * elapsedMs) / 3_600_000;
}
