/**
 * Rows of Latest: what belongs together is one row, so that twelve agents that began at 10:11 do
 * not weigh as much as twelve questions. The sentence above the list, the filters, and the heads of
 * the systems count these rows and nothing else. Imports ONLY from `model/`.
 */

import type { AgentStatus, EventFilter } from '../types.ts';
import { earliestMs, latestMs, waitsForPerson } from './changes.ts';
import type {
  LatestAgent,
  LatestCounts,
  LatestKind,
  LatestRow,
  StateChange,
  StateChangeKind,
  StateRow,
} from './types.ts';

/** In one row each change is this close to the next, and the first this close to the last. */
const NEXT_WITHIN_MS = 5 * 60_000;
const ALL_WITHIN_MS = 15 * 60_000;
/** Two agents are still read one by one. */
const CROWD = 3;

const KIND_OF_FILTER: Readonly<Partial<Record<AgentStatus, LatestKind>>> = {
  blocked: 'asks',
  working: 'began',
  done: 'finished',
  idle: 'quiet',
  error: 'failed',
};

/** Rows of state changes, in no order. Questions and failures always stand alone. */
export function rowsOfChanges(changes: readonly StateChange[]): readonly StateRow[] {
  const rows: StateRow[] = [];
  const inCrowds: StateChange[] = [];
  for (const change of changes) {
    if (waitsForPerson(change.kind)) rows.push(rowOf(change.kind, [change]));
    else inCrowds.push(change);
  }
  for (const list of groupBy(inCrowds, seriesKey).values()) {
    for (const together of splitInTime(list)) {
      const byAgent = groupBy(together, (change) => change.agent.key);
      const groups = byAgent.size >= CROWD ? [together] : byAgent.values();
      for (const group of groups) {
        const [first] = group;
        if (first !== undefined) rows.push(rowOf(first.kind, group));
      }
    }
  }
  return rows;
}

export function groupBy<T>(items: Iterable<T>, keyOf: (item: T) => string): Map<string, T[]> {
  const groups = new Map<string, T[]>();
  for (const item of items) {
    const key = keyOf(item);
    const group = groups.get(key);
    if (group === undefined) groups.set(key, [item]);
    else group.push(item);
  }
  return groups;
}

export function compareLatestFirst(a: LatestRow, b: LatestRow): number {
  return b.atMs - a.atMs || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
}

/** What these rows show: agents in each kind of change, and messages. */
export function countLatest(rows: readonly LatestRow[]): LatestCounts {
  const counts = { asks: 0, failed: 0, finished: 0, began: 0, quiet: 0, wrote: 0 };
  for (const row of rows) {
    counts[row.kind] += row.kind === 'wrote' ? row.forward + row.back : row.agents.length;
  }
  return counts;
}

/** Whether a filter of Events shows this row; a filter that is not about a state shows all. */
export function isShownByFilter(row: LatestRow, filter: EventFilter): boolean {
  const kind = (KIND_OF_FILTER as Readonly<Record<string, LatestKind | undefined>>)[filter];
  return kind === undefined || row.kind === kind;
}

export interface LatestSystem {
  /** Null for "No longer known": agents that are gone, and nothing tells where they were. */
  readonly system: LatestAgent['system'];
  readonly rows: readonly LatestRow[];
}

/**
 * The rows by system, the one with the latest row first, and "No longer known" last. A message
 * between two systems stands under both.
 */
export function groupLatestBySystem(latestFirst: readonly LatestRow[]): readonly LatestSystem[] {
  const known = new Map<string, { system: LatestAgent['system']; rows: LatestRow[] }>();
  const unknown: LatestRow[] = [];
  for (const row of latestFirst) {
    const ends = row.kind === 'wrote' ? [row.from, row.to] : row.agents.slice(0, 1);
    const systems = new Map(ends.flatMap(({ system }) => (system ? [[system.id, system]] : [])));
    if (systems.size === 0) unknown.push(row);
    for (const system of systems.values()) {
      const group = known.get(system.id);
      if (group === undefined) known.set(system.id, { system, rows: [row] });
      else group.rows.push(row);
    }
  }
  return [...known.values(), ...(unknown.length > 0 ? [{ system: null, rows: unknown }] : [])];
}

// Who is gone and without a system still has a computer.
function seriesKey({ agent, isNew, kind }: StateChange): string {
  return JSON.stringify([kind, isNew, agent.system?.id ?? [agent.machine]]);
}

// From the oldest on, so that a row only grows and never falls apart.
function splitInTime(changes: readonly StateChange[]): readonly StateChange[][] {
  const out: StateChange[][] = [];
  let firstMs = 0;
  let lastMs = 0;
  for (const change of [...changes].sort(compareOldestFirst)) {
    const atMs = latestMs(change.when);
    const list = out.at(-1);
    if (list !== undefined && atMs - lastMs <= NEXT_WITHIN_MS && atMs - firstMs <= ALL_WITHIN_MS) {
      list.push(change);
    } else {
      out.push([change]);
      firstMs = atMs;
    }
    lastMs = atMs;
  }
  return out;
}

/** `oldestFirst` is not empty. */
function rowOf(kind: StateChangeKind, oldestFirst: readonly StateChange[]): StateRow {
  const changes = [...oldestFirst].reverse();
  const agents = new Map<string, LatestAgent>();
  for (const { agent } of changes) if (!agents.has(agent.key)) agents.set(agent.key, agent);
  return {
    id: oldestFirst[0]?.id ?? '',
    kind,
    agents: [...agents.values()],
    changes,
    fromMs: Math.min(...changes.map((change) => earliestMs(change.when))),
    atMs: Math.max(...changes.map((change) => latestMs(change.when))),
    isNew: changes.some((change) => change.isNew),
    isOpen: waitsForPerson(kind) && changes.some((change) => change.end.kind === 'still-so'),
  };
}

function compareOldestFirst(a: StateChange, b: StateChange): number {
  return latestMs(a.when) - latestMs(b.when) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
}
