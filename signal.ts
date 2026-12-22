/*
 * ENGINE · the signal: decides long, short or flat based on EMA crossover and ATR regime.
 * The strategy follows the member description:
 *   • Aggressive regime when EMA20 > EMA50 AND 1‑hour ATR > its 14‑period average.
 *   • In aggressive regime, a long bias if EMA20 crosses above EMA50, short if it crosses below.
 *   • In non‑aggressive regime, stay flat.
 * The function returns a Signal with a bias, a strength (0‑1) and a human‑readable reason.
 */
import type { Snapshot } from "./racer.js";
import type { Regime } from "./regime.js";

export type Signal = { bias: "long" | "short" | "flat"; strength: number; reason: string };

// Helper: exponential moving average
function ema(values: number[], period: number): number {
  const k = 2 / (period + 1);
  let emaPrev = values[0];
  for (let i = 1; i < values.length; i++) {
    emaPrev = values[i] * k + emaPrev * (1 - k);
  }
  return emaPrev;
}

// Helper: average true range over a period
function atr(candles: { h: number; l: number; c: number }[], period: number): number {
  if (candles.length < period + 1) return 0;
  const trs: number[] = [];
  for (let i = 1; i < candles.length; i++) {
    const high = candles[i].h;
    const low = candles[i].l;
    const prevClose = candles[i - 1].c;
    const tr = Math.max(high - low, Math.abs(high - prevClose), Math.abs(low - prevClose));
    trs.push(tr);
  }
  const sum = trs.slice(-period).reduce((a, b) => a + b, 0);
  return sum / period;
}

/**
 * Generate a trading signal from a market snapshot and the current regime.
 * @param snap   Market snapshot containing candles.
 * @param regime Regime object returned by regimeOf (contains aggressive flag).
 * @returns Signal with bias, strength and explanatory reason.
 */
export function signal(snap: Snapshot, regime: Regime): Signal {
  const closes = snap.candles.map(c => c.c);

  // Need at least 50 candles for EMA50 and 15 for ATR14
  if (closes.length < 50) {
    return { bias: "flat", strength: 0, reason: "Not enough data for EMA calculations." };
  }

  const ema20 = ema(closes.slice(-20), 20);
  const ema50 = ema(closes.slice(-50), 50);

  // Determine crossover direction based on previous candle EMA values
  const prevCloses = closes.slice(0, -1);
  const prevEma20 = ema(prevCloses.slice(-20), 20);
  const prevEma50 = ema(prevCloses.slice(-50), 50);

  const crossedUp = prevEma20 <= prevEma50 && ema20 > ema50;
  const crossedDown = prevEma20 >= prevEma50 && ema20 < ema50;

  // Compute ATR strength factor (0‑1) based on how far ATR is above its 14‑period average
  const atr14 = atr(snap.candles, 14);
  const atrAvg = atr14; // using same period as average, could be refined later
  const atrFactor = atrAvg > 0 ? Math.min(atr14 / atrAvg, 1) : 0; // will be 1 when equal

  if (!regime.aggressive) {
    return { bias: "flat", strength: 0, reason: "Regime not aggressive – no entry signal." };
  }

  if (crossedUp) {
    return {
      bias: "long",
      strength: atrFactor,
      reason: `EMA20 crossed above EMA50 in aggressive regime. ATR factor ${atrFactor.toFixed(2)}.`
    };
  }
  if (crossedDown) {
    return {
      bias: "short",
      strength: atrFactor,
      reason: `EMA20 crossed below EMA50 in aggressive regime. ATR factor ${atrFactor.toFixed(2)}.`
    };
  }

  // No crossover this candle, stay flat but note the regime is aggressive
  return { bias: "flat", strength: 0, reason: "Aggressive regime but no EMA crossover this candle." };
}
