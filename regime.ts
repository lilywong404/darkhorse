
import type { Candle, Snapshot } from "./racer.js";

export type Regime = {
  trend: "bullish" | "bearish" | "neutral";
  volatility: "high" | "normal" | "low" | "unknown";
  aggressive: boolean;
  ema20: number;
  ema50: number;
  atr: number;
  atrAverage: number;
};

const ATR_PERIOD = 14;
const EMA_FAST = 20;
const EMA_SLOW = 50;
const VOLATILITY_HIGH = 1.5;
const VOLATILITY_LOW = 0.7;

function validCandles(candles: Candle[]): boolean {
  return candles.every(c =>
    Number.isFinite(c.t) &&
    Number.isFinite(c.o) &&
    Number.isFinite(c.h) &&
    Number.isFinite(c.l) &&
    Number.isFinite(c.c) &&
    Number.isFinite(c.v) &&
    c.o > 0 &&
    c.h > 0 &&
    c.l > 0 &&
    c.c > 0 &&
    c.h >= Math.max(c.o, c.c) &&
    c.l <= Math.min(c.o, c.c) &&
    c.h >= c.l &&
    c.v >= 0
  );
}

function ema(values: number[], period: number): number {
  if (values.length < period) return 0;

  const multiplier = 2 / (period + 1);

  let result =
    values.slice(0, period).reduce((sum, value) => sum + value, 0) /
    period;

  for (let i = period; i < values.length; i++) {
    result = (values[i] - result) * multiplier + result;
  }

  return result;
}

function trueRange(current: Candle, previous: Candle): number {
  return Math.max(
    current.h - current.l,
    Math.abs(current.h - previous.c),
    Math.abs(current.l - previous.c)
  );
}

// Wilder's smoothed ATR.
function wilderAtr(candles: Candle[], period: number): number[] {
  if (candles.length <= period) return [];

  const ranges: number[] = [];

  for (let i = 1; i < candles.length; i++) {
    ranges.push(trueRange(candles[i], candles[i - 1]));
  }

  if (ranges.length < period) return [];

  let current =
    ranges.slice(0, period).reduce((sum, value) => sum + value, 0) /
    period;

  const values = [current];

  for (let i = period; i < ranges.length; i++) {
    current =
      (current * (period - 1) + ranges[i]) / period;

    values.push(current);
  }

  return values;
}

function emptyRegime(): Regime {
  return {
    trend: "neutral",
    volatility: "unknown",
    aggressive: false,
    ema20: 0,
    ema50: 0,
    atr: 0,
    atrAverage: 0
  };
}

export function regimeOf(snapshot: Snapshot): Regime {
  const candles = snapshot.candles;

  if (
    candles.length < 100 ||
    !validCandles(candles)
  ) {
    return emptyRegime();
  }

  // Use a bounded history for stable indicator calculations.
  const history = candles.slice(-200);
  const closes = history.map(c => c.c);

  const ema20 = ema(closes, EMA_FAST);
  const ema50 = ema(closes, EMA_SLOW);

  const atrValues = wilderAtr(history, ATR_PERIOD);

  if (
    atrValues.length < 2 ||
    !Number.isFinite(ema20) ||
    !Number.isFinite(ema50)
  ) {
    return emptyRegime();
  }

  const atr = atrValues.at(-1) ?? 0;

  // Compare current ATR with preceding ATR values only.
  const previousAtrValues = atrValues.slice(-15, -1);

  const atrAverage =
    previousAtrValues.length > 0
      ? previousAtrValues.reduce((sum, value) => sum + value, 0) /
        previousAtrValues.length
      : 0;

  if (
    !Number.isFinite(atr) ||
    !Number.isFinite(atrAverage) ||
    atr <= 0 ||
    atrAverage <= 0
  ) {
    return emptyRegime();
  }

  const trend =
    ema20 > ema50 ? "bullish" :
    ema20 < ema50 ? "bearish" :
    "neutral";

  const ratio = atr / atrAverage;

  const volatility =
    ratio >= VOLATILITY_HIGH ? "high" :
    ratio <= VOLATILITY_LOW ? "low" :
    "normal";

  return {
    trend,
    volatility,
    aggressive:
      trend !== "neutral" &&
      volatility === "normal",
    ema20,
    ema50,
    atr,
    atrAverage
  };
}
