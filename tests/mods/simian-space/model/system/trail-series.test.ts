import { describe, expect, test } from 'bun:test';
import {
  type AgentTrail,
  trailContext,
} from '../../../../../src/mods/simian-space/model/session/trail.ts';
import { HOUR_MS } from '../../../../../src/mods/simian-space/model/system/day.ts';
import {
  contextLimitOf,
  contextPoints,
  tokenHours,
  whyNoContext,
  whyNoTokens,
} from '../../../../../src/mods/simian-space/model/system/trail-series.ts';

const trail: AgentTrail = {
  knownFromMs: HOUR_MS,
  knownUntilMs: 2.5 * HOUR_MS,
  sessionStartMs: 0,
  contextLimit: 100,
  context: trailContext([
    { atMs: HOUR_MS + 1, used: 80 },
    { atMs: HOUR_MS + 2, used: 20 },
  ]),
  resets: [HOUR_MS + 2],
  buckets: [
    {
      fromMs: HOUR_MS,
      toMs: HOUR_MS + 600_000,
      written: 5,
      readNew: 7,
      readCached: null,
      toolCalls: null,
    },
  ],
  pullRequests: null,
};
const hours = [0, 1, 2].map((at) => ({
  x: (at + 1) * HOUR_MS,
  fromMs: at * HOUR_MS,
  toMs: (at + 1) * HOUR_MS,
  observedMs: HOUR_MS,
}));

describe('model/system/trail-series', () => {
  test('a reset is a drop, and the last value holds as far as the trail knows', () => {
    const points = contextPoints(trail, contextLimitOf(trail, null), 0, 3 * HOUR_MS);
    expect(points.map((p) => p.y)).toEqual([80, 20, 20]);
    expect(points.at(-1)?.x).toBe(2.5 * HOUR_MS);
  });

  test('keeps the lowest value after a reset and values a few minutes apart', () => {
    const at = (minutes: number, used: number) => ({ atMs: HOUR_MS + minutes * 60_000, used });
    const busy = {
      ...trail,
      knownUntilMs: 2 * HOUR_MS,
      context: trailContext([at(1, 60), at(5, 90), at(9.1, 10), at(9.2, 40), at(12.5, 50)]),
      resets: [HOUR_MS + 9 * 60_000],
    };
    const drawn = contextPoints(busy, 100, 0, 2 * HOUR_MS).map((point) => point.y);
    expect(drawn).toEqual([60, 90, 10, 40, 50, 50]);
  });

  test('without a limit the tokens used stand, not a percentage', () => {
    const open = { ...trail, contextLimit: null };
    expect(contextLimitOf(open, null)).toBeNull();
    expect(contextLimitOf(open, 0)).toBeNull();
    expect(contextLimitOf(open, 200)).toBe(200);
    const used = { ...open, context: trailContext([{ atMs: HOUR_MS + 1, used: 118_000 }]) };
    expect(contextPoints(used, null, 0, 2 * HOUR_MS)[0]?.y).toBe(118_000);
  });

  test('a value of the current minute is still coming, not unreported', () => {
    const young = { ...trail, context: trailContext([{ atMs: 3 * HOUR_MS + 5, used: 1 }]) };
    expect(contextPoints(young, null, 0, 3 * HOUR_MS)).toEqual([]);
    expect(whyNoContext(young, 3 * HOUR_MS)).toBe('coming');
    expect(whyNoContext({ ...trail, context: trailContext([]) }, 0)).toBe('coming');
    expect(whyNoContext(trail, 30 * HOUR_MS)).toBe('older');
    expect(whyNoTokens({ ...trail, buckets: [] }, 0)).toBe('coming');
    expect(whyNoTokens(trail, 3 * HOUR_MS)).toBe('older');
    const silent = trail.buckets.map((bucket) => ({ ...bucket, written: null }));
    expect(whyNoTokens({ ...trail, buckets: silent }, 0)).toBe('not-reported');
  });

  test('tokens outside the trail have no value and a part of an hour is a lower bound', () => {
    const { points, read, partial } = tokenHours(trail, hours);
    expect(points.map((p) => p.y)).toEqual([null, 5, 0]);
    expect(read.get(2 * HOUR_MS)).toBe(7);
    expect([...partial]).toEqual([3 * HOUR_MS]);
  });

  test('states the part of the helpers, and a lower bound where some were left out', () => {
    const own = trail.buckets[0];
    if (own === undefined) throw new Error('Expected a bucket');
    const part = { written: 2, readNew: 3, readCached: 0, toolCalls: 0 };
    const day = { ...trail, knownUntilMs: 3 * HOUR_MS, buckets: [{ ...own, helpers: part }] };
    const whole = tokenHours(day, hours);
    expect([...whole.helpers]).toEqual([[2 * HOUR_MS, 2]]);
    expect(whole.partial.size).toBe(0);
    expect(tokenHours(trail, hours).helpers.size).toBe(0);
    const leftOut = tokenHours({ ...day, helpersFromMs: 2 * HOUR_MS }, hours);
    expect([...leftOut.partial]).toEqual([2 * HOUR_MS]);
  });
});
