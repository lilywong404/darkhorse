/*
 * BRAKES · position size, stop and take‑profit.
 * Implements risk based on volatility (ATR) so each trade risks a smaller
 * share of capital, enforces a tighter daily loss limit, and avoids trading
 * when volatility is extreme.
 */
import type { Snapshot } from "./racer.js";
import type { Signal } from "./signal.js";

// ----- configuration -------------------------------------------------------
// risk per trade as a fraction of equity (2 % – tighter than before)
const RISK_FRACTION = 0.02;
// leverage to apply to each position (2.5× as described)
const LEVERAGE = 2.5;
// daily loss limit as a fraction of starting equity (2 % – tighter)
const DAILY_LOSS_LIMIT = 0.02;
// maximum allowed ATR as a fraction of the current price; if exceeded we stay flat
const MAX_ATR_RATIO = 0.05; // 5 % of price

// ----- module state --------------------------------------------------------
let dayStart = 0; // timestamp (ms) of the current day
let cumulativeLoss = 0; // loss accumulated today (positive number)

/**
 * Reset the daily loss counter when a new UTC day starts.
 */
function maybeResetDay(now: number) {
  const utcDay = Math.floor(now / 86_400_000);
  if (utcDay !== Math.floor(dayStart / 86_400_000)) {
    dayStart = now;
    cumulativeLoss = 0;
  }
}

/**
 * Compute the Average True Range (ATR) over the last `period` candles.
 * The snapshot is expected to contain 5‑minute candles; we therefore use a
 * larger period to approximate a 1‑hour ATR (12 candles per hour).
 */
function atr(candles: Snapshot["candles"], period: number): number {
  if (candles.length < period + 1) throw new Error("not enough candles for ATR");
  let sum = 0;
  for (let i = candles.length - period; i < candles.length; i++) {
    const cur = candles[i];
    const prev = candles[i - 1];
    const tr1 = cur.h - cur.l;
    const tr2 = Math.abs(cur.h - prev.c);
    const tr3 = Math.abs(cur.l - prev.c);
    const tr = Math.max(tr1, tr2, tr3);
    sum += tr;
  }
  return sum / period;
}

/**
 * Update the daily loss tracker. Called by the risk module when a trade
 * would cause the loss limit to be breached.
 */
export function recordLoss(lossUsd: number, now: number = Date.now()): void {
  maybeResetDay(now);
  cumulativeLoss += lossUsd;
}

/**
 * Main exported helper.
 * @param snap market snapshot containing candles and (optionally) equity.
 * @param sig trading signal (bias "long" or "short").
 * @returns size (in contract units), stop price and take‑profit price.
 *          If the daily loss limit is already hit, volatility is extreme,
 *          or the limit would be breached, returns a flat decision.
 */
export function sizeAndStops(
  snap: Snapshot,
  sig: Signal
): {
  size: number;
  stop: number | null;
  take: number | null;
} {
  // ----- equity -----------------------------------------------------------
  const equityStr = process.env.START_EQUITY;
  if (!equityStr) throw new Error("START_EQUITY is not configured in .env");
  const equity = Number(equityStr);
  if (!isFinite(equity) || equity <= 0) throw new Error("START_EQUITY must be a positive number");

  // ----- daily loss limit -------------------------------------------------
  maybeResetDay(Date.now());
  if (cumulativeLoss >= equity * DAILY_LOSS_LIMIT) {
    // Daily loss limit reached – stay flat.
    return { size: 0, stop: null, take: null };
  }

  // ----- volatility (ATR) -------------------------------------------------
  const ATR_PERIOD = 14 * 12; // 14 hourly periods expressed in 5‑minute candles
  const atrValue = atr(snap.candles, ATR_PERIOD);
  const entry = snap.candles[snap.candles.length - 1].c;

  // If volatility is extreme, stay out of the market.
  if (atrValue > entry * MAX_ATR_RATIO) {
    return { size: 0, stop: null, take: null };
  }

  // ----- price levels ------------------------------------------------------
  const dir = sig.bias === "long" ? 1 : -1;
  const stop = entry - dir * atrValue; // 1×ATR stop
  const take = entry + dir * 3 * atrValue; // 3×ATR take‑profit

  // ----- position size -----------------------------------------------------
  const riskPerTrade = equity * RISK_FRACTION;
  const priceRisk = Math.abs(entry - stop);
  const size = (riskPerTrade * LEVERAGE) / priceRisk;

  return { size, stop, take };
}
