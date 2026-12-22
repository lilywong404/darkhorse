/*
 * TELEMETRY · every decision with its inputs, and its outcome when the next round arrives.
 * The file journal.jsonl contains one JSON line per decision.  The first line of a
 * decision contains the decision itself and a placeholder for the outcome.  When the
 * next round is processed we read the last line, compute the profit or loss based
 * on the current price, and overwrite that line with the outcome.
 */
import { appendFile, readFile, writeFile } from "node:fs/promises";
import type { Decision, Snapshot } from "./racer.js";

/**
 * Append a decision to the journal and, if there is a previous decision, compute
 * its outcome using the current price.
 */
export async function record(snap: Snapshot, d: Decision) {
  const file = "journal.jsonl";
  const now = new Date().toISOString();
  const lastPrice = snap.candles[snap.candles.length - 1]?.c ?? null;

  // 1. Read the current journal to see if we have a previous decision.
  let lines: string[] = [];
  try {
    const data = await readFile(file, { encoding: "utf8" });
    lines = data.trim().split("\n");
  } catch {
    // file may not exist yet – start with an empty array
  }

  // 2. If there is a previous decision, compute its outcome and rewrite that line.
  if (lines.length > 0) {
    const prev = JSON.parse(lines[lines.length - 1]);
    if (prev.outcome === undefined) {
      const entryPrice = prev.price;
      const size = prev.size;
      const leverage = prev.leverage ?? 1;
      let outcome = 0;
      if (prev.action === "long") {
        outcome = (lastPrice - entryPrice) * size * leverage;
      } else if (prev.action === "short") {
        outcome = (entryPrice - lastPrice) * size * leverage;
      }
      prev.outcome = outcome;
      lines[lines.length - 1] = JSON.stringify(prev);
      await writeFile(file, lines.join("\n") + "\n", { encoding: "utf8" });
    }
  }

  // 3. Append the new decision with a placeholder for the outcome.
  const entry = {
    at: now,
    asset: snap.asset,
    price: lastPrice,
    action: d.action,
    size: d.size,
    stop: d.stop,
    take: d.take,
    reason: d.reason,
    leverage: d.leverage,
  };
  await appendFile(file, JSON.stringify(entry) + "\n", { encoding: "utf8" });
}
