/**
 * Pure body context-band and scan-emphasis classification for Simian Space.
 * Returns named domain levels only (views own concrete opacity numbers and colors).
 * Imports ONLY types from `../types.ts` (zero `herdr` or `gpui-kit` deps).
 */

import type { Body, ScanMode } from '../types.ts';

export type ContextBand = 'ok' | 'warm' | 'full' | 'unknown';

export type ScanEmphasisLevel = 'normal' | 'unknown' | 'low' | 'quiet';

/** Classifies context utilization into ok / warm / full / unknown bands. */
export function contextBand(used: number | null, capacity: number | null): ContextBand {
  if (
    used === null ||
    capacity === null ||
    !Number.isFinite(used) ||
    !Number.isFinite(capacity) ||
    capacity <= 0 ||
    used < 0
  ) {
    return 'unknown';
  }
  const ratio = used / capacity;
  if (ratio >= 0.85) return 'full';
  if (ratio >= 0.65) return 'warm';
  return 'ok';
}

/** Named emphasis level for a body under the active scan mode (ui/ maps each level to opacity). */
export function scanEmphasis(
  scan: ScanMode,
  body: Body,
  hasBlockedMoon: boolean,
): ScanEmphasisLevel {
  switch (scan) {
    case 'attention':
      return body.status === 'blocked' || body.status === 'error' || hasBlockedMoon
        ? 'normal'
        : 'quiet';
    case 'context': {
      if (
        body.contextUsed === null ||
        body.contextCapacity === null ||
        !Number.isFinite(body.contextUsed) ||
        !Number.isFinite(body.contextCapacity) ||
        body.contextCapacity <= 0 ||
        body.contextUsed < 0
      ) {
        return 'unknown';
      }
      return body.contextUsed / body.contextCapacity >= 0.7 ? 'normal' : 'low';
    }
    case 'activity':
    case 'communication':
    case 'consumption':
    case 'ownership':
      return 'normal';
  }
}
