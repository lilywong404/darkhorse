
/*
 * DARKHORSE REPORT
 * Multi-asset cryptocurrency intelligence report.
 */

export type Findings = {
  title: string;
  points: string[];
  evidence: string[];
  data?: unknown;
};

export type CoinFinding = {
  coin: string;
  category: string;
  price?: number;
  secondaryPrice?: number;
  change24h?: number;
  confidence?: number;
  signal?: string;
  sources?: string[];
  warning?: string;
};

export type MarketReport = {
  agent: string;
  date: string;
  totalScanned: number;
  results: CoinFinding[];
  discovery?: {
    lastScan: string;
    newAssets: string[];
    totalWatchlist: number;
  };
  error?: string;
};

function formatPrice(value?: number): string {
  if (value === undefined || !Number.isFinite(value)) {
    return "Unavailable";
  }

  return `$${value.toLocaleString("en-US", {
    maximumFractionDigits: 8
  })}`;
}

function formatPercent(value?: number): string {
  if (value === undefined || !Number.isFinite(value)) {
    return "Unavailable";
  }

  return `${value >= 0 ? "+" : ""}${value.toFixed(2)}%`;
}

export function render(f: Findings): string {
  const lines: string[] = [];

  lines.push(`## ${f.title}`);
  lines.push("");

  for (const point of f.points) {
    lines.push(`- ${point}`);
  }

  if (f.evidence.length) {
    lines.push("");
    lines.push("### Evidence");
    lines.push("");

    for (const evidence of f.evidence) {
      lines.push(`- ${evidence}`);
    }
  }

  return lines.join("\n");
}

export function renderMarketReport(
  report: MarketReport
): string {
  const lines: string[] = [];

  lines.push("# Darkhorse Market Intelligence");
  lines.push("");
  lines.push(`**Date:** ${report.date}`);
  lines.push(`**Assets scanned:** ${report.totalScanned}`);
  lines.push("");

  if (report.error) {
    lines.push("## Scan error");
    lines.push(report.error);
    return lines.join("\n");
  }

  lines.push("## Market Signals");
  lines.push("");

  for (const coin of report.results) {
    lines.push(`### ${coin.coin} · ${coin.category}`);
    lines.push(`- Primary price: ${formatPrice(coin.price)}`);
    lines.push(`- Secondary price: ${formatPrice(coin.secondaryPrice)}`);
    lines.push(`- 24h change: ${formatPercent(coin.change24h)}`);
    lines.push(
      `- Confidence: ${
        coin.confidence !== undefined
          ? `${(coin.confidence * 100).toFixed(0)}%`
          : "Unavailable"
      }`
    );
    lines.push(`- Signal: ${coin.signal ?? "HOLD"}`);

    if (coin.sources?.length) {
      lines.push(`- Sources: ${coin.sources.join(", ")}`);
    }

    if (coin.warning) {
      lines.push(`- Warning: ${coin.warning}`);
    }

    lines.push("");
  }

  if (report.discovery) {
    lines.push("## Automatic Token Discovery");
    lines.push("");
    lines.push(
      `- Total watchlist: ${report.discovery.totalWatchlist}`
    );
    lines.push(
      `- Last discovery: ${report.discovery.lastScan}`
    );
    lines.push(
      `- New assets: ${
        report.discovery.newAssets.length
          ? report.discovery.newAssets.join(", ")
          : "No new assets found"
      }`
    );
    lines.push("");
  }

  lines.push("---");
  lines.push(
    "Darkhorse provides analytical market signals, not guaranteed trading outcomes."
  );

  return lines.join("\n");
}
