/**
 * Scans that have nothing to answer with for now, each with what is missing. Their chips stand
 * there disabled and say so, instead of vanishing or changing nothing without a word.
 */

import { hasTokenRate } from '../format/agent.ts';
import { AGENT_USAGE_OFF_LINES } from '../format/usage.ts';
import type { ScanPlace } from '../mode.ts';
import type { Body, ScanMode, SimianSpaceSnapshot } from '../types.ts';
import { contextBand } from './scan.ts';
import type { SnapshotIndex } from './snapshot-index.ts';

export type ScanGaps = ReadonlyMap<ScanMode, string>;

export const NO_SCAN_GAPS: ScanGaps = new Map();

/** The numbers that a scan compares: who has one, and the words for when nobody has. */
const MEASURES: readonly {
  readonly scan: ScanMode;
  readonly isKnown: (body: Body) => boolean;
  readonly missing: string;
}[] = [
  {
    scan: 'consumption',
    isKnown: hasTokenRate,
    missing: 'No agent here reports its token use yet.',
  },
  {
    scan: 'context',
    isKnown: (body) => contextBand(body.contextUsed, body.contextCapacity) !== 'unknown',
    missing: 'No agent here reports its context yet.',
  },
];

const found = new WeakMap<object, Map<string, ScanGaps>>();

/** The same object for as long as the snapshot is the same, so that a bar at rest stays at rest. */
export function scanGaps(
  snapshot: Pick<SimianSpaceSnapshot, 'usage'>,
  index: Pick<SnapshotIndex, 'peersBySystem'>,
  place: ScanPlace,
  systemId: string | null,
): ScanGaps {
  if (place !== 'system' || systemId === null) return NO_SCAN_GAPS;
  const known = found.get(snapshot) ?? new Map<string, ScanGaps>();
  found.set(snapshot, known);
  const gaps = known.get(systemId) ?? gapsOf(snapshot, index, systemId);
  known.set(systemId, gaps);
  return gaps;
}

function gapsOf(
  snapshot: Pick<SimianSpaceSnapshot, 'usage'>,
  index: Pick<SnapshotIndex, 'peersBySystem'>,
  systemId: string,
): ScanGaps {
  const planets = index.peersBySystem.get(systemId) ?? [];
  const gaps = new Map<ScanMode, string>();
  for (const { scan, isKnown, missing } of MEASURES) {
    if (!planets.some(isKnown))
      gaps.set(scan, snapshot.usage === 'off' ? AGENT_USAGE_OFF_LINES : missing);
  }
  return gaps;
}
