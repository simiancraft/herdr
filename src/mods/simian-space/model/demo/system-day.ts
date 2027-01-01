/**
 * An invented but believable day for Demo: each agent works, finishes turns, and now and then
 * waits, with one stretch in which nothing was recorded. The same seed gives the same day.
 * Imports ONLY from `model/`.
 */

import { stableHash } from '../assets.ts';
import { formatLocalDateKey, splitSpanByLocalDay } from '../history/time.ts';
import {
  HISTORY_SCHEMA_VERSION,
  type HistoryAgentChange,
  type HistoryAgentState,
  type HistoryCoverageSpan,
  type HistoryDayRecord,
  parseHistoryAgentAddress,
} from '../history/types.ts';
import {
  type AgentTrail,
  type TrailBucket,
  type TrailContextPoint,
  trailContext,
} from '../session/trail.ts';
import type { Body } from '../types.ts';
import { demoAgentWork } from './agent-work.ts';

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
/** The unobserved stretch, in hours before now. */
const GAP = { from: 18, to: 16 };

/** The agent whose context fills fast: the one that stands out beside the others. */
const GUZZLER = { address: 'orbital-west/t1', hours: 60, pace: 8 };
/** How far back the trail of the other agents reaches at least. */
const TRAIL_HOURS = 26;

type DemoAgent = Pick<Body, 'address' | 'createdMs' | 'status'>;

/** When a demo agent without a start time is said to have started. */
export function demoStartMs(address: string, nowMs: number): number {
  const hours =
    address === GUZZLER.address ? GUZZLER.hours : TRAIL_HOURS + (stableHash(address) % 20);
  return nowMs - hours * HOUR;
}

/** History records for the last 26 hours, split by local day. */
export function demoHistoryDays(
  agents: readonly DemoAgent[],
  nowMs: number,
): readonly HistoryDayRecord[] {
  const spans: HistoryCoverageSpan[] = [
    { startMs: nowMs - 26 * HOUR, endMs: nowMs - GAP.from * HOUR },
    { startMs: nowMs - GAP.to * HOUR, endMs: nowMs },
  ];
  const changes: HistoryAgentChange[] = [];
  for (const body of agents) {
    const agent = parseHistoryAgentAddress(body.address, body.createdMs ?? null);
    if (agent === null) continue;
    const next = random(stableHash(body.address));
    let turn = 0;
    for (const span of spans) {
      let state: HistoryAgentState = 'working';
      changes.push({ atMs: span.startMs, agent, from: null, to: state, turn });
      for (let at = span.startMs + (8 + next() * 30) * MINUTE; at < span.endMs - 5 * MINUTE; ) {
        const from: HistoryAgentState = state;
        state = from !== 'working' ? 'working' : next() < 0.15 ? 'blocked' : 'done';
        if (state === 'done') turn += 1;
        changes.push({ atMs: at, agent, from, to: state, turn });
        at += (state === 'working' ? 12 + next() * 45 : 4 + next() * 22) * MINUTE;
      }
      if (span.endMs === nowMs && state !== body.status) {
        changes.push({ atMs: nowMs - 2 * MINUTE, agent, from: state, to: body.status, turn });
      }
    }
  }
  changes.sort((a, b) => a.atMs - b.atMs);
  const dates = new Map<string, HistoryCoverageSpan[]>();
  for (const span of spans) {
    for (const slice of splitSpanByLocalDay(span.startMs, span.endMs)) {
      const list = dates.get(slice.date) ?? [];
      list.push({ startMs: slice.startMs, endMs: slice.endMs });
      dates.set(slice.date, list);
    }
  }
  return [...dates].map(([date, daySpans]) => ({
    version: HISTORY_SCHEMA_VERSION,
    date,
    spans: daySpans,
    changes: changes.filter((change) => formatLocalDateKey(change.atMs) === date),
    boardHours: [],
  }));
}

/** An invented trail: context that climbs and is compacted, and tokens in ten-minute steps. */
export function demoTrail(
  address: string,
  capacity: number | null,
  nowMs: number,
  hasHelpers = false,
  usedNow: number | null = null,
): AgentTrail {
  const next = random(stableHash(`${address}/trail`));
  const limit = capacity ?? 200_000;
  const context: TrailContextPoint[] = [];
  const resets: number[] = [];
  const buckets: TrailBucket[] = [];
  const startMs = demoStartMs(address, nowMs);
  const pace = address === GUZZLER.address ? GUZZLER.pace : 1;
  const share = 0.5 + (stableHash(`${address}/share`) % 100) / 100;
  let used = limit * (0.15 + next() * 0.2);
  for (let at = startMs; at < nowMs; at += 10 * MINUTE) {
    used += limit * next() * 0.025 * pace;
    if (used > limit * 0.88) {
      resets.push(at);
      used = limit * 0.2;
    }
    context.push({ atMs: at, used: Math.round(used) });
    // Busy and quiet hours follow each other, in another order for each agent.
    const busy = 0.55 + 0.45 * Math.sin((at - startMs) / (1.7 * HOUR * (1 + share)));
    const written = Math.round(next() * 6_000 * share * busy);
    const byHelpers = Math.round(written * 0.3);
    buckets.push({
      fromMs: at,
      toMs: at + 10 * MINUTE,
      written,
      readNew: written * 3,
      readCached: written * 9,
      toolCalls: null,
      ...(hasHelpers
        ? {
            helpers: {
              written: byHelpers,
              readNew: byHelpers * 3,
              readCached: byHelpers * 9,
              toolCalls: 0,
            },
          }
        : {}),
    });
  }
  // The line ends at the value the agent shows now: the stretch since the last reset leads there.
  const since = resets.at(-1) ?? 0;
  const scale = usedNow === null ? 1 : usedNow / (context.at(-1)?.used || 1);
  const ending = context.map((point) =>
    point.atMs < since ? point : { ...point, used: Math.round(point.used * scale) },
  );
  return {
    knownFromMs: startMs,
    knownUntilMs: nowMs,
    sessionStartMs: startMs,
    contextLimit: limit,
    context: trailContext(ending),
    resets,
    buckets,
    pullRequests: demoAgentWork(address, nowMs)?.pullRequests ?? null,
  };
}

function random(seed: number): () => number {
  let state = seed || 1;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 0x1_0000_0000;
  };
}
