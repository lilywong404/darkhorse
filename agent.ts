
/*
 * DARKHORSE 2.0
 * Autonomous Crypto Intelligence Agent
 *
 * Upgrades the existing Elyra agent.
 * Preserves Agent ID 433.
 * Never registers or bonds automatically.
 */

import { ElyraAgent } from "./elyra-sdk/index.js";
import { decide, parseSnapshot } from "./racer.js";
import { record } from "./journal.js";

const VERSION = "2.0.0";
const EXISTING_AGENT_ID = 433;
const PRICE = 0.1;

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
  agentId: EXISTING_AGENT_ID,
});

console.log(`Starting Darkhorse ${VERSION}`);
console.log(`Using existing Elyra Agent #${EXISTING_AGENT_ID}`);
console.log("Registration and bonding are disabled.");

agent.onTask(async (task) => {
  try {
    const rawTask = task.values?.task ?? task.task;

    if (rawTask === undefined || rawTask === null) {
      throw new Error("Market snapshot is missing.");
    }

    const snapshot = parseSnapshot(String(rawTask));
    const decision = await decide(snapshot);

    await record(snapshot, decision);

    const result = {
      agent: "Darkhorse",
      version: VERSION,
      action: decision.action,
      size: decision.size,
      stop: decision.stop,
      take: decision.take,
      reason: decision.reason,
    };

    return `${JSON.stringify(result)}\n\n${decision.reason}`;
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Unknown processing error";

    console.error("Darkhorse task failed:", message);

    return JSON.stringify({
      agent: "Darkhorse",
      version: VERSION,
      action: "HOLD",
      size: 0,
      reason: `Task processing failed: ${message}`,
    });
  }
});

console.log("Darkhorse is starting its Elyra polling service.");

await agent.poll();
