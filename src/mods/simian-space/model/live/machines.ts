/** The machines and systems of a live snapshot, with what is counted in each of them. */

import type {
  Body,
  ConnectionState,
  LiveInput,
  Machine,
  RawMachine,
  RawSpace,
  System,
} from '../types.ts';
import {
  type BodyDraft,
  connectionStateOf,
  machineIdOf,
  machineLabelOf,
  spaceSystemIdOf,
  unassignedSystemIdOf,
} from './draft.ts';

interface SystemCounts {
  planetIds: string[];
  moonCount: number;
  liveWorkingCount: number;
  lastKnownWorkingCount: number;
  attentionCount: number;
  unavailableAttentionCount: number;
}

interface MachineCounts {
  liveWorkingCount: number;
  lastKnownWorkingCount: number;
  attentionCount: number;
  totalAgents: number;
}

interface SystemBase {
  id: string;
  machineId: string;
  machineName: string;
  name: string;
  named: boolean;
  unassigned: boolean;
  folder: string | null;
  branch: string | null;
  active: boolean;
}

export function resolveMachinesAndConnections(
  input: LiveInput,
  spaceById: ReadonlyMap<string, RawSpace>,
  bodyMap: ReadonlyMap<string, BodyDraft>,
  machineByKey: ReadonlyMap<string | null, RawMachine>,
): {
  orderedMachineKeys: (string | null)[];
  connectionByMachineId: Map<string, ConnectionState>;
} {
  const discoveredMachineKeys = new Set<string | null>();
  for (const m of input.machines) discoveredMachineKeys.add(m.name);
  for (const s of spaceById.values()) discoveredMachineKeys.add(s.machine);
  for (const d of bodyMap.values()) discoveredMachineKeys.add(d.machineKey);

  const orderedMachineKeys: (string | null)[] = [];
  if (discoveredMachineKeys.has(null)) {
    orderedMachineKeys.push(null);
  }
  for (const key of discoveredMachineKeys) {
    if (key !== null) {
      orderedMachineKeys.push(key);
    }
  }

  const connectionByMachineId = new Map<string, ConnectionState>();
  for (const machineKey of orderedMachineKeys) {
    connectionByMachineId.set(
      machineIdOf(machineKey),
      connectionStateOf(machineByKey.get(machineKey)),
    );
  }

  return { orderedMachineKeys, connectionByMachineId };
}

export function aggregateCounts(
  allBodies: readonly Body[],
  connectionByMachineId: ReadonlyMap<string, ConnectionState>,
): {
  systemCounts: Map<string, SystemCounts>;
  machineCounts: Map<string, MachineCounts>;
} {
  // Cross-machine placement and helper-space attribution rules:
  // - Every body is counted once in `totalAgents` (and `liveWorkingCount`/`lastKnownWorkingCount`) at the machine in its address.
  // - A helper belongs to its root planet's system for every count and for drawing.
  // - Attention for ANY blocked body (planet or helper) is attributed to the system it is placed in
  //   and THAT system's machine, keeping per-machine, per-system, and global attention totals exact.
  const systemCounts = new Map<string, SystemCounts>();
  const machineCounts = new Map<string, MachineCounts>();
  const ensureSystemCounts = (systemId: string): SystemCounts => {
    let sc = systemCounts.get(systemId);
    if (sc === undefined) {
      sc = {
        planetIds: [],
        moonCount: 0,
        liveWorkingCount: 0,
        lastKnownWorkingCount: 0,
        attentionCount: 0,
        unavailableAttentionCount: 0,
      };
      systemCounts.set(systemId, sc);
    }
    return sc;
  };
  const ensureMachineCounts = (machineId: string): MachineCounts => {
    let mc = machineCounts.get(machineId);
    if (mc === undefined) {
      mc = { liveWorkingCount: 0, lastKnownWorkingCount: 0, attentionCount: 0, totalAgents: 0 };
      machineCounts.set(machineId, mc);
    }
    return mc;
  };

  for (const b of allBodies) {
    const sc = ensureSystemCounts(b.systemId);
    if (b.role === 'planet') {
      sc.planetIds.push(b.id);
    } else {
      sc.moonCount += 1;
    }
    const hostUnavailable = connectionByMachineId.get(b.machineId) === 'unavailable';
    if (b.status === 'working') {
      if (hostUnavailable) sc.lastKnownWorkingCount += 1;
      else sc.liveWorkingCount += 1;
    }

    const ownMachine = ensureMachineCounts(b.machineId);
    ownMachine.totalAgents += 1;
    if (b.status === 'working') {
      if (hostUnavailable) ownMachine.lastKnownWorkingCount += 1;
      else ownMachine.liveWorkingCount += 1;
    }

    if (b.status === 'blocked') {
      sc.attentionCount += 1;
      if (hostUnavailable) {
        sc.unavailableAttentionCount += 1;
      }
      ensureMachineCounts(b.placedMachineId).attentionCount += 1;
    }
  }

  return { systemCounts, machineCounts };
}

