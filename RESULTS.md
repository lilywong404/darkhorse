# Darkhorse 2.0 — Test Results

**Date:** 2026-12-29  
**Version:** 2.0.0  
**Test scope:** automated code validation (not a profitability claim)

## Automated validation

- TypeScript typecheck: PASS in the recorded GitHub Actions validation run.
- Deterministic unit tests: PASS in the recorded GitHub Actions validation run.
- Unit test scenarios: 5.
- Failed unit test scenarios: 0.

The five deterministic, network-free scenarios cover:
1. Bullish market-regime classification.
2. Missing higher-timeframe data handling.
3. Rejection when higher-timeframe trends disagree.
4. Risk rejection when estimated trading costs make the setup unattractive.
5. Acceptance of a setup that passes the modeled cost-efficiency checks.

## Trading performance

No verified, current Darkhorse 2.0 backtest or forward-practice PnL, win rate, profit factor, expectancy or drawdown is published in this report. Those figures are intentionally omitted until they can be reproduced from dated trade/fill records.

The current historical backtest has limitations: it does not yet fully reproduce the Arena's multi-timeframe 5m strategy and excludes historical funding costs. Its output must not be presented as proof of Arena-equivalent performance.

## Next validation steps

- Run a fresh test job from the Elyra Builder Dashboard.
- Run and record a reproducible Darkhorse 2.0 backtest and practice session.
- Record sample size, date range, net PnL after fees/slippage, win rate, profit factor, expectancy and maximum drawdown.
- Compare estimated costs with actual Arena fill costs where available.

**Important:** Passing code tests confirms only that the tested code checks passed. It does not establish profitability or guarantee future results.
