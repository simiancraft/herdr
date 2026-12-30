/**
 * Pure selectors, O(1) snapshot indexes, priority sampling, and live-input equality for Spaces Plus.
 * Imports ONLY types from `./types.ts`; zero `herdr` or `gpui-kit` dependencies.
 */

import { decisionStations } from './factory/totals.ts';
import { cardIdentityKey } from './family.ts';
import type {
  AgentStatus,
  AttentionItem,
  Body,
  Card,
  ExchangeItem,
  Factory,
  LiveInput,
  Machine,
  RawAgent,
  RawMachine,
  RawPane,
  RawSpace,
  RawTerminal,
  ScanMode,
  SelectionTarget,
  SpacesPlusSnapshot,
  Station,
  System,
  TimelineEvent,
  WorkstationItem,
} from './types.ts';

export interface BodySummary {
  total: number;
  working: number;
  attention: number;
  moons: number;
}

export type ContextBand = 'ok' | 'warm' | 'full' | 'unknown';

export interface FactoryIndex {
  stationById: ReadonlyMap<string, Station>;
  cardById: ReadonlyMap<string, Card>;
  /** Keyed by canonical `owner/repo#n` identity (`cardIdentityKey`) so multi-repo boards never collide. */
  cardByKey: ReadonlyMap<string, Card>;
  /** O(1) pre-resolved cards per station id (eliminates quadratic `.find` scans on large lanes). */
  cardsByStation: ReadonlyMap<string, readonly Card[]>;
  unclassifiedCards: readonly Card[];
  /** Pre-lowercased searchable text per card id (computed once when snapshot builds). */
  cardSearchText: ReadonlyMap<string, string>;
  /** Issue/PR numbers shared by two or more distinct repositories on this board. */
  ambiguousNumbers: ReadonlySet<number>;
}

interface RemoteHelperEntry {
  helper: Body;
  planet: Body;
  system: System | null;
}

export interface SnapshotIndex {
  machineById: ReadonlyMap<string, Machine>;
  systemById: ReadonlyMap<string, System>;
  systemsByMachine: ReadonlyMap<string, readonly System[]>;
  bodyById: ReadonlyMap<string, Body>;
  moonsByParent: ReadonlyMap<string, readonly Body[]>;
  peersBySystem: ReadonlyMap<string, readonly Body[]>;
  /** All bodies (planets and moons) placed in each system, for O(1) system-level counts. */
  bodiesBySystem: ReadonlyMap<string, readonly Body[]>;
  /** Bodies (planets or helpers) running on a machine whose placed system belongs to another machine. */
  remoteHelpersByMachine: ReadonlyMap<string, readonly RemoteHelperEntry[]>;
  factoryById: ReadonlyMap<string, Factory>;
  factoryIndexById: ReadonlyMap<string, FactoryIndex>;
  exchangeById: ReadonlyMap<string, ExchangeItem>;
  workstationById: ReadonlyMap<string, WorkstationItem>;
  eventById: ReadonlyMap<string, TimelineEvent>;
  orderedBodies: readonly Body[];
  eventsDesc: readonly TimelineEvent[];
  eventsAsc: readonly TimelineEvent[];
}

export type ResolvedSelection =
  | { kind: 'none' }
  | { kind: 'machine'; machine: Machine }
  | { kind: 'system'; system: System }
  | { kind: 'body'; body: Body }
  | { kind: 'exchange'; exchange: ExchangeItem }
  | { kind: 'workstation'; workstation: WorkstationItem }
  | {
      kind: 'station';
      factory: Factory;
      factoryIndex: FactoryIndex;
      station: Station | null;
      cards: readonly Card[];
      unclassified: boolean;
    }
  | {
      kind: 'unclassified';
      factory: Factory;
      factoryIndex: FactoryIndex;
      cards: readonly Card[];
    }
  | {
      kind: 'decisions';
      factory: Factory;
      stations: readonly Station[];
    }
  | {
      kind: 'card';
      factory: Factory;
      factoryIndex: FactoryIndex;
      card: Card;
      fromStation: Station | null;
    }
  | { kind: 'attention'; items: readonly AttentionItem[] }
  | { kind: 'event'; event: TimelineEvent }
  | { kind: 'gone'; what: string };

const STATUS_PRIORITY: Record<AgentStatus, number> = {
  blocked: 0,
  error: 1,
  done: 2,
  working: 3,
  idle: 4,
  unknown: 5,
};

