
import type { Snapshot, Candle } from "./racer.js";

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
const CANDLES_PER_HOUR = 12;
const HISTORY_LIMIT = 480;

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
    result = (values[i] - result) * multiplier + result;
  }

  return result;
}

function aggregateHourly(candles: Candle[]): Candle[] {
  const buckets = new Map<number, Candle[]>();

  // Align bars to actual UTC clock hours rather than starting a new
  // synthetic hour at whichever candle happens to be first in the array.
  for (const candle of candles) {
    const hourStart = Math.floor(candle.t / 3_600_000) * 3_600_000;
    const bucket = buckets.get(hourStart) ?? [];
    bucket.push(candle);
    buckets.set(hourStart, bucket);
  }

  const hourly: Candle[] = [];

  for (const [hourStart, rawGroup] of [...buckets.entries()].sort(
    (a, b) => a[0] - b[0],
  )) {
    const group = [...rawGroup].sort((a, b) => a.t - b.t);

    // Ignore partial or gapped hours. A valid hourly candle must contain
    // all twelve completed five-minute candles in their expected slots.
    if (
      group.length !== CANDLES_PER_HOUR ||
      group.some(
        (candle, index) =>
          candle.t !== hourStart + index * 300_000,
      )
    ) {
      continue;
    }

    hourly.push({
      t: hourStart,
      o: group[0].o,
      h: Math.max(...group.map(c => c.h)),
      l: Math.min(...group.map(c => c.l)),
      c: group[group.length - 1].c,
      v: group.reduce((sum, c) => sum + c.v, 0),
    });
  }

  return hourly;
}

function trueRanges(candles: Candle[]): number[] {
  const ranges: number[] = [];

  for (let i = 1; i < candles.length; i++) {
    const current = candles[i];
    const previous = candles[i - 1];

    ranges.push(
      Math.max(
        current.h - current.l,
        Math.abs(current.h - previous.c),
        Math.abs(current.l - previous.c)
      )
    );
  }

  return ranges;
}

function wilderAtr(ranges: number[]): number {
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
  if (!validCandles(snapshot)) return unknownRegime();

  const candles = snapshot.candles.slice(-HISTORY_LIMIT);
  const closes = candles.map(c => c.c);

  const ema20 = calculateEma(closes, EMA_FAST);
  const ema50 = calculateEma(closes, EMA_SLOW);

  if (
    !Number.isFinite(ema20) ||
    !Number.isFinite(ema50) ||
    ema20 <= 0 ||
    ema50 <= 0
  ) {
    return unknownRegime();
  }

  let trend: Regime["trend"] = "neutral";

  if (ema20 > ema50) trend = "bullish";
  if (ema20 < ema50) trend = "bearish";

  // Build actual hourly candles from 5-minute candles.
  const hourlyCandles = aggregateHourly(candles);
  const ranges = trueRanges(hourlyCandles);

  if (ranges.length < ATR_PERIOD) {
    return {
      trend,
      volatility: "unknown",
      aggressive: false,
      ema20,
      ema50,
      atr: 0
    };
  }

  const atr = wilderAtr(ranges);

  // Compare current 14-hour ATR with the earlier available hourly
  // true ranges. With 288 five-minute candles, the baseline is shorter
  // than 14 hours, so this is an estimate, not a full 14-period average.
  const previousRanges = ranges.slice(0, -ATR_PERIOD);
  const baseline =
    previousRanges.length > 0
      ? previousRanges.reduce((sum, value) => sum + value, 0) /
        previousRanges.length
      : 0;

  if (
    !Number.isFinite(atr) ||
    atr <= 0 ||
    !Number.isFinite(baseline) ||
    baseline <= 0
  ) {
    return {
      trend,
      volatility: "unknown",
      aggressive: false,
      ema20,
      ema50,
      atr: 0
    };
  }

  const ratio = atr / baseline;

  let volatility: Regime["volatility"] = "normal";

  if (ratio >= 1.5) volatility = "high";
  else if (ratio <= 0.7) volatility = "low";

  // High volatility is allowed, but the signal module applies
  // stricter entry confirmation in that regime.
  const aggressive =
    trend !== "neutral" &&
    (volatility === "normal" || volatility === "high");

  return {
    trend,
    volatility,
    aggressive,
    ema20,
    ema50,
    atr
  };
}
