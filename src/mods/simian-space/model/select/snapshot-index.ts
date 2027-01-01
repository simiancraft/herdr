/**
 * Pure O(1) lookup indexes, groupings, and sorted projections over a `SimianSpaceSnapshot`.
 * Imports ONLY `../family.ts`, `../types.ts`, and the type of a place on Agents (zero `herdr` or `gpui-kit` deps).
 */

import type { AgentPlace } from '../agent-places.ts';
import { cardIdentityKey } from '../family.ts';
import type {
  AgentStatus,
  AttentionItem,
  Body,
  Card,
  ExchangeItem,
  Factory,
  Machine,
  SimianSpaceSnapshot,
  Station,
  System,
  TimelineEvent,
  WorkstationItem,
} from '../types.ts';

const STATUS_PRIORITY: Record<AgentStatus, number> = {
  blocked: 0,
  error: 1,
  working: 2,
  done: 3,
  idle: 4,
  unknown: 5,
};

/**
 * Ordering rank for a body's status:
 * `blocked (0) > error (1) > working (2) > unseen/unreported done (3) > seen done / idle (4) > unknown (5)`.
 */
export function bodyStatusRank(body: Pick<Body, 'status' | 'unreadCompletion'>): number {
  if (body.status === 'done' && body.unreadCompletion === false) {
    return STATUS_PRIORITY.idle;
  }
  return STATUS_PRIORITY[body.status];
}

/**
 * Priority order for bodies:
 * pinned first, then `blocked > error > working > unseen/unreported done > seen done / idle > unknown`.
 * Within the unseen/unreported `done` tier, newest `sinceMs` comes first (missing time last);
 * every other tier sorts oldest `sinceMs` first (missing time last); ties break by `address`.
 */
export function orderedBodies(bodies: readonly Body[]): Body[] {
  return [...bodies].sort((a, b) => {
    const aPinned = a.pinned === true;
    const bPinned = b.pinned === true;
    if (aPinned !== bPinned) return aPinned ? -1 : 1;
    const pa = bodyStatusRank(a);
    const pb = bodyStatusRank(b);
    if (pa !== pb) return pa - pb;
    if (a.sinceMs === null && b.sinceMs === null) return a.address.localeCompare(b.address);
    if (a.sinceMs === null) return 1;
    if (b.sinceMs === null) return -1;
    if (a.sinceMs !== b.sinceMs) {
      return pa === STATUS_PRIORITY.done ? b.sinceMs - a.sinceMs : a.sinceMs - b.sinceMs;
    }
    return a.address.localeCompare(b.address);
  });
}

interface AgentsSummaryCounts {
  readonly total: number;
  readonly blocked: number;
  readonly unseen: number;
  readonly pinned: number;
}

/**
 * Counts the Agents tab summary totals in a single pass over the list.
 * `unseen` counts ONLY bodies with `status === 'done'` and `unreadCompletion === true`
 * (pinned included), excluding completions with unreported read state (`null`) or seen (`false`).
 */
export function countAgentsSummary(
  bodies: readonly Pick<Body, 'status' | 'unreadCompletion' | 'pinned'>[],
): AgentsSummaryCounts {
  let blocked = 0;
  let unseen = 0;
  let pinned = 0;
  for (const body of bodies) {
    if (body.status === 'blocked') blocked += 1;
    if (body.status === 'done' && body.unreadCompletion === true) unseen += 1;
    if (body.pinned === true) pinned += 1;
  }
  return { total: bodies.length, blocked, unseen, pinned };
}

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

export interface HelperSubtreeSummary {
  /** Every descendant helper below the body at any depth, counted once (cycle-safe). */
  readonly total: number;
  /** Immediate child helpers (`moonsByParent.get(bodyId)`), counted once. */
  readonly direct: number;
  /** Every blocked descendant helper below the body at any depth. */
  readonly blocked: readonly Body[];
}

