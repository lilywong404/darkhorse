/*
 * DARKHORSE 2.0 — AUTO DISCOVERY
 * Practice only. No trading or wallet access.
 */

import { readFile, writeFile, rename } from "node:fs/promises";

const HYPERLIQUID_URL = "https://api.hyperliquid.xyz/info";
const COINGECKO_URL = "https://api.coingecko.com/api/v3";
const WATCHLIST_FILE = "watchlist.json";

const MIN_VOLUME_USD = 100_000;
const MIN_MARKET_CAP_USD = 1_000_000;
const MAX_ASSETS = 100;
const REFRESH_DAYS = 3;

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

type HyperliquidMeta = {
  universe?: Array<{ name?: string; isDelisted?: boolean }>;
};

type CoinGeckoCoin = {
  id: string;
  symbol: string;
  market_cap?: number | null;
  total_volume?: number | null;
};

async function getJson<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, {
    ...init,
    signal: AbortSignal.timeout(20_000),
    headers: { "Content-Type": "application/json", ...init?.headers },
  });

  if (!response.ok) {
    throw new Error(`HTTP ${response.status}: ${url}`);
  }

  return response.json() as Promise<T>;
}

async function readWatchlist(): Promise<Watchlist> {
  try {
    return JSON.parse(
      await readFile(WATCHLIST_FILE, "utf8"),
    ) as Watchlist;
  } catch {
    return { updatedAt: "", assets: [] };
  }
}

function isRefreshDue(updatedAt: string): boolean {
  if (!updatedAt) return true;

  const last = Date.parse(updatedAt);
  if (!Number.isFinite(last)) return true;

  return Date.now() - last >= REFRESH_DAYS * 24 * 60 * 60 * 1000;
}

async function discoverHyperliquidAssets(): Promise<string[]> {
  const meta = await getJson<HyperliquidMeta>(
    HYPERLIQUID_URL,
    {
      method: "POST",
      body: JSON.stringify({ type: "meta" }),
    },
  );

  return [
    ...new Set(
      (meta.universe ?? [])
        .filter((asset) => asset.name && !asset.isDelisted)
        .map((asset) => asset.name!.toUpperCase()),
    ),
  ];
}

async function getCoinGeckoMarkets(): Promise<CoinGeckoCoin[]> {
  const coins: CoinGeckoCoin[] = [];

  for (let page = 1; page <= 5; page++) {
    const url =
      `${COINGECKO_URL}/coins/markets` +
      `?vs_currency=usd&order=volume_desc&per_page=250&page=${page}`;

    const batch = await getJson<CoinGeckoCoin[]>(url);
    coins.push(...batch);

    if (batch.length < 250) break;

    await new Promise((resolve) => setTimeout(resolve, 1200));
  }

  return coins;
}

function matchCoin(
  symbol: string,
  markets: CoinGeckoCoin[],
): CoinGeckoCoin | undefined {
  const matches = markets.filter(
    (coin) => coin.symbol.toUpperCase() === symbol,
  );

  // Avoid ambiguous symbols: never guess which coin is correct.
  return matches.length === 1 ? matches[0] : undefined;
}

async function saveWatchlist(data: Watchlist): Promise<void> {
  const tempFile = `${WATCHLIST_FILE}.tmp`;

  await writeFile(tempFile, JSON.stringify(data, null, 2), "utf8");
  await rename(tempFile, WATCHLIST_FILE);
}

export async function discoverAssets(
  force = false,
): Promise<Watchlist> {
  const current = await readWatchlist();

  if (!force && !isRefreshDue(current.updatedAt)) {
    console.log("Discovery not due yet. Keeping existing watchlist.");
    return current;
  }

  console.log("Discovering Hyperliquid assets...");

  const [symbols, markets] = await Promise.all([
    discoverHyperliquidAssets(),
    getCoinGeckoMarkets(),
  ]);

  const existing = new Map(
    current.assets.map((asset) => [asset.symbol, asset]),
  );

  const accepted: WatchAsset[] = [];

  for (const symbol of symbols) {
    const coin = matchCoin(symbol, markets);

    if (!coin) continue;

    const marketCap = coin.market_cap ?? 0;
    const volume = coin.total_volume ?? 0;

    if (
      marketCap < MIN_MARKET_CAP_USD ||
      volume < MIN_VOLUME_USD
    ) {
      continue;
    }

    accepted.push({
      symbol,
      coinGeckoId: coin.id,
      marketCap,
      volume24h: volume,
      addedAt: existing.get(symbol)?.addedAt ?? new Date().toISOString(),
    });
  }

  accepted.sort((a, b) => b.volume24h - a.volume24h);

  const result: Watchlist = {
    updatedAt: new Date().toISOString(),
    assets: accepted.slice(0, MAX_ASSETS),
  };

  await saveWatchlist(result);

  console.log(`Discovery complete: ${result.assets.length} assets accepted.`);
  console.log(`Watchlist saved to ${WATCHLIST_FILE}`);

  return result;
}

if (process.argv[1]?.replace(/\\/g, "/").endsWith("/discover.ts")) {
  discoverAssets(process.argv.includes("--force")).catch((error) => {
    console.error("Discovery failed:", error);
    process.exitCode = 1;
  });
}
