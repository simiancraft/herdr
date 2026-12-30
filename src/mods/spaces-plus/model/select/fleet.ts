/**
 * Pure fleet and agent queries, bounded sampling,
 * unavailable-host checks, and scan emphasis for Spaces Plus.
 * Imports ONLY types from `../types.ts` and `./snapshot-index.ts` (zero `herdr` or `gpui-kit` deps).
 */

import type { AttentionItem, Body, Machine, ScanMode, System } from '../types.ts';
import type { SnapshotIndex } from './snapshot-index.ts';

export interface BodySummary {
  total: number;
  working: number;
  attention: number;
  moons: number;
}

export type ContextBand = 'ok' | 'warm' | 'full' | 'unknown';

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

export interface AgentsSummaryCounts {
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
 * where its state report originates) is unavailable.
 */
export function isHostUnavailable(
  item: { readonly machineId: string },
  index: Pick<SnapshotIndex, 'machineById'>,
): boolean {
  return index.machineById.get(item.machineId)?.connection === 'unavailable';
}

/**
 * Returns true when `items` is non-empty and EVERY item's HOST machine is unavailable.
 * Shared by the planet/moon helper pill so its `'! N · Last known'` rule matches badges.
 */
export function areAllHostsUnavailable(
  items: readonly { readonly machineId: string }[],
  index: Pick<SnapshotIndex, 'machineById'>,
): boolean {
  if (items.length === 0) return false;
  for (const item of items) {
    if (!isHostUnavailable(item, index)) return false;
  }
  return true;
}

interface WorkingBodyCounts {
  /** Working bodies whose HOST machine is not unavailable. */
  readonly live: number;
  /** Working bodies whose HOST machine is unavailable (last known). */
  readonly lastKnown: number;
}

/**
 * Counts working bodies split into live (host not unavailable) and last-known (host unavailable).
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
    if (isHostUnavailable(body, index)) {
      lastKnown += 1;
    } else {
      live += 1;
    }
  }
  return { live, lastKnown };
}

/**
 * Counts working bodies whose HOST machine is not unavailable (rail Working total).
 */
export function countLiveWorkingBodies(
  bodies: readonly Pick<Body, 'status' | 'machineId'>[],
  index: Pick<SnapshotIndex, 'machineById'>,
): number {
  return summarizeWorkingBodies(bodies, index).live;
}

export interface AttentionUnavailableSummary {
  readonly counted: number;
  readonly unavailableHostCount: number;
  readonly allUnavailable: boolean;
  readonly mixed: boolean;
}

/**
 * Summarizes how many attention requests attributed to `machine` come from unavailable hosts.
 * - `allUnavailable` is true when `machine.attentionCount > 0` and EVERY counted request is
 *   hosted on an unavailable machine, regardless of `machine.connection`.
 * - `mixed` is true when some (but not all) counted requests come from unavailable hosts.
 */
export function summarizeMachineAttentionUnavailable(
  machine: Pick<Machine, 'id' | 'connection' | 'attentionCount'>,
  attentionQueue: readonly Pick<AttentionItem, 'machineId' | 'systemId'>[],
  index: Pick<SnapshotIndex, 'machineById' | 'systemById'>,
): AttentionUnavailableSummary {
  if (machine.attentionCount <= 0) {
    return { counted: 0, unavailableHostCount: 0, allUnavailable: false, mixed: false };
  }
  let counted = 0;
  let unavailableHostCount = 0;
  for (const item of attentionQueue) {
    const placedMachineId = index.systemById.get(item.systemId)?.machineId ?? item.machineId;
    if (placedMachineId !== machine.id) continue;
    counted += 1;
    if (isHostUnavailable(item, index)) {
      unavailableHostCount += 1;
    }
  }
  if (counted === 0) {
    return { counted: 0, unavailableHostCount: 0, allUnavailable: false, mixed: false };
  }
  return {
    counted,
    unavailableHostCount,
    allUnavailable: unavailableHostCount === counted,
    mixed: unavailableHostCount > 0 && unavailableHostCount < counted,
  };
}

/**
 * Decides whether a machine's attention badge should read `'! N · Last known'`
 * rather than plain `'! N needs/need you'`: true when the machine counts at least one
 * request and every counted request is hosted on an unavailable machine, regardless of the
 * machine's own connection state.
 */
export function isMachineAttentionLastKnown(
  machine: Pick<Machine, 'id' | 'connection' | 'attentionCount'>,
  attentionQueue: readonly Pick<AttentionItem, 'machineId' | 'systemId'>[],
  index: Pick<SnapshotIndex, 'machineById' | 'systemById'>,
): boolean {
  return summarizeMachineAttentionUnavailable(machine, attentionQueue, index).allUnavailable;
}

/**
 * Decides whether a system card's attention badge should read `'! N · Last known'`:
 * true when the system counts at least one request and every counted request in that
 * system is hosted on an unavailable machine, regardless of the system's machine's state.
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
  let unavailableHostCount = 0;
  for (const item of attentionQueue) {
    if (item.systemId !== system.id) continue;
    counted += 1;
    if (isHostUnavailable(item, index)) {
      unavailableHostCount += 1;
    }
  }
  return counted > 0 && unavailableHostCount === counted;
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
