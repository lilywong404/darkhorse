/*
 * PIT STRATEGY · what kind of market is this?
 * Classifies the market as trending, ranging or volatile based on
 * the 20‑period EMA vs 50‑period EMA and the 1‑hour ATR relative
 * to its 14‑period average.
 */
import type { Snapshot } from "./racer.js";

export type Regime = "trending" | "ranging" | "volatile" | "unknown";

/**
 * Simple exponential moving average.
 * @param values array of numbers, newest last
 * @param period number of periods
 */
function ema(values: number[], period: number): number | null {
  if (values.length < period) return null;
  const k = 2 / (period + 1);
  let emaPrev = values.slice(0, period).reduce((a, b) => a + b, 0) / period;
  for (let i = period; i < values.length; i++) {
    emaPrev = values[i] * k + emaPrev * (1 - k);
  }
  return emaPrev;
}

/**
 * Average true range over a set of candles.
 * @param candles array of candles, newest last
 * @param period number of periods
 */
function atr(candles: { h: number; l: number; c: number }[], period: number): number | null {
  if (candles.length < period + 1) return null;
  const trs: number[] = [];
  for (let i = 1; i < candles.length; i++) {
    const c = candles[i].c;
    const h = candles[i].h;
    const l = candles[i].l;
    const prevC = candles[i - 1].c;
    const tr = Math.max(h - l, Math.abs(h - prevC), Math.abs(l - prevC));
    trs.push(tr);
  }
  const atrs: number[] = [];
  for (let i = period; i < trs.length; i++) {
    const sum = trs.slice(i - period, i).reduce((a, b) => a + b, 0);
    atrs.push(sum / period);
  }
  if (atrs.length === 0) return null;
  return atrs[atrs.length - 1];
}

export function regimeOf(snap: Snapshot): Regime {
  const closes = snap.candles.map(c => c.c);
  const ema20 = ema(closes, 20);
  const ema50 = ema(closes, 50);
  if (ema20 === null || ema50 === null) return "unknown";

  // 1‑hour ATR: 12 five‑minute candles
  const atr1h = atr(snap.candles, 12);
  const atr14avg = atr(snap.candles, 14);
  if (atr1h === null || atr14avg === null) return "unknown";

  const aggressive = ema20 > ema50 && atr1h > atr14avg;
  if (aggressive) return "trending";
  if (atr1h > atr14avg) return "volatile";
  return "ranging";
}
