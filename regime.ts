
import type { Candle, Snapshot } from "./racer.js";
import type { Regime } from "./regime.js";

export type Signal = {
  bias: "long" | "short" | "flat";
  strength: number;
  reason: string;
};

const RSI_PERIOD = 14;
const MIN_CANDLES = 100;
const MIN_STRENGTH = 0.68;

function ema(values: number[], period: number): number {
  if (values.length < period) return 0;

  const multiplier = 2 / (period + 1);

  let result =
    values.slice(0, period).reduce((a, b) => a + b, 0) /
    period;

  for (let i = period; i < values.length; i++) {
    result = (values[i] - result) * multiplier + result;
  }

  return result;
}

// Wilder RSI using smoothed average gains and losses.
function wilderRsi(
  values: number[],
  period = RSI_PERIOD
): number {
  if (values.length <= period) return 50;

  let gains = 0;
  let losses = 0;

  for (let i = 1; i <= period; i++) {
    const change = values[i] - values[i - 1];

    if (change > 0) gains += change;
    else losses -= change;
  }

  let averageGain = gains / period;
  let averageLoss = losses / period;

  for (let i = period + 1; i < values.length; i++) {
    const change = values[i] - values[i - 1];

    const gain = Math.max(change, 0);
    const loss = Math.max(-change, 0);

    averageGain =
      (averageGain * (period - 1) + gain) / period;

    averageLoss =
      (averageLoss * (period - 1) + loss) / period;
  }

  if (averageLoss === 0) {
    return averageGain === 0 ? 50 : 100;
  }

  const relativeStrength = averageGain / averageLoss;

  return 100 - 100 / (1 + relativeStrength);
}

function average(values: number[]): number {
  if (values.length === 0) return 0;

  return values.reduce((sum, value) => sum + value, 0) /
    values.length;
}

function validMarketData(candles: Candle[]): boolean {
  return candles.every(c =>
    Number.isFinite(c.c) &&
    Number.isFinite(c.h) &&
    Number.isFinite(c.l) &&
    Number.isFinite(c.v) &&
    c.c > 0 &&
    c.h >= c.l &&
    c.v >= 0
  );
}

function flat(reason: string): Signal {
  return {
    bias: "flat",
    strength: 0,
    reason
  };
}

export function signal(
  snapshot: Snapshot,
  regime: Regime
): Signal {
  const candles = snapshot.candles;

  if (
    candles.length < MIN_CANDLES ||
    !validMarketData(candles)
  ) {
    return flat("Insufficient or invalid market data.");
  }

  if (
    !regime.aggressive ||
    regime.trend === "neutral" ||
    regime.atr <= 0
  ) {
    return flat("Market regime is not suitable for entry.");
  }

  const history = candles.slice(-100);
  const closes = history.map(c => c.c);

  const currentPrice = closes.at(-1)!;
  const previousPrice = closes.at(-2)!;

  if (previousPrice <= 0) {
    return flat("Invalid previous closing price.");
  }

  const currentEma20 = ema(closes, 20);
  const currentEma50 = ema(closes, 50);

  const previousCloses = closes.slice(0, -1);
  const previousEma20 = ema(previousCloses, 20);
  const previousEma50 = ema(previousCloses, 50);

  const currentRsi = wilderRsi(closes);

  const momentum =
    (currentPrice - previousPrice) / previousPrice;

  const recentVolume = average(
    history.slice(-5).map(c => c.v)
  );

  const baselineVolume = average(
    history.slice(-25, -5).map(c => c.v)
  );

  const volumeRatio =
    baselineVolume > 0
      ? recentVolume / baselineVolume
      : 0;

  const volumeConfirmed = volumeRatio >= 1;

  const bullishCross =
    previousEma20 <= previousEma50 &&
    currentEma20 > currentEma50;

  const bearishCross =
    previousEma20 >= previousEma50 &&
    currentEma20 < currentEma50;

  const trendSeparation =
    Math.abs(currentEma20 - currentEma50) / currentPrice;

  const bullish =
    regime.trend === "bullish" &&
    currentEma20 > currentEma50 &&
    currentRsi >= 50 &&
    currentRsi <= 68 &&
    momentum > 0 &&
    volumeConfirmed;

  const bearish =
    regime.trend === "bearish" &&
    currentEma20 < currentEma50 &&
    currentRsi >= 32 &&
    currentRsi <= 50 &&
    momentum < 0 &&
    volumeConfirmed;

  if (!bullish && !bearish) {
    return flat(
      `No complete entry confirmation. RSI ${currentRsi.toFixed(1)}, volume ratio ${volumeRatio.toFixed(2)}.`
    );
  }

  const direction = bullish ? "long" : "short";

  const rsiScore = bullish
    ? Math.min(1, Math.max(0, (currentRsi - 50) / 18))
    : Math.min(1, Math.max(0, (50 - currentRsi) / 18));

  const momentumScore = Math.min(
    1,
    Math.abs(momentum) / 0.005
  );

  const volumeScore = Math.min(
    1,
    Math.max(0, (volumeRatio - 1) / 1.5)
  );

  const trendScore = Math.min(
    1,
    trendSeparation / 0.01
  );

  const crossoverScore =
    bullishCross || bearishCross ? 1 : 0;

  const strength =
    0.30 * rsiScore +
    0.25 * momentumScore +
    0.20 * volumeScore +
    0.20 * trendScore +
    0.05 * crossoverScore;

  if (strength < MIN_STRENGTH) {
    return {
      bias: "flat",
      strength,
      reason:
        `Signal rejected: strength ${strength.toFixed(2)} below threshold ${MIN_STRENGTH}.`
    };
  }

  return {
    bias: direction,
    strength,
    reason:
      `${direction.toUpperCase()} confirmed. ` +
      `RSI ${currentRsi.toFixed(1)}, ` +
      `momentum ${(momentum * 100).toFixed(3)}%, ` +
      `volume ratio ${volumeRatio.toFixed(2)}, ` +
      `strength ${strength.toFixed(2)}` +
      `${bullishCross || bearishCross ? ", EMA crossover detected" : ""}.`
  };
}
