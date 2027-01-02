/**
 * Latest, from the record, the memory, and the agents that are there now: what has changed, most of
 * all since the last visit. See `types.ts` for what a change is. Imports ONLY from `model/`.
 */

import { coalesceSpans, joinChanges } from '../history/observed.ts';
import {
  formatHistoryAgentKey,
  HISTORY_MAX_CONTINUOUS_GAP_MS,
  type HistoryAgentChange,
  type HistoryAgentKey,
  type HistoryCoverageSpan,
  parseHistoryAgentAddress,
} from '../history/types.ts';
import { runSteps, type Steps } from '../steps.ts';
import { type AgentChange, latestMs, readAgentChanges, waitsForPerson } from './changes.ts';
import { latestAgentKey } from './memory.ts';
import { compareLatestFirst, countLatest, groupBy, rowsOfChanges } from './rows.ts';
import { rowsOfTalks } from './talks.ts';
import type {
  Latest,
  LatestAgent,
  LatestAgentNow,
  LatestInput,
  LatestNote,
  StateChange,
} from './types.ts';

/** Two weeks of a crowd hold some forty thousand. */
const CHANGES_PER_STEP = 4000;

interface KnownAgent {
  readonly key: string;
  readonly agent: HistoryAgentKey;
  readonly recorded: HistoryAgentChange[];
  readonly notes: readonly LatestNote[];
  body: LatestAgentNow | null;
}

export function buildLatest(input: LatestInput): Latest {
  return runSteps(latestSteps(input));
}

/** `buildLatest` in small pieces: it pauses after each day, each agent, and some thousand changes. */
function* latestSteps(input: LatestInput): Steps<Latest> {
  const { days, fromMs, lastVisitMs } = input;
  const spans = coalesceSpans(days.flatMap((day) => day.spans));
  const known = yield* collectAgents(input);
  const changes: StateChange[] = [];
  let agentsWithoutChange = 0;
  for (const agent of known.values()) {
    const own = listedChanges(agent, spans, input);
    for (const change of own) changes.push(change);
    if (own.length === 0 && agent.body !== null) agentsWithoutChange += 1;
    yield;
  }
  const bySlot = groupBy(known.values(), ({ agent }) => slotOf(agent));
  const talks = [...days.flatMap((day) => day.talks ?? []), ...input.talks].filter(
    (talk) => talk.atMs >= fromMs,
  );
  const wrote = rowsOfTalks(talks, (address, atMs) => agentAt(bySlot, address, atMs), lastVisitMs);
  yield;
  const rows = [...rowsOfChanges(changes), ...wrote.rows].sort(compareLatestFirst);
  const firstSpan = spans.find((span) => span.endMs >= fromMs);
  return {
    rows,
    news: lastVisitMs === null ? null : countLatest(rows.filter((row) => row.isNew)),
    olderOpen: countLatest(rows.filter((row) => row.isOpen && !row.isNew)),
    agentsWithoutChange,
    recordedFromMs: firstSpan === undefined ? null : Math.max(fromMs, firstSpan.startMs),
    messagesWithoutSender: wrote.withoutSender,
  };
}

function* collectAgents(input: LatestInput): Steps<ReadonlyMap<string, KnownAgent>> {
  const known = new Map<string, KnownAgent>();
  const add = (agent: HistoryAgentKey, key: string): KnownAgent => {
    const found = known.get(key);
    if (found !== undefined) return found;
    const notes = input.memory.get(key) ?? [];
    const made: KnownAgent = { key, agent, recorded: [], notes, body: null };
    known.set(key, made);
    return made;
  };
  let changes: readonly HistoryAgentChange[] = [];
  for (const day of input.days) {
    changes = joinChanges(changes, day.changes);
    yield;
  }
  for (const [i, change] of changes.entries()) {
    add(change.agent, formatHistoryAgentKey(change.agent)).recorded.push(change);
    if (i % CHANGES_PER_STEP === CHANGES_PER_STEP - 1) yield;
  }
  for (const body of input.agents) {
    const agent = latestAgentKey(body);
    if (agent === null) continue;
    // Without a start time it is the one last seen at its address, as the recorder has it.
    const found = agent.startMs === null ? latestInSlot(known, agent) : undefined;
    const target = found ?? add(agent, formatHistoryAgentKey(agent));
    target.body ??= body;
  }
  return known;
}

