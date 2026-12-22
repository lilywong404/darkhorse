
/*
 * DARKHORSE · MULTI-ASSET CRYPTO INTELLIGENCE
 * Hyperliquid + CoinGecko
 *
 * Features:
 * - Multi-coin monitoring
 * - Automatic token discovery every 3 days
 * - Meme coin discovery
 * - Persistent local watchlist
 * - Price validation
 * - Basic momentum signals
 */

import { readFile, writeFile } from "node:fs/promises";

interface Coin {
  id: string;
  symbol: string;
  name: string;
  category: string;
}

interface RequestData {
  address?: string;
  blockTag?: string;
  action?: string;
}

interface HyperliquidMids {
  [coin: string]: string;
}

interface MarketCoin {
  id: string;
  symbol: string;
  name: string;
  current_price: number;
  total_volume: number;
  market_cap: number;
}

interface Candle {
  t: number;
  T: number;
  o: string;
  c: string;
  h: string;
  l: string;
  v: string;
}

interface AgentResult {
  agent: string;
  date: string;
  totalScanned: number;
  results: Array<{
    coin: string;
    category: string;
    price?: number;
    secondaryPrice?: number;
    change24h?: number;
    confidence?: number;
    signal?: string;
    sources?: string[];
    warning?: string;
  }>;
  discovery?: {
    lastScan: string;
    newAssets: string[];
    totalWatchlist: number;
  };
  error?: string;
}

const WATCHLIST_FILE = "./watchlist.json";
const DISCOVERY_INTERVAL = 3 * 24 * 60 * 60 * 1000;

const INITIAL_COINS: Coin[] = [
  { id: "bitcoin", symbol: "BTC", name: "Bitcoin", category: "Major" },
  { id: "ethereum", symbol: "ETH", name: "Ethereum", category: "Major" },
  { id: "solana", symbol: "SOL", name: "Solana", category: "Major" },
  { id: "binancecoin", symbol: "BNB", name: "BNB", category: "Major" },
  { id: "ripple", symbol: "XRP", name: "XRP", category: "Major" },
  { id: "dogecoin", symbol: "DOGE", name: "Dogecoin", category: "Meme" },
  { id: "pepe", symbol: "PEPE", name: "Pepe", category: "Meme" },
  { id: "dogwifcoin", symbol: "WIF", name: "dogwifhat", category: "Meme" },
  { id: "bonk", symbol: "BONK", name: "Bonk", category: "Meme" },
  { id: "shiba-inu", symbol: "SHIB", name: "Shiba Inu", category: "Meme" },
  { id: "floki", symbol: "FLOKI", name: "Floki", category: "Meme" },
  { id: "avalanche-2", symbol: "AVAX", name: "Avalanche", category: "Altcoin" },
  { id: "chainlink", symbol: "LINK", name: "Chainlink", category: "Altcoin" },
  { id: "sui", symbol: "SUI", name: "Sui", category: "Altcoin" },
  { id: "cardano", symbol: "ADA", name: "Cardano", category: "Altcoin" }
];

interface Watchlist {
  coins: Coin[];
  lastDiscovery: number;
}

async function fetchJSON<T>(url: string): Promise<T> {
  const response = await fetch(url, {
    signal: AbortSignal.timeout(20000),
    headers: {
      "Accept": "application/json",
      "User-Agent": "Darkhorse-Agent/1.0"
    }
  });

  if (!response.ok) {
    throw new Error(`HTTP ${response.status}: ${url}`);
  }

  return await response.json() as T;
}

async function fetchHyperliquidMids(): Promise<HyperliquidMids> {
  const response = await fetch(
    "https://api.hyperliquid.xyz/info",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ type: "allMids" }),
      signal: AbortSignal.timeout(20000)
    }
  );

  if (!response.ok) {
    throw new Error(`Hyperliquid HTTP ${response.status}`);
  }

  return await response.json() as HyperliquidMids;
}

