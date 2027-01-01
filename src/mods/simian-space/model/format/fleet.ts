/**
 * Pure fleet (machine, system, connection, and attention badge) wording helpers.
 * Imports ONLY canonical types from `../types.ts`, `./grammar.ts`, and `./time.ts`
 * (zero `herdr` or `gpui-kit` dependencies).
 */

import { ICONS } from '../assets.ts';
import type { SystemRest } from '../select/snapshot-index.ts';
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
 * One line that says how a system stands, in the words of the legend. The first that is true:
 * 1. Who needs the person and what failed, in the words of `attentionWords`.
 * 2. Who works, as `formatSystemWorkingPill` says it.
 * 3. `'N finished · unseen'`.
 * 4. Every agent in its state: `'N finished · N idle · N unknown'`.
 * 5. Without agents `'no agents'`; on an unavailable machine `'no agents reported'`, for a missing
 *    row does not prove that there is none.
 * `Last known` follows where the agents that the line counts are all on unavailable machines.
 */
export function formatSystemActivityLine(opts: {
  readonly attentionCount: number;
  readonly attentionLastKnown: boolean;
  readonly failed: number;
  readonly working: { readonly live: number; readonly lastKnown: number };
  readonly rest: SystemRest | undefined;
  readonly machineConnection: ConnectionState;
}): string {
  const { failed, working, rest } = opts;
  const attention = attentionWords(opts.attentionCount, opts.attentionLastKnown, { failed });
  if (attention) return attention.text;
  if (working.live > 0 || working.lastKnown > 0) return formatSystemWorkingPill(working).text;
  if (rest === undefined) {
    return opts.machineConnection === 'unavailable' ? 'no agents reported' : 'no agents';
  }
  const parts: string[] = [];
  if (rest.unseen > 0) {
    parts.push(`${rest.unseen} finished`, 'unseen');
  } else {
    if (rest.finished > 0) parts.push(`${rest.finished} finished`);
    if (rest.idle > 0) parts.push(`${rest.idle} idle`);
    if (rest.unknown > 0) parts.push(`${rest.unknown} unknown`);
  }
  if (!rest.reported) parts.push('Last known');
  return parts.join(' · ');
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
