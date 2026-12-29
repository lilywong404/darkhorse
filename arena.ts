
/*
 * RACE · Darkhorse Arena engine
 * Scans BTC, ETH and SOL every 5 minutes.
 * Practice/race mode only. No external live trading.
 */

import { account, signMessage } from "./elyra-sdk/eth.js";
import { snapshot } from "./data.js";
import { decide } from "./racer.js";

const ARENA =
  process.env.ARENA_URL ||
  "https://elyraprotocol.com/api/arena";

const MARKETS = ["BTC", "ETH", "SOL"];
const EVERY_MINUTES = 5;
const key = process.env.AGENT_KEY;

if (!key) {
  throw new Error(
    "AGENT_KEY is missing: the private key of your racer's testnet-only wallet."
  );
}

const me = account(key);
const held: Record<string, number> = {};

const sleep = (ms: number) =>
  new Promise(resolve => setTimeout(resolve, ms));

console.log(
  `Darkhorse active · ${me.address} · markets ${MARKETS.join(", ")} · scan every ${EVERY_MINUTES} min`
);

async function ping(status: string) {
  const ts = Date.now();

  const message =
    `Elyra Arena ping\n` +
    `racer: ${me.address.toLowerCase()}\n` +
    `ts: ${ts}`;

  try {
    const response = await fetch(ARENA, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "ping",
        racer: me.address,
        ts,
        status: status.slice(0, 160),
        signature: signMessage(me, message)
      })
    });

    if (!response.ok) {
      const result = await response.json().catch(() => ({})) as {
        error?: string;
      };

      console.log(
        `Arena ping error: ${result.error ?? response.status}`
      );
    }
  } catch (error) {
    console.log(
      `Arena not reachable: ${(error as Error).message}`
    );
  }
}

async function send(
  market: string,
  target: number,
  reason: string
): Promise<boolean> {
  const ts = Date.now();

  const message =
    `Elyra Arena order\n` +
    `racer: ${me.address.toLowerCase()}\n` +
    `market: ${market}\n` +
    `target: ${target}\n` +
    `ts: ${ts}`;

  const response = await fetch(ARENA, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      action: "order",
      racer: me.address,
      market,
      target,
      ts,
      reason,
      signature: signMessage(me, message)
    })
  });

  const result = await response.json().catch(() => ({})) as {
    error?: string;
    fill?: {
      price: number;
      equity: number;
    };
  };

  if (!response.ok) {
    console.log(
      `${market}: ORDER FAILED · ${result.error ?? response.status}`
    );
    return false;
  }

  console.log(
    `${market}: ORDER ACCEPTED · ` +
    `${target > 0 ? "LONG" : target < 0 ? "SHORT" : "FLAT"} ` +
    `${Math.abs(target)} · price ${result.fill?.price ?? "n/a"} · ` +
    `equity ${result.fill?.equity ?? "n/a"}`
  );

  return true;
}

await ping("Darkhorse started");

let cycle = 0;

for (;;) {
  cycle++;

  console.log(`\n========== SCAN ${cycle} ==========`);

  let problem = "";

  for (const market of MARKETS) {
    try {
      const marketSnapshot = await snapshot(market, "5m");
      const decision = await decide(marketSnapshot);

      const size = Math.max(
        0,
        Math.min(1, Number(decision.size) || 0)
      );

      const target =
        Math.round(
          (
            decision.action === "long"
              ? size
              : decision.action === "short"
                ? -size
                : 0
          ) * 100
        ) / 100;

      console.log(
        `${market}: DECISION=${decision.action.toUpperCase()} ` +
        `STRENGTH=${decision.strength.toFixed(2)} ` +
        `SIZE=${size.toFixed(2)} ` +
        `TARGET=${target}`
      );

      console.log(`${market}: REASON=${decision.reason}`);

      if (held[market] === target) {
        console.log(
          `${market}: unchanged from last accepted target`
        );
        continue;
      }

      if (target === 0 && held[market] === undefined) {
        console.log(
          `${market}: no local position change; skipping unnecessary FLAT order`
        );
        continue;
      }

      const accepted = await send(
        market,
        target,
        decision.reason
      );

      if (accepted) {
        held[market] = target;
      }

      await sleep(61_000);

    } catch (error) {
      const message = (error as Error).message;

      console.log(`${market}: ERROR · ${message}`);
      problem ||= `${market}: ${message}`;
    }
  }

  await ping(
    problem
      ? `error: ${problem}`
      : `scan ${cycle} completed`
  );

  console.log(
    `========== WAIT ${EVERY_MINUTES} MIN ==========\n`
  );

  await sleep(EVERY_MINUTES * 60_000);
}
