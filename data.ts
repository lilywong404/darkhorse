
import type { Candle, Snapshot } from "./racer.js";

const API = "https://api.hyperliquid.xyz/info";
const MIN_CANDLES = 100;
const MAX_CANDLES = 500;
const REQUEST_TIMEOUT = 15_000;

const INTERVAL_MS: Record<string, number> = {
  "1m": 60_000,
  "3m": 180_000,
  "5m": 300_000,
  "15m": 900_000,
  "30m": 1_800_000,
  "1h": 3_600_000,
  "2h": 7_200_000,
  "4h": 14_400_000,
  "8h": 28_800_000,
  "12h": 43_200_000,
  "1d": 86_400_000
};

async function request<T>(body: object): Promise<T> {
  let lastError: unknown;

  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const response = await fetch(API, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(REQUEST_TIMEOUT)
      });

      if (!response.ok) {
        throw new Error(`Hyperliquid returned HTTP ${response.status}`);
      }

      return await response.json() as T;
    } catch (error) {
      lastError = error;

      if (attempt < 3) {
        await new Promise(resolve =>
          setTimeout(resolve, attempt * 1000)
        );
      }
    }
  }

  throw new Error(
    `Hyperliquid request failed: ${
      lastError instanceof Error ? lastError.message : String(lastError)
    }`
  );
}

function validateInterval(interval: string): number {
  const duration = INTERVAL_MS[interval];

  if (!duration) {
    throw new Error(`Unsupported candle interval: ${interval}`);
  }

  return duration;
}

function daysForInterval(interval: string): number {
  switch (interval) {
    case "1m":
    case "3m":
    case "5m":
      return 5;
    case "15m":
    case "30m":
      return 20;
    case "1h":
    case "2h":
      return 60;
    case "4h":
    case "8h":
    case "12h":
      return 180;
    case "1d":
      return 400;
    default:
      throw new Error(`Unsupported interval: ${interval}`);
  }
}

export async function candles(
  asset: string,
  interval = "4h",
  days = 120
): Promise<Candle[]> {
  const duration = validateInterval(interval);
  const coin = asset.trim().toUpperCase();

  if (!coin) {
    throw new Error("Asset symbol is required.");
  }

  if (!Number.isFinite(days) || days <= 0) {
    throw new Error("Days must be a positive number.");
  }

  const endTime = Date.now();
  const startTime = endTime - days * 86_400_000;

  const rows = await request<
    { t: number; o: string; h: string; l: string; c: string; v: string }[]
  >({
    type: "candleSnapshot",
    req: {
      coin,
      interval,
      startTime,
      endTime
    }
  });

  if (!Array.isArray(rows)) {
    throw new Error(`Invalid candle response for ${coin}.`);
  }

  const normalized = rows
    .map(row => ({
      t: Number(row.t),
      o: Number(row.o),
      h: Number(row.h),
      l: Number(row.l),
      c: Number(row.c),
      v: Number(row.v)
    }))
    .filter(c =>
      Number.isFinite(c.t) &&
      Number.isFinite(c.o) &&
      Number.isFinite(c.h) &&
      Number.isFinite(c.l) &&
      Number.isFinite(c.c) &&
      Number.isFinite(c.v) &&
      c.o > 0 &&
      c.h > 0 &&
      c.l > 0 &&
      c.c > 0 &&
      c.v >= 0 &&
      c.h >= Math.max(c.o, c.c, c.l) &&
      c.l <= Math.min(c.o, c.c, c.h) &&
      c.t + duration <= endTime
    )
    .sort((a, b) => a.t - b.t);

  const unique = normalized.filter(
    (c, index) => index === 0 || c.t !== normalized[index - 1].t
  );

  const result = unique.slice(-MAX_CANDLES);

  if (result.length < MIN_CANDLES) {
    throw new Error(
      `${coin} ${interval}: only ${result.length} completed candles available; ${MIN_CANDLES} required.`
    );
  }

  return result;
}

export async function fundingRate(asset: string): Promise<number> {
  const coin = asset.trim().toUpperCase();

  const rows = await request<
    { fundingRate: string; time: number }[]
  >({
    type: "fundingHistory",
    coin,
    startTime: Date.now() - 24 * 60 * 60 * 1000
  });

  if (!Array.isArray(rows) || rows.length === 0) {
    throw new Error(`No funding data available for ${coin}.`);
  }

  const latest = rows[rows.length - 1];
  const value = Number(latest.fundingRate);

  if (!Number.isFinite(value)) {
    throw new Error(`Invalid funding rate for ${coin}.`);
  }

  return value;
}

export async function openInterest(asset: string): Promise<number> {
  const coin = asset.trim().toUpperCase();

  const data = await request<
    [
      { universe: { name: string }[] },
      {
        openInterest: string;
        funding: string;
        markPx: string;
        oraclePx: string;
        dayNtlVlm: string;
      }[]
    ]
  >({
    type: "metaAndAssetCtxs"
  });

  const index = data[0].universe.findIndex(
    item => item.name === coin
  );

  if (index < 0 || !data[1][index]) {
    throw new Error(`Asset ${coin} not found on Hyperliquid.`);
  }

  const value = Number(data[1][index].openInterest);

  if (!Number.isFinite(value) || value < 0) {
    throw new Error(`Invalid open interest for ${coin}.`);
  }

  return value;
}

export async function snapshot(
  asset: string,
  interval = "4h"
): Promise<Snapshot> {
  const days = daysForInterval(interval);

  const [candleData, funding, interest] = await Promise.all([
    candles(asset, interval, days),
    fundingRate(asset),
    openInterest(asset)
  ]);

  return {
    asset: asset.trim().toUpperCase(),
    interval,
    candles: candleData,
    funding,
    openInterest: interest
  };
}
