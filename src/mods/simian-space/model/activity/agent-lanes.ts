/**
 * Pure agent lanes for Activity: for one window, each agent's stretches, its finished turns as
 * moments (a turn read afterwards is a moment, never a stretch of work), its counts, and its
 * state now. Lanes come in the order the screen lists them. Imports ONLY from `model/`.
 */

import type { HistoryCoverageSpan } from '../history/types.ts';
import { runSteps, type Steps } from '../steps.ts';
import type { AgentSource } from './agent-sources.ts';
import { coverageOf, coveredMs } from './coverage.ts';
import { momentsInWindow } from './moments.ts';
import { buildStretches } from './stretches.ts';
import type { ActivityCount, ActivityDuration, AgentLane } from './types.ts';

/**
 * Builds the lanes of `[fromMs, toMs]`: every agent in the snapshot, and every other agent seen
 * or known for a finished turn inside the window. Order: waiting now, then every other agent
 * that is still there, then those that ended; within each, most finished turns, then most
 * working time, then name.
 */
export function buildAgentLanes(
  sources: readonly AgentSource[],
  spans: readonly HistoryCoverageSpan[],
  fromMs: number,
  toMs: number,
): readonly AgentLane[] {
  return runSteps(agentLaneSteps(sources, spans, fromMs, toMs));
}

/** `buildAgentLanes` in small pieces: it pauses after each agent. */
export function* agentLaneSteps(
  sources: readonly AgentSource[],
  spans: readonly HistoryCoverageSpan[],
  fromMs: number,
  toMs: number,
): Steps<readonly AgentLane[]> {
  const lanes: AgentLane[] = [];
  for (const source of sources) {
    const lane = buildAgentLane(source, spans, fromMs, toMs);
    if (lane !== null) lanes.push(lane);
    yield;
  }
  return lanes.sort(compareLanes);
}

export function isWaitingNow({ now }: AgentLane): boolean {
  return now.present && now.status === 'blocked';
}

/**
 * One lane, or null when the agent is neither in the snapshot nor seen nor known for a turn in
 * the window. Its counts are lower bounds (`atLeast`) when part of the time in which it could
 * have been there was not recorded, or its state was unknown, and unknown when none of that time was.
 */
function buildAgentLane(
  source: AgentSource,
  spans: readonly HistoryCoverageSpan[],
  fromMs: number,
  toMs: number,
): AgentLane | null {
  const { stretches, observedMs, seenMs, workingMs } = buildStretches(
    source.segments,
    spans,
    fromMs,
    toMs,
  );
  const moments = momentsInWindow(source.turns, fromMs, toMs);
  if (!source.now.present && seenMs === 0 && moments.length === 0) return null;
  const lifeFrom = Math.max(fromMs, source.lifeFromMs ?? fromMs);
  const lifeTo = Math.min(toMs, source.lifeToMs ?? toMs);
  const lifeMs = Math.max(0, lifeTo - lifeFrom);
  // Time in an unknown state was looked at, but what the agent did in it is not known.
  const unrecorded =
    seenMs > observedMs || (lifeMs > 0 && coveredMs(spans, lifeFrom, lifeTo) < lifeMs);
  let readAfterwardsTurns = 0;
  for (const moment of moments) if (moment.source === 'read-afterwards') readAfterwardsTurns += 1;
  return {
    key: source.key,
    identity: source.identity,
    label: source.label,
    machineName: source.machineName,
    stretches,
    moments,
    finishedTurns: turnCount(moments.length, observedMs, unrecorded),
    readAfterwardsTurns,
    working: workingDuration(workingMs, observedMs, unrecorded),
    coverage: coverageOf(observedMs, lifeMs),
    now: source.now,
  };
}

function turnCount(count: number, observedMs: number, unrecorded: boolean): ActivityCount {
  if (observedMs === 0 && count === 0 && unrecorded) return { known: false };
  return { known: true, count, atLeast: unrecorded };
}

function workingDuration(
  workingMs: number,
  observedMs: number,
  unrecorded: boolean,
): ActivityDuration {
  if (observedMs === 0 && unrecorded) return { known: false };
  return { known: true, ms: workingMs, atLeast: unrecorded };
}

function compareLanes(a: AgentLane, b: AgentLane): number {
  const waiting = Number(isWaitingNow(b)) - Number(isWaitingNow(a));
  if (waiting !== 0) return waiting;
  const present = Number(b.now.present) - Number(a.now.present);
  if (present !== 0) return present;
  const turns = knownCount(b.finishedTurns) - knownCount(a.finishedTurns);
  if (turns !== 0) return turns;
  const working = knownMs(b.working) - knownMs(a.working);
  if (working !== 0) return working;
  const byName = a.label.localeCompare(b.label);
  if (byName !== 0) return byName;
  return a.key < b.key ? -1 : a.key > b.key ? 1 : 0;
}

function knownCount(count: ActivityCount): number {
  return count.known ? count.count : -1;
}

function knownMs(duration: ActivityDuration): number {
  return duration.known ? duration.ms : -1;
}
