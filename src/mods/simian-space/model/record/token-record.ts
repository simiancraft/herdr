/**
 * The tokens one agent wrote and read in each hour of its record. An hour outside the record, and
 * a number its software does not report, has no value and never a zero.
 * Imports ONLY from `model/`.
 */

import type { AgentTrail, TrailBucket } from '../session/trail.ts';
import { HOUR_MS } from '../system/day.ts';
import type { SeriesPoint } from '../system/series.ts';
import { finishedHours, hourOf } from './hours.ts';
import type { RecordWindow } from './record-window.ts';

export type TokenKind = 'written' | 'new' | 'cache';

/** A number that may be too low, because a part of the record is missing. */
export interface TokenCount {
  readonly value: number;
  readonly atLeast: boolean;
  /** The part of `value` that its helpers account for. */
  readonly helpers: number;
}

export interface TokenSeries {
  /** One point for each hour that is over; null where the record does not reach. */
  readonly points: readonly SeriesPoint[];
  /** The hours, by their place, whose number is a lower bound. */
  readonly atLeast: ReadonlySet<number>;
  /** The helpers' part of the hours, by their place; missing where they had none. */
  readonly helpers: ReadonlyMap<number, number>;
  readonly total: TokenCount;
  /** The hour that is not over yet; null when the record ended before it. */
  readonly running: TokenCount | null;
}

export type TokenRecord = Readonly<Record<TokenKind, TokenSeries | null>>;

const FIELD = { written: 'written', new: 'readNew', cache: 'readCached' } as const;

/** Counts the whole stretch of a record, each kind on its own. */
export function tokenRecord(trail: AgentTrail, fromMs: number, toMs: number): TokenRecord {
  return {
    written: tokenSeries(trail, 'written', fromMs, toMs),
    new: tokenSeries(trail, 'new', fromMs, toMs),
    cache: tokenSeries(trail, 'cache', fromMs, toMs),
  };
}

/**
 * The hours of another agent that the charts show, with one more on either side so that its line
 * runs to the edges. Only these are counted: with sixty agents, whole records would take too long.
 */
export function tokensInWindow(
  trail: AgentTrail,
  kind: TokenKind,
  window: RecordWindow,
  toMs: number,
): TokenSeries | null {
  const until = hourOf(window.toMs).toMs + HOUR_MS;
  return tokenSeries(trail, kind, window.fromMs - HOUR_MS, Math.min(toMs, until));
}

/** What a line shows within a window, or null where it has no point there. */
export function sumInWindow(
  { points }: TokenSeries,
  { fromMs, toMs }: RecordWindow,
): number | null {
  let sum: number | null = null;
  for (const { x, y } of points) if (y !== null && x >= fromMs && x <= toMs) sum = (sum ?? 0) + y;
  return sum;
}

/** The value of the hour a time lies in, or null where there is none. */
export function tokensAt(series: TokenSeries, atMs: number): TokenCount | null {
  const { x } = hourOf(atMs);
  const first = series.points[0];
  if (first === undefined) return null;
  const point = series.points[Math.round((x - first.x) / HOUR_MS)];
  return point?.x !== x || point.y === null
    ? null
    : { value: point.y, atLeast: series.atLeast.has(x), helpers: series.helpers.get(x) ?? 0 };
}

/** The place of the first stretch that ends after a time; they stand in the order of time. */
function firstAfter(buckets: readonly TrailBucket[], ms: number): number {
  let low = 0;
  let high = buckets.length;
  while (low < high) {
    const middle = (low + high) >> 1;
    if ((buckets[middle]?.toMs ?? 0) <= ms) low = middle + 1;
    else high = middle;
  }
  return low;
}

/** Older numbers of the session may be missing: it began before its record, or nobody knows. */
function beganEarlier({ sessionStartMs, knownFromMs }: AgentTrail): boolean {
  return sessionStartMs === null || sessionStartMs < knownFromMs;
}

/**
 * Counts the hours from `fromMs` to `toMs`, the stretch of the screen: the record of another agent
 * may begin later or end a few minutes earlier. Null for a kind that its software does not report.
 */
function tokenSeries(
  trail: AgentTrail,
  kind: TokenKind,
  fromMs: number,
  toMs: number,
): TokenSeries | null {
  const field = FIELD[kind];
  const { buckets, knownFromMs, knownUntilMs } = trail;
  if (!buckets.some((bucket) => bucket[field] !== null)) return null;
  const sums = new Map<number, number>();
  const helpers = new Map<number, number>();
  const total = { value: 0, helpers: 0 };
  const now = hourOf(toMs);
  for (let at = firstAfter(buckets, hourOf(fromMs).fromMs); at < buckets.length; at += 1) {
    const bucket = buckets[at];
    if (bucket === undefined || bucket.fromMs >= now.toMs) break;
    const value = bucket[field] ?? 0;
    const theirs = bucket.helpers?.[field] ?? 0;
    const { x } = hourOf((bucket.fromMs + bucket.toMs) / 2);
    sums.set(x, (sums.get(x) ?? 0) + value);
    if (theirs > 0) helpers.set(x, (helpers.get(x) ?? 0) + theirs);
    total.value += value;
    total.helpers += theirs;
  }
  const began = beganEarlier(trail);
  const wholeSinceMs = trail.helpersFromMs ?? Number.NEGATIVE_INFINITY;
  const atLeast = new Set<number>();
  const points = finishedHours(fromMs, toMs).map((hour): SeriesPoint => {
    const known = hour.toMs > knownFromMs && hour.fromMs < knownUntilMs;
    const isBound =
      hour.fromMs < wholeSinceMs ||
      (began && hour.fromMs < knownFromMs) ||
      knownUntilMs < hour.toMs - HOUR_MS / 60;
    if (known && isBound) atLeast.add(hour.x);
    return { x: hour.x, y: known ? (sums.get(hour.x) ?? 0) : null };
  });
  return {
    points,
    atLeast,
    helpers,
    total: { ...total, atLeast: began || trail.helpersFromMs !== undefined },
    running:
      knownUntilMs > now.fromMs
        ? {
            value: sums.get(now.x) ?? 0,
            atLeast: now.fromMs < wholeSinceMs || (began && now.fromMs < knownFromMs),
            helpers: helpers.get(now.x) ?? 0,
          }
        : null,
  };
}
