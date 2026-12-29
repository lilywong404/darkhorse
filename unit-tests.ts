import assert from "node:assert/strict";
import { decide, type Candle, type Snapshot } from "./racer.js";
import { regimeOf } from "./regime.js";
import { sizeAndStops } from "./risk.js";
import type { Signal } from "./signal.js";

function makeCandles(
  count: number,
  start: number,
  step: number,
  halfRange: number,
): Candle[] {
  return Array.from({ length: count }, (_, index) => {
    const close = start + index * step;
    const open = close - step * 0.25;
    return {
      t: index * 300_000,
      o: open,
      h: close + halfRange,
      l: open - halfRange,
      c: close,
      v: 100 + index,
    };
  });
}

async function main(): Promise<void> {
  process.env.START_EQUITY = "10000";

  const rising = makeCandles(288, 100, 0.1, 0.08);
  const base: Snapshot = {
    asset: "BTC",
    interval: "5m",
    candles: rising,
  };

  const regime = regimeOf(base);
  assert.equal(regime.trend, "bullish", "rising candles should classify bullish");
  assert.equal(regime.aggressive, true, "steady directional market should be tradable");

  const missingMtf = await decide(base, 10_000);
  assert.equal(missingMtf.action, "flat");
  assert.match(missingMtf.reason, /15m\/1h\/4h/);

  const disagreement: Snapshot = {
    ...base,
    timeframes: {
      "15m": makeCandles(100, 100, 0.2, 0.1),
      "1h": makeCandles(100, 120, -0.2, 0.1),
      "4h": makeCandles(100, 100, 0.3, 0.1),
    },
  };
  const rejectedMtf = await decide(disagreement, 10_000);
  assert.equal(rejectedMtf.action, "flat");
  assert.match(rejectedMtf.reason, /multi-timeframe disagreement/);

  const lowVolatility: Snapshot = {
    asset: "BTC",
    interval: "4h",
    candles: makeCandles(120, 100, 0.001, 0.005),
  };
  const strongLong: Signal = {
    bias: "long",
    strength: 0.8,
    reason: "unit test",
  };

  const feeRejected = sizeAndStops(lowVolatility, strongLong, 10_000);
  assert.equal(feeRejected.size, 0);
  assert.match(feeRejected.reason, /fees\/slippage/);

  const highVolatility: Snapshot = {
    asset: "BTC",
    interval: "4h",
    candles: makeCandles(120, 100, 0.1, 0.5),
  };
  const accepted = sizeAndStops(highVolatility, strongLong, 10_000);
  assert.ok(accepted.size > 0, "cost-efficient setup should pass sizing");
  assert.ok(accepted.riskAmount > 0);

  console.log("Darkhorse unit tests passed: regime, MTF guard, fee filter, risk sizing.");
}

main().catch((error) => {
  console.error("Darkhorse unit tests failed:", error);
  process.exitCode = 1;
});
