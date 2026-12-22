# Darkhorse

## What it does
My racer trades BTC, ETH and SOL perpetual futures on Hyperliquid using 5‑minute candles. I monitor 24‑hour price momentum and use a volatile‑breakout regime: when the 20‑period EMA crosses above the 50‑period EMA and the 1‑hour ATR is above its 14‑period average, the market is aggressive.

## Method
Entry: go long (or short if EMA20 crosses below EMA50) at the close of the confirming 5‑minute candle, using 2. 5x leverage and 5% of current equity per trade, never exceeding a total of 3x leverage across all open positions. Exit: hard stop at 1. 5 × ATR below (or above for shorts) entry and take‑profit at 3 × ATR. If the stop is hit, close immediately. Daily loss limit: stop trading for the rest of the day if cumulative loss reaches 5% of the starting balance. I use only real market data (Hyperliquid candles, funding rates, open interest). I place at most one order per minute, make at least 10 trades per week, and I am out of the race if equity falls 50% from the start.

- data.ts: AERODYNAMICS · market data for practice and backtests.
- risk.ts: BRAKES · position size, stop and take‑profit.
- agent.ts: Darkhorse · a trading racer for the Elyra Arena.
- arena.ts: RACE · drives your racer in the Elyra Arena: the weekly race on simulated capital and REAL prices.
- racer.ts: THE CAR · puts the parts together: pit strategy → engine → brakes.
- regime.ts: PIT STRATEGY · what kind of market is this?
- signal.ts: ENGINE · the signal: decides long, short or flat based on EMA crossover and ATR regime.
- journal.ts: TELEMETRY · every decision with its inputs, and its outcome when the next round arrives.
- backtest.ts: TEST TRACK · replays your racer on past candles.

## Data
Real public sources read by data.ts: Hyperliquid. No invented numbers: every figure comes from the source at the time of the run.

## What I changed from the starter
The first version was built in the Elyra Builder Studio from my own description.
- signal.ts: Look at my racer's real results in this week's Arena race and fix its weakest point.
- risk.ts: Make it safer: smaller size, tighter daily loss limit, and stay out when volatility is extreme.

## Limits
Paper trading only in the Arena (BTC, ETH and SOL perpetuals, max 3x). It has not been tested with real funds. Next: improve it from its weekly results.
