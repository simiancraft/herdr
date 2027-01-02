/**
 * A planet's context fill and tokens per hour from its recorded trail. Outside what the trail
 * knows there is no value, never a zero. Imports ONLY from `model/` (and pure chart types).
 */

import { type AgentTrail, TRAIL_MAX_COARSE, type TrailBucket } from '../session/trail.ts';
import type { SystemHour } from './day.ts';
import type { SeriesPoint } from './series.ts';

/** About two pixels of a wide chart, so that a reading is never older than it looks. */
const SLOT_MS = 3 * 60_000;
const MINUTE_MS = 60_000;
const DAY_MS = 24 * 60 * MINUTE_MS;
/** In the last day the values of an agent at work lie closer together than this. */
const PAUSE_MS = 30 * MINUTE_MS;

export interface TokenHours {
  /** Tokens read (new and cached) and written in each hour. */
  readonly points: readonly SeriesPoint[];
  /** The part of them that was read, by `x`. */
  readonly read: ReadonlyMap<number, number>;
  /** The hours without a value because only the written tokens were recorded. */
  readonly onlyWritten: ReadonlySet<number>;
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

/** One value of the context in percent of `limit`, or in tokens without one. */
export function contextFill(used: number, limit: number | null): number {
  return limit === null ? used : Math.min(100, Math.round((used / limit) * 100));
}

/**
 * Context fill in percent of `limit`, or in tokens without one: the last point of each slot, three
 * minutes long, and the first one after each reset, where the fill is lowest. A pause between two
 * values interrupts the line with a point without a value.
 */
export function contextPoints(
  trail: AgentTrail,
  limit: number | null,
  fromMs: number,
  toMs: number,
  slotMs = SLOT_MS,
): readonly SeriesPoint[] {
  const points: SeriesPoint[] = [];
  // The slot of the newest point, which a later one in it replaces.
  let open: number | null = null;
  let before: number | null = null;
  let reset = 0;
  const isPause = pauseTest(trail, slotMs);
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
    const paused = isPause(at);
    if (before !== null && points.length === 0 && !paused && trail.knownFromMs <= fromMs) {
      points.push({ x: fromMs, y: contextFill(before, limit) });
    }
    const slot = reset > resetsBefore ? null : Math.floor(atMs / slotMs);
    if (slot !== null && slot === open) points.pop();
    const held = points.at(-1);
    if (held !== undefined && paused) points.push({ x: held.x + 1, y: null });
    points.push({ x: atMs, y: contextFill(used, limit) });
    open = slot;
  }
  if (before !== null && points.length === 0 && trail.knownFromMs <= fromMs) {
    points.push({ x: fromMs, y: contextFill(before, limit) });
  }
  const last = points[points.length - 1];
  const until = Math.min(toMs, trail.knownUntilMs);
  if (last !== undefined && last.x < until) points.push({ x: until, y: last.y });
  return points;
}

/** The pauses that interrupt a line, each from the value before it to the one after it. */
export function pausesOf(
  points: readonly SeriesPoint[],
): readonly { readonly from: number; readonly to: number }[] {
  return points.flatMap(({ y }, at) => {
    const from = points[at - 1]?.x;
    const to = points[at + 1]?.x;
    return y !== null || from === undefined || to === undefined ? [] : [{ from, to }];
  });
}

/** Tokens per hour. An hour outside what the trail knows has no value. */
export function tokenHours(trail: AgentTrail, hours: readonly SystemHour[]): TokenHours {
  const points: SeriesPoint[] = [];
  const read = new Map<number, number>();
  const onlyWritten = new Set<number>();
  const helpers = new Map<number, number>();
  const partial = new Set<number>();
  const reportsWritten = trail.buckets.some((bucket) => bucket.written !== null);
  for (const hour of hours) {
    const from = Math.max(hour.fromMs, trail.knownFromMs);
    const to = Math.min(hour.toMs, trail.knownUntilMs);
    if (to <= from || !reportsWritten) {
      points.push({ x: hour.x, y: null });
      continue;
    }
    const inside = trail.buckets.filter((bucket) => isIn(bucket, hour));
    const ofRead = inside.reduce((sum, b) => sum + (b.readNew ?? 0) + (b.readCached ?? 0), 0);
    const readMissing = inside.some((bucket) => bucket.readMissing === true);
    if (readMissing && ofRead === 0) {
      points.push({ x: hour.x, y: null });
      onlyWritten.add(hour.x);
      continue;
    }
    const written = inside.reduce((sum, b) => sum + (b.written ?? 0), 0);
    points.push({ x: hour.x, y: written + ofRead });
    read.set(hour.x, ofRead);
    if (readMissing) partial.add(hour.x);
    const ofHelpers = inside.reduce((sum, b) => sum + (b.helpers?.written ?? 0), 0);
    if (ofHelpers > 0) helpers.set(hour.x, ofHelpers);
    const helpersLeftOut = hour.fromMs < (trail.helpersFromMs ?? 0);
    if (helpersLeftOut || to - from < hour.toMs - hour.fromMs - MINUTE_MS) partial.add(hour.x);
  }
  return { points, read, onlyWritten, helpers, partial };
}

function isIn(bucket: TrailBucket, hour: SystemHour): boolean {
  const middle = (bucket.fromMs + bucket.toMs) / 2;
  return middle >= hour.fromMs && middle < hour.toMs;
}

/**
 * Whether nothing was read between the value at a place and the one before it. Older than a day,
 * the values of a long session lie up to two stretches apart also while the agent worked; the
 * length of a stretch is at most twice the time before the last day by the number of stretches.
 */
function pauseTest(
  { context: { atMs }, knownFromMs }: AgentTrail,
  slotMs: number,
): (at: number) => boolean {
  const first = atMs[0] ?? 0;
  const last = atMs[atMs.length - 1] ?? 0;
  const lately = Math.max(PAUSE_MS, slotMs);
  const older = Math.max(lately, (4 * (last - Math.min(first, knownFromMs))) / TRAIL_MAX_COARSE);
  return (at) => {
    const previous = atMs[at - 1];
    if (previous === undefined) return false;
    return (atMs[at] ?? 0) - previous > (previous < last - DAY_MS ? older : lately);
  };
}
