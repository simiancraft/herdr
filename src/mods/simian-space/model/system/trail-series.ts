/**
 * A planet's context fill and tokens per hour from its recorded trail. Outside what the trail
 * knows there is no value, never a zero. Imports ONLY from `model/` (and pure chart types).
 */

import type { AgentTrail, TrailBucket } from '../session/trail.ts';
import type { SystemHour } from './day.ts';
import type { SeriesPoint } from './series.ts';

/** About two pixels of a wide chart, so that a reading is never older than it looks. */
const SLOT_MS = 3 * 60_000;
const MINUTE_MS = 60_000;

export interface TokenHours {
  /** Tokens written in each hour. */
  readonly points: readonly SeriesPoint[];
  /** Tokens read (new and cached) in each hour, by `x`; missing where not reported. */
  readonly read: ReadonlyMap<number, number>;
  /** The part of the written tokens that is the helpers', by `x`; missing where they had none. */
  readonly helpers: ReadonlyMap<number, number>;
  readonly partial: ReadonlySet<number>;
}

/** Why a trail that was read gives no line for the day. */
export type NoValue =
  /** The session has started, but no value lies in a complete minute yet. */
  | 'coming'
  /** The values lie before the day. */
  | 'older'
  /** Its software writes no such number. */
  | 'not-reported';

/** Says why `contextPoints` is empty. */
export function whyNoContext(trail: AgentTrail, toMs: number): NoValue {
  if (trail.context.atMs.length === 0) return trail.buckets.length > 1 ? 'not-reported' : 'coming';
  return (trail.context.atMs[trail.context.atMs.length - 1] ?? 0) > toMs ? 'coming' : 'older';
}

/** Says why no hour of `tokenHours` has a value. */
export function whyNoTokens(trail: AgentTrail, fromMs: number): NoValue {
  if (trail.knownUntilMs <= fromMs) return 'older';
  const reports = trail.buckets.some((bucket) => bucket.written !== null);
  return trail.buckets.length > 0 && !reports ? 'not-reported' : 'coming';
}

/** How many tokens fit; null where neither the trail nor the agent's record says so. */
export function contextLimitOf(trail: AgentTrail, capacity: number | null): number | null {
  const limit = trail.contextLimit ?? capacity;
  return limit !== null && limit > 0 ? limit : null;
}

/**
 * Context fill in percent of `limit`, or in tokens without one: the last point of each three
 * minutes, and the first one after each reset, where the fill is lowest.
 */
export function contextPoints(
  trail: AgentTrail,
  limit: number | null,
  fromMs: number,
  toMs: number,
): readonly SeriesPoint[] {
  const fill = (used: number): number =>
    limit === null ? used : Math.min(100, Math.round((used / limit) * 100));
  const kept = new Map<string, SeriesPoint>();
  let before: number | null = null;
  let reset = 0;
  for (let at = 0; at < trail.context.atMs.length; at += 1) {
    const atMs = trail.context.atMs[at] ?? 0;
    const used = trail.context.used[at] ?? 0;
    const resetsBefore = reset;
    while (reset < trail.resets.length && (trail.resets[reset] ?? 0) <= atMs) reset += 1;
    if (atMs < fromMs) {
      before = used;
      continue;
    }
    if (atMs > toMs) break;
    const slot = reset > resetsBefore ? 'first' : Math.floor(atMs / SLOT_MS);
    kept.set(`${reset}/${slot}`, { x: atMs, y: fill(used) });
  }
  const points = [...kept.values()];
  if (before !== null && trail.knownFromMs <= fromMs) {
    points.unshift({ x: fromMs, y: fill(before) });
  }
  const last = points[points.length - 1];
  const until = Math.min(toMs, trail.knownUntilMs);
  if (last !== undefined && last.x < until) points.push({ x: until, y: last.y });
  return points;
}

/** Tokens per hour. An hour outside what the trail knows has no value. */
export function tokenHours(trail: AgentTrail, hours: readonly SystemHour[]): TokenHours {
  const points: SeriesPoint[] = [];
  const read = new Map<number, number>();
  const helpers = new Map<number, number>();
  const partial = new Set<number>();
  const reportsWritten = trail.buckets.some((bucket) => bucket.written !== null);
  const reportsRead = trail.buckets.some(
    (bucket) => bucket.readNew !== null || bucket.readCached !== null,
  );
  for (const hour of hours) {
    const from = Math.max(hour.fromMs, trail.knownFromMs);
    const to = Math.min(hour.toMs, trail.knownUntilMs);
    if (to <= from || !reportsWritten) {
      points.push({ x: hour.x, y: null });
      continue;
    }
    const inside = trail.buckets.filter((bucket) => isIn(bucket, hour));
    points.push({ x: hour.x, y: inside.reduce((sum, b) => sum + (b.written ?? 0), 0) });
    if (reportsRead) {
      read.set(
        hour.x,
        inside.reduce((sum, b) => sum + (b.readNew ?? 0) + (b.readCached ?? 0), 0),
      );
    }
    const ofHelpers = inside.reduce((sum, b) => sum + (b.helpers?.written ?? 0), 0);
    if (ofHelpers > 0) helpers.set(hour.x, ofHelpers);
    const helpersLeftOut = hour.fromMs < (trail.helpersFromMs ?? 0);
    if (helpersLeftOut || to - from < hour.toMs - hour.fromMs - MINUTE_MS) partial.add(hour.x);
  }
  return { points, read, helpers, partial };
}

function isIn(bucket: TrailBucket, hour: SystemHour): boolean {
  const middle = (bucket.fromMs + bucket.toMs) / 2;
  return middle >= hour.fromMs && middle < hour.toMs;
}
