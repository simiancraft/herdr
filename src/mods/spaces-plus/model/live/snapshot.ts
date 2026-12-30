/**
 * Pure live snapshot projection for Spaces Plus.
 * Assembles machines, systems, bodies, attentionQueue, and events from `LiveInput`.
 */

import { formatLocation } from '../format/agent.ts';
import { formatSystemActivityLine } from '../format/fleet.ts';
import type {
  AttentionItem,
  Body,
  ConnectionState,
  LiveInput,
  Machine,
  RawAgent,
  RawMachine,
  RawPane,
  RawSpace,
  RawTerminal,
  SpacesPlusSnapshot,
  System,
  TimelineEvent,
} from '../types.ts';
import type { BodyDraft } from './draft.ts';
import {
  connectionStateOf,
  createDraftFromAgentFallback,
  createDraftFromTerminal,
  createsCycle,
  machineIdOf,
  machineKeyFromAddress,
  machineLabelOf,
  resolveDirectSpaceFields,
  resolveInheritedSpace,
  resolveParentAddress,
  spaceSystemIdOf,
  unassignedSystemIdOf,
} from './draft.ts';
import { isLiveTerminalState } from './parse.ts';

/**
 * Builds a live `SpacesPlusSnapshot` purely from `LiveInput` and `nowMs`.
 * Never invents unobserved values; every unknown field stays `null`, `'unknown'`, or `[]`.
 */
