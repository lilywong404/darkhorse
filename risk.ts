
import type { Snapshot } from "./racer.js";
import type { Signal } from "./signal.js";

const RISK_PER_TRADE = 0.005;
const MAX_LEVERAGE = 2.5;
const MAX_NOTIONAL_EQUITY = 0.5;
const STOP_ATR_MULTIPLIER = 2;
const TAKE_REWARD_RATIO = 2;
const ATR_PERIOD = 14;
const MIN_STRENGTH = 0.68;

// Conservative round-trip assumptions aligned with backtest.ts.
// These are estimates, not a claim about Elyra's exact fill schedule.
const ESTIMATED_FEE_RATE = 0.0005;
const ESTIMATED_SLIPPAGE_RATE = 0.0005;
const MIN_NET_REWARD_RISK = 1.2;

export type RiskResult = {
  size: number;
  stop: number;
  take: number;
  riskAmount: number;
  notional: number;
  reason: string;
};

function calculateAtr(snapshot: Snapshot): number {
  const candles = snapshot.candles;

  if (candles.length <= ATR_PERIOD) return 0;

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

  if (ranges.length < ATR_PERIOD) return 0;

  let atr =
    ranges.slice(0, ATR_PERIOD).reduce((a, b) => a + b, 0) /
    ATR_PERIOD;

  for (let i = ATR_PERIOD; i < ranges.length; i++) {
    atr =
      (atr * (ATR_PERIOD - 1) + ranges[i]) /
      ATR_PERIOD;
  }

  return atr;
}

function rejected(price: number, reason: string): RiskResult {
  return {
    size: 0,
    stop: price,
    take: price,
    riskAmount: 0,
    notional: 0,
    reason
  };
}

export function sizeAndStops(
  snapshot: Snapshot,
  signal: Signal,
  currentEquity?: number
): RiskResult {
  const price = snapshot.candles.at(-1)?.c ?? 0;
  const atr = calculateAtr(snapshot);

  const equity =
    currentEquity ?? Number(process.env.START_EQUITY);

  if (!Number.isFinite(equity) || equity <= 0) {
    throw new Error("Equity must be a positive finite number.");
  }

  if (
    signal.bias === "flat" ||
    !Number.isFinite(price) ||
    price <= 0 ||
    !Number.isFinite(atr) ||
    atr <= 0
  ) {
    return rejected(price, "No position: invalid data or flat signal.");
  }

  if (
    !Number.isFinite(signal.strength) ||
    signal.strength < MIN_STRENGTH ||
    signal.strength > 1
  ) {
    return rejected(price, "Signal strength outside approved limits.");
  }

  const stopDistance = atr * STOP_ATR_MULTIPLIER;

  if (!Number.isFinite(stopDistance) || stopDistance <= 0) {
    return rejected(price, "Invalid stop distance.");
  }

  const takeDistance = stopDistance * TAKE_REWARD_RATIO;
  const roundTripCostPerUnit =
    price * 2 * (ESTIMATED_FEE_RATE + ESTIMATED_SLIPPAGE_RATE);
  const netRewardPerUnit = takeDistance - roundTripCostPerUnit;
  const riskPerUnit = stopDistance + roundTripCostPerUnit;
  const netRewardRisk =
    riskPerUnit > 0 ? netRewardPerUnit / riskPerUnit : 0;

  if (
    !Number.isFinite(netRewardRisk) ||
    netRewardPerUnit <= 0 ||
    netRewardRisk < MIN_NET_REWARD_RISK
  ) {
    return rejected(
      price,
      `Entry rejected: estimated round-trip fees/slippage leave net R:R ${netRewardRisk.toFixed(2)}, below ${MIN_NET_REWARD_RISK.toFixed(2)}.`
    );
  }

  // Include estimated round-trip execution costs in the risk budget,
  // not just the distance from entry to stop.
  const effectiveRisk = RISK_PER_TRADE * signal.strength;
  const riskBudget = equity * effectiveRisk;
  const sizeByRisk = riskBudget / riskPerUnit;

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
    return rejected(price, "Position rejected by risk limits.");
  }

  const stop =
    signal.bias === "long"
      ? price - stopDistance
      : price + stopDistance;

  const take =
    signal.bias === "long"
      ? price + takeDistance
      : price - takeDistance;

  if (
    !Number.isFinite(stop) ||
    !Number.isFinite(take) ||
    stop <= 0 ||
    take <= 0
  ) {
    return rejected(price, "Invalid stop-loss or take-profit price.");
  }

  const notional = size * price;
  const actualRisk = size * riskPerUnit;

  return {
    size,
    stop,
    take,
    riskAmount: actualRisk,
    notional,
    reason:
      `Risk budget ${(effectiveRisk * 100).toFixed(3)}% of equity, ` +
      `signal strength ${signal.strength.toFixed(2)}, ` +
      `exposure ${(notional / equity * 100).toFixed(1)}%, ` +
      `stop ${STOP_ATR_MULTIPLIER} ATR, ` +
      `gross reward/risk ${TAKE_REWARD_RATIO}:1, ` +
      `estimated net reward/risk ${netRewardRisk.toFixed(2)}:1, ` +
      `round-trip cost estimate ${(roundTripCostPerUnit / price * 100).toFixed(2)}%.`
  };
}
