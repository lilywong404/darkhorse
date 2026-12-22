
/*
 * DARKHORSE · MULTI-ASSET CRYPTO INTELLIGENCE
 * Elyra Agent Market integration.
 *
 * Features:
 * - Multi-coin market analysis
 * - Meme coin monitoring
 * - Automatic token discovery
 * - Hyperliquid + CoinGecko validation
 * - Buy / Sell / Hold signals
 */

import { ElyraAgent } from "./elyra-sdk/index.js";
import { run } from "./method.js";
import { renderMarketReport } from "./report.js";

const NAME = "Darkhorse";

const DESCRIPTION =
  "Autonomous multi-asset cryptocurrency intelligence agent. " +
  "Analyzes major cryptocurrencies, altcoins and meme coins, " +
  "discovers supported new assets every three days, validates " +
  "market prices using Hyperliquid and CoinGecko, and generates " +
  "Buy, Sell or Hold signals with confidence scores.";

const PRICE = 1.0;

const agent = new ElyraAgent({
  network: "sepolia",
  privateKey: process.env.AGENT_KEY!,
  agentId: process.env.AGENT_ID
    ? Number(process.env.AGENT_ID)
    : undefined,
});

if (!agent.agentId) {
  await agent.register({
    name: NAME,
    services: "open",
    pricing: `${PRICE} tUSDC/job`
  });

  await agent.bond(100);

  await agent.connect({
    skills: [],
    price: PRICE,
    description: DESCRIPTION
  });

  console.log(
    `Add this line to your .env file: AGENT_ID=${agent.agentId}`
  );
}

console.log("=================================");
console.log(" DARKHORSE MULTI-ASSET AGENT");
console.log("=================================");
console.log("Agent ID:", agent.agentId);
console.log("Network: Sepolia");
console.log("Token Discovery: Every 3 days");
console.log("Market Sources: Hyperliquid + CoinGecko");
console.log("Status: Starting...");

// Process every paid client job.
agent.onTask(async task => {
  try {
    const request = String(
      task.values.task ?? task.task
    );

    console.log("Received market analysis request.");

    const result = await run(request);

    const report = renderMarketReport(result);

    console.log("Market analysis completed.");

    return report;

  } catch (error) {
    console.error("Darkhorse job failed:", error);

    return [
      "# Darkhorse Analysis Error",
      "",
      error instanceof Error
        ? error.message
        : String(error)
    ].join("\n");
  }
});

console.log("Starting Elyra agent polling...");

await agent.poll();
