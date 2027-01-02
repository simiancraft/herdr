/**
 * Pure agent sources for Activity: one per agent known from the history timeline, from turns
 * read afterwards, or from the current snapshot, each with every finished turn it is known for.
 * Words, states, and names come from the snapshot as Agents shows them.
 * Imports ONLY from `model/`.
 */

import type { AgentTimeline, RecordTimelines } from '../history/aggregate.ts';
import {
  formatHistoryAgentKey,
  type HistoryAfterwardsRecord,
  type HistoryAfterwardsSoftware,
  type HistoryAgentKey,
  type HistoryCoverageSpan,
  type HistoryDayRecord,
  parseHistoryAgentAddress,
} from '../history/types.ts';
import { runSteps, type Steps } from '../steps.ts';
import { isValidEpochMs } from '../time.ts';
import type {
  ActivityAgentNow,
  ActivityAgentState,
  ActivityWaitingNow,
  AgentLaneIdentity,
  TurnMoment,
} from './types.ts';

/** Everything known about one agent, for any window. */
export interface AgentSource {
  readonly key: string;
  readonly identity: AgentLaneIdentity;
  readonly label: string;
  readonly machineName: string | null;
  readonly segments: AgentTimeline['segments'];
  /** Every finished turn known, oldest first. */
  readonly turns: readonly TurnMoment[];
  /** The earliest time it could have been there (its terminal's start), or null if unknown. */
  readonly lifeFromMs: number | null;
  /** The time by which it was gone, or null when it is still there or this is unknown. */
  readonly lifeToMs: number | null;
  readonly body: ActivityAgentNow | null;
  readonly now: ActivityAgentState;
}

interface Draft {
  readonly key: string;
  readonly identity: AgentLaneIdentity;
  segments: AgentTimeline['segments'];
  observedTurns: readonly TurnMoment[];
  readonly readTurns: TurnMoment[];
  readonly readKeys: Set<string>;
  lastSeenMs: number | null;
  isGone: boolean;
  body: ActivityAgentNow | null;
}

interface Drafts {
  readonly byKey: Map<string, Draft>;
  /** Terminal drafts per `machine|terminal`, to place records that lack a start time. */
  readonly bySlot: Map<string, Draft[]>;
}

/**
 * Collects one source per agent: history timelines first, then turns read afterwards (an ended
 * record never matched to a terminal joins one lane per machine and software), then the current
 * snapshot. Linear in timelines, afterwards turns, and snapshot agents.
 */
export function collectAgentSources(
  timelines: RecordTimelines,
  days: readonly HistoryDayRecord[],
  agents: readonly ActivityAgentNow[],
  nowMs: number,
): readonly AgentSource[] {
  return runSteps(agentSourceSteps(timelines, days, agents, nowMs));
}

/** `collectAgentSources` in small pieces: it pauses after each agent and each day. */
export function* agentSourceSteps(
  timelines: RecordTimelines,
  days: readonly HistoryDayRecord[],
  agents: readonly ActivityAgentNow[],
  nowMs: number,
): Steps<readonly AgentSource[]> {
  const drafts: Drafts = { byKey: new Map(), bySlot: new Map() };
  for (const timeline of timelines.agents) {
    const draft = terminalDraft(drafts, timeline.agent);
    draft.segments = timeline.segments;
    draft.lastSeenMs = timeline.lastSeenMs;
    draft.isGone = timeline.isGone;
    draft.observedTurns = expandObservedTurns(draft.key, timeline.turnEvents);
    yield;
  }
  for (const day of days) {
    for (const record of day.readAfterwards ?? []) {
      addReadTurns(afterwardsDraft(drafts, record), record);
    }
    yield;
  }
  for (const body of agents) attachBody(drafts, body);
  return Array.from(drafts.byKey.values(), (draft) => finishSource(draft, timelines.spans, nowMs));
}

function laneKeyFor(agent: HistoryAgentKey): string {
  return `agent:${formatHistoryAgentKey(agent)}`;
}

function slotKeyFor(machine: string | null, terminal: string): string {
  return formatHistoryAgentKey({ machine, terminal, startMs: null });
}

function terminalDraft(drafts: Drafts, agent: HistoryAgentKey): Draft {
  const key = laneKeyFor(agent);
  const existing = drafts.byKey.get(key);
  if (existing !== undefined) return existing;
  const address = agent.machine === null ? agent.terminal : `${agent.machine}/${agent.terminal}`;
  const draft = newDraft(key, { kind: 'terminal', agent, address });
  drafts.byKey.set(key, draft);
  const slot = slotKeyFor(agent.machine, agent.terminal);
  const list = drafts.bySlot.get(slot);
  if (list === undefined) drafts.bySlot.set(slot, [draft]);
  else list.push(draft);
  return draft;
}

function newDraft(key: string, identity: AgentLaneIdentity): Draft {
  return {
    key,
    identity,
    segments: [],
    observedTurns: [],
    readTurns: [],
    readKeys: new Set(),
    lastSeenMs: null,
    isGone: false,
    body: null,
  };
}

