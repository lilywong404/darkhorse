
import { appendFile } from "node:fs/promises";
import type { Decision, Snapshot } from "./racer.js";

type JournalEntry = {
  schemaVersion: 2;
  id: string;
  at: string;
  asset: string;
  interval: string;
  candleTime: number;
  price: number;
  action: Decision["action"];
  size: number;
  stop: number | null;
  take: number | null;
  reason: string;
};

export async function record(
  snap: Snapshot,
  decision: Decision
): Promise<JournalEntry> {
  const lastCandle = snap.candles.at(-1);

  if (!lastCandle) {
    throw new Error(`Cannot journal ${snap.asset}: no candle data.`);
  }

  if (
    !Number.isFinite(lastCandle.c) ||
    lastCandle.c <= 0 ||
    !Number.isFinite(lastCandle.t)
  ) {
    throw new Error(`Invalid latest candle for ${snap.asset}.`);
  }

  if (
    !Number.isFinite(decision.size) ||
    decision.size < 0
  ) {
    throw new Error(`Invalid position size for ${snap.asset}.`);
  }

  const now = new Date();
  const asset = snap.asset.toUpperCase();

  const entry: JournalEntry = {
    schemaVersion: 2,
    id: `${asset}-${snap.interval}-${lastCandle.t}-${now.getTime()}`,
    at: now.toISOString(),
    asset,
    interval: snap.interval,
    candleTime: lastCandle.t,
    price: lastCandle.c,
    action: decision.action,
    size: decision.size,
    stop: decision.stop,
    take: decision.take,
    reason: decision.reason
  };

  const file = process.env.JOURNAL_FILE || "journal.jsonl";

  await appendFile(
    file,
    JSON.stringify(entry) + "\n",
    { encoding: "utf8" }
  );

  console.log(`Journal saved: ${entry.id}`);

  return entry;
}
