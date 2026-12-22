/*
 * TEST TRACK · replays your racer on past candles.
 * Run it with: npm run backtest <asset>
 * This version adds a simple fee model (0.01% per side),
 * splits the data into a tuning period (first 70%) and a
 * evaluation period (last 30%) and reports win rate, total return
 * and the worst draw‑down observed during the evaluation.
 */
import { candles } from "./data.js";
import { decide } from "./racer.js";

// ----- configuration -------------------------------------------------------
const FEE_RATE = 0.0001; // 0.01 % per side (entry + exit)
const TUNING_SPLIT = 0.7; // fraction of candles used for tuning (ignored here)

// ----- helper --------------------------------------------------------------
function applyFees(equity: number, size: number): number {
  // fees are charged on the notional value of the position (size * equity)
  // we approximate by reducing equity by fee * 2 (entry & exit)
  const feeFactor = 1 - FEE_RATE * 2 * size;
  return equity * feeFactor;
}

// ----- main ----------------------------------------------------------------
const asset = process.argv[2] ?? "BTC";
// fetch 4‑hour candles for a long enough horizon (180 days as before)
const all = await candles(asset, "4h", 180);
if (all.length < 120) throw new Error("Not enough candles for backtest");

// split into tuning and evaluation periods
const splitIndex = Math.floor(all.length * TUNING_SPLIT);
const evalCandles = all.slice(splitIndex - 60); // keep a look‑back window for the first decision

let equity = 1; // start with 1 × capital
let maxEquity = 1;
let worstDrawdown = 0;
let wins = 0;
let trades = 0;

for (let i = 60; i < evalCandles.length - 1; i++) {
  const snapshot = {
    asset,
    interval: "4h",
    candles: evalCandles.slice(i - 60, i + 1),
  } as const;
  const d = await decide(snapshot);
  if (d.action === "flat") continue;

  // price move from current candle close to next candle close
  const priceMove = (evalCandles[i + 1].c - evalCandles[i].c) / evalCandles[i].c;
  const direction = d.action === "long" ? 1 : -1;
  const rawReturn = priceMove * direction * d.size;

  // apply fees before updating equity
  equity = applyFees(equity, d.size);
  equity *= 1 + rawReturn;

  // track statistics
  trades++;
  if (rawReturn > 0) wins++;
  if (equity > maxEquity) maxEquity = equity;
  const drawdown = (maxEquity - equity) / maxEquity;
  if (drawdown > worstDrawdown) worstDrawdown = drawdown;
}

const winRate = trades ? Math.round((wins / trades) * 100) : 0;
const totalReturn = ((equity - 1) * 100).toFixed(1);
const maxDDPct = (worstDrawdown * 100).toFixed(2);

console.log(
  `${asset} · ${trades} trades · win rate ${winRate}% · return ${totalReturn}% · worst draw‑down ${maxDDPct}%`
);
