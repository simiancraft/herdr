/**
 * Pure coverage measures for Activity: how much of a time Simian Space observed.
 * Imports ONLY from `model/`.
 */

import type { HistoryCoverageSpan } from '../history/types.ts';
import type { ActivityCoverage } from './types.ts';

/** Milliseconds of `[fromMs, toMs]` inside merged, sorted `spans`. Linear in the spans. */
export function coveredMs(
  spans: readonly HistoryCoverageSpan[],
  fromMs: number,
  toMs: number,
): number {
  let total = 0;
  for (const span of spans) {
    if (span.startMs >= toMs) break;
    const start = Math.max(span.startMs, fromMs);
    const end = Math.min(span.endMs, toMs);
    if (end > start) total += end - start;
  }
  return total;
}

/** Nothing observed is `none`, never a share of zero; all of it is `full`. */
export function coverageOf(observedMs: number, totalMs: number): ActivityCoverage {
  if (!(totalMs > 0 && observedMs > 0)) return { coverage: 'none' };
  if (observedMs >= totalMs) return { coverage: 'full' };
  return { coverage: 'part', observedShare: observedMs / totalMs };
}
