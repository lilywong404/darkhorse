/*
 * RACE · drives your racer in the Elyra Arena: the weekly race on simulated capital and REAL prices.
 * Run it with: npm run race   (or 24/7 for free on GitHub: the Studio's “Put it online”)
 * Every few minutes, for each market, it takes a real snapshot (data.ts), asks your racer for a decision (racer.ts)
 * and sends the position it wants to the Arena, signed with your racer's own key (AGENT_KEY, testnet only).
 * The Arena executes it at the live market price. Your racer must be entered in this week's race (Arena garage).
 * You rarely need to change this file: make the racer faster by upgrading its parts.
 */
import { account, signMessage } from "./elyra-sdk/eth.js";
import { snapshot } from "./data.js";
import { decide } from "./racer.js";

const ARENA = process.env.ARENA_URL || "https://elyraprotocol.com/api/arena";
const MARKETS = ["BTC", "ETH", "SOL"];
const EVERY_MINUTES = 15;                          // how often your racer looks at the markets again
const key = process.env.AGENT_KEY;
if (!key) throw new Error("AGENT_KEY is missing: the private key of your racer's testnet-only wallet.");
const me = account(key);
const held: Record<string, number> = {};
const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));
console.log(`Racer ${me.address} on the grid · markets ${MARKETS.join(", ")} · every ${EVERY_MINUTES} min`);

// the heartbeat: tells the Arena the racer is running (and why it did not trade, if something failed),
// so the Arena page can show it next to your racer's name
async function ping(status: string) {
  const ts = Date.now();
  const message = `Elyra Arena ping\nracer: ${me.address.toLowerCase()}\nts: ${ts}`;
  try {
    const r = await fetch(ARENA, { method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "ping", racer: me.address, ts, status: status.slice(0, 160), signature: signMessage(me, message) }) });
    if (!r.ok) { const j = await r.json().catch(() => ({})) as { error?: string }; console.log(`Arena: ${j.error ?? r.status}`); }
  } catch (e) { console.log(`Arena not reachable: ${(e as Error).message}`); }
}

async function send(market: string, target: number, reason: string) {
  const ts = Date.now();
  const message = `Elyra Arena order\nracer: ${me.address.toLowerCase()}\nmarket: ${market}\ntarget: ${target}\nts: ${ts}`;
  const r = await fetch(ARENA, { method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action: "order", racer: me.address, market, target, ts, reason, signature: signMessage(me, message) }) });
  const j = await r.json().catch(() => ({})) as { error?: string; fill?: { price: number; equity: number } };
  if (!r.ok) { console.log(`${market}: not executed · ${j.error ?? r.status}`); return false; }
  console.log(`${market}: now ${target > 0 ? "long" : target < 0 ? "short" : "flat"} ${Math.abs(target)} at ${j.fill?.price} · equity ${j.fill?.equity}`);
  return true;
}

await ping("started");
for (;;) {
  let problem = "";
  for (const market of MARKETS) {
    try {
      const d = await decide(await snapshot(market));
      const size = Math.max(0, Math.min(1, Number(d.size) || 0));
      const target = Math.round((d.action === "long" ? size : d.action === "short" ? -size : 0) * 100) / 100;
      if (held[market] === target) continue;
      if (await send(market, target, d.reason)) held[market] = target;
      await sleep(61_000);                          // the Arena takes one order a minute
    } catch (e) { console.log(`${market}: ${(e as Error).message}`); problem ||= `${market}: ${(e as Error).message}`; }
  }
  await ping(problem ? `error: ${problem}` : "ok");
  await sleep(EVERY_MINUTES * 60_000);
}
