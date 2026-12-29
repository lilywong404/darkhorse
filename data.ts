
import type { Candle, Snapshot } from "./racer.js";

const API = "https://api.hyperliquid.xyz/info";
const MIN_CANDLES = 100;
const MAX_CANDLES = 500;
const REQUEST_TIMEOUT = 20_000;
const MIN_REQUEST_INTERVAL = 1_500;
const MAX_ATTEMPTS = 5;

// Global queue: all assets and all data types share one request lane.
let requestQueue: Promise<void> = Promise.resolve();
let lastRequestAt = 0;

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
  "1d": 86_400_000,
};

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function executeRequest<T>(body: object): Promise<T> {
  let lastError: unknown;

  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    try {
      const elapsed = Date.now() - lastRequestAt;
      const remaining = MIN_REQUEST_INTERVAL - elapsed;

      if (remaining > 0) {
        await wait(remaining);
      }

      lastRequestAt = Date.now();

      const response = await fetch(API, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(REQUEST_TIMEOUT),
      });

      if (response.status === 429) {
        const retryHeader = Number(response.headers.get("Retry-After"));
        const backoff = Number.isFinite(retryHeader) && retryHeader > 0
          ? Math.min(retryHeader * 1000, 60_000)
          : Math.min(5_000 * 2 ** (attempt - 1), 60_000);

        throw Object.assign(
          new Error("Hyperliquid rate limit (HTTP 429)"),
          { rateLimited: true, backoff },
        );
      }

      if (!response.ok) {
        throw new Error(`Hyperliquid returned HTTP ${response.status}`);
      }

      return await response.json() as T;
    } catch (error) {
      lastError = error;

      if (attempt === MAX_ATTEMPTS) break;

      const retryError = error as {
        rateLimited?: boolean;
        backoff?: number;
      };

      const delay = retryError.rateLimited
        ? retryError.backoff ?? 60_000
        : Math.min(2_000 * 2 ** (attempt - 1), 30_000);

      console.warn(
        `Hyperliquid request failed. Retry ${attempt}/${MAX_ATTEMPTS - 1} in ${delay / 1000}s.`,
      );

      await wait(delay);
    }
  }

  throw new Error(
    `Hyperliquid request failed: ${
      lastError instanceof Error ? lastError.message : String(lastError)
    }`,
  );
}

async function request<T>(body: object): Promise<T> {
  const task = requestQueue.then(() => executeRequest<T>(body));

  // Keep the queue usable even when one request fails.
  requestQueue = task.then(
    () => undefined,
    () => undefined,
  );

  return task;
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
  days = 120,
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
    req: { coin, interval, startTime, endTime },
  });

  if (!Array.isArray(rows)) {
    throw new Error(`Invalid candle response for ${coin}.`);
  }

  const normalized = rows
    .map((row) => ({
      t: Number(row.t),
      o: Number(row.o),
      h: Number(row.h),
      l: Number(row.l),
      c: Number(row.c),
      v: Number(row.v),
    }))
    .filter((c) =>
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
    (c, index) => index === 0 || c.t !== normalized[index - 1].t,
  );

  const result = unique.slice(-MAX_CANDLES);

  if (result.length < MIN_CANDLES) {
    throw new Error(
      `${coin} ${interval}: only ${result.length} completed candles available; ${MIN_CANDLES} required.`,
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
    startTime: Date.now() - 24 * 60 * 60 * 1000,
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
      }[],
    ]
  >({
    type: "metaAndAssetCtxs",
  });

  const index = data[0].universe.findIndex(
    (item) => item.name === coin,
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
  interval = "4h",
): Promise<Snapshot> {
  const days = daysForInterval(interval);

  // These are queued globally, so requests do not hit the API simultaneously.
  const candleData = await candles(asset, interval, days);
  const funding = await fundingRate(asset);
  const interest = await openInterest(asset);

  return {
    asset: asset.trim().toUpperCase(),
    interval,
    candles: candleData,
    funding,
    openInterest: interest,
  };
}

/**
 * Full market context for the Arena racer:
 * real 5m execution candles plus independent 15m, 1h and 4h histories.
 * Funding and open interest are fetched once per asset, not once per timeframe.
 */
export async function multiTimeframeSnapshot(
  asset: string,
): Promise<Snapshot> {
  const coin = asset.trim().toUpperCase();

  if (!coin) {
    throw new Error("Asset symbol is required.");
  }

  const [fiveMinute, fifteenMinute, hourly, fourHourly, funding, interest] =
    await Promise.all([
      candles(coin, "5m", daysForInterval("5m")),
      candles(coin, "15m", daysForInterval("15m")),
      candles(coin, "1h", daysForInterval("1h")),
      candles(coin, "4h", daysForInterval("4h")),
      fundingRate(coin),
      openInterest(coin),
    ]);

  return {
    asset: coin,
    interval: "5m",
    candles: fiveMinute,
    funding,
    openInterest: interest,
    timeframes: {
      "15m": fifteenMinute,
      "1h": hourly,
      "4h": fourHourly,
    },
  };
}
