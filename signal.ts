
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

  for (let i = period; i < values.length; i++) {
    result = (values[i] - result) * multiplier + result;
  }

  return result;
}

function rsi(values: number[], period = 14): number {
  if (values.length <= period) return 50;

  let averageGain = 0;
  let averageLoss = 0;

  for (let i = 1; i <= period; i++) {
    const change = values[i] - values[i - 1];
    averageGain += Math.max(change, 0);
    averageLoss += Math.max(-change, 0);
  }

  averageGain /= period;
  averageLoss /= period;

  for (let i = period + 1; i < values.length; i++) {
    const change = values[i] - values[i - 1];

    averageGain =
      (averageGain * (period - 1) + Math.max(change, 0)) / period;

    averageLoss =
      (averageLoss * (period - 1) + Math.max(-change, 0)) / period;
  }

  if (averageLoss === 0) return averageGain === 0 ? 50 : 100;

  const rs = averageGain / averageLoss;
  return 100 - 100 / (1 + rs);
}

function averageVolume(candles: Candle[]): number {
  if (candles.length === 0) return 0;

  return (
    candles.reduce((sum, candle) => sum + candle.v, 0) /
    candles.length
  );
}

function flat(reason: string, strength = 0): Signal {
  return {
    bias: "flat",
    strength,
    reason
  };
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
    return flat("Insufficient or invalid 5-minute candle data.");
  }

  if (!regime.aggressive) {
    return flat(
      `No directional entry: trend ${regime.trend}, volatility ${regime.volatility}.`
    );
  }

  const currentPrice = closes[closes.length - 1];

  const ema20 = ema(closes.slice(-80), 20);
  const ema50 = ema(closes.slice(-80), 50);

  const currentRsi = rsi(closes);

  // Use a short multi-candle move instead of relying on one candle.
  const referencePrice = closes[closes.length - 4];
  const momentum =
    referencePrice > 0
      ? (currentPrice - referencePrice) / referencePrice
      : 0;

  const recentVolume = averageVolume(candles.slice(-3));
  const baselineVolume = averageVolume(candles.slice(-15, -3));

  const volumeRatio =
    baselineVolume > 0 ? recentVolume / baselineVolume : 0;

  const volumeConfirmed = volumeRatio >= 0.85;

  const bullishStructure =
    regime.trend === "bullish" &&
    ema20 > ema50 &&
    currentPrice > ema20;

  const bearishStructure =
    regime.trend === "bearish" &&
    ema20 < ema50 &&
    currentPrice < ema20;

  // High volatility requires stronger momentum, RSI and volume.
  const highVolatility = regime.volatility === "high";

  const longRsiMinimum = highVolatility ? 54 : 50;
  const shortRsiMaximum = highVolatility ? 46 : 50;
  const requiredVolumeRatio = highVolatility ? 1.0 : 0.85;

  const longConfirmed =
    bullishStructure &&
    currentRsi >= longRsiMinimum &&
    currentRsi < 70 &&
    momentum > 0 &&
    volumeRatio >= requiredVolumeRatio;

  const shortConfirmed =
    bearishStructure &&
    currentRsi > 30 &&
    currentRsi <= shortRsiMaximum &&
    momentum < 0 &&
    volumeRatio >= requiredVolumeRatio;

  if (longConfirmed) {
    let strength =
      0.50 +
      Math.min((currentRsi - 50) / 100, 0.15) +
      Math.min(Math.max(volumeRatio - 1, 0) * 0.10, 0.10);

    if (highVolatility) strength -= 0.05;

    return {
      bias: "long",
      strength: Math.min(0.90, Math.max(0, strength)),
      reason:
        `LONG confirmed: bullish EMA structure, price above EMA20, ` +
        `RSI ${currentRsi.toFixed(1)}, ` +
        `3-candle momentum ${(momentum * 100).toFixed(3)}%, ` +
        `volume ratio ${volumeRatio.toFixed(2)}x, ` +
        `volatility ${regime.volatility}.`
    };
  }

  if (shortConfirmed) {
    let strength =
      0.50 +
      Math.min((50 - currentRsi) / 100, 0.15) +
      Math.min(Math.max(volumeRatio - 1, 0) * 0.10, 0.10);

    if (highVolatility) strength -= 0.05;

    return {
      bias: "short",
      strength: Math.min(0.90, Math.max(0, strength)),
      reason:
        `SHORT confirmed: bearish EMA structure, price below EMA20, ` +
        `RSI ${currentRsi.toFixed(1)}, ` +
        `3-candle momentum ${(momentum * 100).toFixed(3)}%, ` +
        `volume ratio ${volumeRatio.toFixed(2)}x, ` +
        `volatility ${regime.volatility}.`
    };
  }

  const reasons: string[] = [];

  if (!bullishStructure && !bearishStructure) {
    reasons.push("price/EMA structure not aligned");
  }

  if (volumeRatio < requiredVolumeRatio) {
    reasons.push(`volume weak (${volumeRatio.toFixed(2)}x)`);
  }

  if (momentum === 0) {
    reasons.push("momentum neutral");
  } else if (
    regime.trend === "bullish" &&
    momentum < 0
  ) {
    reasons.push("short-term momentum retracing");
  } else if (
    regime.trend === "bearish" &&
    momentum > 0
  ) {
    reasons.push("short-term momentum rebounding");
  }

  if (
    regime.trend === "bullish" &&
    (currentRsi < longRsiMinimum || currentRsi >= 70)
  ) {
    reasons.push(`RSI outside LONG range (${currentRsi.toFixed(1)})`);
  }

  if (
    regime.trend === "bearish" &&
    (currentRsi <= 30 || currentRsi > shortRsiMaximum)
  ) {
    reasons.push(`RSI outside SHORT range (${currentRsi.toFixed(1)})`);
  }

  return flat(
    `No entry: ${reasons.length ? reasons.join("; ") : "confirmation incomplete"}.`
  );
}
