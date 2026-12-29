
import type { Candle, Snapshot } from "./racer.js";
import type { Regime } from "./regime.js";

export type Signal = {
  bias: "long" | "short" | "flat";
  strength: number;
  reason: string;
};

type Setup = "pullback" | "breakout";

function ema(values: number[], period: number): number {
  if (values.length < period) return 0;

  const multiplier = 2 / (period + 1);
  let result =
    values.slice(0, period).reduce((a, b) => a + b, 0) / period;

  for (let i = period; i < values.length; i++) {
    result += (values[i] - result) * multiplier;
  }

  return result;
}

function rsi(values: number[], period = 14): number {
  if (values.length <= period) return 50;

  let gains = 0;
  let losses = 0;

  for (let i = 1; i <= period; i++) {
    const change = values[i] - values[i - 1];
    gains += Math.max(change, 0);
    losses += Math.max(-change, 0);
  }

  let avgGain = gains / period;
  let avgLoss = losses / period;

  for (let i = period + 1; i < values.length; i++) {
    const change = values[i] - values[i - 1];

    avgGain =
      (avgGain * (period - 1) + Math.max(change, 0)) / period;

    avgLoss =
      (avgLoss * (period - 1) + Math.max(-change, 0)) / period;
  }

  if (avgLoss === 0) return avgGain === 0 ? 50 : 100;

  return 100 - 100 / (1 + avgGain / avgLoss);
}

