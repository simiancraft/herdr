/**
 * Pure live snapshot projection for Simian Space.
 * Assembles machines, systems, bodies, attentionQueue, and events from `LiveInput`.
 */

import { type HistoryTalk, isValidTalkAddress } from '../history/types.ts';
import { summarizeTalkWindow, TALK_LINE_WINDOW_MS } from '../traffic.ts';
import type {
  AttentionItem,
  Body,
  ConnectionState,
  ExchangeItem,
  LiveBodyUsageOverlay,
  LiveInput,
  Machine,
  RawAgent,
  RawMachine,
  RawPane,
  RawSpace,
  RawTerminal,
  SimianSpaceSnapshot,
  System,
  TalkReceiverCoverage,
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
  resolvePlacedMachineId,
  spaceSystemIdOf,
  unassignedSystemIdOf,
} from './draft.ts';
import { isLiveTerminalState } from './parse.ts';

interface LiveInputIndexes {
  paneByTerminal: Map<string, RawPane>;
  agentByAddress: Map<string, RawAgent>;
  spaceById: Map<string, RawSpace>;
  machineByKey: Map<string | null, RawMachine>;
}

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

/**
 * Builds a live `SimianSpaceSnapshot` purely from `LiveInput` and `nowMs`.
 * Never invents unobserved values; every unknown field stays `null`, `'unknown'`, or `[]`.
 */
export function buildLiveSnapshot(
  input: LiveInput,
  nowMs: number,
  usageByAddress?: ReadonlyMap<string, LiveBodyUsageOverlay>,
  usage: 'off' | 'on' = 'on',
  talks?: readonly HistoryTalk[],
  talkCoverageByAddress?: ReadonlyMap<string, TalkReceiverCoverage>,
): SimianSpaceSnapshot {
  const indexes = indexLiveInputs(input);
  const { bodyMap, statuslessLiveTerminals } = buildBodyDrafts(input, indexes);
  linkParentsAndProcesses(bodyMap, statuslessLiveTerminals, indexes.paneByTerminal);

  const { allBodies, bodyById, unassignedMachines } = resolveSpacesAndPlacement(
    bodyMap,
    statuslessLiveTerminals,
    indexes.spaceById,
  );
  if (usageByAddress !== undefined && usageByAddress.size > 0) {
    applyLiveBodyUsageOverlays(allBodies, usageByAddress);
  }

  const { orderedMachineKeys, connectionByMachineId } = resolveMachinesAndConnections(
    input,
    indexes.spaceById,
    bodyMap,
    indexes.machineByKey,
  );

  const { systemCounts, machineCounts } = aggregateCounts(allBodies, connectionByMachineId);
  const systems = buildLiveSystems(
    indexes.spaceById,
    orderedMachineKeys,
    unassignedMachines,
    systemCounts,
  );
  const machines = buildLiveMachines(
    orderedMachineKeys,
    connectionByMachineId,
    systems,
    machineCounts,
  );

  const activeTalks = usage === 'on' && talks !== undefined && talks.length > 0 ? talks : undefined;
  const exchanges =
    activeTalks !== undefined ? buildLiveExchanges(activeTalks, allBodies, nowMs) : [];
  const talks24h =
    activeTalks !== undefined
      ? summarizeTalkWindow(activeTalks, allBodies, nowMs, undefined, talkCoverageByAddress)
      : undefined;

  return {
    mode: 'live',
    usage,
    capturedAtMs: nowMs,
    machines,
    systems,
    bodies: allBodies,
    exchanges,
    ...(talks24h !== undefined ? { talks24h } : {}),
    workstations: [],
    attentionQueue: buildLiveAttentionQueue(allBodies, bodyById),
    factories: [],
    events: buildLiveEvents(allBodies),
  };
}

