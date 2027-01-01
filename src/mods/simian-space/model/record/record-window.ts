/**
 * Which hours of a long record the charts of one agent's screen show. A record of up to twelve
 * hours is shown whole; of a longer one, twelve hours at a time.
 * Imports ONLY from `model/`.
 */

import { formatClock } from '../format/time.ts';
import type { AgentTrail } from '../session/trail.ts';
import { HOUR_MS } from '../system/day.ts';

const MINUTE_MS = 60_000;
const SNAP_MS = 600_000;
/** A record is read every five minutes; one that is twice as old tells nothing of now. */
const CURRENT_MS = 600_000;
/** Up to here a weekday names one day. */
export const WEEKDAY_SPAN_MS = 6 * 24 * HOUR_MS;
export const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;
export const WINDOW_MS = 12 * HOUR_MS;

/** The stretch a record covers, and when the agent last did something in it. */
export interface RecordStretch {
  readonly fromMs: number;
  readonly toMs: number;
  readonly activeUntilMs: number;
  /** When the record ends, in words; null while it reaches up to now. */
  readonly until: string | null;
  /** The session began before the time the record reaches back to, or nobody knows when. */
  readonly beganEarlier: boolean;
}

/** Where a person left the window: at the end, which moves on with the time, or at one time. */
export type WindowPlace =
  { readonly kind: 'latest' } | { readonly kind: 'at'; readonly fromMs: number };

export interface RecordWindow {
  readonly fromMs: number;
  readonly toMs: number;
  readonly kind: 'whole' | 'latest' | 'earlier';
}

/** `until` and `toMs` as `recordEnd` and `axisEnd` give them. */
export function recordStretch(
  trail: AgentTrail,
  until: string | null,
  toMs = trail.knownUntilMs,
): RecordStretch {
  const { knownFromMs: fromMs, sessionStartMs } = trail;
  return {
    fromMs,
    toMs,
    activeUntilMs: activeUntil(trail),
    until,
    beganEarlier: sessionStartMs === null || sessionStartMs < fromMs,
  };
}

/**
 * When a record ended that is no longer read: "07:00", "Tue 07:00", or "1/14 07:00". `readAtMs` is
 * the time of the last reading by this computer's clock, which alone can be set against `nowMs`:
 * the clock of the agent's machine may differ. Null where the last reading gave nothing.
 */
export function recordEnd(
  { knownUntilMs }: Pick<AgentTrail, 'knownUntilMs'>,
  readAtMs: number | null,
  nowMs: number,
  agentEnded: boolean,
): string | null {
  if (!agentEnded && nowMs - (readAtMs ?? knownUntilMs) <= CURRENT_MS) return null;
  const end = new Date(knownUntilMs);
  const clock = formatClock(knownUntilMs);
  if (end.toDateString() === new Date(nowMs).toDateString()) return clock;
  return nowMs - knownUntilMs <= WEEKDAY_SPAN_MS
    ? `${WEEKDAYS[end.getDay()] ?? ''} ${clock}`
    : `${end.getMonth() + 1}/${end.getDate()} ${clock}`;
}

/**
 * Where the axis ends: at the end of a record that is over, otherwise at now, to the minute, by the
 * clock of the agent's machine. A record is read every five minutes and may end earlier.
 */
export function axisEnd(
  { knownUntilMs }: Pick<AgentTrail, 'knownUntilMs'>,
  readAtMs: number | null,
  nowMs: number,
  until: string | null,
): number {
  if (until !== null) return knownUntilMs;
  const sinceMs = Math.max(0, nowMs - (readAtMs ?? knownUntilMs));
  return knownUntilMs + Math.floor(sinceMs / MINUTE_MS) * MINUTE_MS;
}

/**
 * Where the window stands when a screen opens: at the end, or at the last hours in which the agent
 * did something when it has rested ever since. Asked once, so that the window never moves by itself.
 */
export function openingPlace(stretch: RecordStretch): WindowPlace {
  const { fromMs, activeUntilMs } = stretch;
  return restedMs(stretch) < WINDOW_MS
    ? { kind: 'latest' }
    : { kind: 'at', fromMs: Math.max(fromMs, activeUntilMs - WINDOW_MS) };
}

/** The place for a window that begins at a time; close to the end it stands at the end. */
export function placeAt(stretch: RecordStretch, fromMs: number): WindowPlace {
  const latest = stretch.toMs - WINDOW_MS;
  if (fromMs >= latest - SNAP_MS / 2) return { kind: 'latest' };
  const at = stretch.fromMs + Math.round((fromMs - stretch.fromMs) / SNAP_MS) * SNAP_MS;
  return { kind: 'at', fromMs: Math.max(stretch.fromMs, at) };
}

export function recordWindow(stretch: RecordStretch, place: WindowPlace): RecordWindow {
  const { fromMs, toMs } = stretch;
  if (toMs - fromMs <= WINDOW_MS) return { fromMs, toMs, kind: 'whole' };
  const latest = toMs - WINDOW_MS;
  if (place.kind === 'latest' || place.fromMs >= latest)
    return { fromMs: latest, toMs, kind: 'latest' };
  const from = Math.max(fromMs, place.fromMs);
  return { fromMs: from, toMs: from + WINDOW_MS, kind: 'earlier' };
}

/** How long ago the agent last did something, at the end of its record. */
export function restedMs({ toMs, activeUntilMs }: RecordStretch): number {
  return Math.max(0, toMs - activeUntilMs);
}

function activeUntil(trail: AgentTrail): number {
  const { atMs } = trail.context;
  let last = atMs[atMs.length - 1] ?? trail.knownFromMs;
  for (const { toMs, written, toolCalls } of trail.buckets) {
    if ((written ?? 0) > 0 || (toolCalls ?? 0) > 0) last = Math.max(last, toMs);
  }
  return Math.min(trail.knownUntilMs, last);
}
