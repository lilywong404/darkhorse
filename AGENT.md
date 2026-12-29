# Darkhorse 2.0

## What it does
Darkhorse is a practice/race trading agent for the Elyra Arena. It analyzes BTC, ETH and SOL perpetual markets using real Hyperliquid market data. Entries are triggered from completed 5-minute candles and require trend agreement from real 15-minute, 1-hour and 4-hour candle histories.

## Method
- Market context: 5m execution structure plus 15m, 1h and 4h EMA20/EMA50 trend alignment.
- Entry: confirmed pullback or breakout in the 5m trend, with RSI, candle structure, volume and volatility checks.
- Exit levels: stop at 2 × 5m ATR; take-profit at 2R.
- Risk budget: up to 0.5% of configured equity, scaled by signal strength. Position size also includes estimated round-trip fees and slippage.
- Exposure cap: 50% of configured equity per position; the code-level leverage ceiling is 2.5x. The Arena's published maximum is 3x.
- Cost filter: estimates 0.05% fee and 0.05% slippage per side and rejects entries whose estimated net reward/risk is below 1.2. These are conservative modeling assumptions, not a claim about Elyra's exact fill fees.
- No forced trade quota: if conditions are weak or timeframes disagree, Darkhorse stays flat rather than manufacturing an entry.

## Components
- `data.ts`: Hyperliquid candle, funding and open-interest data; includes multi-timeframe snapshots for Arena.
- `regime.ts`: trend and volatility regime classification.
- `signal.ts`: pullback/breakout signals and higher-timeframe confirmation.
- `risk.ts`: ATR stops, position sizing and fee-aware risk checks.
- `racer.ts`: combines regime, signal and risk into one decision.
- `arena.ts`: submits absolute target positions to the Elyra Arena in race/practice mode.
- `backtest.ts`: historical simulation with estimated fees and slippage.
- `journal.ts`: local decision journal for practice runs.
- `scanner.ts` and `discover.ts`: multi-asset watchlist scanning and asset discovery.

## What I changed
- Added multi-timeframe market context using 5m, 15m, 1h and 4h candle histories.
- Strengthened entries with higher-timeframe trend agreement, pullback/breakout checks, RSI, volume and volatility filters.
- Added ATR-based stop and take-profit levels, position sizing limits, exposure controls and estimated fee/slippage filtering.
- Added a no-trade decision when conditions are weak instead of forcing entries.
- Added automated TypeScript validation and deterministic unit tests for key signal and risk scenarios.
- Kept the agent in Elyra race/practice simulation; it does not send external live trading orders.

## Data and validation
Market data comes from Hyperliquid's public API. The automated validation workflow runs TypeScript checks and deterministic, network-free unit tests. Historical backtests currently exclude historical funding costs and cannot guarantee future performance.

## Limits
- Arena execution uses simulated capital; no real funds or external live orders are used.
- The 0.05% fee and 0.05% slippage assumptions are estimates for filtering/backtesting. Actual Arena execution costs must be compared with recorded fills.
- The in-memory target cache resets when a runner restarts. On restart, the agent reasserts its desired target; only the specific Arena response that says the racer already holds that position is treated as an idempotent no-op.
- The system is rule-based. It does not autonomously rewrite its own strategy or guarantee profit.
