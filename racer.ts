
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
  timeframes?: {
    "15m"?: Candle[];
    "1h"?: Candle[];
    "4h"?: Candle[];
  };
};

export type Decision = {
  action: "long" | "short" | "flat";
  size: number;
  stop: number | null;
  take: number | null;
  strength: number;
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
      c.o <= 0 ||
      c.h <= 0 ||
      c.l <= 0 ||
      c.c <= 0 ||
      c.h < c.l ||
      c.h < Math.max(c.o, c.c) ||
      c.l > Math.min(c.o, c.c) ||
      c.v < 0
    )
  ) {
    throw new Error("Invalid candle data in market snapshot.");
  }

  if (
    parsed.funding !== undefined &&
    !Number.isFinite(parsed.funding)
  ) {
    throw new Error("Invalid funding data.");
  }

  if (
    parsed.openInterest !== undefined &&
    (!Number.isFinite(parsed.openInterest) ||
      parsed.openInterest < 0)
  ) {
    throw new Error("Invalid open interest data.");
  }

  return {
    asset: String(parsed.asset ?? "BTC"),
    interval: String(parsed.interval ?? "4h"),
    candles,
    funding: parsed.funding,
    openInterest: parsed.openInterest
  };
}

function flatDecision(reason: string, strength = 0): Decision {
  return {
    action: "flat",
    size: 0,
    stop: null,
    take: null,
    strength,
    reason
  };
}

export async function decide(
  snapshot: Snapshot,
  currentEquity?: number
): Promise<Decision> {
  if (
    !Array.isArray(snapshot.candles) ||
    snapshot.candles.length < 100
  ) {
    return flatDecision(
      "At least 100 valid candles are required."
    );
  }

  const regime = regimeOf(snapshot);
  const currentSignal = signal(snapshot, regime);

  if (currentSignal.bias === "flat") {
    return flatDecision(
      currentSignal.reason,
      currentSignal.strength
    );
  }

  const risk = sizeAndStops(
    snapshot,
    currentSignal,
    currentEquity
  );

  if (risk.size <= 0) {
    return flatDecision(
      risk.reason,
      currentSignal.strength
    );
  }

  return {
    action: currentSignal.bias,
    size: risk.size,
    stop: risk.stop,
    take: risk.take,
    strength: currentSignal.strength,
    reason: `${currentSignal.reason} | ${risk.reason}`
  };
}
