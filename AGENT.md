# Darkhorse

## What it does

Darkhorse is a multi-asset quantitative cryptocurrency signal agent. It analyzes major cryptocurrencies, altcoins, and meme coins to generate Buy, Sell, or Hold signals with confidence scores. Its coverage includes BTC, ETH, SOL, BNB, XRP, DOGE, AVAX, LINK, SUI, ADA, PEPE, WIF, BONK, SHIB, and FLOKI when supported by connected market data sources. Darkhorse aims to help users identify market opportunities across different crypto sectors instead of focusing on only one or two assets.

## Method

1. Retrieve available cryptocurrency market data from Hyperliquid.
2. Check multiple assets across major coins, altcoins, and meme coin categories.
3. Collect price movements, historical candles, and available market indicators.
4. Validate primary price information using CoinGecko as a secondary source.
5. Analyze market momentum, volatility, trading activity, and market conditions.
6. Evaluate each supported asset independently.
7. Generate Buy, Sell, or Hold signals with confidence scores.
8. Return structured results that can be reviewed and tested.

## Data

Hyperliquid is the primary source for market prices, candles, and available trading information. CoinGecko provides secondary price validation and broader cryptocurrency market information. The watchlist covers major assets such as BTC, ETH, SOL, BNB, and XRP; altcoins such as AVAX, LINK, SUI, and ADA; and meme coins such as DOGE, PEPE, WIF, BONK, SHIB, and FLOKI. Actual coverage depends on asset availability, API support, and configured market pairs. Data is retrieved when the agent runs and refreshed according to API availability and execution settings.

## What I changed from the starter

I expanded the original agent concept from a limited cryptocurrency analysis tool into a multi-asset signal system. I added broader asset coverage, including major cryptocurrencies, altcoins, and meme coins. I also developed the market data validation approach using Hyperliquid as the primary source and CoinGecko as a secondary source. The analysis structure is designed to evaluate assets individually and produce consistent Buy, Sell, or Hold outputs with confidence scores.

## Limits

Darkhorse cannot guarantee profitable trades or predict market movements with certainty. Meme coins can experience extreme volatility, sudden liquidity changes, and rapid price movements. Some assets may not be available through the connected APIs or configured markets. Secondary price validation does not guarantee that all market data is accurate or synchronized. Future improvements will focus on expanding asset coverage, improving technical indicators, adding historical backtesting, tracking signal performance, and improving risk analysis.
