/**
 * A way in leads from a thing chosen on the map to the view of its own. Its children are the
 * doors: the button beside the thing, the one in the side panel, the double click, and Enter.
 * Every door asks `wayInto`, so a planet gets all of them with one more case here.
 */

import { ICONS } from '../assets.ts';
import type { SnapshotIndex } from '../select/snapshot-index.ts';
import type { SelectionTarget } from '../types.ts';
import type { NavAction } from './state.ts';

interface Door {
  readonly icon: string;
  readonly label: string;
  readonly tooltip: string;
}

export interface WayIn extends Door {
  readonly action: NavAction;
}

export const DOORS = {
  system: { icon: ICONS.solarSystem, label: 'Solar system', tooltip: 'Open solar system' },
  machine: { icon: ICONS.machine, label: 'Machine', tooltip: 'Open machine' },
} as const satisfies Record<string, Door>;

/** Null where no view of its own can be opened, also for a thing that is no longer listed. */
export function wayInto(target: SelectionTarget, index: SnapshotIndex): WayIn | null {
  switch (target.kind) {
    case 'system':
      return index.systemById.has(target.systemId)
        ? { ...DOORS.system, action: { type: 'zoom-system', systemId: target.systemId } }
        : null;
    case 'machine':
      return index.machineById.get(target.machineId)?.connection === 'connected'
        ? { ...DOORS.machine, action: { type: 'zoom-machine', machineId: target.machineId } }
        : null;
    default:
      return null;
  }
}
