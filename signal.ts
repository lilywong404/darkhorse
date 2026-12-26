
import type { Candle, Snapshot } from "./racer.js";
import type { Regime } from "./regime.js";

export type Signal = {
  bias: "long" | "short" | "flat";
  strength: number;
  reason: string;
};

function ema(values: number[], period: number): number {
  if (values.length < period) return 0;

  const multiplier = 2 / (period + 1);
  let result =
    values.slice(0, period).reduce((a, b) => a + b, 0) / period;

  for (const value of values.slice(period)) {
    result = (value - result) * multiplier + result;
  }

  return result;
}

function rsi(values: number[], period = 14): number {
  if (values.length <= period) return 50;

  let gains = 0;
  let losses = 0;

  for (let i = values.length - period; i < values.length; i++) {
    const change = values[i] - values[i - 1];

    if (change > 0) gains += change;
    else losses -= change;
  }

  if (losses === 0) return gains === 0 ? 50 : 100;

  const relativeStrength = gains / losses;
  return 100 - 100 / (1 + relativeStrength);
}

function averageVolume(candles: Candle[]): number {
  const values = candles.map(c => c.v);
  return values.reduce((a, b) => a + b, 0) / values.length;
}

export function signal(
  snapshot: Snapshot,
  regime: Regime
): Signal {
  const candles = snapshot.candles;
  const closes = candles.map(c => c.c);

  if (
    candles.length < 65 ||
    closes.some(v => !Number.isFinite(v) || v <= 0)
  ) {
    return {
      bias: "flat",
      strength: 0,
      reason: "Insufficient or invalid market data."
    };
  }

  if (!regime.aggressive) {
    return {
      bias: "flat",
      strength: 0,
      reason: "Market regime is not suitable for an aggressive entry."
    };
  }

  const currentPrice = closes[closes.length - 1];
  const previousPrice = closes[closes.length - 2];

  const currentEma20 = ema(closes.slice(-80), 20);
  const currentEma50 = ema(closes.slice(-80), 50);

  const previousEma20 = ema(closes.slice(-81, -1), 20);
  const previousEma50 = ema(closes.slice(-81, -1), 50);

  const currentRsi = rsi(closes);
  const momentum = (currentPrice - previousPrice) / previousPrice;

  const recentVolume = averageVolume(candles.slice(-5));
  const baselineVolume = averageVolume(candles.slice(-25, -5));

  const volumeConfirmed =
    baselineVolume > 0 && recentVolume >= baselineVolume;

  const bullishCross =
    previousEma20 <= previousEma50 &&
    currentEma20 > currentEma50;

  const bearishCross =
    previousEma20 >= previousEma50 &&
    currentEma20 < currentEma50;

  const bullish =
    regime.trend === "bullish" &&
    currentEma20 > currentEma50 &&
    currentRsi >= 50 &&
    currentRsi < 70 &&
    momentum > 0 &&
    volumeConfirmed;

  const bearish =
    regime.trend === "bearish" &&
    currentEma20 < currentEma50 &&
    currentRsi <= 50 &&
    currentRsi > 30 &&
    momentum < 0 &&
    volumeConfirmed;

  if (bullish) {
    const strength =
      0.4 +
      (currentRsi - 50) / 100 +
      (volumeConfirmed ? 0.1 : 0);

    return {
      bias: "long",
      strength: Math.min(1, strength),
      reason: `Bullish trend confirmed. RSI ${currentRsi.toFixed(1)}, positive momentum, volume confirmed${bullishCross ? ", EMA crossover detected" : ""}.`
    };
  }

  if (bearish) {
    const strength =
      0.4 +
      (50 - currentRsi) / 100 +
      (volumeConfirmed ? 0.1 : 0);

    return {
      bias: "short",
      strength: Math.min(1, strength),
      reason: `Bearish trend confirmed. RSI ${currentRsi.toFixed(1)}, negative momentum, volume confirmed${bearishCross ? ", EMA crossover detected" : ""}.`
    };
  }

  return {
    bias: "flat",
    strength: 0,
    reason: `No complete entry confirmation. RSI ${currentRsi.toFixed(1)}, volume ${volumeConfirmed ? "confirmed" : "weak"}.`
  };
}
