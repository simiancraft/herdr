import { describe, expect, test } from 'bun:test';
import { buildStretches } from '../../../../../src/mods/simian-space/model/activity/stretches.ts';
import type { AgentStretch } from '../../../../../src/mods/simian-space/model/activity/types.ts';
import { buildRecordTimelines } from '../../../../../src/mods/simian-space/model/history/aggregate.ts';
import {
  type HistoryAgentChange,
  type HistoryAgentState,
  type HistoryCoverageSpan,
  isGoneEntry,
} from '../../../../../src/mods/simian-space/model/history/types.ts';
import { agentKey, change, day, HOUR, localMs, MINUTE } from './fixtures.ts';

const STATES: readonly HistoryAgentState[] = [
  'working',
  'blocked',
  'done',
  'idle',
  'error',
  'unknown',
];
const SECOND = 1_000;

function random(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
  };
}

function between(next: () => number, low: number, high: number): number {
  return Math.round((low + next() * (high - low)) / SECOND) * SECOND;
}

/** Non-overlapping spans at least a minute apart, from before the window to after it. */
function randomSpans(next: () => number, fromMs: number, toMs: number): HistoryCoverageSpan[] {
  const spans: HistoryCoverageSpan[] = [];
  let cursor = fromMs - between(next, 0, 2 * HOUR);
  while (cursor < toMs + HOUR) {
    const endMs = cursor + between(next, MINUTE, 5 * HOUR);
    spans.push({ startMs: cursor, endMs });
    cursor = endMs + between(next, MINUTE, 3 * HOUR);
  }
  return spans;
}

function randomChanges(
  next: () => number,
  terminal: string,
  fromMs: number,
  toMs: number,
): HistoryAgentChange[] {
  const agent = agentKey(terminal, fromMs - 3 * HOUR);
  const times = new Set<number>();
  for (let i = 0; i < 60; i += 1) times.add(between(next, fromMs - 2 * HOUR, toMs + HOUR));
  let previous: HistoryAgentState | null = null;
  return [...times]
    .sort((a, b) => a - b)
    .map((atMs) => {
      const to = STATES[Math.floor(next() * STATES.length)] ?? 'idle';
      const item = change(atMs, agent, previous, to, null);
      previous = to;
      return item;
    });
}

function labelOf(stretch: AgentStretch): string {
  return stretch.state === 'unobserved'
    ? `unobserved:${stretch.reason}`
    : `${stretch.state}:${stretch.status}`;
}

function bruteLabel(state: HistoryAgentState): string {
  switch (state) {
    case 'working':
      return 'working:working';
    case 'blocked':
      return 'waiting:blocked';
    case 'unknown':
      return 'unobserved:state-unknown';
    default:
      return `idle:${state}`;
  }
}

/**
 * The slow version: decides each second on its own from the raw spans and changes. An agent that
 * was gone stays so in every later span until it is seen again.
 */
function bruteLabelsPerSecond(
  spans: readonly HistoryCoverageSpan[],
  changes: readonly HistoryAgentChange[],
  fromMs: number,
  toMs: number,
): string[] {
  const observed = changes.filter(({ atMs }) =>
    spans.some(({ startMs, endMs }) => atMs >= startMs && atMs <= endMs),
  );
  const out: string[] = [];
  let spanIndex = 0;
  let changeIndex = 0;
  for (let t = fromMs + SECOND / 2; t < toMs; t += SECOND) {
    while ((spans[spanIndex]?.endMs ?? Infinity) < t) spanIndex += 1;
    const span = spans[spanIndex];
    while ((observed[changeIndex]?.atMs ?? Infinity) <= t) changeIndex += 1;
    if (span === undefined || span.startMs > t) {
      out.push('unobserved:not-recording');
      continue;
    }
    const last = observed[changeIndex - 1];
    if (last !== undefined && isGoneEntry(last)) {
      out.push('unobserved:gone');
      continue;
    }
    out.push(
      last !== undefined && last.atMs >= span.startMs ? bruteLabel(last.to) : 'unobserved:not-seen',
    );
  }
  return out;
}

function labelsPerSecond(stretches: readonly AgentStretch[], fromMs: number, toMs: number) {
  const out: string[] = [];
  let index = 0;
  for (let t = fromMs + SECOND / 2; t < toMs; t += SECOND) {
    while ((stretches[index]?.toMs ?? Infinity) <= t) index += 1;
    const stretch = stretches[index];
    out.push(stretch === undefined ? 'missing' : labelOf(stretch));
  }
  return out;
}

describe('activity stretches', () => {
  test('cover the window exactly and match a second-by-second reading of random days', () => {
    const windows = [
      [localMs(2026, 6, 16, 0), 24 * HOUR],
      [localMs(2026, 10, 31, 12), 24 * HOUR],
      [localMs(2026, 3, 7, 18), 24 * HOUR],
      [localMs(2026, 6, 16, 8, 20), HOUR],
    ] as const;
    for (let seed = 1; seed <= 5; seed += 1) {
      const next = random(seed);
      for (const [fromMs, lengthMs] of windows) {
        const toMs = fromMs + lengthMs;
        const spans = randomSpans(next, fromMs, toMs);
        const changes = [
          ...randomChanges(next, 't1', fromMs, toMs),
          ...randomChanges(next, 't2', fromMs, toMs),
        ];
        const timelines = buildRecordTimelines([day(spans, changes)]);
        for (const terminal of ['t1', 't2', 'never-seen']) {
          const timeline = timelines.agents.find((a) => a.agent.terminal === terminal);
          const { stretches } = buildStretches(timeline?.segments ?? [], spans, fromMs, toMs);
          expect(stretches[0]?.fromMs).toBe(fromMs);
          expect(stretches.at(-1)?.toMs).toBe(toMs);
          for (let i = 0; i < stretches.length; i += 1) {
            const stretch = stretches[i];
            expect((stretch?.toMs ?? 0) > (stretch?.fromMs ?? 0)).toBe(true);
            if (i > 0) expect(stretch?.fromMs).toBe(stretches[i - 1]?.toMs);
          }
          const own = changes.filter((c) => c.agent.terminal === terminal);
          expect(labelsPerSecond(stretches, fromMs, toMs)).toEqual(
            bruteLabelsPerSecond(spans, own, fromMs, toMs),
          );
        }
      }
    }
  });

  test('a gap is named for why it was not observed', () => {
    const fromMs = localMs(2026, 6, 16, 8);
    const span = { startMs: fromMs + 10 * MINUTE, endMs: fromMs + 50 * MINUTE };
    const segments = [
      { startMs: fromMs + 20 * MINUTE, endMs: span.endMs, state: 'working' as const },
    ];
    const { stretches, observedMs, workingMs } = buildStretches(
      segments,
      [span],
      fromMs,
      fromMs + HOUR,
    );
    expect(stretches.map(labelOf)).toEqual([
      'unobserved:not-recording',
      'unobserved:not-seen',
      'working:working',
      'unobserved:not-recording',
    ]);
    expect(observedMs).toBe(30 * MINUTE);
    expect(workingMs).toBe(30 * MINUTE);
  });
});
