/**
 * Scans that have nothing to answer with for now, each with what is missing. Their chips stand
 * there disabled and say so, instead of vanishing or changing nothing without a word.
 */

import { AGENT_USAGE_OFF_LINES } from '../format/usage.ts';
import type { ScanPlace } from '../mode.ts';
import type { ScanMode, SimianSpaceSnapshot } from '../types.ts';
import { areAllHostsUnavailable } from './availability.ts';
import { type LensQuestion, lensReading } from './lens.ts';
import type { SnapshotIndex } from './snapshot-index.ts';

export type ScanGaps = ReadonlyMap<ScanMode, string>;

export const NO_SCAN_GAPS: ScanGaps = new Map();

const IN_SYSTEM: readonly LensQuestion[] = ['consumption', 'context'];
const ON_MAP: readonly LensQuestion[] = ['attention', ...IN_SYSTEM];

/** What is missing when nobody has a number. */
const MISSING: Readonly<Record<LensQuestion, string>> = {
  attention: 'No agent here reports its state yet.',
  consumption: 'No agent here reports its token use yet.',
  context: 'No agent here reports its context yet.',
};

type Snapshot = Pick<SimianSpaceSnapshot, 'usage' | 'bodies'>;
type Index = Pick<SnapshotIndex, 'peersBySystem' | 'machineById'>;

/** Stands for all systems together; no system has an empty id. */
const MAP = '';

const found = new WeakMap<object, Map<string, ScanGaps>>();

/** The same object for as long as the snapshot is the same, so that a bar at rest stays at rest. */
export function scanGaps(
  snapshot: Snapshot,
  index: Index,
  place: ScanPlace,
  systemId: string | null,
): ScanGaps {
  const at = place === 'map' ? MAP : place === 'system' ? systemId : null;
  if (at === null) return NO_SCAN_GAPS;
  const known = found.get(snapshot) ?? new Map<string, ScanGaps>();
  found.set(snapshot, known);
  const gaps = known.get(at) ?? gapsOf(snapshot, index, at);
  known.set(at, gaps);
  return gaps;
}

function gapsOf(snapshot: Snapshot, index: Index, at: string): ScanGaps {
  const bodies = at === MAP ? snapshot.bodies : (index.peersBySystem.get(at) ?? []);
  const gaps = new Map<ScanMode, string>();
  const away = bodies.length > 0 && areAllHostsUnavailable(bodies, index);
  for (const question of at === MAP ? ON_MAP : IN_SYSTEM) {
    if (bodies.some((body) => lensReading(question, body, index, 0) !== null)) continue;
    gaps.set(
      question,
      snapshot.usage === 'off' && question !== 'attention'
        ? AGENT_USAGE_OFF_LINES
        : away
          ? 'No machine here is available now.'
          : MISSING[question],
    );
  }
  return gaps;
}