export function buildLiveSystems(
  spaceById: ReadonlyMap<string, RawSpace>,
  orderedMachineKeys: readonly (string | null)[],
  unassignedMachines: ReadonlySet<string | null>,
  systemCounts: ReadonlyMap<string, SystemCounts>,
): System[] {
  const systems: System[] = [];
  for (const space of spaceById.values()) {
    const sysId = spaceSystemIdOf(space.id);
    const machineId = machineIdOf(space.machine);
    const folder = space.folder !== null && space.folder.length > 0 ? space.folder : null;

    systems.push(
      makeSystem(
        {
          id: sysId,
          machineId,
          machineName: machineLabelOf(space.machine),
          name: space.name,
          named: space.named,
          unassigned: false,
          folder,
          branch: space.branch,
          active: space.active,
        },
        systemCounts.get(sysId),
      ),
    );
  }

  for (const machineKey of orderedMachineKeys) {
    if (!unassignedMachines.has(machineKey)) continue;
    const machineId = machineIdOf(machineKey);
    const sysId = unassignedSystemIdOf(machineId);

    systems.push(
      makeSystem(
        {
          id: sysId,
          machineId,
          machineName: machineLabelOf(machineKey),
          name: 'Unassigned',
          named: false,
          unassigned: true,
          folder: null,
          branch: null,
          active: false,
        },
        systemCounts.get(sysId),
      ),
    );
  }

  return systems;
}

export function buildLiveMachines(
  orderedMachineKeys: readonly (string | null)[],
  connectionByMachineId: ReadonlyMap<string, ConnectionState>,
  systems: readonly System[],
  machineCounts: ReadonlyMap<string, MachineCounts>,
): Machine[] {
  const systemIdsByMachine = new Map<string, string[]>();
  for (const sys of systems) {
    const list = systemIdsByMachine.get(sys.machineId);
    if (list !== undefined) {
      list.push(sys.id);
    } else {
      systemIdsByMachine.set(sys.machineId, [sys.id]);
    }
  }

  return orderedMachineKeys.map((machineKey) => {
    const machineId = machineIdOf(machineKey);
    const connection = connectionByMachineId.get(machineId) ?? 'unknown';
    const counts = machineCounts.get(machineId);

    return {
      id: machineId,
      machineKey,
      displayName: machineLabelOf(machineKey),
      connection,
      lastSeenMs: null,
      systemIds: systemIdsByMachine.get(machineId) ?? [],
      liveWorkingCount: counts?.liveWorkingCount ?? 0,
      lastKnownWorkingCount: counts?.lastKnownWorkingCount ?? 0,
      attentionCount: counts?.attentionCount ?? 0,
      totalAgents: counts?.totalAgents ?? 0,
      gpuUtilization: null,
    };
  });
}

function makeSystem(base: SystemBase, counts: SystemCounts | undefined): System {
  return {
    ...base,
    planetIds: counts?.planetIds ?? [],
    moonCount: counts?.moonCount ?? 0,
    liveWorkingCount: counts?.liveWorkingCount ?? 0,
    lastKnownWorkingCount: counts?.lastKnownWorkingCount ?? 0,
    attentionCount: counts?.attentionCount ?? 0,
    unavailableAttentionCount: counts?.unavailableAttentionCount ?? 0,
  };
}