function buildLiveExchanges(
  talks: readonly HistoryTalk[],
  bodies: readonly Body[],
  nowMs: number,
): ExchangeItem[] {
  const bodyByAddress = new Map<string, Body>();
  for (const body of bodies) {
    bodyByAddress.set(body.address, body);
  }

  const minAt = nowMs - TALK_LINE_WINDOW_MS;
  const maxAt = nowMs + 60_000;
  const filtered: HistoryTalk[] = [];
  for (const talk of talks) {
    if (
      talk.atMs >= minAt &&
      talk.atMs <= maxAt &&
      talk.from !== null &&
      isValidTalkAddress(talk.from) &&
      isValidTalkAddress(talk.to) &&
      talk.from !== talk.to
    ) {
      filtered.push(talk);
    }
  }

  filtered.sort((a, b) => {
    if (b.atMs !== a.atMs) return b.atMs - a.atMs;
    const fa = a.from ?? '';
    const fb = b.from ?? '';
    if (fa !== fb) return fa < fb ? -1 : 1;
    return a.to < b.to ? -1 : a.to > b.to ? 1 : 0;
  });

  const seenCounts = new Map<string, number>();
  return filtered.map((talk) => {
    const fromAddr = talk.from as string;
    const toAddr = talk.to;
    const sender = bodyByAddress.get(fromAddr);
    const receiver = bodyByAddress.get(toAddr);
    const baseKey = `${talk.atMs}:${fromAddr}->${toAddr}`;
    const seq = (seenCounts.get(baseKey) ?? 0) + 1;
    seenCounts.set(baseKey, seq);
    const systemId =
      receiver?.systemId ??
      sender?.systemId ??
      unassignedSystemIdOf(machineIdOf(machineKeyFromAddress(toAddr)));

    return {
      id: seq === 1 ? `talk:${baseKey}` : `talk:${baseKey}:${seq}`,
      atMs: talk.atMs,
      fromId: sender?.id ?? `planet:${fromAddr}`,
      fromLabel: sender?.label ?? fromAddr,
      toId: receiver?.id ?? `planet:${toAddr}`,
      toLabel: receiver?.label ?? toAddr,
      systemId,
      summary: 'Message',
      body: null,
    };
  });
}

function applyLiveBodyUsageOverlays(
  bodies: readonly Body[],
  usageByAddress: ReadonlyMap<string, LiveBodyUsageOverlay>,
): void {
  for (const body of bodies) {
    const overlay = usageByAddress.get(body.address);
    if (overlay === undefined) continue;
    if ((body.createdMs === undefined || body.createdMs === null) && overlay.createdMs !== null) {
      body.createdMs = overlay.createdMs;
    }
    if (overlay.contextUsed !== null) {
      body.contextUsed = overlay.contextUsed;
      body.contextCapacity = overlay.contextCapacity;
    }
    if (overlay.rateCovered !== undefined)
      body.rates = {
        readPerMin: overlay.readPerMin ?? null,
        readCachedPerMin: overlay.readCachedPerMin ?? null,
        writtenPerMin: overlay.writtenPerMin ?? null,
        rateCovered: overlay.rateCovered,
      };
    if (overlay.rateLabel !== null) {
      body.rateLabel = overlay.rateLabel;
    }
  }
}

function indexLiveInputs(input: LiveInput): LiveInputIndexes {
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

  return { paneByTerminal, agentByAddress, spaceById, machineByKey };
}

function buildBodyDrafts(
  input: LiveInput,
  indexes: LiveInputIndexes,
): { bodyMap: Map<string, BodyDraft>; statuslessLiveTerminals: RawTerminal[] } {
  // Pass 1: Build all bodies from terminals.
  // - Only `state === 'finished'` removes a terminal (blocking `agents()` fallback).
  // - `state === 'live'` builds a body when `term.status !== null`, or attaches as a statusless
  //   live process terminal when `term.status === null` (blocking `agents()` fallback).
  // - `state === 'unknown'` (missing or unrecognized state word): kept when `agents()` still lists
  //   the address (preferring the less-lossy terminal row when `term.status !== null`, else the
  //   `agents()` fallback); dropped when `agents()` does not list it.
  const seenTerminalAddresses = new Set<string>();
  const bodyMap = new Map<string, BodyDraft>();
  const statuslessLiveTerminals: RawTerminal[] = [];

  for (const term of input.terminals) {
    if (seenTerminalAddresses.has(term.address)) continue;
    seenTerminalAddresses.add(term.address);

    if (term.state === 'finished') continue;

    const agent = indexes.agentByAddress.get(term.address);
    const pane = indexes.paneByTerminal.get(term.address);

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
    const pane = indexes.paneByTerminal.get(agent.address);
    bodyMap.set(agent.address, createDraftFromAgentFallback(agent, pane));
  }

  return { bodyMap, statuslessLiveTerminals };
}