async function fetchCoinGeckoPrices(
  ids: string[]
): Promise<Record<string, { usd: number }>> {
  const uniqueIds = [...new Set(ids)];

  if (!uniqueIds.length) return {};

  const url =
    "https://api.coingecko.com/api/v3/simple/price" +
    `?ids=${encodeURIComponent(uniqueIds.join(","))}` +
    "&vs_currencies=usd";

  return await fetchJSON(url);
}

async function fetchMarketDiscovery(): Promise<MarketCoin[]> {
  const [general, memes] = await Promise.all([
    fetchJSON<MarketCoin[]>(
      "https://api.coingecko.com/api/v3/coins/markets" +
      "?vs_currency=usd&order=volume_desc&per_page=250&page=1"
    ),

    fetchJSON<MarketCoin[]>(
      "https://api.coingecko.com/api/v3/coins/markets" +
      "?vs_currency=usd&category=meme-token" +
      "&order=volume_desc&per_page=100&page=1"
    )
  ]);

  const combined = [...general, ...memes];

  const unique = new Map<string, MarketCoin>();

  for (const coin of combined) {
    if (
      coin.id &&
      coin.symbol &&
      coin.current_price > 0 &&
      coin.total_volume > 0
    ) {
      unique.set(coin.id, coin);
    }
  }

  return [...unique.values()];
}

async function loadWatchlist(): Promise<Watchlist> {
  try {
    const raw = await readFile(WATCHLIST_FILE, "utf8");
    const saved = JSON.parse(raw) as Watchlist;

    if (
      Array.isArray(saved.coins) &&
      typeof saved.lastDiscovery === "number"
    ) {
      return saved;
    }
  } catch {
    // First run or unavailable watchlist.
  }

  return {
    coins: [...INITIAL_COINS],
    lastDiscovery: 0
  };
}

async function saveWatchlist(
  watchlist: Watchlist
): Promise<void> {
  await writeFile(
    WATCHLIST_FILE,
    JSON.stringify(watchlist, null, 2),
    "utf8"
  );
}

async function discoverNewCoins(
  watchlist: Watchlist,
  mids: HyperliquidMids
): Promise<string[]> {
  const now = Date.now();

  if (now - watchlist.lastDiscovery < DISCOVERY_INTERVAL) {
    return [];
  }

  console.log("Darkhorse: Starting automatic token discovery...");

  try {
    const marketCoins = await fetchMarketDiscovery();

    const knownIds = new Set(
      watchlist.coins.map(coin => coin.id)
    );

    const knownSymbols = new Set(
      watchlist.coins.map(coin => coin.symbol.toUpperCase())
    );

    const newAssets: string[] = [];

    for (const market of marketCoins) {
      const symbol = market.symbol.toUpperCase();

      // Require a matching Hyperliquid market.
      if (!mids[symbol]) continue;

      if (
        knownIds.has(market.id) ||
        knownSymbols.has(symbol)
      ) continue;

      // Basic quality filter.
      if (
        market.total_volume < 100000 ||
        market.market_cap < 1000000
      ) continue;

      const coin: Coin = {
        id: market.id,
        symbol,
        name: market.name,
        category: "Discovered"
      };

      watchlist.coins.push(coin);
      knownIds.add(coin.id);
      knownSymbols.add(symbol);
      newAssets.push(symbol);
    }

    watchlist.lastDiscovery = now;

    console.log(
      `Discovery complete: ${newAssets.length} new assets`
    );

    return newAssets;

  } catch (error) {
    console.error("Discovery failed:", error);
    return [];
  }
}

