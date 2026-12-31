/**
 * Pure list entries for Activity, newest first: each current request (as Events shows it, never
 * an older question), finished turns grouped by agent and local hour, and each merged pull
 * request and closed issue. Every entry has one target: an agent, a factory, or an address.
 * Imports ONLY from `model/`.
 */

import { formatEventRequest } from '../format/event.ts';
import { localHourStartMs } from '../history/time.ts';
import { runSteps, type Steps } from '../steps.ts';
import type { AgentSource } from './agent-sources.ts';
import type { FactorySource } from './factory-lanes.ts';
import { momentsInWindow } from './moments.ts';
import type { ActivityEntry, ActivityTarget, TurnMoment } from './types.ts';

const HOUR_MS = 3_600_000;

/** Entries of `[fromMs, toMs]`, plus every current request whenever it started. */
export function buildEntries(
  agents: readonly AgentSource[],
  factories: readonly FactorySource[],
  fromMs: number,
  toMs: number,
  nowMs: number,
): readonly ActivityEntry[] {
  return runSteps(entrySteps(agents, factories, fromMs, toMs, nowMs));
}

/** `buildEntries` in small pieces: it pauses after each agent and each hour. */
export function* entrySteps(
  agents: readonly AgentSource[],
  factories: readonly FactorySource[],
  fromMs: number,
  toMs: number,
  nowMs: number,
): Steps<readonly ActivityEntry[]> {
  const unsorted: ActivityEntry[] = [];
  for (const agent of agents) {
    pushRequest(unsorted, agent, nowMs);
    pushTurnGroups(unsorted, agent, fromMs, toMs);
    yield;
  }
  for (const factory of factories) pushRepositoryMoments(unsorted, factory, fromMs, toMs);
  return yield* sortNewestFirst(unsorted);
}

// Hour by hour, since sorting ten thousand entries at once takes too long for one piece.
function* sortNewestFirst(entries: readonly ActivityEntry[]): Steps<readonly ActivityEntry[]> {
  const byHour = new Map<number, ActivityEntry[]>();
  for (const entry of entries) {
    const hour = Math.floor(entry.atMs / HOUR_MS);
    const list = byHour.get(hour);
    if (list === undefined) byHour.set(hour, [entry]);
    else list.push(entry);
  }
  yield;
  const out: ActivityEntry[] = [];
  for (const hour of [...byHour.keys()].sort((a, b) => b - a)) {
    for (const entry of byHour.get(hour)?.sort(compareNewestFirst) ?? []) out.push(entry);
    yield;
  }
  return out;
}

function agentTarget(agent: AgentSource): ActivityTarget {
  return { kind: 'agent', laneKey: agent.key, bodyId: agent.body?.id ?? null };
}

function pushRequest(out: ActivityEntry[], agent: AgentSource, nowMs: number): void {
  const body = agent.body;
  if (body === null || body.status !== 'blocked') return;
  const request = formatEventRequest(
    { kind: 'attention', atMs: body.sinceMs, bodyId: body.id },
    body,
  );
  out.push({
    kind: 'request',
    key: `request:${agent.key}`,
    atMs: body.sinceMs ?? nowMs,
    waitingSinceMs: body.sinceMs,
    laneKey: agent.key,
    label: agent.label,
    text: request.text,
    isReportedText: request.isReportedText,
    momentKeys: [],
    target: agentTarget(agent),
  });
}

// Turns are oldest first, so one pass closes each hour's groups when the next hour begins.
function pushTurnGroups(out: ActivityEntry[], agent: AgentSource, fromMs: number, toMs: number) {
  let hourMs = Number.NaN;
  let observed: TurnMoment[] = [];
  let read: TurnMoment[] = [];
  for (const turn of momentsInWindow(agent.turns, fromMs, toMs)) {
    if (!(turn.atMs >= hourMs && turn.atMs < hourMs + HOUR_MS)) {
      pushTurnGroup(out, agent, hourMs, observed, false);
      pushTurnGroup(out, agent, hourMs, read, true);
      hourMs = localHourStartMs(turn.atMs);
      observed = [];
      read = [];
    }
    if (turn.source === 'observed') observed.push(turn);
    else read.push(turn);
  }
  pushTurnGroup(out, agent, hourMs, observed, false);
  pushTurnGroup(out, agent, hourMs, read, true);
}

function pushTurnGroup(
  out: ActivityEntry[],
  agent: AgentSource,
  hourStartMs: number,
  turns: readonly TurnMoment[],
  readAfterwards: boolean,
): void {
  const latest = turns[turns.length - 1];
  if (latest === undefined) return;
  out.push({
    kind: 'turns',
    key: `turns:${agent.key}:${hourStartMs}:${readAfterwards ? 'read' : 'observed'}`,
    atMs: latest.atMs,
    hourStartMs,
    laneKey: agent.key,
    label: agent.label,
    count: turns.length,
    readAfterwards,
    momentKeys: turns.map((turn) => turn.key),
    target: agentTarget(agent),
  });
}

function pushRepositoryMoments(
  out: ActivityEntry[],
  factory: FactorySource,
  fromMs: number,
  toMs: number,
): void {
  if (factory.knowledge.kind !== 'times') return;
  for (const moment of momentsInWindow(factory.knowledge.moments, fromMs, toMs)) {
    out.push({
      kind: moment.kind,
      key: moment.key,
      atMs: moment.atMs,
      factoryId: factory.factoryId,
      factoryName: factory.name,
      repository: moment.repository,
      number: moment.number,
      title: moment.title,
      momentKeys: [moment.key],
      target:
        moment.url !== null
          ? { kind: 'url', url: moment.url }
          : { kind: 'factory', factoryId: factory.factoryId },
    });
  }
}

function compareNewestFirst(a: ActivityEntry, b: ActivityEntry): number {
  if (a.atMs !== b.atMs) return b.atMs - a.atMs;
  return a.key < b.key ? -1 : a.key > b.key ? 1 : 0;
}
