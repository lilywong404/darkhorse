/*
 * REPORT · what the client receives.
 * This file turns a Findings object into a Markdown string.
 * The output follows a clear structure:
 * 1. Verdict – a short headline.
 * 2. Numbers – key metrics in a bullet list.
 * 3. Evidence – links or hashes that can be verified.
 */

export type Findings = {
  /** A short headline that summarizes the result */
  title: string;
  /** A list of key numeric or textual points */
  points: string[];
  /** Links or transaction hashes that prove the claim */
  evidence: string[];
  /** Optional raw data that may be useful for debugging */
  data?: unknown;
};

/**
 * Render a Findings object into a Markdown string.
 * The format is:
 *   ## <title>
 *   * <point 1>
 *   * <point 2>
 *   ...
 *   ### Evidence
 *   - <evidence 1>
 *   - <evidence 2>
 *   ...
 * If no evidence is provided, the section is omitted.
 */
export function render(f: Findings): string {
  const lines: string[] = [];

  // Verdict headline
  lines.push(`## ${f.title}`);
  lines.push('');

  // Numbers / key points
  if (f.points.length) {
    lines.push(...f.points.map(p => `- ${p}`));
    lines.push('');
  }

  // Evidence section
  if (f.evidence.length) {
    lines.push('### Evidence');
    lines.push('');
    lines.push(...f.evidence.map(e => `- ${e}`));
    lines.push('');
  }

  // Optional raw data for debugging – not shown to the client but useful for developers
  if (f.data !== undefined) {
    lines.push('<!-- raw data omitted from public output -->');
  }

  return lines.join('\n');
}