/** Single-pass counter shared by live and demo builders. */
export function summarizeBodies(bodies: readonly Body[]): BodySummary {
  let working = 0;
  let attention = 0;
  let moons = 0;
  for (const body of bodies) {
    if (body.status === 'working') working += 1;
    if (body.status === 'blocked') attention += 1;
    if (body.role === 'moon') moons += 1;
  }
  return {
    total: bodies.length,
    working,
    attention,
    moons,
  };
}

/**
 * Priority order for bodies:
 * pinned first, then `blocked > error > done > working > idle`,
 * then oldest `sinceMs` first (nulls last), then `address` tiebreaker.
 */
export function orderedBodies(bodies: readonly Body[]): Body[] {
  return [...bodies].sort((a, b) => {
    const aPinned = a.pinned === true;
    const bPinned = b.pinned === true;
    if (aPinned !== bPinned) return aPinned ? -1 : 1;
    const pa = STATUS_PRIORITY[a.status];
    const pb = STATUS_PRIORITY[b.status];
    if (pa !== pb) return pa - pb;
    const sa = a.sinceMs ?? Number.MAX_SAFE_INTEGER;
    const sb = b.sinceMs ?? Number.MAX_SAFE_INTEGER;
    if (sa !== sb) return sa - sb;
    return a.address.localeCompare(b.address);
  });
}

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

export interface HelperSubtreeSummary {
  /** Every descendant helper below the body at any depth, counted once (cycle-safe). */
  readonly total: number;
  /** Immediate child helpers (`moonsByParent.get(bodyId)`). */
  readonly direct: number;
  /** Every blocked descendant helper below the body at any depth, in BFS order. */
  readonly blocked: readonly Body[];
}

/**
 * Counts every descendant helper below `bodyId` at any depth once (cycle-safe),
 * separating the immediate direct count and collecting blocked descendants in BFS order.
 */
export function summarizeHelpersBelow(
  bodyId: string,
  index: Pick<SnapshotIndex, 'moonsByParent'>,
): HelperSubtreeSummary {
  const directChildren = index.moonsByParent.get(bodyId) ?? [];
  let direct = 0;
  let total = 0;
  const blocked: Body[] = [];
  const visited = new Set<string>([bodyId]);
  const queue: string[] = [];

  for (const child of directChildren) {
    if (visited.has(child.id)) continue;
    visited.add(child.id);
    direct += 1;
    total += 1;
    if (child.status === 'blocked') {
      blocked.push(child);
    }
    queue.push(child.id);
  }

  for (let i = 0; i < queue.length; i += 1) {
    const currentId = queue[i];
    if (currentId === undefined) continue;
    const children = index.moonsByParent.get(currentId);
    if (children === undefined) continue;
    for (const child of children) {
      if (visited.has(child.id)) continue;
      visited.add(child.id);
      total += 1;
      if (child.status === 'blocked') {
        blocked.push(child);
      }
      queue.push(child.id);
    }
  }

  return { total, direct, blocked };
}

/**
 * Collects every blocked descendant helper (moon, grandchild moon, etc.) below `bodyId`
 * at any depth, cycle-safe, in breadth-first order.
 */
export function blockedHelpersBelow(
  bodyId: string,
  index: Pick<SnapshotIndex, 'moonsByParent'>,
): Body[] {
  return [...summarizeHelpersBelow(bodyId, index).blocked];
}

/**
 * Returns true if and only if the body's or attention item's HOST machine (`machineId`,
 * where its state report originates) is offline.
 */
export function isHostOffline(
  item: { readonly machineId: string },
  index: Pick<SnapshotIndex, 'machineById'>,
): boolean {
  return index.machineById.get(item.machineId)?.connection === 'offline';
}

/**
 * Returns true when `items` is non-empty and EVERY item's HOST machine is offline.
 * Shared by the planet/moon helper pill so its `'! N · Last known'` rule matches badges.
 */
export function areAllHostsOffline(
  items: readonly { readonly machineId: string }[],
  index: Pick<SnapshotIndex, 'machineById'>,
): boolean {
  if (items.length === 0) return false;
  for (const item of items) {
    if (!isHostOffline(item, index)) return false;
  }
  return true;
}

interface WorkingBodyCounts {
  /** Working bodies whose HOST machine is not offline. */
  readonly live: number;
  /** Working bodies whose HOST machine is offline (last known). */
  readonly lastKnown: number;
}

