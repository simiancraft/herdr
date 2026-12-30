/**
 * Pure Factory station wording helpers for Spaces Plus: station metrics,
 * compact metric cells, pause banner, and presence notes.
 *
 * Imports ONLY canonical types from `../types.ts` and `./grammar.ts`.
 */

import type { Station, StationPresence } from '../types.ts';
import { formatUnavailableLine } from './grammar.ts';

/** Separates reported station metrics from wholly absent measurements. */
export function summarizeStationMetrics(metrics: Station['metrics']): {
  hasFlow: boolean;
  hasRetries: boolean;
  hasWaitShare: boolean;
  hasAny: boolean;
  unavailableLine: string | null;
} {
  const hasFlow = metrics.arrivals !== null && metrics.departures !== null;
  const hasRetries = metrics.retries !== null;
  const hasWaitShare = metrics.waitingShare !== null && metrics.waitingShare.trim().length > 0;
  const absent: string[] = [];
  if (!hasFlow) absent.push('flow');
  if (!hasRetries) absent.push('retries');
  if (!hasWaitShare) absent.push('wait share');
  return {
    hasFlow,
    hasRetries,
    hasWaitShare,
    hasAny: hasFlow || hasRetries || hasWaitShare,
    unavailableLine: formatUnavailableLine(absent),
  };
}

interface StationMetricCell {
  readonly id: string;
  readonly label: string;
  readonly value: string;
}

/**
 * Formats reported station metrics as compact side-by-side cells (P6 / P8):
 * `'Arrivals / exits'`, `'Retries'`, and `'Wait share'`. Unreported metrics are omitted
 * and reported via `summarizeStationMetrics().unavailableLine`.
 */
export function formatStationMetricCells(
  metrics: Station['metrics'],
): readonly StationMetricCell[] {
  const summary = summarizeStationMetrics(metrics);
  const cells: StationMetricCell[] = [];
  if (summary.hasFlow) {
    cells.push({
      id: 'flow',
      label: 'Arrivals / exits',
      value: `${metrics.arrivals} / ${metrics.departures}`,
    });
  }
  if (summary.hasRetries) {
    cells.push({
      id: 'retries',
      label: 'Retries',
      value: String(metrics.retries),
    });
  }
  if (summary.hasWaitShare) {
    cells.push({
      id: 'wait-share',
      label: 'Wait share',
      value: metrics.waitingShare ?? '',
    });
  }
  return cells;
}

/** Formats a factory pause banner without inventing a reason when none is reported. */
export function formatPauseBanner(reason: string | null): string {
  if (reason === null) return '⏸ LINE PAUSED';
  const trimmed = reason.trim();
  return trimmed.length > 0 ? `⏸ LINE PAUSED · ${trimmed}` : '⏸ LINE PAUSED';
}

/**
 * Returns an explanatory banner when a factory station exists only on the board
 * or only in the blueprint, or `null` when both agree.
 */
export function formatPresenceNote(
  presence: StationPresence,
): { title: string; detail: string } | null {
  switch (presence) {
    case 'board-and-blueprint':
      return null;
    case 'board-only':
      return {
        title: 'UNMATCHED BY BLUEPRINT',
        detail:
          'This board status has no blueprint match. Its role is unknown, so discrepancy checks are skipped.',
      };
    case 'blueprint-only':
      return {
        title: 'UNAVAILABLE ON BOARD',
        detail: 'This station is defined in the blueprint but has no matching column on the board.',
      };
  }
}
