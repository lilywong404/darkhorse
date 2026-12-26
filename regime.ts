
import type { Snapshot } from "./racer.js";

export type Regime = {
  trend: "bullish" | "bearish" | "neutral";
  volatility: "high" | "normal" | "low" | "unknown";
  aggressive: boolean;
  ema20: number;
  ema50: number;
  atr: number;
};

const EMA_FAST = 20;
const EMA_SLOW = 50;
const ATR_PERIOD = 14;
const HISTORY_LIMIT = 200;

const VOLATILITY_HIGH = 1.5;
const VOLATILITY_LOW = 0.7;

function validCandles(snapshot: Snapshot): boolean {
  return (
    Array.isArray(snapshot.candles) &&
    snapshot.candles.length >= 100 &&
    snapshot.candles.every(c =>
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
    )
  );
}

function calculateEma(values: number[], period: number): number {
  if (values.length < period) return 0;

  const multiplier = 2 / (period + 1);

  let result =
    values.slice(0, period).reduce((sum, value) => sum + value, 0) /
    period;

  for (let i = period; i < values.length; i++) {
    result =
      (values[i] - result) * multiplier + result;
  }

  return result;
}

function calculateTrueRanges(snapshot: Snapshot): number[] {
  const candles = snapshot.candles;
  const ranges: number[] = [];

  for (let i = 1; i < candles.length; i++) {
    const current = candles[i];
    const previous = candles[i - 1];

    const range = Math.max(
      current.h - current.l,
      Math.abs(current.h - previous.c),
      Math.abs(current.l - previous.c)
    );

    ranges.push(range);
  }

  return ranges;
}

function calculateWilderAtr(ranges: number[]): number {
  if (ranges.length < ATR_PERIOD) return 0;

  let atr =
    ranges.slice(0, ATR_PERIOD).reduce((sum, value) => sum + value, 0) /
    ATR_PERIOD;

  for (let i = ATR_PERIOD; i < ranges.length; i++) {
    atr =
      (atr * (ATR_PERIOD - 1) + ranges[i]) /
      ATR_PERIOD;
  }

  return atr;
}

function unknownRegime(): Regime {
  return {
    trend: "neutral",
    volatility: "unknown",
    aggressive: false,
    ema20: 0,
    ema50: 0,
    atr: 0
  };
}

export function regimeOf(snapshot: Snapshot): Regime {
  if (!validCandles(snapshot)) {
    return unknownRegime();
  }

  const candles = snapshot.candles.slice(-HISTORY_LIMIT);
  const closes = candles.map(c => c.c);

  const ema20 = calculateEma(closes, EMA_FAST);
  const ema50 = calculateEma(closes, EMA_SLOW);

  const ranges = calculateTrueRanges({
    ...snapshot,
    candles
  });

  if (
    !Number.isFinite(ema20) ||
    !Number.isFinite(ema50) ||
    ema20 <= 0 ||
    ema50 <= 0 ||
    ranges.length < ATR_PERIOD * 2
  ) {
    return unknownRegime();
  }

  const atr = calculateWilderAtr(ranges);

  if (!Number.isFinite(atr) || atr <= 0) {
    return unknownRegime();
  }

  const recentRanges = ranges.slice(0, -ATR_PERIOD);
  const previousAtr = calculateWilderAtr(recentRanges);

  if (!Number.isFinite(previousAtr) || previousAtr <= 0) {
    return unknownRegime();
  }

  const ratio = atr / previousAtr;

  let volatility: Regime["volatility"] = "normal";

  if (ratio >= VOLATILITY_HIGH) {
    volatility = "high";
  } else if (ratio <= VOLATILITY_LOW) {
    volatility = "low";
  }

  let trend: Regime["trend"] = "neutral";

  if (ema20 > ema50) {
    trend = "bullish";
  } else if (ema20 < ema50) {
    trend = "bearish";
  }

  const aggressive =
    trend !== "neutral" &&
    volatility === "normal";

  return {
    trend,
    volatility,
    aggressive,
    ema20,
    ema50,
    atr
  };
}
