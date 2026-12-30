/**
 * Pure fleet (machine, system, counts, connection, and attention badge) wording helpers.
 * Imports ONLY canonical types from `../types.ts` and `./time.ts` (zero `herdr` or `gpui-kit` dependencies).
 */

import type { ConnectionState } from '../types.ts';
import { formatAgeAgo } from './time.ts';

export const WORKING_TOTAL_TOOLTIP = 'Agents reporting Working, excluding offline machines';

export const OFFLINE_LAST_KNOWN_LABEL = 'Offline · Last known';

/** Formats an attention count with agreeing verb (`'1 needs you'`, `'0 need you'`, `'3 need you'`). */
export function formatNeedsYouCount(count: number): string {
  return `${count} ${count === 1 ? 'needs' : 'need'} you`;
}

/**
 * Formats a machine/system attention badge (or compact miniature system row badge),
 * marking counts entirely from offline hosts as `'! N · Last known'`.
 */
export function formatAttentionBadge(
  count: number,
  offline = false,
  options?: { compact?: boolean },
): string | null {
  if (count <= 0) return null;
  if (offline) {
    return `! ${count} · Last known`;
  }
  return options?.compact === true ? `! ${count}` : `! ${formatNeedsYouCount(count)}`;
}

/**
 * Formats the machine inspector's `'Working agents'` value: always `'N · Last known'`
 * (including zero) on an offline machine since every body counted there is hosted on it.
 */
export function formatMachineWorkingValue(
  workingCount: number,
  connection: ConnectionState,
): string {
  return connection === 'offline' ? `${workingCount} · Last known` : String(workingCount);
}

interface SystemWorkingPillText {
  readonly value: string;
  readonly label: string;
  readonly secondary: string | null;
  readonly text: string;
}

/**
 * Formats a system's Working pill text from live (non-offline host) and last-known (offline host) counts:
 * - `live > 0` -> `'N working'` (live only, `secondary: null`)
 * - `live === 0 && lastKnown > 0` -> `'N working'` + `secondary: 'Last known'` (two lines on cards;
 *   one-line `text: 'N working · Last known'` for the machine inspector activity line)
 * - both 0 -> `'0 working'` (`secondary: null`)
 */
export function formatSystemWorkingPill(counts: {
  readonly live: number;
  readonly lastKnown: number;
}): SystemWorkingPillText {
  if (counts.live > 0) {
    const value = String(counts.live);
    return { value, label: 'working', secondary: null, text: `${value} working` };
  }
  if (counts.lastKnown > 0) {
    const value = String(counts.lastKnown);
    return {
      value,
      label: 'working',
      secondary: 'Last known',
      text: `${value} working · Last known`,
    };
  }
  return { value: '0', label: 'working', secondary: null, text: '0 working' };
}

/**
 * Formats a system's activity summary line using the same host-based rule as the system card:
 * 1. Requests first: `'N needing input'`, with `' · Last known'` when every counted request is offline-hosted.
 * 2. Otherwise working via `formatSystemWorkingPill`.
 * 3. Otherwise `'quiet'` when bodies exist, or `'no agents'`.
 */
export function formatSystemActivityLine(opts: {
  readonly attentionCount: number;
  readonly attentionLastKnown: boolean;
  readonly working: { readonly live: number; readonly lastKnown: number };
  readonly bodyCount: number;
}): string {
  if (opts.attentionCount > 0) {
    return opts.attentionLastKnown
      ? `${opts.attentionCount} needing input · Last known`
      : `${opts.attentionCount} needing input`;
  }
  if (opts.working.live > 0 || opts.working.lastKnown > 0) {
    return formatSystemWorkingPill(opts.working).text;
  }
  if (opts.bodyCount > 0) {
    return 'quiet';
  }
  return 'no agents';
}

/**
 * Formats the machine inspector's `'Needs you'` row to match the machine badge rule:
 * - Nonzero count entirely from offline hosts -> `'N · Last known'`.
 * - Mixed offline + live hosts -> plain `'N'` with tooltip `'K of N requests from offline hosts'`.
 * - Zero or all live -> plain `'N'`, no tooltip.
 */
export function formatMachineNeedsYouRow(
  attentionCount: number,
  summary: {
    readonly counted: number;
    readonly offlineHostCount: number;
    readonly allOffline: boolean;
    readonly mixed: boolean;
  },
): { value: string; tooltip: string | null } {
  if (summary.allOffline && attentionCount > 0) {
    return { value: `${attentionCount} · Last known`, tooltip: null };
  }
  if (summary.mixed) {
    return {
      value: String(attentionCount),
      tooltip: `${summary.offlineHostCount} of ${summary.counted} requests from offline hosts`,
    };
  }
  return { value: String(attentionCount), tooltip: null };
}

/** Formats a count with the exact singular or plural noun (for example "1 system", "2 systems"). */
export function formatCountNoun(count: number, singular: string, plural: string): string {
  return `${count} ${count === 1 ? singular : plural}`;
}

/** Formats a machine's system count and any agents mapped into other machines' systems. */
export function formatMachineSummary(systemCount: number, mappedElsewhereCount: number): string {
  const systemsText = formatCountNoun(systemCount, 'system', 'systems');
  if (mappedElsewhereCount <= 0) return systemsText;
  return `${systemsText} · ${mappedElsewhereCount} mapped elsewhere`;
}

/** Collapses one or more wholly absent measurement names into one availability line. */
export function formatUnavailableLine(labels: readonly string[]): string | null {
  return labels.length > 0 ? `Not reported: ${labels.join(', ')}` : null;
}

/**
 * Formats machine connection status. Offline machines omit any timestamp suffix
 * when `lastSeenMs` is unavailable instead of rendering `'unknown ago'`.
 */
export function formatConnection(
  connection: ConnectionState,
  lastSeenMs: number | null,
  nowMs: number,
): string {
  switch (connection) {
    case 'connected':
      return 'Connected';
    case 'offline': {
      const ago = formatAgeAgo(lastSeenMs, nowMs);
      return ago === null ? 'Offline' : `Offline · ${ago}`;
    }
    case 'loading':
      return 'Loading layout…';
    case 'unknown':
      return 'Unknown';
  }
}
