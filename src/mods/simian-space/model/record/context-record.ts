/**
 * How full one agent's context was over its whole recorded session, and how often it was reset.
 * Imports ONLY from `model/`.
 */

import { type AgentTrail, TRAIL_MAX_RESETS } from '../session/trail.ts';
import type { SeriesPoint } from '../system/series.ts';
import { contextFill, contextLimitOf, contextPoints, pausesOf } from '../system/trail-series.ts';
import type { RecordStretch, RecordWindow } from './record-window.ts';

export interface ContextRecord extends RecordStretch {
  /** How many tokens fit; without it the points are in tokens and not in percent. */
  readonly limit: number | null;
  readonly points: readonly SeriesPoint[];
  /** Longer stretches without a value between two of them. */
  readonly pauses: readonly { readonly from: number; readonly to: number }[];
  /** The same line with fewer points, for a strip of the whole record. */
  readonly coarse: readonly SeriesPoint[];
  /** The highest point; 100 where the points are in percent. */
  readonly top: number;
  readonly resets: ResetRate;
}

export interface ResetRate {
  readonly count: number;
  /** Older ones may be missing: no more are kept. */
  readonly atLeast: boolean;
  /** The mean time from one reset to the next; null with fewer than two. */
  readonly everyMs: number | null;
}

/** About two pixels of a wide strip. */
const COARSE_SLOTS = 540;
const COARSE_FROM_MS = COARSE_SLOTS * 3 * 60_000;

const inHours = new WeakMap<
  readonly SeriesPoint[],
  { readonly fromMs: number; readonly toMs: number; readonly value: readonly SeriesPoint[] }
>();

/**
 * Null while the record holds no value of the context. `liveUsed` is what the agent uses now: it
 * stands at the end of the axis, apart from the line, which ends when the record was last read.
 */
export function contextRecord(
  trail: AgentTrail,
  capacity: number | null,
  stretch: RecordStretch,
  liveUsed: number | null = null,
): ContextRecord | null {
  const limit = contextLimitOf(trail, capacity);
  const { fromMs, toMs } = stretch;
  const read = contextPoints(trail, limit, fromMs, toMs);
  const points =
    liveUsed === null || read.length === 0
      ? read
      : withLive(read, { x: toMs, y: contextFill(liveUsed, limit) });
  if (points.length === 0 || toMs <= fromMs) return null;
  return {
    ...stretch,
    limit,
    points,
    pauses: pausesOf(read),
    coarse:
      toMs - fromMs < COARSE_FROM_MS
        ? points
        : contextPoints(trail, limit, fromMs, toMs, (toMs - fromMs) / COARSE_SLOTS),
    top: limit === null ? points.reduce((most, { y }) => Math.max(most, y ?? 0), 1) : 100,
    resets: resetRate(trail),
  };
}

/**
 * The kept value closest to a time within the hours shown, the earlier of two: the one on which the
 * chart puts its dot. Null where these hours have none.
 */
export function contextNear(
  { points }: ContextRecord,
  { fromMs, toMs }: RecordWindow,
  atMs: number,
): { readonly atMs: number; readonly value: number } | null {
  let best: { readonly atMs: number; readonly value: number } | null = null;
  for (const { x, y } of points) {
    if (x > toMs || (best !== null && x - atMs >= Math.abs(best.atMs - atMs))) break;
    if (x < fromMs || y === null) continue;
    if (best === null || Math.abs(x - atMs) < Math.abs(best.atMs - atMs))
      best = { atMs: x, value: y };
  }
  return best;
}

/**
 * The points of the hours shown with one on either side, from which the line runs in and out. The
 * same array while the hours stay the same, so that a chart keeps what it computed from it.
 */
export function pointsInHours(
  { points }: Pick<ContextRecord, 'points'>,
  { fromMs, toMs }: RecordWindow,
): readonly SeriesPoint[] {
  const held = inHours.get(points);
  if (held?.fromMs === fromMs && held.toMs === toMs) return held.value;
  const first = points.findIndex(({ x }) => x >= fromMs);
  const after = points.findIndex(({ x }) => x > toMs);
  const value = points.slice(
    first === -1 ? -1 : Math.max(0, first - 1),
    after === -1 ? undefined : after + 1,
  );
  inHours.set(points, { fromMs, toMs, value });
  return value;
}

/**
 * Where the hours shown have no line: before the oldest reset that is kept, and in the pauses, in
 * which the agent wrote nothing down.
 */
export function contextGaps(
  { points, pauses, resets }: ContextRecord,
  { fromMs, toMs }: Pick<RecordWindow, 'fromMs' | 'toMs'>,
): readonly { readonly from: number; readonly to: number; readonly label: string }[] {
  const first = points[0]?.x;
  const isLost = resets.atLeast && first !== undefined && first > fromMs;
  return [
    ...(isLost ? [{ from: fromMs, to: Math.min(first, toMs), label: 'Not kept' }] : []),
    ...pauses
      .filter(({ from, to }) => from < toMs && to > fromMs)
      .map(({ from, to }) => ({
        from: Math.max(from, fromMs),
        to: Math.min(to, toMs),
        label: 'No reading',
      })),
  ];
}

export function resetRate({ resets }: Pick<AgentTrail, 'resets'>): ResetRate {
  const count = resets.length;
  const first = resets[0];
  const last = resets.at(-1);
  return {
    count,
    atLeast: count >= TRAIL_MAX_RESETS,
    everyMs:
      first === undefined || last === undefined || count < 2 ? null : (last - first) / (count - 1),
  };
}

// What lies between the last reading and now is not known, so no line leads there.
function withLive(points: readonly SeriesPoint[], live: SeriesPoint): readonly SeriesPoint[] {
  const before = points.filter(({ x }) => x < live.x);
  const last = before.at(-1);
  return last === undefined || before.length < points.length
    ? [...before, live]
    : [...before, { x: (last.x + live.x) / 2, y: null }, live];
}
