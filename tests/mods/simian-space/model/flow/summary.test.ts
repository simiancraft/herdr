import { expect, test } from 'bun:test';
import { demoFlow } from '../../../../../src/mods/simian-space/model/flow/demo.ts';
import {
  flowSummary,
  formatFlowTurns,
  formatFlowWaiting,
  STEP_MS,
} from '../../../../../src/mods/simian-space/model/flow/summary.ts';

const end = Date.parse('2026-03-08T08:15:00Z');
const step = (ago: number, finishedTurns = 1, waitingSeconds = 60, coveredSeconds = 300) => ({
  startMs: end - ago * STEP_MS,
  finishedTurns,
  waitingSeconds,
  coveredSeconds,
});

test('only completed intervals enter the elapsed window, oldest first', () => {
  const flow = flowSummary('30m', end + STEP_MS - 1, [
    step(1, 4),
    step(6, 1),
    step(0, 9),
    step(7, 13),
    step(2, 0, 0),
  ]);
  expect(flow.buckets.map((b) => b.finishedTurns)).toEqual([1, null, null, null, 0, 4]);
  expect(flow.buckets.map((b) => b.waitingSeconds)).toEqual([60, null, null, null, 0, 60]);
  expect(flow.endMs).toBe(end);
  expect(flow.startMs).toBe(end - 6 * STEP_MS);
  expect(flow.finishedTurns).toBe(5);
  expect(flow.waitingSeconds).toBe(120);
  expect(flow.coveredSeconds).toBe(900);
  expect(flow.complete).toBe(false);
});

test('partial observations do not extrapolate or override a complete observation', () => {
  const flow = flowSummary('24h', end, [
    step(12, 1, 3, 21),
    step(12, 2, 7),
    step(12, 1, 2, 10),
    step(1, 3, 17, 21),
    step(13, 0, 0),
  ]);
  expect(flow.buckets.at(-1)).toEqual({
    startMs: end - 3600000,
    endMs: end,
    finishedTurns: 5,
    waitingSeconds: 24,
    coveredSeconds: 321,
    complete: false,
  });
  expect(flow.buckets.at(-2)?.finishedTurns).toBe(0);
  expect(flow.buckets.at(-3)?.finishedTurns).toBeNull();
  expect(flow.coveredSeconds).toBe(621);
});

test('unknown and malformed steps leave real gaps', () => {
  const flow = flowSummary('30m', end, [
    step(1, 0, 0, 0),
    step(2, 1.5),
    step(3, 1, 61, 60),
    step(4, 1, 0, 301),
    step(5, -1),
    step(6, 1, NaN),
    step(1.5),
  ]);
  expect(flow.finishedTurns).toBeNull();
  expect(flow.waitingSeconds).toBeNull();
  expect(flow.coveredSeconds).toBe(0);
});

test('elapsed windows preserve all covered steps over a clock change', () => {
  for (const [range, steps, buckets] of [
    ['30m', 6, 6],
    ['24h', 288, 24],
    ['14d', 4032, 14],
  ] as const) {
    const flow = flowSummary(
      range,
      end,
      Array.from({ length: steps }, (_, i) => step(i + 1)),
    );
    expect(flow.complete).toBe(true);
    expect(flow.buckets).toHaveLength(buckets);
    expect(flow.buckets.every((b) => b.complete && b.finishedTurns === steps / buckets)).toBe(true);
    expect(flow.endMs - flow.startMs).toBe(steps * STEP_MS);
    expect(flow.waitingSeconds).toBe(steps * 60);
  }
});

test('flow readouts use explicit units and preserve an observed zero', () => {
  expect(formatFlowTurns(1)).toBe('1 turn');
  expect(formatFlowTurns(0)).toBe('0 turns');
  expect(formatFlowTurns(6)).toBe('6 turns');
  expect(formatFlowWaiting(0)).toBe('0 min waiting');
  expect(formatFlowWaiting(42)).toBe('42 s waiting');
  expect(formatFlowWaiting(60)).toBe('1 min waiting');
  expect(formatFlowWaiting(3660)).toBe('1 h 1 min waiting');
  expect(formatFlowWaiting(null)).toBe('History unavailable');
  expect(formatFlowTurns(null)).toBe('History unavailable');
});

test('demo records include complete, incomplete, and unavailable history', () => {
  const recent = demoFlow('moon-schema', '30m', end);
  expect(recent.complete).toBe(true);
  expect(recent.finishedTurns).toBe(6);
  expect(recent.waitingSeconds).toBe(360);
  const day = demoFlow('moon-schema', '24h', end);
  const weeks = demoFlow('moon-schema', '14d', end);
  expect(day.buckets.filter((b) => b.finishedTurns === null)).toHaveLength(1);
  expect(weeks.buckets.filter((b) => b.finishedTurns === null)).toHaveLength(1);
  expect(weeks.buckets.at(-1)?.finishedTurns).toBe(day.finishedTurns);
  expect(weeks.buckets.at(-1)?.waitingSeconds).toBe(day.waitingSeconds);
  expect(demoFlow('planet-tel', '24h', end).finishedTurns).toBeNull();
  expect(demoFlow('unknown', '30m', end).finishedTurns).toBeNull();
  expect(demoFlow('planet-arch', '14d', Number.POSITIVE_INFINITY).finishedTurns).toBeNull();
});
