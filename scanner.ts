/*
 * DARKHORSE 2.0 — DYNAMIC MULTI-ASSET SCANNER
 * Reads assets from watchlist.json.
 * Practice only. No live execution.
 */

import { readFile } from "node:fs/promises";
import { snapshot } from "./data.js";
import { decide } from "./racer.js";
import { record } from "./journal.js";

const WATCHLIST_FILE = "watchlist.json";
const INTERVAL = "4h";
const MAX_ASSETS = 100;
const CONCURRENCY = 3;

type WatchAsset = {
  symbol: string;
  coinGeckoId: string;
  marketCap: number;
  volume24h: number;
  addedAt: string;
};

type Watchlist = {
  updatedAt: string;
  assets: WatchAsset[];
};

async function loadWatchlist(): Promise<string[]> {
  const raw = await readFile(WATCHLIST_FILE, "utf8");
  const parsed = JSON.parse(raw) as Watchlist;

  if (!Array.isArray(parsed.assets)) {
    throw new Error("Invalid watchlist: assets must be an array.");
  }

  const symbols = [
    ...new Set(
      parsed.assets
        .map((asset) =>
          typeof asset?.symbol === "string"
            ? asset.symbol.trim().toUpperCase()
            : "",
        )
        .filter((symbol) => /^[A-Z0-9]{1,20}$/.test(symbol)),
    ),
  ].slice(0, MAX_ASSETS);

  if (symbols.length === 0) {
    throw new Error("Watchlist is empty. Run asset discovery first.");
  }

  return symbols;
}

async function scanAsset(asset: string): Promise<boolean> {
  console.log(`Scanning ${asset}...`);

  try {
    const market = await snapshot(asset, INTERVAL);
    const decision = await decide(market);

    await record(market, decision);

    console.log({
      asset,
      price: market.candles.at(-1)?.c,
      candles: market.candles.length,
      action: decision.action.toUpperCase(),
      size: decision.size,
      stop: decision.stop,
      take: decision.take,
      reason: decision.reason,
    });

    return true;
  } catch (error) {
    console.error(
      `${asset} scan failed:`,
      error instanceof Error ? error.message : error,
    );

    return false;
  }
}

async function main(): Promise<void> {
  console.log("DARKHORSE 2.0 — DYNAMIC MULTI-ASSET SCANNER");
  console.log("Mode: PRACTICE ONLY");
  console.log("Execution: DISABLED\n");

  const assets = await loadWatchlist();

  console.log(`Watchlist loaded: ${assets.length} assets`);
  console.log(`Timeframe: ${INTERVAL}`);
  console.log(`Concurrency: ${CONCURRENCY}\n`);

  let nextIndex = 0;
  let successful = 0;
  let failed = 0;

  async function worker(): Promise<void> {
    while (true) {
      const index = nextIndex++;

      if (index >= assets.length) return;

      const ok = await scanAsset(assets[index]);

      if (ok) successful++;
      else failed++;
    }
  }

  const workers = Array.from(
    { length: Math.min(CONCURRENCY, assets.length) },
    () => worker(),
  );

  await Promise.all(workers);

  console.log("\nDYNAMIC SCAN SUMMARY");
  console.log(`Assets loaded: ${assets.length}`);
  console.log(`Successful: ${successful}`);
  console.log(`Failed: ${failed}`);
  console.log("No live orders were sent.");

  if (successful === 0) {
    throw new Error("All asset scans failed.");
  }
}

main().catch((error) => {
  console.error("Scanner failed:", error);
  process.exitCode = 1;
});
