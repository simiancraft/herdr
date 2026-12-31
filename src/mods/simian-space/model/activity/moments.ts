/** Pure helper for moments (one point in time each). Imports nothing. */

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
