/**
 * Pure virtualized windowing (`computeVirtualWindow`, `scrollOffsetForIndex`).
 *
 * Zero host imports.
 */

export interface VirtualWindowInput {
  readonly count: number;
  readonly itemSizes: number | readonly number[];
  readonly scrollTop: number;
  readonly viewportHeight: number;
  readonly overscan?: number | undefined;
}

export interface VirtualWindowMetrics {
  readonly start: number;
  readonly end: number;
  readonly totalSize: number;
  readonly offsetStart: number;
  readonly itemOffsets: readonly number[];
  readonly resolvedSizes: readonly number[];
}

/**
 * Computes the half-open `[start, end)` visible window and cumulative item offsets
 * for fixed-size or variable-size virtualized lists.
 */
export function computeVirtualWindow(input: VirtualWindowInput): VirtualWindowMetrics {
  const count = Math.max(0, Math.trunc(input.count));
  const overscan = Math.max(0, Math.trunc(input.overscan ?? 2));
  const scrollTop = Math.max(0, input.scrollTop);
  const viewportH = Math.max(1, input.viewportHeight);

  const resolvedSizes: number[] = [];
  const itemOffsets: number[] = [];
  let running = 0;

  for (let i = 0; i < count; i += 1) {
    itemOffsets.push(running);
    const raw = typeof input.itemSizes === 'number' ? input.itemSizes : (input.itemSizes[i] ?? 32);
    const size = Math.max(1, raw);
    resolvedSizes.push(size);
    running += size;
  }

  if (count === 0) {
    return {
      start: 0,
      end: 0,
      totalSize: 0,
      offsetStart: 0,
      itemOffsets,
      resolvedSizes,
    };
  }

  let firstVisible = 0;
  while (
    firstVisible < count - 1 &&
    (itemOffsets[firstVisible] ?? 0) + (resolvedSizes[firstVisible] ?? 0) <= scrollTop
  ) {
    firstVisible += 1;
  }

  const maxBottom = scrollTop + viewportH;
  let lastVisible = firstVisible;
  while (lastVisible < count && (itemOffsets[lastVisible] ?? 0) < maxBottom) {
    lastVisible += 1;
  }

  const start = Math.max(0, firstVisible - overscan);
  const end = Math.min(count, Math.max(start + 1, lastVisible + overscan));
  return {
    start,
    end,
    totalSize: running,
    offsetStart: itemOffsets[start] ?? 0,
    itemOffsets,
    resolvedSizes,
  };
}

/**
 * Computes the minimum scroll offset needed to keep item `index` fully inside `viewportHeight`.
 */
export function scrollOffsetForIndex(
  metrics: Pick<VirtualWindowMetrics, 'itemOffsets' | 'resolvedSizes' | 'totalSize'>,
  index: number,
  currentScrollTop: number,
  viewportHeight: number,
): number {
  const count = metrics.itemOffsets.length;
  if (count === 0) return 0;
  const clamped = Math.max(0, Math.min(count - 1, Math.trunc(index)));
  const top = metrics.itemOffsets[clamped] ?? 0;
  const bottom = top + (metrics.resolvedSizes[clamped] ?? 0);
  const maxScroll = Math.max(0, metrics.totalSize - Math.max(1, viewportHeight));
  if (top < currentScrollTop) {
    return Math.min(maxScroll, top);
  }
  if (bottom > currentScrollTop + viewportHeight) {
    return Math.min(maxScroll, Math.max(0, bottom - viewportHeight));
  }
  return Math.min(maxScroll, Math.max(0, currentScrollTop));
}
