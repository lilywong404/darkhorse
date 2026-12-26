
import { snapshot } from "./data.js";
import { decide } from "./racer.js";
import { record } from "./journal.js";

const ASSETS = ["BTC", "ETH", "SOL"];
const INTERVAL = "4h";

process.env.START_EQUITY ??= "10000";

async function main(): Promise<void> {
  console.log("DARKHORSE 2.0 — MULTI-ASSET SCANNER");
  console.log("Mode: PRACTICE ONLY");
  console.log("Execution: DISABLED");
  console.log("");

  let successful = 0;
  let failed = 0;

  for (const asset of ASSETS) {
    console.log(`Scanning ${asset}...`);

    try {
      const market = await snapshot(asset, INTERVAL);
      const decision = await decide(market);
      const entry = await record(market, decision);

      successful++;

      console.log({
        asset,
        price: market.candles.at(-1)?.c,
        candles: market.candles.length,
        action: decision.action.toUpperCase(),
        size: decision.size,
        stop: decision.stop,
        take: decision.take,
        reason: decision.reason,
        journal: entry.id
      });
    } catch (error) {
      failed++;

      console.error(
        `${asset} scan failed:`,
        error instanceof Error ? error.message : error
      );
    }
  }

  console.log("");
  console.log("SCAN SUMMARY");
  console.log(`Successful: ${successful}`);
  console.log(`Failed: ${failed}`);
  console.log("No live orders were sent.");
}

main().catch(error => {
  console.error("Scanner failed:", error);
  process.exitCode = 1;
});