function afterwardsDraft(drafts: Drafts, record: HistoryAfterwardsRecord): Draft {
  if (record.terminal === null) return endedDraft(drafts, record.machine, record.software);
  const agent = { machine: record.machine, terminal: record.terminal, startMs: record.startMs };
  if (agent.startMs === null && !drafts.byKey.has(laneKeyFor(agent))) {
    const slot = drafts.bySlot.get(slotKeyFor(agent.machine, agent.terminal));
    if (slot?.length === 1 && slot[0] !== undefined) return slot[0];
  }
  return terminalDraft(drafts, agent);
}

function endedDraft(
  drafts: Drafts,
  machine: string | null,
  software: HistoryAfterwardsSoftware,
): Draft {
  const key = `ended:${encodeURIComponent(machine ?? '')}|${software}`;
  const existing = drafts.byKey.get(key);
  if (existing !== undefined) return existing;
  const draft = newDraft(key, { kind: 'ended-sessions', machine, software });
  drafts.byKey.set(key, draft);
  return draft;
}

function addReadTurns(draft: Draft, record: HistoryAfterwardsRecord): void {
  for (const turn of record.turns) {
    const key = `${draft.key}/read/${turn.atMs}`;
    if (draft.readKeys.has(key)) continue;
    draft.readKeys.add(key);
    draft.readTurns.push({ key, atMs: turn.atMs, source: 'read-afterwards' });
  }
}

function expandObservedTurns(
  laneKey: string,
  events: AgentTimeline['turnEvents'],
): readonly TurnMoment[] {
  const out: TurnMoment[] = [];
  for (const event of events) {
    for (let i = 0; i < event.count; i += 1) {
      const key = `${laneKey}/turn/${event.atMs}/${i}`;
      out.push({ key, atMs: event.atMs, source: 'observed' });
    }
  }
  return out;
}

// A snapshot agent without a start time joins the agent last seen at the same address.
function attachBody(drafts: Drafts, body: ActivityAgentNow): void {
  const agent = parseHistoryAgentAddress(body.address, body.createdMs ?? null);
  if (agent === null) return;
  const found =
    agent.startMs === null ? latestAtSlot(drafts, agent) : drafts.byKey.get(laneKeyFor(agent));
  const target = found ?? terminalDraft(drafts, agent);
  if (target.body === null) target.body = body;
}

function latestAtSlot(drafts: Drafts, agent: HistoryAgentKey): Draft | undefined {
  let best: Draft | undefined;
  for (const candidate of drafts.bySlot.get(slotKeyFor(agent.machine, agent.terminal)) ?? []) {
    if (best === undefined || (candidate.lastSeenMs ?? -1) > (best.lastSeenMs ?? -1)) {
      best = candidate;
    }
  }
  return best;
}

function finishSource(
  draft: Draft,
  spans: readonly HistoryCoverageSpan[],
  nowMs: number,
): AgentSource {
  const { identity, body } = draft;
  return {
    key: draft.key,
    identity,
    label: body?.label ?? identityLabel(identity),
    machineName: body?.machineName ?? identityMachine(identity),
    segments: draft.segments,
    turns: mergeTurns(draft.observedTurns, draft.readTurns),
    lifeFromMs: identity.kind === 'terminal' ? identity.agent.startMs : null,
    lifeToMs: lifeEnd(draft, spans, nowMs),
    body,
    now: body === null ? { present: false } : presentState(body, nowMs),
  };
}

function identityLabel(identity: AgentLaneIdentity): string {
  if (identity.kind === 'terminal') return identity.address;
  return `Ended ${identity.software === 'codex' ? 'Codex' : 'Claude Code'} sessions`;
}

function identityMachine(identity: AgentLaneIdentity): string | null {
  return identity.kind === 'terminal' ? identity.agent.machine : identity.machine;
}

function mergeTurns(
  observed: readonly TurnMoment[],
  read: readonly TurnMoment[],
): readonly TurnMoment[] {
  if (read.length === 0) return observed;
  return [...observed, ...read].sort((a, b) => a.atMs - b.atMs);
}

// Recorded agents not in the snapshot were gone by the next span after they were last seen, unless
// the record says when.
function lifeEnd(
  draft: Draft,
  spans: readonly HistoryCoverageSpan[],
  nowMs: number,
): number | null {
  if (draft.body !== null || draft.lastSeenMs === null) return null;
  if (draft.isGone) return draft.lastSeenMs;
  return nextSpanStartAfter(spans, draft.lastSeenMs) ?? nowMs;
}

function nextSpanStartAfter(spans: readonly HistoryCoverageSpan[], atMs: number): number | null {
  let lo = 0;
  let hi = spans.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if ((spans[mid]?.startMs ?? Infinity) > atMs) hi = mid;
    else lo = mid + 1;
  }
  return spans[lo]?.startMs ?? null;
}

function presentState(body: ActivityAgentNow, nowMs: number): ActivityAgentState {
  return { present: true, bodyId: body.id, status: body.status, waiting: waitingNow(body, nowMs) };
}

function waitingNow(body: ActivityAgentNow, nowMs: number): ActivityWaitingNow | null {
  if (body.status !== 'blocked') return null;
  const since = body.sinceMs;
  if (since === null || !isValidEpochMs(since) || since > nowMs) return { startKnown: false };
  return { startKnown: true, sinceMs: since, forMs: nowMs - since };
}
