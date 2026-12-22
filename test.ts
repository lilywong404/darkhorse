
/*
 * DARKHORSE · MULTI-ASSET TEST
 * Tests the cryptocurrency scanner without Elyra.
 */

import { run } from "./method.js";

async function runTests() {
  console.log("================================");
  console.log(" DARKHORSE MULTI-ASSET TEST");
  console.log("================================");
  console.log("Date:", new Date().toISOString());

  try {
    const result = await run(
      JSON.stringify({ action: "scan" })
    );

    console.log("\n--- SCAN SUMMARY ---");
    console.log("Agent:", result.agent);
    console.log("Total scanned:", result.totalScanned);
    console.log("Date:", result.date);

    console.log("\n--- DISCOVERY ---");

    if (result.discovery) {
      console.log(
        "New assets:",
        result.discovery.newAssets
      );

      console.log(
        "Total watchlist:",
        result.discovery.totalWatchlist
      );
    }

    console.log("\n--- MARKET RESULTS ---");

    for (const coin of result.results) {
      console.log({
        coin: coin.coin,
        category: coin.category,
        price: coin.price,
        secondaryPrice: coin.secondaryPrice,
        change24h: coin.change24h,
        confidence: coin.confidence,
        signal: coin.signal,
        warning: coin.warning
      });
    }

    if (result.error) {
      console.error("\nTEST ERROR:", result.error);
      process.exitCode = 1;
    } else if (result.totalScanned === 0) {
      console.warn("\nWARNING: No assets were scanned.");
      process.exitCode = 1;
    } else {
      console.log("\nDARKHORSE TEST COMPLETED.");
    }

  } catch (error) {
    console.error(
      "TEST FAILED:",
      error instanceof Error
        ? error.message
        : String(error)
    );

    process.exitCode = 1;
  }
}

await runTests();
