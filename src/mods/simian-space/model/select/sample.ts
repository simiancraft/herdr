/**
 * Pure priority-preserving bounded sampling for Simian Space.
 * Imports ONLY from `../types.ts`, `./snapshot-index.ts`, and `./subtree.ts`
 * (zero `herdr` or `gpui-kit` deps).
 */

import type { Body } from '../types.ts';
import type { SnapshotIndex } from './snapshot-index.ts';
import { hasWaitingInSubtree } from './subtree.ts';

interface SamplePriorityOptions<T> {
  /** Selected item(s): guaranteed membership under a cap without changing display order. */
  isSelected?: (item: T) => boolean;
}

/**
 * Bounded sample where priority (selected, then `isPriority`) decides ONLY membership;
 * display order always preserves the stable input order of `items` so selecting an item
 * or changing its status never reorders clickable rows or cards.
 * If protected items alone exceed `limit`, the cap grows to fit every protected item.
 */
export function sampleWithPriority<T>(
  items: readonly T[],
  limit: number,
  isPriority: (item: T) => boolean,
  options?: SamplePriorityOptions<T>,
): { shown: T[]; remainder: number } {
  const cap = Math.max(0, Math.floor(limit));
  if (cap === 0 || items.length === 0) {
    return { shown: [], remainder: items.length };
  }
  const keptIndices = new Set<number>();
  const regularIndices: number[] = [];
  for (let i = 0; i < items.length; i += 1) {
    const item = items[i];
    if (item === undefined) continue;
    if (options?.isSelected?.(item) === true || isPriority(item)) {
      keptIndices.add(i);
    } else {
      regularIndices.push(i);
    }
  }
  for (const idx of regularIndices) {
    if (keptIndices.size >= cap) break;
    keptIndices.add(idx);
  }
  const shown: T[] = [];
  for (let i = 0; i < items.length; i += 1) {
    if (!keptIndices.has(i)) continue;
    const item = items[i];
    if (item !== undefined) shown.push(item);
  }
  return {
    shown,
    remainder: items.length - shown.length,
  };
}

/**
 * Priority-preserving body cap: membership always includes the selected body plus
 * all blocked (including bodies with a blocked descendant helper when `index` is supplied)
 * and error bodies (growing past `limit` if needed), while keeping the stable input display
 * order so clicking or status updates never shuffle peers/moons.
 */
export function sampleBodiesWithCap(
  bodies: readonly Body[],
  limit: number,
  selectedBodyId: string | null,
  index?: Pick<SnapshotIndex, 'helperSummaryByBody'>,
): { shown: Body[]; remainder: number } {
  return sampleWithPriority(
    bodies,
    limit,
    (body) =>
      body.status === 'blocked' ||
      body.status === 'error' ||
      (index !== undefined && hasWaitingInSubtree(body, index)),
    {
      isSelected: (body) => selectedBodyId !== null && body.id === selectedBodyId,
    },
  );
}
