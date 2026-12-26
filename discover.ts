async function getCoinGeckoMarkets(): Promise<CoinGeckoCoin[]> {
  const url =
    `${COINGECKO_URL}/coins/markets` +
    `?vs_currency=usd&order=volume_desc&per_page=250&page=1`;

  for (let attempt = 1; attempt <= 4; attempt++) {
    const response = await fetch(url, {
      signal: AbortSignal.timeout(20_000),
      headers: { "Content-Type": "application/json" },
    });

    if (response.ok) {
      return response.json() as Promise<CoinGeckoCoin[]>;
    }

    if (response.status !== 429 || attempt === 4) {
      throw new Error(`CoinGecko HTTP ${response.status}`);
    }

    const retryAfter = response.headers.get("Retry-After");
    const retrySeconds = retryAfter
      ? Number(retryAfter)
      : NaN;

    const delayMs = Number.isFinite(retrySeconds)
      ? Math.min(Math.max(retrySeconds * 1000, 5000), 60_000)
      : attempt * 15_000;

    console.warn(
      `CoinGecko rate limited. Retry ${attempt}/3 in ${delayMs / 1000}s`,
    );

    await new Promise((resolve) => setTimeout(resolve, delayMs));
  }

  throw new Error("CoinGecko market request failed.");
}
