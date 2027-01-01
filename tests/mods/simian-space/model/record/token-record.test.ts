import { describe, expect, test } from 'bun:test';
import { hourOf } from '../../../../../src/mods/simian-space/model/record/hours.ts';
import {
  sumInWindow,
  type TokenSeries,
  tokenRecord,
  tokensAt,
  tokensInWindow,
} from '../../../../../src/mods/simian-space/model/record/token-record.ts';
import {
  describeOtherTokens,
  describeRunning,
  describeTokenHour,
  ofHelpers,
} from '../../../../../src/mods/simian-space/model/record/words.ts';
import {
  type AgentTrail,
  type TrailBucket,
  trailContext,
} from '../../../../../src/mods/simian-space/model/session/trail.ts';
import { HOUR_MS } from '../../../../../src/mods/simian-space/model/system/day.ts';

const PART = { written: 0, readNew: 0, readCached: 0, toolCalls: 0 };
const DAY = Date.UTC(2026, 0, 15);
const at = (hours: number): number => DAY + hours * HOUR_MS;

function bucket(from: number, to: number, written: number | null = 10): TrailBucket {
  return {
    fromMs: at(from),
    toMs: at(to),
    written,
    readNew: 20,
    readCached: null,
    toolCalls: 1,
  };
}

function trail(change: Partial<AgentTrail> = {}): AgentTrail {
  return {
    knownFromMs: at(1.25),
    knownUntilMs: at(5.5),
    sessionStartMs: at(1.25),
    contextLimit: null,
    context: trailContext([]),
    resets: [],
    buckets: [bucket(1, 2), bucket(3, 3.25), bucket(3.75, 4), bucket(5, 5.25, 7)],
    pullRequests: null,
    ...change,
  };
}

function writtenIn(change: Partial<AgentTrail> = {}, from = 1.25, to = 5.5): TokenSeries {
  const series = tokenRecord(trail(change), at(from), at(to)).written;
  if (series === null) throw new Error('the trail has written tokens');
  return series;
}