function linkParentsAndProcesses(
  bodyMap: Map<string, BodyDraft>,
  statuslessLiveTerminals: readonly RawTerminal[],
  paneByTerminal: ReadonlyMap<string, RawPane>,
): void {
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
}

function resolveSpacesAndPlacement(
  bodyMap: Map<string, BodyDraft>,
  statuslessLiveTerminals: readonly RawTerminal[],
  spaceById: ReadonlyMap<string, RawSpace>,
): {
  allBodies: Body[];
  bodyById: Map<string, Body>;
  unassignedMachines: Set<string | null>;
} {
  // Pass 4: Resolve space/system for every body (direct space, else inherit from live ancestor
  // including statusless live parent terminals, else Unassigned).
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
  const rootPlanetByBodyId = mapRootPlanets(allBodies, bodyById);

  // Resolve systems for root planets first (direct space, else inherit through live parent chain,
  // else per-machine Unassigned). Then bind every helper (moon) to its root planet's system for
  // all counts and drawing while keeping any distinct own reported space on `ownSpaceName`.
  const unassignedMachines = new Set<string | null>();
  for (const draft of bodyMap.values()) {
    if (rootPlanetByBodyId.get(draft.body.id) !== draft.body) continue;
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
    const rootPlanet = rootPlanetByBodyId.get(draft.body.id) ?? draft.body;
    if (rootPlanet === draft.body) continue;
    draft.body.systemId = rootPlanet.systemId;
    draft.body.systemName = rootPlanet.systemName;
    const ownDirectSpace = directSpaceByAddress.get(draft.body.address) ?? null;
    draft.body.ownSpaceName =
      ownDirectSpace !== null && spaceSystemIdOf(ownDirectSpace.id) !== rootPlanet.systemId
        ? ownDirectSpace.name
        : null;
  }

  const systemMachineIdBySystemId = new Map<string, string>();
  for (const space of spaceById.values()) {
    systemMachineIdBySystemId.set(spaceSystemIdOf(space.id), machineIdOf(space.machine));
  }
  for (const machineKey of unassignedMachines) {
    const mid = machineIdOf(machineKey);
    systemMachineIdBySystemId.set(unassignedSystemIdOf(mid), mid);
  }
  for (const body of allBodies) {
    const rootPlanet = rootPlanetByBodyId.get(body.id) ?? body;
    body.placedMachineId = resolvePlacedMachineId(
      body.systemId,
      rootPlanet.machineId,
      systemMachineIdBySystemId,
    );
  }

  return { allBodies, bodyById, unassignedMachines };
}

function mapRootPlanets(
  allBodies: readonly Body[],
  bodyById: ReadonlyMap<string, Body>,
): Map<string, Body> {
  const rootPlanetByBodyId = new Map<string, Body>();
  for (const body of allBodies) {
    let current = body;
    const visited = new Set<string>([body.id]);
    while (current.role === 'moon' && current.parentId !== null) {
      if (visited.has(current.parentId)) break;
      visited.add(current.parentId);
      const parent = bodyById.get(current.parentId);
      if (parent === undefined) break;
      current = parent;
    }
    rootPlanetByBodyId.set(body.id, current);
    body.rootPlanetId = current.id;
  }
  return rootPlanetByBodyId;
}

function resolveMachinesAndConnections(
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

function aggregateCounts(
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

function buildLiveSystems(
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

function buildLiveMachines(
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

function buildLiveAttentionQueue(
  allBodies: readonly Body[],
  bodyById: ReadonlyMap<string, Body>,
): AttentionItem[] {
  return allBodies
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
        placedMachineId: b.placedMachineId,
        systemId: b.systemId,
        systemName: b.systemName,
        waitingSinceMs: b.sinceMs,
        blockedKind: b.blockedKind,
        requestSummary: b.blockedRequest,
        lastExchange: null,
      };
    });
}

function buildLiveEvents(allBodies: readonly Body[]): TimelineEvent[] {
  return [...allBodies]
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
      detail: null,
      bodyId: b.id,
      cardNumber: null,
      systemId: b.systemId,
    }));
}