const EMPTY_BLOCKED: readonly Body[] = [];

export const EMPTY_HELPER_SUMMARY: HelperSubtreeSummary = {
  total: 0,
  direct: 0,
  blocked: EMPTY_BLOCKED,
};

/**
 * Computes `HelperSubtreeSummary` for every parent body once per snapshot via breadth-first
 * traversal (nearest level first in `blocked`, cycle-safe and duplicate-safe).
 */
export function buildHelperSummaries(
  moonsByParent: ReadonlyMap<string, readonly Body[]>,
): Map<string, HelperSubtreeSummary> {
  const summaries = new Map<string, HelperSubtreeSummary>();
  for (const parentId of moonsByParent.keys()) {
    summaries.set(parentId, summarizeHelpersBfs(parentId, moonsByParent));
  }
  return summaries;
}

/**
 * Derives the footer strip's latest `limit` events in oldest-to-newest display order
 * directly from `eventsDesc` (avoiding a second full-snapshot sort).
 * Timed events are preferred over null-timestamp events (which sit on the left).
 */
export function recentEventsAsc(eventsDesc: readonly TimelineEvent[], limit = 6): TimelineEvent[] {
  const cap = Math.max(0, Math.floor(limit));
  if (cap === 0 || eventsDesc.length === 0) return [];
  return eventsDesc.slice(0, cap).sort((a, b) => {
    if (a.atMs === null && b.atMs === null) return a.id.localeCompare(b.id);
    if (a.atMs === null) return -1;
    if (b.atMs === null) return 1;
    return a.atMs - b.atMs || a.id.localeCompare(b.id);
  });
}

/** How many agents of a system are in each state that neither works nor asks. */
export interface SystemRest {
  unseen: number;
  /** Finished, and seen, or not known to be unseen. */
  finished: number;
  idle: number;
  unknown: number;
  /** Whether any of them is on a machine that still reports. */
  reported: boolean;
}

export interface SnapshotIndex {
  attention: ReturnType<typeof attentionSummary>;
  usage: 'off' | 'on';
  machineById: ReadonlyMap<string, Machine>;
  systemById: ReadonlyMap<string, System>;
  systemsByMachine: ReadonlyMap<string, readonly System[]>;
  restBySystem: ReadonlyMap<string, SystemRest>;
  bodyById: ReadonlyMap<string, Body>;
  attentionByBodyId: ReadonlyMap<string, AttentionItem>;
  moonsByParent: ReadonlyMap<string, readonly Body[]>;
  /** Precomputed descendant helper summary per parent body id (one pass per snapshot). */
  helperSummaryByBody: ReadonlyMap<string, HelperSubtreeSummary>;
  /** True when at least one body in the snapshot reports `status === 'unknown'`. */
  hasUnknownStatus: boolean;
  peersBySystem: ReadonlyMap<string, readonly Body[]>;
  /** Bodies (planets or helpers) running on a machine whose placed system belongs to another machine. */
  remoteHelpersByMachine: ReadonlyMap<string, readonly RemoteHelperEntry[]>;
  factoryById: ReadonlyMap<string, Factory>;
  factoryIndexById: ReadonlyMap<string, FactoryIndex>;
  exchangeById: ReadonlyMap<string, ExchangeItem>;
  workstationById: ReadonlyMap<string, WorkstationItem>;
  eventById: ReadonlyMap<string, TimelineEvent>;
  orderedBodies: readonly Body[];
  /** On Agents, when its order is held: every place, also of agents that ended. */
  places?: readonly AgentPlace[];
  eventsDesc: readonly TimelineEvent[];
  /** The agent whose own screen is open although it is no longer there, as it was last. */
  former?: FormerPlanet;
}

export interface FormerPlanet {
  readonly body: Body;
  /** The ids it stood among, itself included, in the order of its steps. */
  readonly order: readonly string[];
}