/**
 * Counts working bodies split into live (host not offline) and last-known (host offline).
 * Single source of truth shared by the rail Working total and every system's Working pill.
 */
export function summarizeWorkingBodies(
  bodies: readonly Pick<Body, 'status' | 'machineId'>[],
  index: Pick<SnapshotIndex, 'machineById'>,
): WorkingBodyCounts {
  let live = 0;
  let lastKnown = 0;
  for (const body of bodies) {
    if (body.status !== 'working') continue;
    if (isHostOffline(body, index)) {
      lastKnown += 1;
    } else {
      live += 1;
    }
  }
  return { live, lastKnown };
}

/**
 * Counts working bodies whose HOST machine is not offline (rail Working total).
 */
export function countLiveWorkingBodies(
  bodies: readonly Pick<Body, 'status' | 'machineId'>[],
  index: Pick<SnapshotIndex, 'machineById'>,
): number {
  return summarizeWorkingBodies(bodies, index).live;
}

/**
 * Returns true if and only if an attention item's HOST machine (`item.machineId`,
 * where its state report originates) is offline.
 */
export function isAttentionItemHostOffline(
  item: Pick<AttentionItem, 'machineId'>,
  index: Pick<SnapshotIndex, 'machineById'>,
): boolean {
  return isHostOffline(item, index);
}

export interface AttentionOfflineSummary {
  readonly counted: number;
  readonly offlineHostCount: number;
  readonly allOffline: boolean;
  readonly mixed: boolean;
}

/**
 * Summarizes how many attention requests attributed to `machine` come from offline hosts.
 * - `allOffline` is true when `machine.attentionCount > 0` and EVERY counted request is
 *   hosted on an offline machine, regardless of `machine.connection`.
 * - `mixed` is true when some (but not all) counted requests come from offline hosts.
 */
export function summarizeMachineAttentionOffline(
  machine: Pick<Machine, 'id' | 'connection' | 'attentionCount'>,
  attentionQueue: readonly Pick<AttentionItem, 'machineId' | 'systemId'>[],
  index: Pick<SnapshotIndex, 'machineById' | 'systemById'>,
): AttentionOfflineSummary {
  if (machine.attentionCount <= 0) {
    return { counted: 0, offlineHostCount: 0, allOffline: false, mixed: false };
  }
  let counted = 0;
  let offlineHostCount = 0;
  for (const item of attentionQueue) {
    const placedMachineId = index.systemById.get(item.systemId)?.machineId ?? item.machineId;
    if (placedMachineId !== machine.id) continue;
    counted += 1;
    if (isHostOffline(item, index)) {
      offlineHostCount += 1;
    }
  }
  if (counted === 0) {
    return { counted: 0, offlineHostCount: 0, allOffline: false, mixed: false };
  }
  return {
    counted,
    offlineHostCount,
    allOffline: offlineHostCount === counted,
    mixed: offlineHostCount > 0 && offlineHostCount < counted,
  };
}

/**
 * Decides whether a machine's attention badge should read `'! N · Last known'`
 * rather than plain `'! N needs/need you'`: true when the machine counts at least one
 * request and every counted request is hosted on an offline machine, regardless of the
 * machine's own connection state.
 */
export function isMachineAttentionLastKnown(
  machine: Pick<Machine, 'id' | 'connection' | 'attentionCount'>,
  attentionQueue: readonly Pick<AttentionItem, 'machineId' | 'systemId'>[],
  index: Pick<SnapshotIndex, 'machineById' | 'systemById'>,
): boolean {
  return summarizeMachineAttentionOffline(machine, attentionQueue, index).allOffline;
}

/**
 * Decides whether a system card's attention badge should read `'! N · Last known'`:
 * true when the system counts at least one request and every counted request in that
 * system is hosted on an offline machine, regardless of the system's machine's state.
 */
export function isSystemAttentionLastKnown(
  system: Pick<System, 'id' | 'attentionCount'>,
  attentionQueue: readonly Pick<AttentionItem, 'machineId' | 'systemId'>[],
  index: Pick<SnapshotIndex, 'machineById'>,
): boolean {
  if (system.attentionCount <= 0) {
    return false;
  }
  let counted = 0;
  let offlineHostCount = 0;
  for (const item of attentionQueue) {
    if (item.systemId !== system.id) continue;
    counted += 1;
    if (isHostOffline(item, index)) {
      offlineHostCount += 1;
    }
  }
  return counted > 0 && offlineHostCount === counted;
}

