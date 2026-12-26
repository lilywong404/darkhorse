
import type { Snapshot } from "./racer.js";
import type { Signal } from "./signal.js";

const RISK_PER_TRADE = 0.01;
const MAX_LEVERAGE = 2.5;
const MAX_NOTIONAL_EQUITY = 0.5;
const STOP_ATR_MULTIPLIER = 2;
const TAKE_REWARD_RATIO = 2;

export type RiskResult = {
  size: number;
  stop: number;
  take: number;
  reason: string;
};

function calculateAtr(snapshot: Snapshot, period = 14): number {
  const candles = snapshot.candles;

  if (candles.length <= period) return 0;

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

  const recent = ranges.slice(-period);

  return recent.reduce((sum, value) => sum + value, 0) /
    recent.length;
}

export function sizeAndStops(
  snapshot: Snapshot,
  signal: Signal
): RiskResult {
  const price = snapshot.candles.at(-1)?.c ?? 0;
  const atr = calculateAtr(snapshot);

  const equity = Number(process.env.START_EQUITY);

  if (!Number.isFinite(equity) || equity <= 0) {
    throw new Error("START_EQUITY must be a positive number.");
  }

  if (
    signal.bias === "flat" ||
    !Number.isFinite(price) ||
    price <= 0 ||
    !Number.isFinite(atr) ||
    atr <= 0
  ) {
    return {
      size: 0,
      stop: price,
      take: price,
      reason: "No position: invalid data or no confirmed signal."
    };
  }

  const stopDistance = atr * STOP_ATR_MULTIPLIER;

  const riskBudget = equity * RISK_PER_TRADE;
  const sizeByRisk = riskBudget / stopDistance;

  const maxNotional = equity * MAX_NOTIONAL_EQUITY;
  const sizeByExposure = maxNotional / price;

  const maxLeverageNotional = equity * MAX_LEVERAGE;
  const sizeByLeverage = maxLeverageNotional / price;

  const size = Math.min(
    sizeByRisk,
    sizeByExposure,
    sizeByLeverage
  );

  if (!Number.isFinite(size) || size <= 0) {
    return {
      size: 0,
      stop: price,
      take: price,
      reason: "Position rejected by risk limits."
    };
  }

  const stop =
    signal.bias === "long"
      ? price - stopDistance
      : price + stopDistance;

  const takeDistance = stopDistance * TAKE_REWARD_RATIO;

  const take =
    signal.bias === "long"
      ? price + takeDistance
      : price - takeDistance;

  return {
    size,
    stop,
    take,
    reason: `Risk ${(RISK_PER_TRADE * 100).toFixed(1)}%, exposure capped at ${(MAX_NOTIONAL_EQUITY * 100).toFixed(0)}% equity, leverage limit ${MAX_LEVERAGE}x.`
  };
}
