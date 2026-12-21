
// METHOD · core logic of the Darkhorse agent
// Hyperliquid price + CoinGecko second-source validation.

import fetch from "node-fetch";

interface RequestData {
  address?: string;
  blockTag?: string;
}

interface HyperliquidMids {
  [coin: string]: string;
}

interface CoinGeckoPrice {
  [coinId: string]: {
    usd: number;
  };
}

/**
 * Fetch price from Hyperliquid.
 */
async function fetchHyperliquidPrice(coin: string): Promise<number> {
  const response = await fetch("https://api.hyperliquid.xyz/info", {
    method: "POST",
    headers: {
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      type: "allMids"
    })
  });

  if (!response.ok) {
    throw new Error(`Hyperliquid HTTP error: ${response.status}`);
  }

  const data = (await response.json()) as HyperliquidMids;
  const price = data[coin];

  if (!price) {
    throw new Error(`Hyperliquid missing price for ${coin}`);
  }

  const result = Number(price);

  if (!Number.isFinite(result) || result <= 0) {
    throw new Error("Invalid Hyperliquid price");
  }

  return result;
}

/**
 * Fetch price from CoinGecko.
 */
async function fetchCoinGeckoPrice(coinId: string): Promise<number> {
  const url =
    `https://api.coingecko.com/api/v3/simple/price?ids=${encodeURIComponent(coinId)}&vs_currencies=usd`;

  const response = await fetch(url);

  if (!response.ok) {
    throw new Error(`CoinGecko HTTP error: ${response.status}`);
  }

  const data = (await response.json()) as CoinGeckoPrice;
  const price = data[coinId]?.usd;

  if (price === undefined || !Number.isFinite(price) || price <= 0) {
    throw new Error(`CoinGecko missing or invalid price for ${coinId}`);
  }

  return price;
}

/**
 * Calculate confidence based on price agreement.
 */
function computeConfidence(priceA: number, priceB: number): number {
  const average = (priceA + priceB) / 2;

  if (average <= 0) {
    return 0.3;
  }

  const difference = Math.abs(priceA - priceB) / average;

  if (difference <= 0.02) return 0.9;
  if (difference <= 0.05) return 0.7;

  return 0.4;
}

/**
 * Main entry point used by test.ts.
 */
export async function run(requestJson: string) {
  let request: RequestData;

  try {
    request = JSON.parse(requestJson) as RequestData;
  } catch {
    return {
      error: "Invalid JSON request"
    };
  }

  if (!request.address) {
    return {
      error: "Missing address field in request"
    };
  }

  const coin = "BTC";
  const coinGeckoId = "bitcoin";

  let primaryPrice: number;

  try {
    primaryPrice = await fetchHyperliquidPrice(coin);
  } catch (error) {
    return {
      error: `Failed to get price from Hyperliquid: ${(error as Error).message}`
    };
  }

  let secondaryPrice: number;

  try {
    secondaryPrice = await fetchCoinGeckoPrice(coinGeckoId);
  } catch (error) {
    return {
      address: request.address,
      blockTag: request.blockTag ?? "latest",
      price: primaryPrice,
      confidence: 0.3,
      warning: `CoinGecko validation failed: ${(error as Error).message}`
    };
  }

  const confidence = computeConfidence(
    primaryPrice,
    secondaryPrice
  );

  return {
    address: request.address,
    blockTag: request.blockTag ?? "latest",
    price: primaryPrice,
    secondaryPrice,
    confidence,
    sources: ["Hyperliquid", "CoinGecko"]
  };
}
