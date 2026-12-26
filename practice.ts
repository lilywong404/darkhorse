
import { snapshot } from "./data.js";
import { decide } from "./racer.js";
import { record } from "./journal.js";

async function main(): Promise<void> {
  const asset = (process.argv[2] ?? "BTC").trim().toUpperCase();
  const interval = process.argv[3] ?? "4h";

  if (!/^[A-Z0-9:_-]{1,30}$/.test(asset)) {
    throw new Error("Invalid asset symbol.");
  }

  console.log("==================================");
  console.log(" DARKHORSE 2.0 — PRACTICE MODE");
  console.log("==================================");
  console.log(`Asset: ${asset}`);
  console.log(`Timeframe: ${interval}`);
  console.log("Execution: DISABLED");
  console.log("Wallet: NOT CONNECTED");
  console.log("");

  const market = await snapshot(asset, interval);
  const decision = await decide(market);

  const entry = await record(market, decision);

  console.log("MARKET ANALYSIS");
  console.log(`Last price: ${market.candles.at(-1)?.c}`);
  console.log(`Candles: ${market.candles.length}`);
  console.log(`Funding: ${market.funding}`);
  console.log(`Open interest: ${market.openInterest}`);
  console.log("");

  console.log("DECISION");
  console.log(`Action: ${decision.action.toUpperCase()}`);
  console.log(`Position size: ${decision.size}`);
  console.log(`Stop loss: ${decision.stop ?? "N/A"}`);
  console.log(`Take profit: ${decision.take ?? "N/A"}`);
  console.log(`Reason: ${decision.reason}`);
  console.log("");

  console.log(`Journal entry: ${entry.id}`);
  console.log("Practice completed. No orders were sent.");
}

main().catch(error => {
  console.error(
    "Practice failed:",
    error instanceof Error ? error.message : error
  );
  process.exitCode = 1;
});
