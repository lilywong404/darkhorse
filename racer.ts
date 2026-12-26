
import { regimeOf } from "./regime.js";
import { signal } from "./signal.js";
import { sizeAndStops } from "./risk.js";

export type Candle = {
  t: number;
  o: number;
  h: number;
  l: number;
  c: number;
  v: number;
};

export type Snapshot = {
  asset: string;
  interval: string;
  candles: Candle[];
  funding?: number;
  openInterest?: number;
};

export type Decision = {
  action: "long" | "short" | "flat";
  size: number;
  stop: number | null;
  take: number | null;
  reason: string;
};

export function parseSnapshot(text: string): Snapshot {
  const start = text.indexOf("{");

  const parsed = JSON.parse(
    start >= 0 ? text.slice(start) : text
  ) as Partial<Snapshot> & { closes?: number[] };

  const candles =
    parsed.candles ??
    (parsed.closes ?? []).map((price, index) => ({
      t: index,
      o: price,
      h: price,
      l: price,
      c: price,
      v: 0
    }));

  if (
    !Array.isArray(candles) ||
    candles.some(c =>
      !Number.isFinite(c.t) ||
      !Number.isFinite(c.o) ||
      !Number.isFinite(c.h) ||
      !Number.isFinite(c.l) ||
      !Number.isFinite(c.c) ||
      !Number.isFinite(c.v) ||
      c.h < c.l ||
      c.h < Math.max(c.o, c.c) ||
      c.l > Math.min(c.o, c.c) ||
      c.v < 0
    )
  ) {
    throw new Error("Invalid candle data in market snapshot.");
  }

  return {
    asset: String(parsed.asset ?? "BTC"),
    interval: String(parsed.interval ?? "4h"),
    candles,
    funding: parsed.funding,
    openInterest: parsed.openInterest
  };
}

export async function decide(
  snapshot: Snapshot
): Promise<Decision> {
  if (snapshot.candles.length < 65) {
    return {
      action: "flat",
      size: 0,
      stop: null,
      take: null,
      reason: "At least 65 candles are required."
    };
  }

  const regime = regimeOf(snapshot);
  const currentSignal = signal(snapshot, regime);

  if (currentSignal.bias === "flat") {
    return {
      action: "flat",
      size: 0,
      stop: null,
      take: null,
      reason: currentSignal.reason
    };
  }

  const risk = sizeAndStops(snapshot, currentSignal);

  if (risk.size <= 0) {
    return {
      action: "flat",
      size: 0,
      stop: null,
      take: null,
      reason: risk.reason
    };
  }

  return {
    action: currentSignal.bias,
    size: risk.size,
    stop: risk.stop,
    take: risk.take,
    reason: `${currentSignal.reason} | ${risk.reason}`
  };
}