async function fetch24hChange(
  coin: string
): Promise<number | undefined> {
  try {
    const endTime = Date.now();
    const startTime = endTime - 24 * 60 * 60 * 1000;

    const response = await fetch(
      "https://api.hyperliquid.xyz/info",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          type: "candleSnapshot",
          req: {
            coin,
            interval: "1h",
            startTime,
            endTime
          }
        }),
        signal: AbortSignal.timeout(15000)
      }
    );

    if (!response.ok) return undefined;

    const candles = await response.json() as Candle[];

    if (!Array.isArray(candles) || candles.length < 2) {
      return undefined;
    }

    const first = Number(candles[0].o);
    const last = Number(candles[candles.length - 1].c);

    if (first <= 0 || !Number.isFinite(last)) {
      return undefined;
    }

    return ((last - first) / first) * 100;

  } catch {
    return undefined;
  }
}

function computeConfidence(
  primary: number,
  secondary: number
): number {
  const average = (primary + secondary) / 2;

  if (average <= 0) return 0;

  const difference =
    Math.abs(primary - secondary) / average;

  if (difference <= 0.02) return 0.9;
  if (difference <= 0.05) return 0.7;

  return 0.4;
}

function generateSignal(
  change: number | undefined,
  confidence: number
): string {
  if (change === undefined || confidence < 0.7) {
    return "HOLD";
  }

  if (change >= 3) return "BUY";
  if (change <= -3) return "SELL";

  return "HOLD";
}

export async function run(
  requestJson: string
): Promise<AgentResult> {
  let request: RequestData = {};

  try {
    request = JSON.parse(requestJson) as RequestData;
  } catch {
    // Natural-language task requests are also accepted.
  }

  const date = new Date().toISOString();

  try {
    const watchlist = await loadWatchlist();

    const mids = await fetchHyperliquidMids();

    const newAssets = await discoverNewCoins(
      watchlist,
      mids
    );

    // Save the updated list locally.
    await saveWatchlist(watchlist);

    const supportedCoins = watchlist.coins.filter(
      coin => mids[coin.symbol] !== undefined
    );

    const coinIds = supportedCoins.map(coin => coin.id);

    const secondaryPrices =
      await fetchCoinGeckoPrices(coinIds);

    const results: AgentResult["results"] = [];

    // Limit concurrency to avoid excessive API requests.
    const batchSize = 5;

    for (
      let index = 0;
      index < supportedCoins.length;
      index += batchSize
    ) {
      const batch = supportedCoins.slice(
        index,
        index + batchSize
      );

      const batchResults = await Promise.all(
        batch.map(async coin => {
          const primaryPrice = Number(mids[coin.symbol]);
          const secondaryPrice =
            secondaryPrices[coin.id]?.usd;

          if (
            !Number.isFinite(primaryPrice) ||
            primaryPrice <= 0
          ) {
            return {
              coin: coin.symbol,
              category: coin.category,
              warning: "Invalid Hyperliquid price"
            };
          }

          if (
            secondaryPrice === undefined ||
            !Number.isFinite(secondaryPrice) ||
            secondaryPrice <= 0
          ) {
            return {
              coin: coin.symbol,
              category: coin.category,
              price: primaryPrice,
              sources: ["Hyperliquid"],
              warning: "CoinGecko validation unavailable"
            };
          }

          const confidence = computeConfidence(
            primaryPrice,
            secondaryPrice
          );

          const change24h =
            await fetch24hChange(coin.symbol);

          return {
            coin: coin.symbol,
            category: coin.category,
            price: primaryPrice,
            secondaryPrice,
            change24h,
            confidence,
            signal: generateSignal(
              change24h,
              confidence
            ),
            sources: ["Hyperliquid", "CoinGecko"]
          };
        })
      );

      results.push(...batchResults);
    }

    return {
      agent: "Darkhorse",
      date,
      totalScanned: results.length,
      results,
      discovery: {
        lastScan: new Date(
          watchlist.lastDiscovery
        ).toISOString(),
        newAssets,
        totalWatchlist: watchlist.coins.length
      }
    };

  } catch (error) {
    return {
      agent: "Darkhorse",
      date,
      totalScanned: 0,
      results: [],
      error: error instanceof Error
        ? error.message
        : String(error)
    };
  }
}
