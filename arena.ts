/*
 * RACE · Darkhorse Arena engine
 * Scans BTC, ETH and SOL on a five-minute start-to-start schedule.
 * Practice/race mode only. No external live trading.
 */

import { account, signMessage } from "./elyra-sdk/eth.js";
import { multiTimeframeSnapshot } from "./data.js";
import { decide } from "./racer.js";

const ARENA =
  process.env.ARENA_URL ||
  "https://elyraprotocol.com/api/arena";

const MARKETS = ["BTC", "ETH", "SOL"];
const EVERY_MINUTES = 5;
const SCAN_INTERVAL_MS = EVERY_MINUTES * 60_000;
const key = process.env.AGENT_KEY;

if (!key) {
  throw new Error(
    "AGENT_KEY is missing: the private key of your racer's testnet-only wallet."
  );
}

const me = account(key);

// This cache is process-local. It avoids duplicate targets during one
// running job, but it is NOT an authoritative record of Arena positions.
// Do not persist it as a position ledger without a documented Arena
// position/read endpoint and verified order semantics.
const held: Record<string, number> = {};
const pendingTargets: Record<string, { target: number; confirmations: number }> = {};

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
      }),
      signal: AbortSignal.timeout(20_000)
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
    }),
    signal: AbortSignal.timeout(20_000)
  });

  const result = await response.json().catch(() => ({})) as {
    error?: string;
    fill?: {
      price: number;
      equity: number;
    };
  };

  const errorMessage = result.error ?? "";

  // Elyra can report an idempotent no-op as an error response when the
  // racer already holds the requested absolute target. Treat only this
  // exact semantic response as confirmed state, not as a failed order.
  if (errorMessage.toLowerCase().includes("already holds that position")) {
    console.log(market + ": target already active · " + target);
    return true;
  }

  if (!response.ok || errorMessage) {
    console.log(market + ": ORDER FAILED · " + (errorMessage || response.status));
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
// Anchor scans to the start time so the market-processing duration does
// not accumulate into the five-minute interval.
let nextScanAt = Date.now();

for (;;) {
  cycle++;

  console.log(`\n========== SCAN ${cycle} ==========`);

  let problem = "";

  for (const market of MARKETS) {
    try {
      const marketSnapshot = await multiTimeframeSnapshot(market);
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
        delete pendingTargets[market];
        console.log(
          `${market}: unchanged from last accepted target`
        );
        continue;
      }

      const previousTarget = held[market];
      const needsConfirmation =
        target !== 0 &&
        (
          previousTarget === undefined ||
          (
            previousTarget !== 0 &&
            Math.sign(previousTarget) !== Math.sign(target)
          )
        );

      if (needsConfirmation) {
        const pending = pendingTargets[market];

        if (pending?.target === target) {
          pending.confirmations++;
        } else {
          pendingTargets[market] = { target, confirmations: 1 };
        }

        if (pendingTargets[market].confirmations < 2) {
          console.log(
            `${market}: waiting for a second consecutive signal before opening/reversing`
          );
          continue;
        }
      } else {
        delete pendingTargets[market];
      }

      // On process restart the local cache is empty. Reassert the absolute
      // target once so Arena can reconcile an existing position; a confirmed
      // "already holds that position" response is treated as success.
      const accepted = await send(
        market,
        target,
        decision.reason
      );

      if (accepted) {
        held[market] = target;
        delete pendingTargets[market];
      }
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

  // Schedule the next scan five minutes after this cycle STARTED.
  // If a cycle overruns, skip missed slots instead of firing rapid
  // catch-up scans and creating unnecessary order churn.
  nextScanAt += SCAN_INTERVAL_MS;

  if (nextScanAt <= Date.now()) {
    const missedSlots =
      Math.floor((Date.now() - nextScanAt) / SCAN_INTERVAL_MS) + 1;
    nextScanAt += missedSlots * SCAN_INTERVAL_MS;
    console.log(
      `Scan overran its slot; skipped ${missedSlots} missed interval(s).`
    );
  }

  const waitMs = Math.max(0, nextScanAt - Date.now());

  console.log(
    `========== WAIT ${Math.ceil(waitMs / 1000)}s UNTIL NEXT SCAN ==========\n`
  );

  await sleep(waitMs);
}
