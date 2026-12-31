/** One system of the demo, filled to 12 planets and 30 moons. Fictional names only. */

import { buildDemoSnapshot } from '../../../../../../src/mods/simian-space/model/demo.ts';
import {
  indexSnapshot,
  type SnapshotIndex,
} from '../../../../../../src/mods/simian-space/model/select/snapshot-index.ts';
import type {
  Body,
  SimianSpaceSnapshot,
} from '../../../../../../src/mods/simian-space/model/types.ts';

export interface CrowdedSystem {
  readonly snapshot: SimianSpaceSnapshot;
  readonly index: SnapshotIndex;
  readonly systemId: string;
  readonly planets: readonly Body[];
}

export function crowdedSystem(nowMs: number, planetCount = 12, moonCount = 30): CrowdedSystem {
  const demo = buildDemoSnapshot(nowMs);
  const system = demo.systems[0];
  const planet = demo.bodies.find((b) => b.role === 'planet' && b.systemId === system?.id);
  const moon = demo.bodies.find((b) => b.role === 'moon' && b.systemId === system?.id);
  if (!(system && planet && moon))
    throw new Error('the demo has a system with a planet and a moon');
  const planets: Body[] = Array.from({ length: planetCount }, (_unused, at) => ({
    ...planet,
    id: `planet:sample-${at}`,
    rootPlanetId: `planet:sample-${at}`,
    address: `sample/p${at}`,
    label: `Sample ${at + 1}`,
    status: at === planetCount - 1 ? 'blocked' : 'working',
  }));
  const moons: Body[] = Array.from({ length: moonCount }, (_unused, at) => ({
    ...moon,
    id: `moon:sample-${at}`,
    address: `sample/m${at}`,
    label: `Helper ${at + 1}`,
    status: 'working',
    parentId: `planet:sample-${at % planetCount}`,
    rootPlanetId: `planet:sample-${at % planetCount}`,
  }));
  const snapshot: SimianSpaceSnapshot = {
    ...demo,
    bodies: [...demo.bodies.filter((b) => b.systemId !== system.id), ...planets, ...moons],
    systems: demo.systems.map((s) =>
      s.id === system.id ? { ...s, planetIds: planets.map((p) => p.id) } : s,
    ),
  };
  return { snapshot, index: indexSnapshot(snapshot), systemId: system.id, planets };
}