export function buildLiveSnapshot(input: LiveInput, nowMs: number): SpacesPlusSnapshot {
  const paneByTerminal = new Map<string, RawPane>();
  for (const pane of input.panes) {
    if (pane.terminal !== null && !paneByTerminal.has(pane.terminal)) {
      paneByTerminal.set(pane.terminal, pane);
    }
  }

  const agentByAddress = new Map<string, RawAgent>();
  for (const agent of input.agents) {
    if (!agentByAddress.has(agent.address)) {
      agentByAddress.set(agent.address, agent);
    }
  }

  const spaceById = new Map<string, RawSpace>();
  for (const space of input.spaces) {
    if (!spaceById.has(space.id)) {
      spaceById.set(space.id, space);
    }
  }

  const machineByKey = new Map<string | null, RawMachine>();
  for (const machine of input.machines) {
    if (!machineByKey.has(machine.name)) {
      machineByKey.set(machine.name, machine);
    }
  }

  // Pass 1: Build all bodies from terminals.
  // - Only `state === 'finished'` removes a terminal (blocking `agents()` fallback per S10).
  // - `state === 'live'` builds a body when `term.status !== null`, or attaches as a statusless
  //   live process terminal when `term.status === null` (blocking `agents()` fallback per S10).
  // - `state === 'unknown'` (missing or unrecognized state word): kept when `agents()` still lists
  //   the address (preferring the less-lossy terminal row when `term.status !== null`, else the
  //   `agents()` fallback); dropped when `agents()` does not list it (preserving S4).
  const seenTerminalAddresses = new Set<string>();
  const bodyMap = new Map<string, BodyDraft>();
  const statuslessLiveTerminals: RawTerminal[] = [];

  for (const term of input.terminals) {
    if (seenTerminalAddresses.has(term.address)) continue;
    seenTerminalAddresses.add(term.address);

    if (term.state === 'finished') continue;

    const agent = agentByAddress.get(term.address);
    const pane = paneByTerminal.get(term.address);

    if (isLiveTerminalState(term.state)) {
      if (term.status === null) {
        statuslessLiveTerminals.push(term);
        continue;
      }
      bodyMap.set(term.address, createDraftFromTerminal(term, agent, pane));
      continue;
    }

    if (agent === undefined) continue;
    bodyMap.set(
      term.address,
      term.status !== null
        ? createDraftFromTerminal(term, agent, pane)
        : createDraftFromAgentFallback(agent, pane),
    );
  }

  // Defensive fallback: include any agent from `input.agents` missing from `input.terminals`.
  for (const agent of input.agents) {
    if (seenTerminalAddresses.has(agent.address) || bodyMap.has(agent.address)) continue;
    const pane = paneByTerminal.get(agent.address);
    bodyMap.set(agent.address, createDraftFromAgentFallback(agent, pane));
  }

  // Pass 2: Resolve parents AFTER all bodies exist (order-independent, cycle-safe).
  for (const draft of bodyMap.values()) {
    const resolved = resolveParentAddress(draft.body.address, draft.rawParent, bodyMap);
    if (resolved !== null && !createsCycle(draft.body.address, resolved, bodyMap)) {
      draft.body.role = 'moon';
      draft.parentAddress = resolved;
      draft.body.parentId = `planet:${resolved}`;
    }
  }

  for (const draft of bodyMap.values()) {
    const parentAddr = draft.parentAddress;
    if (parentAddr !== null) {
      const parentDraft = bodyMap.get(parentAddr);
      if (parentDraft !== undefined) {
        parentDraft.body.moonIds.push(draft.body.id);
      }
    }
  }

  // Pass 3: Attach statusless live terminals as ProcessRows under their resolved parent body.
  for (const term of statuslessLiveTerminals) {
    const parentAddr = resolveParentAddress(term.address, term.parent, bodyMap);
    if (parentAddr === null) continue;
    const parentDraft = bodyMap.get(parentAddr);
    if (parentDraft === undefined) continue;
    const pane = paneByTerminal.get(term.address);
    parentDraft.body.processes.push({
      address: term.address,
      label: term.name ?? term.programName ?? term.address,
      cwd: term.foregroundCwd ?? pane?.cwd ?? term.cwd ?? null,
    });
  }

  // Pass 4: Resolve space/system for every body (direct space, else inherit from live ancestor
  // including statusless live parent terminals per Rule 4, else Unassigned).
  const statuslessByAddress = new Map<string, RawTerminal>();
  for (const term of statuslessLiveTerminals) {
    statuslessByAddress.set(term.address, term);
  }

  const directSpaceByAddress = new Map<string, RawSpace | null>();
  const spaceParentByAddress = new Map<string, string | null>();
  for (const draft of bodyMap.values()) {
    directSpaceByAddress.set(
      draft.body.address,
      resolveDirectSpaceFields(draft.machineKey, draft.agentSpace, draft.spaceLabel, spaceById),
    );
    spaceParentByAddress.set(
      draft.body.address,
      draft.parentAddress ??
        resolveParentAddress(draft.body.address, draft.rawParent, statuslessByAddress),
    );
  }
  for (const term of statuslessLiveTerminals) {
    directSpaceByAddress.set(
      term.address,
      resolveDirectSpaceFields(
        machineKeyFromAddress(term.address),
        null,
        term.spaceLabel,
        spaceById,
      ),
    );
    spaceParentByAddress.set(
      term.address,
      resolveParentAddress(term.address, term.parent, bodyMap) ??
        resolveParentAddress(term.address, term.parent, statuslessByAddress),
    );
  }

  const allBodies: Body[] = Array.from(bodyMap.values(), (d) => d.body);
  const bodyById = new Map<string, Body>(allBodies.map((b) => [b.id, b]));

  const rootPlanetOf = (body: Body): Body => {
    let current = body;
    const visited = new Set<string>([body.id]);
    while (current.role === 'moon' && current.parentId !== null) {
      if (visited.has(current.parentId)) break;
      visited.add(current.parentId);
      const parent = bodyById.get(current.parentId);
      if (parent === undefined) break;
      current = parent;
    }
    return current;
  };

  // Resolve systems for root planets first (direct space, else inherit through live parent chain,
  // else per-machine Unassigned). Then bind every helper (moon) to its root planet's system for
  // all counts and drawing while keeping any distinct own reported space on `ownSpaceName` (Amendment 4).
  const unassignedMachines = new Set<string | null>();
  for (const draft of bodyMap.values()) {
    if (rootPlanetOf(draft.body) !== draft.body) continue;
    const resolvedSpace = resolveInheritedSpace(
      draft.body.address,
      spaceParentByAddress,
      directSpaceByAddress,
    );
    if (resolvedSpace !== null) {
      draft.body.systemId = spaceSystemIdOf(resolvedSpace.id);
      draft.body.systemName = resolvedSpace.name;
    } else {
      draft.body.systemId = unassignedSystemIdOf(draft.body.machineId);
      draft.body.systemName = 'Unassigned';
      unassignedMachines.add(draft.machineKey);
    }
    draft.body.ownSpaceName = null;
  }

  for (const draft of bodyMap.values()) {
    const rootPlanet = rootPlanetOf(draft.body);
    if (rootPlanet === draft.body) continue;
    draft.body.systemId = rootPlanet.systemId;
    draft.body.systemName = rootPlanet.systemName;
    const ownDirectSpace = directSpaceByAddress.get(draft.body.address) ?? null;
    draft.body.ownSpaceName =
      ownDirectSpace !== null && spaceSystemIdOf(ownDirectSpace.id) !== rootPlanet.systemId
        ? ownDirectSpace.name
        : null;
  }

  // Map every system id (real spaces and per-machine Unassigned systems) to the machine that owns it.
  const systemMachineIdBySystemId = new Map<string, string>();
  for (const space of input.spaces) {
    systemMachineIdBySystemId.set(spaceSystemIdOf(space.id), machineIdOf(space.machine));
  }
  for (const machineKey of unassignedMachines) {
    const mid = machineIdOf(machineKey);
    systemMachineIdBySystemId.set(unassignedSystemIdOf(mid), mid);
  }

  // Aggregate per-system and per-machine body counts in one single pass over allBodies.
  // Amendment 4 contract rules:
  // - Every body is counted once in `totalAgents` (and `workingCount`) at the machine in its address.
  // - A helper belongs to its root planet's system for every count and for drawing.
  // - Attention for ANY blocked body (planet or helper) is attributed to the system it is placed in
  //   and THAT system's machine, keeping per-machine, per-system, and global attention totals exact.
  interface SystemCounts {
    planetIds: string[];
    moonCount: number;
    workingCount: number;
    lastKnownWorkingCount: number;
    attentionCount: number;
    unavailableAttentionCount: number;
    totalCount: number;
  }
  interface MachineCounts {
    workingCount: number;
    attentionCount: number;
    totalAgents: number;
  }
  const systemCounts = new Map<string, SystemCounts>();
  const machineCounts = new Map<string, MachineCounts>();
  const ensureSystemCounts = (systemId: string): SystemCounts => {
    let sc = systemCounts.get(systemId);
    if (sc === undefined) {
      sc = {
        planetIds: [],
        moonCount: 0,
        workingCount: 0,
        lastKnownWorkingCount: 0,
        attentionCount: 0,
        unavailableAttentionCount: 0,
        totalCount: 0,
      };
      systemCounts.set(systemId, sc);
    }
    return sc;
  };
  const ensureMachineCounts = (machineId: string): MachineCounts => {
    let mc = machineCounts.get(machineId);
    if (mc === undefined) {
      mc = { workingCount: 0, attentionCount: 0, totalAgents: 0 };
      machineCounts.set(machineId, mc);
    }
    return mc;
  };

  // Collect all machines (local first, then remaining in discovery order) and resolve their
  // connection state up front so system live-working counts and recentActivity exclude unavailable hosts.
  const discoveredMachineKeys = new Set<string | null>();
  for (const m of input.machines) discoveredMachineKeys.add(m.name);
  for (const s of input.spaces) discoveredMachineKeys.add(s.machine);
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

  for (const b of allBodies) {
    const sc = ensureSystemCounts(b.systemId);
    sc.totalCount += 1;
    if (b.role === 'planet') {
      sc.planetIds.push(b.id);
    } else {
      sc.moonCount += 1;
    }
    const hostUnavailable = connectionByMachineId.get(b.machineId) === 'unavailable';
    if (b.status === 'working') {
      if (hostUnavailable) {
        sc.lastKnownWorkingCount += 1;
      } else {
        sc.workingCount += 1;
      }
    }

    const ownMachine = ensureMachineCounts(b.machineId);
    ownMachine.totalAgents += 1;
    if (b.status === 'working') ownMachine.workingCount += 1;

    if (b.status === 'blocked') {
      sc.attentionCount += 1;
      if (hostUnavailable) {
        sc.unavailableAttentionCount += 1;
      }
      const placedMachineId = systemMachineIdBySystemId.get(b.systemId) ?? b.machineId;
      ensureMachineCounts(placedMachineId).attentionCount += 1;
    }
  }

  // Build Systems: real Herdr spaces first, then per-machine Unassigned systems when needed.
  const systems: System[] = input.spaces.map((space) => {
    const sysId = spaceSystemIdOf(space.id);
    const machineId = machineIdOf(space.machine);
    const machineName = machineLabelOf(space.machine);
    const counts = systemCounts.get(sysId);
    const planetIds = counts?.planetIds ?? [];
    const moonCount = counts?.moonCount ?? 0;
    const workingCount = counts?.workingCount ?? 0;
    const lastKnownWorkingCount = counts?.lastKnownWorkingCount ?? 0;
    const attentionCount = counts?.attentionCount ?? 0;
    const unavailableAttentionCount = counts?.unavailableAttentionCount ?? 0;
    const totalCount = counts?.totalCount ?? 0;
    const folder = space.folder !== null && space.folder.length > 0 ? space.folder : null;

    return {
      id: sysId,
      machineId,
      machineName,
      name: space.name,
      named: space.named,
      unassigned: false,
      folder,
      branch: space.branch,
      active: space.active,
      planetIds,
      moonCount,
      workingCount,
      attentionCount,
      recentActivity: formatSystemActivityLine({
        attentionCount,
        attentionLastKnown: attentionCount > 0 && unavailableAttentionCount === attentionCount,
        working: { live: workingCount, lastKnown: lastKnownWorkingCount },
        bodyCount: totalCount,
      }),
    };
  });

  for (const machineKey of orderedMachineKeys) {
    if (!unassignedMachines.has(machineKey)) continue;
    const machineId = machineIdOf(machineKey);
    const machineName = machineLabelOf(machineKey);
    const sysId = unassignedSystemIdOf(machineId);
    const counts = systemCounts.get(sysId);
    const planetIds = counts?.planetIds ?? [];
    const moonCount = counts?.moonCount ?? 0;
    const workingCount = counts?.workingCount ?? 0;
    const lastKnownWorkingCount = counts?.lastKnownWorkingCount ?? 0;
    const attentionCount = counts?.attentionCount ?? 0;
    const unavailableAttentionCount = counts?.unavailableAttentionCount ?? 0;
    const totalCount = counts?.totalCount ?? 0;

    systems.push({
      id: sysId,
      machineId,
      machineName,
      name: 'Unassigned',
      named: false,
      unassigned: true,
      folder: null,
      branch: null,
      active: false,
      planetIds,
      moonCount,
      workingCount,
      attentionCount,
      recentActivity: formatSystemActivityLine({
        attentionCount,
        attentionLastKnown: attentionCount > 0 && unavailableAttentionCount === attentionCount,
        working: { live: workingCount, lastKnown: lastKnownWorkingCount },
        bodyCount: totalCount,
      }),
    });
  }

  // Group system ids by machine in a single pass.
  const systemIdsByMachine = new Map<string, string[]>();
  for (const sys of systems) {
    const list = systemIdsByMachine.get(sys.machineId);
    if (list !== undefined) {
      list.push(sys.id);
    } else {
      systemIdsByMachine.set(sys.machineId, [sys.id]);
    }
  }

  // Build Machines: every body counted ONCE at the machine in its own address.
  const machinesOut: Machine[] = orderedMachineKeys.map((machineKey) => {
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
      workingCount: counts?.workingCount ?? 0,
      attentionCount: counts?.attentionCount ?? 0,
      totalAgents: counts?.totalAgents ?? 0,
      gpuUtilization: null,
    };
  });

  // Build AttentionQueue: blocked bodies ONLY, oldest first (`sinceMs` ascending, nulls last).
  const attentionQueue: AttentionItem[] = allBodies
    .filter((b) => b.status === 'blocked')
    .sort((a, b) => {
      if (a.sinceMs === null && b.sinceMs === null) return a.address.localeCompare(b.address);
      if (a.sinceMs === null) return 1;
      if (b.sinceMs === null) return -1;
      if (a.sinceMs !== b.sinceMs) return a.sinceMs - b.sinceMs;
      return a.address.localeCompare(b.address);
    })
    .map((b) => {
      const parent = b.parentId !== null ? bodyById.get(b.parentId) : undefined;
      return {
        id: `att:${b.id}`,
        bodyId: b.id,
        address: b.address,
        name: b.label,
        role: b.role,
        parentName: parent?.label ?? null,
        machineId: b.machineId,
        machineName: b.machineName,
        systemId: b.systemId,
        systemName: b.systemName,
        waitingSinceMs: b.sinceMs,
        blockedKind: b.blockedKind,
        requestSummary: b.blockedRequest,
        lastExchange: null,
      };
    });

  // Build TimelineEvents: one entry per reporting live agent (no cap), newest first with
  // unreported timestamps (`sinceMs === null`) sorted last.
  const systemById = new Map<string, System>(systems.map((s) => [s.id, s]));
  const events: TimelineEvent[] = [...allBodies]
    .sort((a, b) => {
      if (a.sinceMs === null && b.sinceMs === null) return a.address.localeCompare(b.address);
      if (a.sinceMs === null) return 1;
      if (b.sinceMs === null) return -1;
      if (b.sinceMs !== a.sinceMs) return b.sinceMs - a.sinceMs;
      return a.address.localeCompare(b.address);
    })
    .map((b) => ({
      id: `live-ev-${b.id}`,
      atMs: b.sinceMs,
      kind:
        b.status === 'blocked' ? 'attention' : b.status === 'done' ? 'completion' : 'transition',
      title: b.label,
      detail: formatLocation(b, systemById.get(b.systemId) ?? null),
      bodyId: b.id,
      cardNumber: null,
      systemId: b.systemId,
    }));

  return {
    mode: 'live',
    capturedAtMs: nowMs,
    machines: machinesOut,
    systems,
    bodies: allBodies,
    exchanges: [],
    workstations: [],
    attentionQueue,
    factories: [],
    events,
  };
}