/** Builds all lookup maps, groupings, and sorted lists in single linear passes (zero quadratic scans). */
export function indexSnapshot(snapshot: SimianSpaceSnapshot): SnapshotIndex {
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
  let hasUnknownStatus = false;
  for (const body of snapshot.bodies) {
    if (body.status === 'unknown') {
      hasUnknownStatus = true;
    }
    bodyById.set(body.id, body);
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
  const helperSummaryByBody = buildHelperSummaries(moonsByParent);

  const remoteHelpersByMachine = new Map<string, RemoteHelperEntry[]>();
  for (const body of snapshot.bodies) {
    if (body.placedMachineId !== body.machineId) {
      const placedSystem = systemById.get(body.systemId) ?? null;
      const rootPlanet = bodyById.get(body.rootPlanetId) ?? body;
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

  const attentionByBodyId = new Map<string, AttentionItem>();
  for (const item of snapshot.attentionQueue) {
    if (!attentionByBodyId.has(item.bodyId)) {
      attentionByBodyId.set(item.bodyId, item);
    }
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

  return {
    attention: attentionSummary(snapshot),
    usage: snapshot.usage ?? 'on',
    machineById,
    systemById,
    systemsByMachine,
    restBySystem: restBySystem(snapshot.bodies, machineById),
    bodyById,
    attentionByBodyId,
    moonsByParent,
    helperSummaryByBody,
    hasUnknownStatus,
    peersBySystem,
    remoteHelpersByMachine,
    factoryById,
    factoryIndexById,
    exchangeById,
    workstationById,
    eventById,
    orderedBodies: sortedBodies,
    eventsDesc,
  };
}

function summarizeHelpersBfs(
  rootId: string,
  moonsByParent: ReadonlyMap<string, readonly Body[]>,
): HelperSubtreeSummary {
  const directChildren = moonsByParent.get(rootId);
  if (directChildren === undefined || directChildren.length === 0) {
    return EMPTY_HELPER_SUMMARY;
  }
  let direct = 0;
  let total = 0;
  const blocked: Body[] = [];
  const visited = new Set<string>([rootId]);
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
    const children = moonsByParent.get(currentId);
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

  return { total, direct, blocked: blocked.length > 0 ? blocked : EMPTY_BLOCKED };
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

// A completion read flag is not an acknowledgement of a failure.
// Keep the failure until the host changes its state. Count helpers where they appear.
function attentionSummary(snapshot: SimianSpaceSnapshot) {
  const questions = snapshot.attentionQueue.length;
  const failed = snapshot.bodies.filter((body) => body.status === 'error');
  const bySystem = new Map<string, number>();
  const byMachine = new Map<string, number>();
  for (const b of failed) {
    bySystem.set(b.systemId, 1 + (bySystem.get(b.systemId) ?? 0));
    byMachine.set(b.placedMachineId, 1 + (byMachine.get(b.placedMachineId) ?? 0));
  }
  const hint = `${questions} ${questions === 1 ? 'needs' : 'need'} you, ${failed.length} failed`;
  return { questions, failed, bySystem, byMachine, hint };
}

function restBySystem(
  bodies: readonly Body[],
  machineById: ReadonlyMap<string, Machine>,
): Map<string, SystemRest> {
  const rests = new Map<string, SystemRest>();
  for (const body of bodies) {
    const { status } = body;
    if (status !== 'done' && status !== 'idle' && status !== 'unknown') continue;
    let rest = rests.get(body.systemId);
    if (rest === undefined) {
      rest = { unseen: 0, finished: 0, idle: 0, unknown: 0, reported: false };
      rests.set(body.systemId, rest);
    }
    const isUnseen = status === 'done' && body.unreadCompletion === true;
    rest[isUnseen ? 'unseen' : status === 'done' ? 'finished' : status] += 1;
    rest.reported ||= machineById.get(body.machineId)?.connection !== 'unavailable';
  }
  return rests;
}
