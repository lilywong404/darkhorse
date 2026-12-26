
import { appendFile, mkdir } from "node:fs/promises";
import { dirname } from "node:path";
import type { Decision, Snapshot } from "./racer.js";

const JOURNAL_FILE = process.env.JOURNAL_FILE ?? "journal.jsonl";

export type JournalEntry = {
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
  funding: number | null;
  openInterest: number | null;
};

export async function record(
  snapshot: Snapshot,
  decision: Decision
): Promise<JournalEntry> {
  const latest = snapshot.candles.at(-1);

  if (!latest || !Number.isFinite(latest.c) || latest.c <= 0) {
    throw new Error("Cannot journal a snapshot without a valid price.");
  }

  const entry: JournalEntry = {
    id: `${snapshot.asset}-${snapshot.interval}-${latest.t}-${Date.now()}`,
    at: new Date().toISOString(),
    asset: snapshot.asset.toUpperCase(),
    interval: snapshot.interval,
    candleTime: latest.t,
    price: latest.c,
    action: decision.action,
    size: decision.size,
    stop: decision.stop,
    take: decision.take,
    reason: decision.reason,
    funding: snapshot.funding ?? null,
    openInterest: snapshot.openInterest ?? null
  };

  await mkdir(dirname(JOURNAL_FILE), { recursive: true }).catch(error => {
    if (JOURNAL_FILE.includes("/") || JOURNAL_FILE.includes("\\")) {
      throw error;
    }
  });

  await appendFile(
    JOURNAL_FILE,
    JSON.stringify(entry) + "\n",
    { encoding: "utf8" }
  );

  return entry;
}
