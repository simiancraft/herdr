/**
 * Pure helpers for moments (one point in time each): the ones inside a window, and the ones
 * close enough to overlap on screen combined into one mark with a count.
 * Imports ONLY from `model/`.
 */

import type { MomentGroup } from './types.ts';

interface Moment {
  readonly key: string;
  readonly atMs: number;
}

interface OpenGroup {
  readonly x: number;
  readonly fromMs: number;
  toMs: number;
  readonly keys: string[];
}

/** The moments of `sorted` (oldest first) inside `[fromMs, toMs]`, found by binary search. */
export function momentsInWindow<T extends { readonly atMs: number }>(
  sorted: readonly T[],
  fromMs: number,
  toMs: number,
): readonly T[] {
  let lo = 0;
  let hi = sorted.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if ((sorted[mid]?.atMs ?? Infinity) < fromMs) lo = mid + 1;
    else hi = mid;
  }
  let end = lo;
  while (end < sorted.length && (sorted[end]?.atMs ?? Infinity) <= toMs) end += 1;
  return lo === 0 && end === sorted.length ? sorted : sorted.slice(lo, end);
}

/**
 * Combines moments that would be drawn less than `minDistancePx` apart on an axis `widthPx`
 * wide. Each group's mark sits at its first moment, so marks are at least `minDistancePx`
 * apart. Moments outside the axis are left out. Linear after sorting.
 */
export function groupMoments(
  moments: readonly Moment[],
  axis: { readonly fromMs: number; readonly toMs: number },
  widthPx: number,
  minDistancePx: number,
): readonly MomentGroup[] {
  const spanMs = axis.toMs - axis.fromMs;
  if (!(spanMs > 0 && widthPx > 0)) return [];
  const groups: MomentGroup[] = [];
  let open: OpenGroup | null = null;
  for (const moment of momentsInWindow(sortedByTime(moments), axis.fromMs, axis.toMs)) {
    const x = ((moment.atMs - axis.fromMs) / spanMs) * widthPx;
    if (open !== null && x - open.x < minDistancePx) {
      open.keys.push(moment.key);
      open.toMs = moment.atMs;
      continue;
    }
    if (open !== null) groups.push(closeGroup(open));
    open = { x, fromMs: moment.atMs, toMs: moment.atMs, keys: [moment.key] };
  }
  if (open !== null) groups.push(closeGroup(open));
  return groups;
}

function sortedByTime(moments: readonly Moment[]): readonly Moment[] {
  for (let i = 1; i < moments.length; i += 1) {
    if ((moments[i]?.atMs ?? 0) < (moments[i - 1]?.atMs ?? 0)) {
      return [...moments].sort((a, b) => a.atMs - b.atMs);
    }
  }
  return moments;
}

function closeGroup(open: OpenGroup): MomentGroup {
  return {
    x: open.x,
    fromMs: open.fromMs,
    toMs: open.toMs,
    count: open.keys.length,
    keys: open.keys,
  };
}
