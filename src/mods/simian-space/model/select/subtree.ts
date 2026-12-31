/**
 * Pure helper subtree lookup queries over `SnapshotIndex` for Simian Space.
 * Imports ONLY types and constants from `../types.ts` and `./snapshot-index.ts`
 * (zero `herdr` or `gpui-kit` deps).
 */

import type { Body } from '../types.ts';
import type { HelperSubtreeSummary, SnapshotIndex } from './snapshot-index.ts';
import { EMPTY_HELPER_SUMMARY } from './snapshot-index.ts';

/**
 * Returns the precomputed descendant helper summary for `bodyId` from `SnapshotIndex` in O(1)
 * without walking the subtree.
 */
export function summarizeHelpersBelow(
  bodyId: string,
  index: Pick<SnapshotIndex, 'helperSummaryByBody'>,
): HelperSubtreeSummary {
  return index.helperSummaryByBody.get(bodyId) ?? EMPTY_HELPER_SUMMARY;
}

/**
 * Returns true when `body` itself or ANY helper below it at any depth is blocked.
 * Reads `index.helperSummaryByBody` in O(1) without walking the subtree.
 */
export function hasWaitingInSubtree(
  body: Pick<Body, 'id' | 'status'>,
  index: Pick<SnapshotIndex, 'helperSummaryByBody'>,
): boolean {
  if (body.status === 'blocked') return true;
  const summary = index.helperSummaryByBody.get(body.id);
  return summary !== undefined && summary.blocked.length > 0;
}

/** Returns true when a planet or any helper below it waits for a person or failed. */
export function needsPerson(
  planet: Pick<Body, 'id' | 'status'>,
  index: Pick<SnapshotIndex, 'helperSummaryByBody' | 'attention'>,
): boolean {
  return (
    planet.status === 'error' ||
    hasWaitingInSubtree(planet, index) ||
    index.attention.failed.some((helper) => helper.rootPlanetId === planet.id)
  );
}