/**
 * Returns true when `body` itself or ANY helper below it at any depth is blocked.
 * Single source of truth for a planet's or helper's waiting mark across all views.
 */
export function hasWaitingInSubtree(
  body: Pick<Body, 'id' | 'status'>,
  index: Pick<SnapshotIndex, 'moonsByParent'>,
): boolean {
  if (body.status === 'blocked') return true;
  return blockedHelpersBelow(body.id, index).length > 0;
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
  index?: Pick<SnapshotIndex, 'moonsByParent'>,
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

/** Visual opacity emphasis (0..1) for a body under the active scan mode. */
export function scanEmphasis(scan: ScanMode, body: Body, hasBlockedMoon: boolean): number {
  switch (scan) {
    case 'attention':
      return body.status === 'blocked' || body.status === 'error' || hasBlockedMoon ? 1 : 0.34;
    case 'context': {
      if (
        body.contextUsed === null ||
        body.contextCapacity === null ||
        !Number.isFinite(body.contextUsed) ||
        !Number.isFinite(body.contextCapacity) ||
        body.contextCapacity <= 0 ||
        body.contextUsed < 0
      ) {
        return 0.55;
      }
      return body.contextUsed / body.contextCapacity >= 0.7 ? 1 : 0.5;
    }
    case 'activity':
    case 'communication':
    case 'consumption':
    case 'ownership':
      return 1;
  }
}

function buildCardSearchText(card: Card): string {
  const parts: string[] = [];
  if (card.repository !== null) {
    parts.push(card.repository);
  }
  if (card.number !== null) {
    parts.push(`#${card.number}`);
  } else if (card.itemType === 'draft') {
    parts.push('draft');
  }
  parts.push(card.title);
  if (card.waitReason !== null) parts.push(card.waitReason);
  if (card.discrepancy !== null) parts.push(card.discrepancy);
  return parts.join(' ').toLowerCase();
}

function indexFactory(factory: Factory): FactoryIndex {
  const stationById = new Map<string, Station>();
  for (const station of factory.stations) {
    stationById.set(station.id, station);
  }

  const cardById = new Map<string, Card>();
  const cardByKey = new Map<string, Card>();
  const cardSearchText = new Map<string, string>();
  const reposByNumber = new Map<number, Set<string>>();
  for (const card of factory.cards) {
    cardById.set(card.id, card);
    const key = cardIdentityKey(card);
    if (key !== null && !cardByKey.has(key)) {
      cardByKey.set(key, card);
    }
    cardSearchText.set(card.id, buildCardSearchText(card));
    if (card.number !== null && card.repository !== null) {
      const repo = card.repository.trim().toLowerCase();
      if (repo.length > 0) {
        let repos = reposByNumber.get(card.number);
        if (repos === undefined) {
          repos = new Set<string>();
          reposByNumber.set(card.number, repos);
        }
        repos.add(repo);
      }
    }
  }
  const ambiguousNumbers = new Set<number>();
  for (const [num, repos] of reposByNumber) {
    if (repos.size > 1) {
      ambiguousNumbers.add(num);
    }
  }

  const cardsByStation = new Map<string, Card[]>();
  for (const station of factory.stations) {
    const resolved: Card[] = [];
    for (const cardId of station.cardIds) {
      const card = cardById.get(cardId);
      if (card !== undefined) {
        resolved.push(card);
      }
    }
    cardsByStation.set(station.id, resolved);
  }

  const unclassifiedCards: Card[] = [];
  for (const cardId of factory.unclassifiedCardIds) {
    const card = cardById.get(cardId);
    if (card !== undefined) {
      unclassifiedCards.push(card);
    }
  }

  return {
    stationById,
    cardById,
    cardByKey,
    cardsByStation,
    unclassifiedCards,
    cardSearchText,
    ambiguousNumbers,
  };
}

/** Builds all lookup maps, groupings, and sorted lists in single linear passes (zero quadratic scans). */
export function indexSnapshot(snapshot: SpacesPlusSnapshot): SnapshotIndex {
  const machineById = new Map<string, Machine>();
  for (const machine of snapshot.machines) {
    machineById.set(machine.id, machine);
  }

  const systemById = new Map<string, System>();
  const systemsByMachine = new Map<string, System[]>();
  for (const system of snapshot.systems) {
    systemById.set(system.id, system);
    const group = systemsByMachine.get(system.machineId);
    if (group !== undefined) {
      group.push(system);
    } else {
      systemsByMachine.set(system.machineId, [system]);
    }
  }

  const bodyById = new Map<string, Body>();
  const moonsByParent = new Map<string, Body[]>();
  const peersBySystem = new Map<string, Body[]>();
  const bodiesBySystem = new Map<string, Body[]>();
  for (const body of snapshot.bodies) {
    bodyById.set(body.id, body);
    const sysBodies = bodiesBySystem.get(body.systemId);
    if (sysBodies !== undefined) {
      sysBodies.push(body);
    } else {
      bodiesBySystem.set(body.systemId, [body]);
    }
    if (body.role === 'moon' && body.parentId !== null) {
      const moons = moonsByParent.get(body.parentId);
      if (moons !== undefined) {
        moons.push(body);
      } else {
        moonsByParent.set(body.parentId, [body]);
      }
    } else if (body.role === 'planet') {
      const peers = peersBySystem.get(body.systemId);
      if (peers !== undefined) {
        peers.push(body);
      } else {
        peersBySystem.set(body.systemId, [body]);
      }
    }
  }

  const remoteHelpersByMachine = new Map<string, RemoteHelperEntry[]>();
  for (const body of snapshot.bodies) {
    let rootPlanet: Body = body;
    if (body.role === 'moon' && body.parentId !== null) {
      const visited = new Set<string>([body.id]);
      while (rootPlanet.role === 'moon' && rootPlanet.parentId !== null) {
        if (visited.has(rootPlanet.parentId)) break;
        visited.add(rootPlanet.parentId);
        const parent = bodyById.get(rootPlanet.parentId);
        if (parent === undefined) break;
        rootPlanet = parent;
      }
    }
    const placedSystem = systemById.get(body.systemId) ?? null;
    const placedMachineId = placedSystem?.machineId ?? rootPlanet.machineId;
    if (placedMachineId !== body.machineId) {
      const entry: RemoteHelperEntry = { helper: body, planet: rootPlanet, system: placedSystem };
      const list = remoteHelpersByMachine.get(body.machineId);
      if (list !== undefined) {
        list.push(entry);
      } else {
        remoteHelpersByMachine.set(body.machineId, [entry]);
      }
    }
  }

  const factoryById = new Map<string, Factory>();
  const factoryIndexById = new Map<string, FactoryIndex>();
  for (const factory of snapshot.factories) {
    factoryById.set(factory.id, factory);
    factoryIndexById.set(factory.id, indexFactory(factory));
  }

  const exchangeById = new Map<string, ExchangeItem>();
  for (const exchange of snapshot.exchanges) {
    exchangeById.set(exchange.id, exchange);
  }

  const workstationById = new Map<string, WorkstationItem>();
  for (const workstation of snapshot.workstations) {
    workstationById.set(workstation.id, workstation);
  }

  const eventById = new Map<string, TimelineEvent>();
  for (const event of snapshot.events) {
    eventById.set(event.id, event);
  }

  const sortedBodies = orderedBodies(snapshot.bodies);
  const eventsDesc = [...snapshot.events].sort((a, b) => {
    if (a.atMs === null && b.atMs === null) return a.id.localeCompare(b.id);
    if (a.atMs === null) return 1;
    if (b.atMs === null) return -1;
    return b.atMs - a.atMs || a.id.localeCompare(b.id);
  });
  const eventsAsc = [...snapshot.events].sort((a, b) => {
    if (a.atMs === null && b.atMs === null) return a.id.localeCompare(b.id);
    if (a.atMs === null) return -1;
    if (b.atMs === null) return 1;
    return a.atMs - b.atMs || a.id.localeCompare(b.id);
  });

  return {
    machineById,
    systemById,
    systemsByMachine,
    bodyById,
    moonsByParent,
    peersBySystem,
    bodiesBySystem,
    remoteHelpersByMachine,
    factoryById,
    factoryIndexById,
    exchangeById,
    workstationById,
    eventById,
    orderedBodies: sortedBodies,
    eventsDesc,
    eventsAsc,
  };
}

/** Resolves the active factory in O(1), falling back to the first factory if present. */
export function activeFactory(
  snapshot: SpacesPlusSnapshot,
  index: SnapshotIndex,
  factoryId: string | null,
): Factory | null {
  if (factoryId !== null) {
    const found = index.factoryById.get(factoryId);
    if (found !== undefined) return found;
  }
  return snapshot.factories[0] ?? null;
}

/**
 * Resolves the primary system shortcut for the left rail on Universe overview.
 * Prefers a space Herdr marks `active: true` (labeled 'Current system'); otherwise falls
 * back to the highest-priority system with agents, labeled honestly as 'System with agents'.
 */
export function resolveColdStartSystem(snapshot: SpacesPlusSnapshot): {
  heading: 'Current system' | 'System with agents';
  system: System;
  machineName: string;
} | null {
  const active = snapshot.systems.find((s) => s.active);
  if (active !== undefined) {
    return {
      heading: 'Current system',
      system: active,
      machineName: active.machineName,
    };
  }
  let best: System | null = null;
  for (const sys of snapshot.systems) {
    const total = sys.planetIds.length + sys.moonCount;
    if (total === 0) continue;
    const bestTotal = best !== null ? best.planetIds.length + best.moonCount : -1;
    if (
      best === null ||
      sys.attentionCount > best.attentionCount ||
      (sys.attentionCount === best.attentionCount && sys.workingCount > best.workingCount) ||
      (sys.attentionCount === best.attentionCount &&
        sys.workingCount === best.workingCount &&
        total > bestTotal)
    ) {
      best = sys;
    }
  }
  if (best === null) return null;
  return {
    heading: 'System with agents',
    system: best,
    machineName: best.machineName,
  };
}

/**
 * Resolves any `SelectionTarget` in O(1) through `SnapshotIndex`.
 * Returns `{ kind: 'gone', what }` whenever a referenced id is no longer present.
 */
export function resolveSelection(
  selection: SelectionTarget,
  snapshot: SpacesPlusSnapshot,
  index: SnapshotIndex,
): ResolvedSelection {
  switch (selection.kind) {
    case 'none':
      return { kind: 'none' };
    case 'machine': {
      const machine = index.machineById.get(selection.machineId);
      return machine !== undefined
        ? { kind: 'machine', machine }
        : { kind: 'gone', what: 'Machine' };
    }
    case 'system': {
      const system = index.systemById.get(selection.systemId);
      return system !== undefined ? { kind: 'system', system } : { kind: 'gone', what: 'System' };
    }
    case 'body': {
      const body = index.bodyById.get(selection.bodyId);
      return body !== undefined ? { kind: 'body', body } : { kind: 'gone', what: 'Agent' };
    }
    case 'exchange': {
      const exchange = index.exchangeById.get(selection.exchangeId);
      return exchange !== undefined
        ? { kind: 'exchange', exchange }
        : { kind: 'gone', what: 'Exchange' };
    }
    case 'workstation': {
      const workstation = index.workstationById.get(selection.workstationId);
      return workstation !== undefined
        ? { kind: 'workstation', workstation }
        : { kind: 'gone', what: 'Workstation' };
    }
    case 'station': {
      const factory = index.factoryById.get(selection.factoryId);
      const factoryIndex = index.factoryIndexById.get(selection.factoryId);
      if (factory === undefined || factoryIndex === undefined) {
        return { kind: 'gone', what: 'Station' };
      }
      if (selection.stationId === 'UNCLASSIFIED') {
        return {
          kind: 'station',
          factory,
          factoryIndex,
          station: null,
          cards: factoryIndex.unclassifiedCards,
          unclassified: true,
        };
      }
      const station = factoryIndex.stationById.get(selection.stationId);
      if (station === undefined) {
        return { kind: 'gone', what: 'Station' };
      }
      return {
        kind: 'station',
        factory,
        factoryIndex,
        station,
        cards: factoryIndex.cardsByStation.get(station.id) ?? [],
        unclassified: false,
      };
    }
    case 'unclassified': {
      const factory = index.factoryById.get(selection.factoryId);
      const factoryIndex = index.factoryIndexById.get(selection.factoryId);
      if (factory === undefined || factoryIndex === undefined) {
        return { kind: 'gone', what: 'Factory' };
      }
      return {
        kind: 'unclassified',
        factory,
        factoryIndex,
        cards: factoryIndex.unclassifiedCards,
      };
    }
    case 'decisions': {
      const factory = index.factoryById.get(selection.factoryId);
      if (factory === undefined) {
        return { kind: 'gone', what: 'Factory' };
      }
      return {
        kind: 'decisions',
        factory,
        stations: decisionStations(factory),
      };
    }
    case 'card': {
      const factory = index.factoryById.get(selection.factoryId);
      const factoryIndex = index.factoryIndexById.get(selection.factoryId);
      if (factory === undefined || factoryIndex === undefined) {
        return { kind: 'gone', what: 'Card' };
      }
      const card = factoryIndex.cardById.get(selection.cardId);
      if (card === undefined) {
        return { kind: 'gone', what: 'Card' };
      }
      const fromStation =
        selection.fromStationId !== null
          ? (factoryIndex.stationById.get(selection.fromStationId) ?? null)
          : null;
      return {
        kind: 'card',
        factory,
        factoryIndex,
        card,
        fromStation,
      };
    }
    case 'attention':
      return { kind: 'attention', items: snapshot.attentionQueue };
    case 'event': {
      const event = index.eventById.get(selection.eventId);
      return event !== undefined ? { kind: 'event', event } : { kind: 'gone', what: 'Event' };
    }
  }
}

function sameStringArray(a: readonly string[], b: readonly string[]): boolean {
  if (a === b) return true;
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i += 1) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

function sameArray<T>(
  a: readonly T[],
  b: readonly T[],
  sameItem: (x: T, y: T) => boolean,
): boolean {
  if (a === b) return true;
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i += 1) {
    const x = a[i];
    const y = b[i];
    if (x === undefined || y === undefined || !sameItem(x, y)) return false;
  }
  return true;
}

