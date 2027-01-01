import { describe, expect, test } from 'bun:test';
import {
  type ContextRecord,
  contextGaps,
  contextNear,
  contextRecord,
  pointsInHours,
  resetRate,
} from '../../../../../src/mods/simian-space/model/record/context-record.ts';
import { recordStretch } from '../../../../../src/mods/simian-space/model/record/record-window.ts';
import { recordTicks } from '../../../../../src/mods/simian-space/model/record/ticks.ts';
import {
  describeNoValue,
  describeResets,
  formatContext,
} from '../../../../../src/mods/simian-space/model/record/words.ts';
import {
  type AgentTrail,
  TRAIL_MAX_RESETS,
  trailContext,
} from '../../../../../src/mods/simian-space/model/session/trail.ts';

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const START = new Date(2026, 0, 12, 8, 20).getTime();

function trail(change: Partial<AgentTrail> = {}): AgentTrail {
  return {
    knownFromMs: START,
    knownUntilMs: START + 60 * HOUR,
    sessionStartMs: START,
    contextLimit: 200_000,
    context: trailContext([
      { atMs: START + MINUTE, used: 20_000 },
      { atMs: START + HOUR, used: 180_000 },
      { atMs: START + HOUR + 5 * MINUTE, used: 10_000 },
    ]),
    resets: [START + HOUR + 2 * MINUTE],
    buckets: [],
    pullRequests: null,
    ...change,
  };
}

function recordOf(change: Partial<AgentTrail> = {}): ContextRecord | null {
  const past = trail(change);
  return contextRecord(past, null, recordStretch(past, null));
}