describe('model/record/token-record', () => {
  test('sums the pieces of an hour, and an hour of the record without any is zero', () => {
    const series = writtenIn();
    expect(series.points.map(({ y }) => y)).toEqual([10, 0, 20, 0]);
    expect(series.points.map(({ x }) => x)).toEqual([1, 2, 3, 4].map((hour) => at(hour + 0.5)));
    expect(series.total).toEqual({ value: 37, atLeast: false, helpers: 0 });
    expect(series.atLeast.size).toBe(0);
  });

  test('the hour that is not over is told apart, and is none when the record ended before it', () => {
    expect(writtenIn().running).toEqual({ value: 7, atLeast: false, helpers: 0 });
    expect(writtenIn({}, 1.25, 6.5).running).toBeNull();
    // The record begins within this hour: in a session as old as it, or in an older one.
    const began = (sessionStartMs: number) =>
      writtenIn({ knownFromMs: at(5.1), sessionStartMs }, 5.1).running?.atLeast;
    expect([began(at(5.1)), began(at(2))]).toEqual([false, true]);
  });

  test('outside its record another agent has no value, and never a zero', () => {
    const series = writtenIn({}, 0, 8);
    expect(series.points.map(({ y }) => y)).toEqual([null, 10, 0, 20, 0, 7, null, null]);
    expect(tokensAt(series, at(0.5))).toBeNull();
    expect(tokensAt(series, at(40))).toBeNull();
    expect(tokensAt(series, at(-40))).toBeNull();
    // Its record ended in the middle of this hour.
    expect(tokensAt(series, at(5.9))).toEqual({ value: 7, atLeast: true, helpers: 0 });
  });

  test('a number is "at least" where a part of the record is missing', () => {
    const earlier = writtenIn({ sessionStartMs: at(0) });
    expect([...earlier.atLeast]).toEqual([hourOf(at(1)).x]);
    expect(earlier.total.atLeast).toBe(true);
    expect(writtenIn({ sessionStartMs: null }).total.atLeast).toBe(true);
    const helpers = writtenIn({ helpersFromMs: at(3.5) });
    expect([...helpers.atLeast]).toEqual([1, 2, 3].map((hour) => at(hour + 0.5)));
    expect(helpers.total.atLeast).toBe(true);
  });

  test('a kind nobody reports is none, not a line at zero', () => {
    const record = tokenRecord(trail(), at(1.25), at(5.5));
    expect(record.cache).toBeNull();
    expect(record.new?.total.value).toBe(80);
    expect(tokenRecord(trail({ buckets: [] }), at(1.25), at(5.5)).written).toBeNull();
  });

  test('the words of an hour name it and the value', () => {
    const stretch = {
      fromMs: at(1.25),
      toMs: at(5.5),
      activeUntilMs: at(5.25),
      until: null,
      beganEarlier: false,
    };
    const series = writtenIn();
    const said = (hour: number): string =>
      describeTokenHour(stretch, 'written', series, at(hour)).replace(/^.*?: /, '');
    expect([3.9, 2.1, 5.3].map(said)).toEqual(['20 written', '0 written', '7 written so far']);
    expect(describeTokenHour(stretch, 'new', series, at(3))).toContain('20 new read');
    expect(describeRunning(stretch, series)).toBe('This hour so far: 7');
    expect(describeRunning(stretch, writtenIn({}, 1.25, 6.5))).toBe('This hour is not over');

    // A record that ended hours ago says nothing of this hour.
    const old = { ...stretch, until: 'then' };
    const last = describeTokenHour(old, 'written', series, at(5.3));
    expect(last).not.toContain('so far');
    expect(last).toMatch(/7 written until \d\d:30$/);
    expect(describeRunning(old, series)).toMatch(/^7 since \d\d:00$/);
    expect(describeRunning(old, writtenIn({}, 1.25, 6.5))).toBe('');
  });

  test("the helpers' part is told beside the number it is in", () => {
    const helped = { ...bucket(3, 3.25, 900), helpers: { ...PART, written: 300 } };
    const series = writtenIn({ buckets: [bucket(1, 2), helped, bucket(5, 5.25, 7)] });
    expect(series.total).toEqual({ value: 917, atLeast: false, helpers: 300 });
    expect(ofHelpers(series.total)).toBe(', 300 of them by helpers');
    expect(tokensAt(series, at(3.5))).toEqual({ value: 900, atLeast: false, helpers: 300 });
    expect(tokensAt(series, at(1.5))?.helpers).toBe(0);
    expect(ofHelpers({ value: 5, atLeast: true, helpers: 0 })).toBe('');
  });

  test('the hours of a window hold what the whole record holds there, and its sum', () => {
    const past = trail({
      knownFromMs: at(0),
      knownUntilMs: at(40),
      sessionStartMs: at(0),
      buckets: Array.from({ length: 160 }, (_unused, n) => bucket(n / 4, (n + 1) / 4, n)),
    });
    const whole = tokenRecord(past, at(0), at(40)).written;
    const window = { fromMs: at(10), toMs: at(22), kind: 'earlier' } as const;
    const part = tokensInWindow(past, 'written', window, at(40));
    if (whole === null || part === null) throw new Error('the trail has written tokens');
    expect(part.points.length).toBeLessThan(16);
    for (const { x, y } of part.points) expect(tokensAt(whole, x)?.value ?? null).toBe(y);
    expect(sumInWindow(part, window)).toBe(
      Array.from({ length: 48 }, (_unused, n) => 40 + n).reduce((sum, n) => sum + n, 0),
    );
    const late = tokensInWindow(trail({ knownFromMs: at(30) }), 'written', window, at(40));
    expect(late === null ? 0 : sumInWindow(late, window)).toBeNull();
    expect(tokensInWindow(past, 'cache', window, at(40))).toBeNull();
  });

  test('the same hour of the others says how many of them have a value', () => {
    const said = (values: readonly TokenSeries[], hour: number, count = values.length) =>
      describeOtherTokens({ values, count, reading: 0 }, at(hour));
    const late = writtenIn({ knownFromMs: at(4), sessionStartMs: at(4) });
    expect(said([writtenIn(), writtenIn()], 3.1)).toBe('Median of 2 others: 20');
    expect(said([writtenIn(), late], 3.1)).toBe('1 of 2 others: 20');
    expect(said([late], 3.1)).toBeNull();
    expect(said([], 3.1)).toBeNull();
    // A bound below the median moves it, one above it does not.
    const bound = (written: number) =>
      writtenIn({ helpersFromMs: at(4), buckets: [bucket(3, 4, written)] });
    expect(said([writtenIn(), writtenIn(), bound(5)], 3.1)).toBe('Median of 3 others: ≥20');
    expect(said([writtenIn(), writtenIn(), bound(50)], 3.1)).toBe('Median of 3 others: 20');
    // Of two in the middle the upper one counts too.
    expect(said([writtenIn(), bound(40)], 3.1)).toBe('Median of 2 others: ≥30');
    expect(said([writtenIn(), writtenIn(), writtenIn(), bound(40)], 3.1)).toBe(
      'Median of 4 others: 20',
    );
  });
});