function sameMachine(a: RawMachine, b: RawMachine): boolean {
  if (a === b) return true;
  return a.name === b.name && a.layout === b.layout;
}

function sameSpace(a: RawSpace, b: RawSpace): boolean {
  if (a === b) return true;
  return (
    a.id === b.id &&
    a.name === b.name &&
    a.named === b.named &&
    a.folder === b.folder &&
    a.machine === b.machine &&
    a.branch === b.branch &&
    a.active === b.active
  );
}

function sameAgent(a: RawAgent, b: RawAgent): boolean {
  if (a === b) return true;
  return (
    a.address === b.address &&
    a.pane === b.pane &&
    a.space === b.space &&
    a.spaceName === b.spaceName &&
    a.tab === b.tab &&
    a.status === b.status &&
    a.sinceMs === b.sinceMs &&
    a.app === b.app &&
    a.programName === b.programName &&
    a.title === b.title &&
    a.paneName === b.paneName &&
    a.pinned === b.pinned &&
    a.focused === b.focused
  );
}

function samePane(a: RawPane, b: RawPane): boolean {
  if (a === b) return true;
  return (
    a.pane === b.pane &&
    a.terminal === b.terminal &&
    a.tab === b.tab &&
    a.title === b.title &&
    a.name === b.name &&
    a.cwd === b.cwd &&
    a.branch === b.branch &&
    a.focused === b.focused
  );
}

