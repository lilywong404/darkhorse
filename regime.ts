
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

function ema(values: number[], period: number): number {
  if (values.length < period) return 0;

  const multiplier = 2 / (period + 1);
  let result = values.slice(0, period).reduce((a, b) => a + b, 0) / period;

  for (const value of values.slice(period)) {
    result = (value - result) * multiplier + result;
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

function atrValues(candles: Candle[], period = 14): number[] {
  const ranges: number[] = [];

  for (let i = 1; i < candles.length; i++) {
    ranges.push(trueRange(candles[i], candles[i - 1]));
  }

  const values: number[] = [];

  for (let i = period - 1; i < ranges.length; i++) {
    const window = ranges.slice(i - period + 1, i + 1);
    values.push(window.reduce((a, b) => a + b, 0) / period);
  }

  return values;
}

export function regimeOf(snapshot: Snapshot): Regime {
  const candles = snapshot.candles;
  const closes = candles.map(c => c.c);

  if (
    candles.length < 65 ||
    closes.some(v => !Number.isFinite(v) || v <= 0)
  ) {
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

  const ema20 = ema(closes.slice(-100), 20);
  const ema50 = ema(closes.slice(-100), 50);

  const atrs = atrValues(candles.slice(-100), 14);
  const atr = atrs.at(-1) ?? 0;
  const previousAtrValues = atrs.slice(-15, -1);

  const atrAverage = previousAtrValues.length
    ? previousAtrValues.reduce((a, b) => a + b, 0) /
      previousAtrValues.length
    : 0;

  const trend =
    ema20 > ema50 ? "bullish" :
    ema20 < ema50 ? "bearish" :
    "neutral";

  const ratio = atrAverage > 0 ? atr / atrAverage : 1;

  const volatility =
    ratio > 1.5 ? "high" :
    ratio < 0.7 ? "low" :
    "normal";

  return {
    trend,
    volatility,
    aggressive:
      trend !== "neutral" &&
      volatility === "normal" &&
      atr > 0,
    ema20,
    ema50,
    atr,
    atrAverage
  };
}
