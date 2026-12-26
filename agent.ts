
/*
 * DARKHORSE 2.0
 * Existing Elyra Agent Integration
 *
 * Preserves Agent ID 433.
 * Never registers or bonds automatically.
 * Polling is disabled unless explicitly enabled.
 */

import { ElyraAgent } from "./elyra-sdk/index.js";
import { decide, parseSnapshot } from "./racer.js";
import { record } from "./journal.js";

const VERSION = "2.0.0";
const EXISTING_AGENT_ID = 433;

const privateKey = process.env.AGENT_KEY;
const configuredId = Number(process.env.AGENT_ID);

if (!privateKey) {
  throw new Error("Missing AGENT_KEY environment variable.");
}

if (configuredId !== EXISTING_AGENT_ID) {
  throw new Error(
    `Agent identity mismatch. Expected AGENT_ID=${EXISTING_AGENT_ID}.`
  );
}

const agent = new ElyraAgent({
  network: "sepolia",
  privateKey,
  agentId: EXISTING_AGENT_ID
});

console.log(`Darkhorse ${VERSION}`);
console.log(`Existing Elyra Agent #${EXISTING_AGENT_ID}`);
console.log("Registration: DISABLED");
console.log("Bonding: DISABLED");

agent.onTask(async task => {
  try {
    const rawTask = task.values?.task ?? task.task;

    if (!rawTask) {
      throw new Error("Market snapshot is missing.");
    }

    const market = parseSnapshot(String(rawTask));
    const decision = await decide(market);

    await record(market, decision);

    return JSON.stringify({
      agent: "Darkhorse",
      version: VERSION,
      agentId: EXISTING_AGENT_ID,
      action: decision.action.toUpperCase(),
      size: decision.size,
      stop: decision.stop,
      take: decision.take,
      reason: decision.reason
    });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Unknown processing error";

    console.error("Task failed:", message);

    return JSON.stringify({
      agent: "Darkhorse",
      version: VERSION,
      agentId: EXISTING_AGENT_ID,
      action: "HOLD",
      size: 0,
      reason: `Task processing failed: ${message}`
    });
  }
});

if (process.env.ELYRA_POLL_ENABLED !== "true") {
  console.log("Elyra polling is disabled. Safe mode active.");
} else {
  console.log("Elyra polling enabled. Paid jobs may trigger on-chain delivery.");
  await agent.poll();
}