function slotOf({ machine, terminal }: HistoryAgentKey): string {
  return formatHistoryAgentKey({ machine, terminal, startMs: null });
}

function latestInSlot(known: ReadonlyMap<string, KnownAgent>, agent: HistoryAgentKey) {
  const slot = slotOf(agent);
  let best: KnownAgent | undefined;
  for (const candidate of known.values()) {
    if (slotOf(candidate.agent) !== slot) continue;
    const isLater = (candidate.recorded.at(-1)?.atMs ?? 0) >= (best?.recorded.at(-1)?.atMs ?? 0);
    if (isLater) best = candidate;
  }
  return best;
}

function listedChanges(
  known: KnownAgent,
  spans: readonly HistoryCoverageSpan[],
  { fromMs, lastVisitMs, nowMs }: LatestInput,
): readonly StateChange[] {
  const { body, key, recorded } = known;
  const notes = notesWithNow(known, nowMs);
  const out: StateChange[] = [];
  for (const change of readAgentChanges(recorded, spans, notes, body?.status ?? null)) {
    const atMs = latestMs(change.when);
    const isOpen = waitsForPerson(change.kind) && change.end.kind === 'still-so';
    if (atMs < fromMs && !isOpen) continue;
    const { note, ...rest } = change;
    out.push({
      ...rest,
      id: `${key}|${change.kind}|${atMs}`,
      agent: agentOf(known, note),
      task: taskAt(change),
      question: (isOpen ? body?.blockedRequest : null) ?? note?.question ?? null,
      // What was there before anybody looked is not news.
      isNew: lastVisitMs !== null && change.when.kind !== 'before' && atMs > lastVisitMs,
    });
  }
  return out;
}

// Right after a start the memory has not looked yet, and Herdr's time of the state counts already.
function notesWithNow(known: KnownAgent, nowMs: number): readonly LatestNote[] {
  const { body, notes } = known;
  const last = notes.at(-1);
  if (body === null || (last?.state === body.status && last.sinceMs === body.sinceMs)) return notes;
  return [
    ...notes,
    {
      state: body.status,
      sinceMs: body.sinceMs,
      firstSeenMs: nowMs,
      lastSeenMs: nowMs,
      name: body.label,
      system: { id: body.systemId, name: body.systemName },
      task: null,
      question: null,
    },
  ];
}

/** Only a task that was read at the change itself; a later look may show another one. */
function taskAt({ note, when }: AgentChange): string | null {
  if (note === null || when.kind !== 'at') return null;
  return note.firstSeenMs - when.atMs <= HISTORY_MAX_CONTINUOUS_GAP_MS ? note.task : null;
}

function agentOf(known: KnownAgent, note: LatestNote | null): LatestAgent {
  const { agent, body, key, notes } = known;
  const remembered = note ?? notes.at(-1) ?? null;
  const system = body === null ? null : { id: body.systemId, name: body.systemName };
  return {
    key,
    address: agent.machine === null ? agent.terminal : `${agent.machine}/${agent.terminal}`,
    machine: agent.machine,
    name: remembered?.name ?? body?.label ?? null,
    system: system ?? remembered?.system ?? null,
    bodyId: body?.id ?? null,
  };
}

// An address is used again. The writer is the one whose terminal was the last to open before.
function agentAt(
  bySlot: ReadonlyMap<string, readonly KnownAgent[]>,
  address: string,
  atMs: number,
): LatestAgent {
  const agent = parseHistoryAgentAddress(address, null) ?? {
    machine: null,
    terminal: address,
    startMs: null,
  };
  let best: KnownAgent | null = null;
  for (const candidate of bySlot.get(slotOf(agent)) ?? []) {
    const startMs = candidate.agent.startMs ?? 0;
    if (startMs <= atMs && startMs >= (best?.agent.startMs ?? 0)) best = candidate;
  }
  return agentOf(best ?? { key: slotOf(agent), agent, recorded: [], notes: [], body: null }, null);
}
