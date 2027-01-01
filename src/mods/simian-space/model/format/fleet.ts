/**
 * Pure fleet (machine, system, connection, and attention badge) wording helpers.
 * Imports ONLY canonical types from `../types.ts`, `./grammar.ts`, and `./time.ts`
 * (zero `herdr` or `gpui-kit` dependencies).
 */

import { ICONS } from '../assets.ts';
import type { ConnectionState, Machine } from '../types.ts';
import { formatCountNoun } from './grammar.ts';
import { formatAgeAgo } from './time.ts';

export const WORKING_TOTAL_TOOLTIP = 'Agents reporting Working, excluding unavailable machines';

export const UNAVAILABLE_LAST_KNOWN_LABEL = 'Unavailable · Last known';

export const AGENTS_UNSEEN_TOOLTIP =
  "Finished results you haven't viewed. Excludes results with no reported read status.";

/** Formats an attention count with agreeing verb (`'1 needs you'`, `'0 need you'`, `'3 need you'`). */
export function formatNeedsYouCount(count: number): string {
  return `${count} ${count === 1 ? 'needs' : 'need'} you`;
}

interface AgentsSummaryText {
  readonly leading: string;
  readonly unseen: string;
  readonly trailing: string;
}

/**
 * Formats the Agents header summary segments so `'N unseen'` carries its own tooltip:
 * - Wide: `'48 total · 2 need you'` | `'21 unseen'` | `'0 pinned · Context not reported'` (or `'0 pinned'`)
 * - Compact: omits `' · Context not reported'` so the counts fit narrow canvases.
 * - Always prints `'0 unseen'` at zero.
 */
export function formatAgentsSummary(opts: {
  readonly total: number;
  readonly blocked: number;
  readonly unseen: number;
  readonly pinned: number;
  readonly showContextCol: boolean;
  readonly compact: boolean;
}): AgentsSummaryText {
  const showContextNote = !(opts.compact || opts.showContextCol) && opts.total > 0;
  return {
    leading: `${opts.total} total · ${formatNeedsYouCount(opts.blocked)}`,
    unseen: `${opts.unseen} unseen`,
    trailing: `${opts.pinned} pinned${showContextNote ? ' · Context not reported' : ''}`,
  };
}

/**
 * Formats a machine/system attention badge (or compact miniature system row badge),
 * marking counts entirely from unavailable hosts as `'! N · Last known'`.
 */
export function formatAttentionBadge(
  count: number,
  unavailable = false,
  options?: { compact?: boolean; failed?: number },
): string | null {
  const failed = options?.failed ?? 0;
  if (failed > 0) {
    const prefix = count > 0 ? `! ${count} · ` : '';
    return `${prefix}${failed} failed${unavailable && count > 0 ? ' · Last known' : ''}`;
  }
  if (count <= 0) return null;
  if (unavailable) {
    return `! ${count} · Last known`;
  }
  return options?.compact === true ? `! ${count}` : `! ${formatNeedsYouCount(count)}`;
}

/**
 * The count of agents that need the person, and of those that failed, with the icon that stands
 * before it; `null` when there is neither. `compact` leaves the words of the first count to the
 * icon. Counts that come only from unavailable hosts say `Last known`.
 */
export function attentionWords(
  count: number,
  unavailable = false,
  options?: { compact?: boolean; failed?: number },
): { readonly icon: string; readonly text: string } | null {
  const failed = options?.failed ?? 0;
  if (count <= 0) return failed > 0 ? { icon: ICONS.failed, text: `${failed} failed` } : null;
  const parts = [options?.compact === true ? String(count) : formatNeedsYouCount(count)];
  if (failed > 0) parts.push(`${failed} failed`);
  if (unavailable) parts.push('Last known');
  return { icon: ICONS.attention, text: parts.join(' · ') };
}

/**
 * Formats the machine inspector's `'Working agents'` value: always `'N · Last known'`
 * (including zero) on an unavailable machine, using `lastKnownWorkingCount`, and plain
 * `liveWorkingCount` otherwise.
 */
export function formatMachineWorkingValue(
  machine: Pick<Machine, 'liveWorkingCount' | 'lastKnownWorkingCount' | 'connection'>,
): string {
  return machine.connection === 'unavailable'
    ? `${machine.lastKnownWorkingCount} · Last known`
    : String(machine.liveWorkingCount);
}

interface SystemWorkingPillText {
  readonly value: string;
  readonly label: string;
  readonly secondary: string | null;
  readonly text: string;
}

/**
 * Formats a system's Working pill text from live (non-unavailable host) and last-known (unavailable host) counts:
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
 * 1. Requests first: `'N needing input'`, with `' · Last known'` when every counted request is hosted on an unavailable machine.
 * 2. Otherwise working via `formatSystemWorkingPill`.
 * 3. Otherwise `'quiet'` when bodies exist.
 * 4. Otherwise (zero bodies): `'no agents reported'` on an unavailable machine (absence of rows
 *    cannot prove current absence), or `'no agents'` on connected, loading, or unknown machines.
 */
export function formatSystemActivityLine(opts: {
  readonly attentionCount: number;
  readonly attentionLastKnown: boolean;
  readonly working: { readonly live: number; readonly lastKnown: number };
  readonly bodyCount: number;
  readonly machineConnection: ConnectionState;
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
  return opts.machineConnection === 'unavailable' ? 'no agents reported' : 'no agents';
}

/**
 * Formats the machine inspector's `'Needs you'` row to match the machine badge rule:
 * - Nonzero count entirely from unavailable hosts -> `'N · Last known'`.
 * - Mixed unavailable + live hosts -> plain `'N'` with tooltip `'K of N requests from unavailable hosts'`.
 * - Zero or all live -> plain `'N'`, no tooltip.
 */
export function formatMachineNeedsYouRow(
  attentionCount: number,
  summary: {
    readonly counted: number;
    readonly unavailableHostCount: number;
    readonly allUnavailable: boolean;
    readonly mixed: boolean;
  },
): { value: string; tooltip: string | null } {
  if (summary.allUnavailable && attentionCount > 0) {
    return { value: `${attentionCount} · Last known`, tooltip: null };
  }
  if (summary.mixed) {
    return {
      value: String(attentionCount),
      tooltip: `${summary.unavailableHostCount} of ${summary.counted} requests from unavailable hosts`,
    };
  }
  return { value: String(attentionCount), tooltip: null };
}

/** Formats a machine's system count and any agents mapped into other machines' systems. */
export function formatMachineSummary(systemCount: number, mappedElsewhereCount: number): string {
  const systemsText = formatCountNoun(systemCount, 'system', 'systems');
  if (mappedElsewhereCount <= 0) return systemsText;
  return `${systemsText} · ${mappedElsewhereCount} mapped elsewhere`;
}

/**
 * Formats machine connection status. Unavailable machines omit any timestamp suffix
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
    case 'unavailable': {
      const ago = formatAgeAgo(lastSeenMs, nowMs);
      return ago === null ? 'Unavailable' : `Unavailable · ${ago}`;
    }
    case 'loading':
      return 'Loading layout…';
    case 'unknown':
      return 'Unknown';
  }
}
