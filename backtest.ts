import { candles } from "./data.js";
import { decide } from "./racer.js";
import type { Snapshot } from "./racer.js";

const INITIAL_EQUITY = Number(process.env.START_EQUITY ?? 10_000);
const FEE_RATE = 0.0005;
const SLIPPAGE_RATE = 0.0005;
const MAX_EXPOSURE = 0.5;
const MIN_HISTORY = 100;

type Position = {
  direction: 1 | -1;
  size: number;
  entry: number;
  stop: number;
  take: number;
  entryFee: number;
};

let equity = INITIAL_EQUITY;
let peakEquity = INITIAL_EQUITY;
let maxDrawdown = 0;
let totalCosts = 0;
let trades = 0;
let wins = 0;
let losses = 0;
let position: Position | null = null;

function updateDrawdown(markPrice: number): void {
  const unrealized = position
    ? position.direction * position.size * (markPrice - position.entry)
    : 0;

  const markedEquity = equity + unrealized;
  peakEquity = Math.max(peakEquity, markedEquity);

  if (peakEquity > 0) {
    const drawdown = (peakEquity - markedEquity) / peakEquity;
    maxDrawdown = Math.max(maxDrawdown, drawdown);
  }
}

function closePosition(rawPrice: number, reason: string): void {
  if (!position) return;

  const exitPrice =
    position.direction === 1
      ? rawPrice * (1 - SLIPPAGE_RATE)
      : rawPrice * (1 + SLIPPAGE_RATE);

  const grossPnl =
    position.direction * position.size * (exitPrice - position.entry);

  const exitFee = Math.abs(position.size * exitPrice) * FEE_RATE;
  const netPnl = grossPnl - position.entryFee - exitFee;

  equity += grossPnl - exitFee;
  totalCosts += exitFee;
  trades++;

  if (netPnl > 0) wins++;
  else if (netPnl < 0) losses++;

  console.log(
    `Trade closed: ${reason} | Net PnL: ${netPnl.toFixed(2)}`
  );

  position = null;
}

function checkStops(candle: {
  o: number;
  h: number;
  l: number;
}): void {
  if (!position) return;

  const { direction, stop, take } = position;

  if (direction === 1) {
    if (candle.o <= stop) {
      closePosition(candle.o, "Long stop gap");
    } else if (candle.o >= take) {
      closePosition(candle.o, "Long target gap");
    } else if (candle.l <= stop) {
      closePosition(stop, "Long stop");
    } else if (candle.h >= take) {
      closePosition(take, "Long target");
    }
  } else {
    if (candle.o >= stop) {
      closePosition(candle.o, "Short stop gap");
    } else if (candle.o <= take) {
      closePosition(candle.o, "Short target gap");
    } else if (candle.h >= stop) {
      closePosition(stop, "Short stop");
    } else if (candle.l <= take) {
      closePosition(take, "Short target");
    }
  }
}

async function main(): Promise<void> {
  if (!Number.isFinite(INITIAL_EQUITY) || INITIAL_EQUITY <= 0) {
    throw new Error("START_EQUITY must be positive.");
  }

  const asset = (process.argv[2] ?? "BTC").trim().toUpperCase();
  const interval = process.argv[3] ?? "4h";

  equity = INITIAL_EQUITY;

  console.log("DARKHORSE 2.1 — HISTORICAL BACKTEST");
  console.log(`Asset: ${asset}`);
  console.log(`Timeframe: ${interval}`);
  console.log("Execution: SIMULATION ONLY");
  console.log("Entry: Next candle open");
  console.log("Stops and targets: Candle high/low checks");

  const history = await candles(asset, interval, 180);

  if (history.length < MIN_HISTORY + 1) {
    throw new Error("Not enough historical candles.");
  }

  for (let i = MIN_HISTORY - 1; i < history.length - 1; i++) {
    const current = history[i];
    const next = history[i + 1];

    if (position) {
      checkStops(next);
      updateDrawdown(next.c);

      continue;
    }

    const market: Snapshot = {
      asset,
      interval,
      candles: history.slice(0, i + 1)
    };

    const decision = await decide(market, equity);

    if (
      decision.action === "flat" ||
      decision.size <= 0 ||
      decision.stop === null ||
      decision.take === null
    ) {
      updateDrawdown(next.c);
      continue;
    }

    const direction = decision.action === "long" ? 1 : -1;

    const entry =
      direction === 1
        ? next.o * (1 + SLIPPAGE_RATE)
        : next.o * (1 - SLIPPAGE_RATE);

    const signalPrice = current.c;

    const stopDistance = Math.abs(signalPrice - decision.stop);
    const takeDistance = Math.abs(decision.take - signalPrice);

    const stop =
      direction === 1
        ? entry - stopDistance
        : entry + stopDistance;

    const take =
      direction === 1
        ? entry + takeDistance
        : entry - takeDistance;

    const maxSize = (equity * MAX_EXPOSURE) / entry;
    const size = Math.min(decision.size, maxSize);

    if (
      !Number.isFinite(entry) ||
      !Number.isFinite(size) ||
      size <= 0 ||
      stop <= 0 ||
      take <= 0
    ) {
      updateDrawdown(next.c);
      continue;
    }

    const entryFee = size * entry * FEE_RATE;

    equity -= entryFee;
    totalCosts += entryFee;

    position = {
      direction,
      size,
      entry,
      stop,
      take,
      entryFee
    };

    console.log(
      `Trade opened: ${asset} ${decision.action} | Strength: ${decision.strength.toFixed(2)}`
    );

    checkStops(next);
    updateDrawdown(next.c);

    if (equity <= 0) {
      console.log("Backtest stopped: equity depleted.");
      break;
    }
  }

  if (position) {
    closePosition(history[history.length - 1].c, "End of history");
  }

  peakEquity = Math.max(peakEquity, equity);

  const netReturn =
    ((equity - INITIAL_EQUITY) / INITIAL_EQUITY) * 100;

  const winRate = trades > 0 ? (wins / trades) * 100 : 0;

  console.log("");
  console.log("========== BACKTEST RESULTS ==========");
  console.log(`Asset: ${asset}`);
  console.log(`Timeframe: ${interval}`);
  console.log(`Candles: ${history.length}`);
  console.log(`Initial equity: ${INITIAL_EQUITY.toFixed(2)}`);
  console.log(`Final equity: ${equity.toFixed(2)}`);
  console.log(`Net return: ${netReturn.toFixed(2)}%`);
  console.log(`Closed trades: ${trades}`);
  console.log(`Winning trades: ${wins}`);
  console.log(`Losing trades: ${losses}`);
  console.log(`Win rate: ${winRate.toFixed(2)}%`);
  console.log(`Fees and estimated slippage: ${totalCosts.toFixed(2)}`);
  console.log(`Maximum drawdown: ${(maxDrawdown * 100).toFixed(2)}%`);
  console.log("======================================");
  console.log("Simulation only. No live orders.");
  console.log("Historical funding costs are not included.");
}

main().catch(error => {
  console.error(
    "Backtest failed:",
    error instanceof Error ? error.message : error
  );

  process.exitCode = 1;
});