function average(values: number[]): number {
  if (values.length === 0) return 0;
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

function atr(candles: Candle[], period = 14): number {
  if (candles.length < period + 1) return 0;

  const ranges: number[] = [];

  for (let i = candles.length - period; i < candles.length; i++) {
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

  return average(ranges);
}

function flat(reason: string, strength = 0): Signal {
  return { bias: "flat", strength, reason };
}

type MarketTrend = "bullish" | "bearish" | "neutral";

function timeframeTrend(candles: Candle[]): MarketTrend {
  if (candles.length < 50) return "neutral";

  const closes = candles.map(c => c.c);
  const fast = ema(closes.slice(-80), 20);
  const slow = ema(closes.slice(-80), 50);

  if (fast <= 0 || slow <= 0) return "neutral";
  if (fast > slow) return "bullish";
  if (fast < slow) return "bearish";
  return "neutral";
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

export function signal(
  snapshot: Snapshot,
  regime: Regime
): Signal {
  const candles = snapshot.candles;

  if (candles.length < 100) {
    return flat("Insufficient candle history; at least 100 candles required.");
  }

  const valid = candles.every(c =>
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
    c.v >= 0 &&
    c.h >= c.l
  );

  if (!valid) {
    return flat("Invalid candle data.");
  }

  const closes = candles.map(c => c.c);
  const current = candles[candles.length - 1];
  const previous = candles[candles.length - 2];

  const price = current.c;
  const currentEma20 = ema(closes.slice(-80), 20);
  const currentEma50 = ema(closes.slice(-80), 50);

  const previousEma20 = ema(closes.slice(-81, -1), 20);
  const currentRsi = rsi(closes);
  const currentAtr = atr(candles);

  if (
    currentEma20 <= 0 ||
    currentEma50 <= 0 ||
    currentAtr <= 0
  ) {
    return flat("Indicator calculation unavailable.");
  }

  const atrPercent = currentAtr / price;

  if (atrPercent < 0.0003) {
    return flat("Market volatility too low; insufficient movement.");
  }

  if (atrPercent > 0.025) {
    return flat("Market volatility excessive; avoiding unstable conditions.");
  }

  if (!regime.aggressive) {
    return flat(
      `No entry: regime not suitable (trend ${regime.trend}, volatility ${regime.volatility}).`
    );
  }

  let mtfDescription = "single-timeframe analysis";

  // Arena entries are triggered on 5m, but only when real higher-timeframe
  // candle histories agree. Historical backtests on other intervals retain
  // their own timeframe and do not fabricate higher-timeframe data.
  if (snapshot.interval === "5m") {
    const higher = snapshot.timeframes;

    if (
      !higher?.["15m"] ||
      !higher["1h"] ||
      !higher["4h"] ||
      higher["15m"].length < 50 ||
      higher["1h"].length < 50 ||
      higher["4h"].length < 50
    ) {
      return flat("No entry: complete 15m/1h/4h candle history is required for 5m Arena signals.");
    }

    const trend15m = timeframeTrend(higher["15m"]);
    const trend1h = timeframeTrend(higher["1h"]);
    const trend4h = timeframeTrend(higher["4h"]);

    if (
      trend15m !== regime.trend ||
      trend1h !== regime.trend ||
      trend4h !== regime.trend
    ) {
      return flat(
        `No entry: multi-timeframe disagreement (5m ${regime.trend}, 15m ${trend15m}, 1h ${trend1h}, 4h ${trend4h}).`
      );
    }

    mtfDescription =
      `MTF aligned 15m/${trend15m}, 1h/${trend1h}, 4h/${trend4h}`;
  }

  const volumeBaseline = average(
    candles.slice(-21, -1).map(c => c.v)
  );

  const volumeRatio =
    volumeBaseline > 0 ? current.v / volumeBaseline : 0;

  const bullishTrend =
    regime.trend === "bullish" &&
    currentEma20 > currentEma50 &&
    price > currentEma50;

  const bearishTrend =
    regime.trend === "bearish" &&
    currentEma20 < currentEma50 &&
    price < currentEma50;

  const emaSeparation =
    Math.abs(currentEma20 - currentEma50) / price;

  const bullishCandle = current.c > current.o;
  const bearishCandle = current.c < current.o;

  const candleRange = Math.max(current.h - current.l, 0.00000001);
  const bodyRatio = Math.abs(current.c - current.o) / candleRange;

  const recentHigh = Math.max(
    ...candles.slice(-21, -1).map(c => c.h)
  );

  const recentLow = Math.min(
    ...candles.slice(-21, -1).map(c => c.l)
  );

  const bullishPullback =
    bullishTrend &&
    previous.l <= previousEma20 + currentAtr * 0.25 &&
    price > currentEma20 &&
    bullishCandle &&
    price > previous.c;

  const bearishPullback =
    bearishTrend &&
    previous.h >= previousEma20 - currentAtr * 0.25 &&
    price < currentEma20 &&
    bearishCandle &&
    price < previous.c;

  const bullishBreakout =
    bullishTrend &&
    price > recentHigh + currentAtr * 0.05 &&
    bullishCandle &&
    volumeRatio >= 1.05;

  const bearishBreakout =
    bearishTrend &&
    price < recentLow - currentAtr * 0.05 &&
    bearishCandle &&
    volumeRatio >= 1.05;

  let bias: "long" | "short" | "flat" = "flat";
  let setup: Setup | null = null;

  if (
    bullishTrend &&
    (bullishBreakout || bullishPullback) &&
    currentRsi >= 48 &&
    currentRsi <= 68 &&
    volumeRatio >= 0.75
  ) {
    bias = "long";
    setup = bullishBreakout ? "breakout" : "pullback";
  } else if (
    bearishTrend &&
    (bearishBreakout || bearishPullback) &&
    currentRsi >= 32 &&
    currentRsi <= 52 &&
    volumeRatio >= 0.75
  ) {
    bias = "short";
    setup = bearishBreakout ? "breakout" : "pullback";
  }

  if (bias === "flat" || setup === null) {
    const reasons: string[] = [];

    if (!bullishTrend && !bearishTrend) {
      reasons.push("trend structure not aligned");
    }

    if (
      regime.trend === "bullish" &&
      currentRsi > 68
    ) {
      reasons.push(`RSI overextended (${currentRsi.toFixed(1)})`);
    }

    if (
      regime.trend === "bearish" &&
      currentRsi < 32
    ) {
      reasons.push(`RSI oversold (${currentRsi.toFixed(1)})`);
    }

    if (volumeRatio < 0.75) {
      reasons.push(`volume weak (${volumeRatio.toFixed(2)}x)`);
    }

    if (
      bullishTrend &&
      !bullishPullback &&
      !bullishBreakout
    ) {
      reasons.push("waiting for bullish pullback or breakout");
    }

    if (
      bearishTrend &&
      !bearishPullback &&
      !bearishBreakout
    ) {
      reasons.push("waiting for bearish pullback or breakout");
    }

    return flat(
      `No entry: ${reasons.length ? reasons.join("; ") : "setup confirmation incomplete"}.`
    );
  }

  const rsiScore =
    bias === "long"
      ? clamp(1 - Math.abs(currentRsi - 57) / 20, 0, 1)
      : clamp(1 - Math.abs(currentRsi - 43) / 20, 0, 1);

  const volumeScore = clamp((volumeRatio - 0.65) / 0.85, 0, 1);
  const trendScore = clamp(emaSeparation / (atrPercent * 0.8), 0, 1);
  const candleScore = clamp(bodyRatio, 0, 1);

  const setupScore = setup === "breakout" ? 1 : 0.85;

  let strength =
    0.52 +
    setupScore * 0.10 +
    trendScore * 0.10 +
    rsiScore * 0.08 +
    volumeScore * 0.08 +
    candleScore * 0.06;

  if (regime.volatility === "high") {
    strength -= 0.05;
  }

  strength = clamp(strength, 0, 0.90);

  return {
    bias,
    strength,
    reason:
      `${bias.toUpperCase()} ${setup.toUpperCase()} confirmed: ` +
      `${regime.trend} trend, ${mtfDescription}, ` +
      `EMA20 ${currentEma20.toFixed(2)}, ` +
      `EMA50 ${currentEma50.toFixed(2)}, ` +
      `RSI ${currentRsi.toFixed(1)}, ` +
      `volume ${volumeRatio.toFixed(2)}x, ` +
      `ATR ${(atrPercent * 100).toFixed(3)}%, ` +
      `candle body ${(bodyRatio * 100).toFixed(1)}%.`
  };
}