describe('model/record', () => {
  test('covers what is known of the session, and says when it began earlier', () => {
    const record = recordOf();
    expect(record).toMatchObject({ fromMs: START, toMs: START + 60 * HOUR, limit: 200_000 });
    expect(record?.beganEarlier).toBe(false);
    expect(recordOf({ sessionStartMs: START - HOUR })?.beganEarlier).toBe(true);
    expect(recordOf({ sessionStartMs: null })?.beganEarlier).toBe(true);
    expect(recordOf({ context: trailContext([]), resets: [] })).toBeNull();
  });

  test('gives a rate only from two resets on, and never one of zero', () => {
    const rate = (resets: readonly number[]): string => describeResets(resetRate({ resets }));
    expect(rate([])).toBe('No reset yet');
    expect(rate([START + HOUR])).toBe('1 reset, no rate yet');
    expect(rate([HOUR, HOUR + 65 * MINUTE].map((at) => START + at))).toBe(
      'Reset about every 65 min, 2 resets',
    );
    const every = Array.from({ length: 53 }, (_unused, at) => START + at * 65 * MINUTE);
    expect(rate(every)).toBe('Reset about every 65 min, 53 resets');
    expect(rate([START, START + 5 * HOUR])).toBe('Reset about every 5 h, 2 resets');
  });

  test('promises no reset and no rate of a record that is over', () => {
    const rate = (resets: readonly number[]): string =>
      describeResets(resetRate({ resets }), '', true);
    expect(rate([])).toBe('No reset');
    expect(rate([START + HOUR])).toBe('1 reset, no rate');
  });

  test('before the oldest reset of a full list it says that older context is not kept', () => {
    const first = START + 30 * HOUR;
    const said = (count: number, fromHour: number): string => {
      const record = recordOf({
        context: trailContext([{ atMs: first, used: 9_000 }]),
        resets: Array.from({ length: count }, (_unused, at) => first + at * MINUTE),
      });
      if (record === null) throw new Error('the trail has a value');
      const fromMs = START + fromHour * HOUR;
      return describeNoValue(record, { fromMs, toMs: fromMs + 12 * HOUR, kind: 'earlier' });
    };
    expect(said(TRAIL_MAX_RESETS, 2)).toBe('Older context is not kept.');
    expect(said(TRAIL_MAX_RESETS - 1, 2)).toBe('No value in these hours.');
    expect(said(TRAIL_MAX_RESETS, 40)).toBe('No value in these hours.');
  });

  test('hands a chart only the points of its hours with one on either side, and the same ones again', () => {
    const at = (hour: number) => ({ x: START + hour * HOUR, y: hour });
    const points = [0, 1, 2, 3, 4, 5].map(at);
    const hours = (from: number, to: number) =>
      pointsInHours(
        { points },
        { fromMs: START + from * HOUR, toMs: START + to * HOUR, kind: 'earlier' },
      );
    expect(hours(1.5, 3.5)).toEqual([1, 2, 3, 4].map(at));
    expect(hours(1.5, 3.5)).toBe(hours(1.5, 3.5));
    expect(hours(0, 5)).toEqual(points);
    expect(hours(2.2, 2.8)).toEqual([2, 3].map(at));
    expect(hours(7, 9)).toEqual([at(5)]);
  });

  test('has fewer points for a strip of a long record, with every peak and every reset', () => {
    const MINUTES = 100 * 60;
    const values = Array.from({ length: MINUTES }, (_unused, minute) => ({
      atMs: START + minute * MINUTE,
      used: (minute % 300) * 600,
    }));
    const record = recordOf({
      knownUntilMs: START + 100 * HOUR,
      context: trailContext(values),
      resets: Array.from({ length: 19 }, (_unused, at) => START + (at + 1) * 300 * MINUTE),
    });
    if (record === null) throw new Error('the trail has values');
    expect(record.coarse.length).toBeLessThan(record.points.length / 2.5);
    expect(record.coarse.filter(({ y }) => y === 0)).toHaveLength(19);
    const peaks = record.coarse.filter(
      ({ y }, at) => (y ?? 0) > (record.coarse[at + 1]?.y ?? 100) && (y ?? 0) > 0,
    );
    expect(peaks).toHaveLength(19);
  });

  test('marks the hours before the oldest of a full list of resets as a gap, and no others', () => {
    const first = START + 30 * HOUR;
    const gaps = (count: number, fromHour: number) => {
      const record = recordOf({
        context: trailContext([{ atMs: first, used: 9_000 }]),
        resets: Array.from({ length: count }, (_unused, at) => first + at * MINUTE),
      });
      if (record === null) throw new Error('the trail has a value');
      const fromMs = START + fromHour * HOUR;
      return contextGaps(record, { fromMs, toMs: fromMs + 12 * HOUR });
    };
    const from = START + 24 * HOUR;
    expect(gaps(TRAIL_MAX_RESETS, 24)).toEqual([{ from, to: first, label: 'Not kept' }]);
    expect(gaps(TRAIL_MAX_RESETS, 2)).toEqual([
      { from: START + 2 * HOUR, to: START + 14 * HOUR, label: 'Not kept' },
    ]);
    expect(gaps(TRAIL_MAX_RESETS, 30)).toEqual([]);
    expect(gaps(TRAIL_MAX_RESETS - 1, 24)).toEqual([]);
  });

  test('marks a pause of some hours as a gap, cut to the hours shown', () => {
    const at = (hour: number) => START + hour * HOUR;
    const record = recordOf({
      context: trailContext([
        { atMs: at(1), used: 20_000 },
        { atMs: at(1.25), used: 90_000 },
        { atMs: at(6), used: 10_000 },
        { atMs: at(6.25), used: 30_000 },
      ]),
      resets: [at(6)],
    });
    if (record === null) throw new Error('the trail has values');
    const gaps = (from: number, to: number) =>
      contextGaps(record, { fromMs: at(from), toMs: at(to) }).map((gap) => [
        (gap.from - START) / HOUR,
        (gap.to - START) / HOUR,
        gap.label,
      ]);
    expect(gaps(0, 12)).toEqual([[1.25, 6, 'No reading']]);
    expect(gaps(3, 15)).toEqual([[3, 6, 'No reading']]);
    expect(gaps(2, 4)).toEqual([[2, 4, 'No reading']]);
    expect(gaps(6, 18)).toEqual([]);
  });

  test('reads the kept value closest to a time, the earlier of two, and only in the hours shown', () => {
    const record = recordOf();
    if (record === null) throw new Error('the trail has values');
    const window = { fromMs: START, toMs: START + 12 * HOUR, kind: 'earlier' } as const;
    const near = (minute: number, from = 0) =>
      contextNear(record, { ...window, fromMs: START + from * MINUTE }, START + minute * MINUTE);
    const at = (minute: number, value: number) => ({ atMs: START + minute * MINUTE, value });
    expect(near(0)).toEqual(at(1, 10));
    expect(near(30)).toEqual(at(1, 10));
    expect(near(31)).toEqual(at(60, 90));
    expect(near(62.5)).toEqual(at(60, 90));
    expect(near(300)).toEqual(at(65, 5));
    expect(near(0, 61)).toEqual(at(65, 5));
    expect(near(90, 66)).toBeNull();
    expect(formatContext(record, 45.4)).toBe('45%');
    expect(formatContext({ limit: null }, 45_000)).toBe('45k');
  });

  test('the live value stands at now, and the line ends when the record was read', () => {
    const past = trail();
    const readMs = past.knownUntilMs;
    const nowMs = readMs + 4 * MINUTE;
    const at = (toMs: number, live: number | null): ContextRecord => {
      const record = contextRecord(past, null, recordStretch(past, null, toMs), live);
      if (record === null) throw new Error('the trail has values');
      return record;
    };
    const later = at(nowMs, 114_000);
    expect(later.points.slice(-3)).toEqual([
      { x: readMs, y: 5 },
      { x: readMs + 2 * MINUTE, y: null },
      { x: nowMs, y: 57 },
    ]);
    const window = { fromMs: nowMs - 12 * HOUR, toMs: nowMs, kind: 'latest' } as const;
    expect(contextNear(later, window, nowMs)).toEqual({ atMs: nowMs, value: 57 });
    // Read in this minute, there are not two values for it.
    expect(at(readMs, 114_000).points.at(-1)).toEqual({ x: readMs, y: 57 });
    expect(at(readMs, 114_000).points.filter(({ x }) => x === readMs)).toHaveLength(1);
    // Nobody tells the live value: then there is none.
    expect(at(nowMs, null).points.at(-1)).toEqual({ x: readMs, y: 5 });
    const tokens = contextRecord(
      trail({ contextLimit: null }),
      null,
      recordStretch(past, null, nowMs),
      190_000,
    );
    expect(tokens?.top).toBe(190_000);
  });

  test('labels whole hours or days, ends at now, and keeps the labels apart', () => {
    for (const hours of [0.4, 3, 26, 60, 24 * 14]) {
      for (const width of [320, 660, 1580]) {
        const to = START + hours * HOUR;
        const ticks = recordTicks(START, to, width, 'Now');
        expect(ticks.at(-1)).toEqual({ value: to, label: 'Now' });
        const gaps = ticks
          .slice(1)
          .map(({ value }, at) => ((value - (ticks[at]?.value ?? 0)) / (to - START)) * width);
        expect({ hours, width, near: gaps.filter((gap) => gap < 39) }).toEqual({
          hours,
          width,
          near: [],
        });
      }
    }
    const days = recordTicks(START, START + 60 * HOUR, 1580, null).map(({ label }) => label);
    expect(days).toContain('1/13');
  });
});
