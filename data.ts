/*
 * AERODYNAMICS · market data for practice and backtests.
 * Candles, funding rates and open interest come from Hyperliquid's public API (no key needed).
 */
import type { Candle, Snapshot } from "./racer.js";

/**
 * Fetch historical candles for an asset.
 * @param asset   Coin name, e.g. "BTC"
 * @param interval Candle interval, e.g. "5m", "4h"
 * @param days    How many days back to request (default 120)
 */
export async function candles(asset: string, interval = "4h", days = 120): Promise<Candle[]> {
  const endTime = Date.now();
  const startTime = endTime - days * 864e5;
  const r = await fetch("https://api.hyperliquid.xyz/info", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      type: "candleSnapshot",
      req: { coin: asset, interval, startTime, endTime },
    }),
  });
  if (!r.ok) throw new Error(`market data answered ${r.status}`);
  const rows = (await r.json()) as { t: number; o: string; h: string; l: string; c: string; v: string }[];
  return rows.map(x => ({ t: x.t, o: +x.o, h: +x.h, l: +x.l, c: +x.c, v: +x.v }));
}

/**
 * Fetch the latest funding rate for an asset.
 * Returns the most recent hourly funding entry.
 */
export async function fundingRate(asset: string): Promise<number> {
  const r = await fetch("https://api.hyperliquid.xyz/info", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ type: "fundingHistory", coin: asset, startTime: Date.now() - 24 * 60 * 60 * 1000 }),
  });
  if (!r.ok) throw new Error(`funding data answered ${r.status}`);
  const rows = (await r.json()) as { fundingRate: string }[];
  if (rows.length === 0) throw new Error(`no funding data for ${asset}`);
  // The API returns fundingRate as a string representing a decimal (e.g., "0.0001")
  return +rows[rows.length - 1].fundingRate;
}

/**
 * Fetch the current open interest for an asset.
 */
export async function openInterest(asset: string): Promise<number> {
  const r = await fetch("https://api.hyperliquid.xyz/info", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ type: "metaAndAssetCtxs" }),
  });
  if (!r.ok) throw new Error(`meta data answered ${r.status}`);
  const data = (await r.json()) as [
    { universe: { name: string }[] },
    { funding: number; openInterest: number; markPx: number; oraclePx: number; premium: number; dayNtlVlm: number; prevDayPx: number }[]
  ];
  const universe = data[0].universe;
  const metrics = data[1];
  const idx = universe.findIndex(u => u.name === asset);
  if (idx === -1) throw new Error(`asset ${asset} not found in meta data`);
  return metrics[idx].openInterest;
}

/**
 * Build a full snapshot used by the racer: candles, latest funding rate and open interest.
 */
export async function snapshot(asset: string, interval = "4h"): Promise<Snapshot> {
  const candlesData = await candles(asset, interval, 20);
  const fund = await fundingRate(asset);
  const oi = await openInterest(asset);
  return { asset, interval, candles: candlesData.slice(-60), funding: fund, openInterest: oi };
}