function sameTerminal(a: RawTerminal, b: RawTerminal): boolean {
  if (a === b) return true;
  return (
    a.address === b.address &&
    a.state === b.state &&
    a.name === b.name &&
    a.template === b.template &&
    a.title === b.title &&
    a.parent === b.parent &&
    a.cwd === b.cwd &&
    a.foregroundCwd === b.foregroundCwd &&
    a.status === b.status &&
    a.app === b.app &&
    a.statusMessage === b.statusMessage &&
    a.blockedKind === b.blockedKind &&
    a.statusMs === b.statusMs &&
    a.programName === b.programName &&
    a.spaceLabel === b.spaceLabel &&
    a.tabLabel === b.tabLabel &&
    sameStringArray(a.argv, b.argv) &&
    sameStringArray(a.foregroundArgv, b.foregroundArgv)
  );
}

/**
 * Allocation-free field-by-field comparison of two `LiveInput` snapshots.
 * Replaces per-render `JSON.stringify` cache key generation.
 */
export function sameLiveInput(a: LiveInput, b: LiveInput): boolean {
  if (a === b) return true;
  return (
    sameArray(a.machines, b.machines, sameMachine) &&
    sameArray(a.spaces, b.spaces, sameSpace) &&
    sameArray(a.agents, b.agents, sameAgent) &&
    sameArray(a.panes, b.panes, samePane) &&
    sameArray(a.terminals, b.terminals, sameTerminal)
  );
}
