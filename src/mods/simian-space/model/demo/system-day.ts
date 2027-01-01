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

type DemoAgent = Pick<Body, 'address' | 'createdMs' | 'status'>;

/** When a demo agent without a start time is said to have started. */
export function demoStartMs(address: string, nowMs: number): number {
  return nowMs - (26 + (stableHash(address) % 20)) * HOUR;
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
): AgentTrail {
  const next = random(stableHash(`${address}/trail`));
  const limit = capacity ?? 200_000;
  const context: TrailContextPoint[] = [];
  const resets: number[] = [];
  const buckets: TrailBucket[] = [];
  let used = limit * (0.15 + next() * 0.2);
  for (let at = nowMs - 26 * HOUR; at < nowMs; at += 10 * MINUTE) {
    used += limit * next() * 0.025;
    if (used > limit * 0.88) {
      resets.push(at);
      used = limit * 0.2;
    }
    context.push({ atMs: at, used: Math.round(used) });
    const written = Math.round(next() * 6_000);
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
  return {
    knownFromMs: nowMs - 26 * HOUR,
    knownUntilMs: nowMs,
    sessionStartMs: nowMs - 26 * HOUR,
    contextLimit: limit,
    context: trailContext(context),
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
