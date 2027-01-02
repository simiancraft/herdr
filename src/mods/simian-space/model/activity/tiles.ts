/**
 * Pure tiles for Activity: needs you, finished turns, merged, and closed. They cover the time
 * since the last visit, or the chosen range when no visit is stored, name that period, and list
 * the keys of the lanes and moments each number was counted from.
 * Imports ONLY from `model/`.
 */

import type { HistoryCoverageSpan } from '../history/types.ts';
import type { AgentSource } from './agent-sources.ts';
import { validLastVisit } from './axis.ts';
import { coverageOf, coveredMs } from './coverage.ts';
import { type FactorySource, timesMayMissFrom } from './factory-lanes.ts';
import { momentsInWindow } from './moments.ts';
import type {
  ActivityAxis,
  ActivityCounted,
  ActivityLongestWait,
  ActivityPeriod,
  ActivityTiles,
  FinishedTurnsTile,
  NeedsYouTile,
  RepositoryTile,
} from './types.ts';

/** Since the stored last visit, or the axis range when none is stored. */
export function activityPeriod(
  axis: ActivityAxis,
  lastVisitMs: number | null,
  nowMs: number,
): ActivityPeriod {
  const since = validLastVisit(lastVisitMs, nowMs);
  return since !== null
    ? { kind: 'since', fromMs: since, toMs: nowMs }
    : { kind: 'range', range: axis.range, fromMs: axis.fromMs, toMs: axis.toMs };
}

export function buildTiles(
  agents: readonly AgentSource[],
  spans: readonly HistoryCoverageSpan[],
  factories: readonly FactorySource[],
  period: ActivityPeriod,
  nowMs: number,
): ActivityTiles {
  return {
    needsYou: needsYouTile(agents, nowMs),
    finishedTurns: finishedTurnsTile(agents, spans, period),
    merged: repositoryTile('merged', factories, period),
    closed: repositoryTile('closed', factories, period),
  };
}

function counted(keys: readonly string[]): ActivityCounted {
  return { count: keys.length, keys };
}

function needsYouTile(agents: readonly AgentSource[], nowMs: number): NeedsYouTile {
  const keys: string[] = [];
  let longest: { readonly forMs: number; readonly laneKey: string } | null = null;
  let unknownStarts = 0;
  for (const agent of agents) {
    if (!agent.now.present || agent.now.waiting === null) continue;
    keys.push(agent.key);
    const waiting = agent.now.waiting;
    if (!waiting.startKnown) unknownStarts += 1;
    else if (longest === null || waiting.forMs > longest.forMs) {
      longest = { forMs: waiting.forMs, laneKey: agent.key };
    }
  }
  const longestWait: ActivityLongestWait =
    keys.length === 0
      ? { known: false, reason: 'nobody-waiting' }
      : longest === null
        ? { known: false, reason: 'start-not-reported' }
        : { known: true, ...longest, othersUnknown: unknownStarts > 0 };
  return {
    kind: 'needs-you',
    period: { kind: 'now', atMs: nowMs },
    agents: counted(keys),
    longestWait,
  };
}

function finishedTurnsTile(
  agents: readonly AgentSource[],
  spans: readonly HistoryCoverageSpan[],
  period: ActivityPeriod,
): FinishedTurnsTile {
  const turns: string[] = [];
  const readAfterwards: string[] = [];
  const agentKeys: string[] = [];
  const ended: string[] = [];
  for (const agent of agents) {
    const inPeriod = momentsInWindow(agent.turns, period.fromMs, period.toMs);
    if (inPeriod.length === 0) continue;
    agentKeys.push(agent.key);
    if (!agent.now.present) ended.push(agent.key);
    for (const turn of inPeriod) {
      turns.push(turn.key);
      if (turn.source === 'read-afterwards') readAfterwards.push(turn.key);
    }
  }
  const lengthMs = period.toMs - period.fromMs;
  const observedMs = coveredMs(spans, period.fromMs, period.toMs);
  // A turn that ended while an agent was out of reach is missing from the count.
  const hasUnknownTime = agents.some(({ segments }) =>
    segments.some(
      ({ state, startMs, endMs }) =>
        state === 'unknown' && startMs < period.toMs && endMs > period.fromMs,
    ),
  );
  const known = lengthMs <= 0 || observedMs > 0 || turns.length > 0;
  return {
    kind: 'finished-turns',
    period,
    data: known
      ? {
          known: true,
          turns: counted(turns),
          agents: counted(agentKeys),
          ended: counted(ended),
          readAfterwards: counted(readAfterwards),
          atLeast: observedMs < lengthMs || hasUnknownTime,
          coverage: lengthMs <= 0 ? { coverage: 'full' } : coverageOf(observedMs, lengthMs),
        }
      : { known: false },
  };
}

function repositoryTile(
  kind: 'merged' | 'closed',
  factories: readonly FactorySource[],
  period: ActivityPeriod,
): RepositoryTile {
  const momentKind = kind === 'merged' ? 'merged-pull-request' : 'closed-issue';
  const items: string[] = [];
  const withItems: string[] = [];
  const withoutTimes: string[] = [];
  let knownUntilMs = Infinity;
  let missing = false;
  for (const factory of factories) {
    const knowledge = factory.knowledge;
    if (knowledge.kind !== 'times') {
      withoutTimes.push(factory.key);
      continue;
    }
    knownUntilMs = Math.min(knownUntilMs, knowledge.readAtMs);
    if (timesMayMissFrom(knowledge, period.fromMs)) missing = true;
    const before = items.length;
    for (const moment of momentsInWindow(knowledge.moments, period.fromMs, period.toMs)) {
      if (moment.kind === momentKind) items.push(moment.key);
    }
    if (items.length > before) withItems.push(factory.key);
  }
  const factoriesWithoutTimes = counted(withoutTimes);
  if (knownUntilMs === Infinity) {
    const reason = factories.length === 0 ? 'no-factories' : 'times-not-known';
    return { kind, period, data: { known: false, reason, factoriesWithoutTimes } };
  }
  return {
    kind,
    period,
    data: {
      known: true,
      items: counted(items),
      factories: counted(withItems),
      factoriesWithoutTimes,
      atLeast: missing || withoutTimes.length > 0,
      knownUntilMs,
    },
  };
}
