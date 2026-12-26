
import { candles } from "./data.js";
import { decide } from "./racer.js";
import type { Snapshot } from "./racer.js";

const INITIAL_EQUITY = Number(process.env.START_EQUITY ?? 10_000);
const FEE_RATE = 0.0005;
const SLIPPAGE_RATE = 0.0005;
const MAX_EXPOSURE = 0.5;
const MIN_HISTORY = 100;

async function main(): Promise<void> {
  if (!Number.isFinite(INITIAL_EQUITY) || INITIAL_EQUITY <= 0) {
    throw new Error("START_EQUITY must be positive.");
  }

  process.env.START_EQUITY = String(INITIAL_EQUITY);

  const asset = (process.argv[2] ?? "BTC").trim().toUpperCase();
  const interval = process.argv[3] ?? "4h";

  console.log("DARKHORSE 2.0 — HISTORICAL BACKTEST");
  console.log(`Asset: ${asset}`);
  console.log(`Timeframe: ${interval}`);
  console.log("Execution: SIMULATION ONLY");

  const history = await candles(asset, interval, 180);

  if (history.length < MIN_HISTORY + 1) {
    throw new Error("Not enough historical candles.");
  }

  let equity = INITIAL_EQUITY;
  let position = 0;
  let peakEquity = INITIAL_EQUITY;
  let maxDrawdown = 0;
  let profitableBars = 0;
  let losingBars = 0;
  let rebalances = 0;
  let totalCosts = 0;

  for (let i = MIN_HISTORY; i < history.length - 1; i++) {
    const current = history[i];
    const next = history[i + 1];

    const market: Snapshot = {
      asset,
      interval,
      candles: history.slice(0, i + 1)
    };

    const decision = await decide(market);

    const direction =
      decision.action === "long" ? 1 :
      decision.action === "short" ? -1 : 0;

    const maxUnits = Math.max(0, equity * MAX_EXPOSURE) / current.c;

    const targetPosition =
      direction * Math.min(decision.size, maxUnits);

    const turnover = Math.abs(targetPosition - position);

    if (turnover > 0) {
      const cost =
        turnover * current.c * (FEE_RATE + SLIPPAGE_RATE);

      equity -= cost;
      totalCosts += cost;
      rebalances++;
    }

    position = targetPosition;

    // Apply the position only to the following candle's price movement.
    const pnl = position * (next.c - current.c);
    equity += pnl;

    if (pnl > 0) profitableBars++;
    else if (pnl < 0) losingBars++;

    peakEquity = Math.max(peakEquity, equity);

    const drawdown =
      peakEquity > 0
        ? (peakEquity - equity) / peakEquity
        : 0;

    maxDrawdown = Math.max(maxDrawdown, drawdown);

    if (equity <= 0) {
      console.log("Backtest stopped: equity depleted.");
      break;
    }
  }

  // Close remaining position at the last available closing price.
  const finalPrice = history.at(-1)!.c;

  if (position !== 0 && equity > 0) {
    const closingCost =
      Math.abs(position) * finalPrice * (FEE_RATE + SLIPPAGE_RATE);

    equity -= closingCost;
    totalCosts += closingCost;
    rebalances++;
  }

  const netReturn =
    ((equity - INITIAL_EQUITY) / INITIAL_EQUITY) * 100;

  console.log("");
  console.log("========== BACKTEST RESULTS ==========");
  console.log(`Asset: ${asset}`);
  console.log(`Timeframe: ${interval}`);
  console.log(`Candles: ${history.length}`);
  console.log(`Initial equity: ${INITIAL_EQUITY.toFixed(2)}`);
  console.log(`Final equity: ${equity.toFixed(2)}`);
  console.log(`Net return: ${netReturn.toFixed(2)}%`);
  console.log(`Rebalances: ${rebalances}`);
  console.log(`Profitable bars: ${profitableBars}`);
  console.log(`Losing bars: ${losingBars}`);
  console.log(`Fees and estimated slippage: ${totalCosts.toFixed(2)}`);
  console.log(`Maximum drawdown: ${(maxDrawdown * 100).toFixed(2)}%`);
  console.log("======================================");
  console.log("Simulation only. No live orders.");
  console.log("Stops and take-profits are not simulated yet.");
}

main().catch(error => {
  console.error(
    "Backtest failed:",
    error instanceof Error ? error.message : error
  );
  process.exitCode = 1;
});
