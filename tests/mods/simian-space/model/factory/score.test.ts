import { describe, expect, test } from 'bun:test';

import type {
  FactoryRecord,
  Racer,
  ScoreEvent,
} from '../../../../../src/mods/simian-space/model/factory/score.ts';

import {
  birthOf,
  cumulative,
  racerOf,
  scoreEvents,
  totalAt,
} from '../../../../../src/mods/simian-space/model/factory/score.ts';

const BASE = 1_700_000_000_000;

const mergedRecord: FactoryRecord = {
  factoryId: 'simian/space',
  readAtMs: BASE + 1_000,
  pullRequests: [
    { number: 1, openedMs: BASE, mergedMs: BASE + 10 },
    { number: 2, openedMs: BASE + 20, mergedMs: null },
    { number: 3, openedMs: BASE + 30, mergedMs: BASE + 5_000 },
  ],
  issues: [],
};

const issueRecord: FactoryRecord = {
  factoryId: 'simian/space',
  readAtMs: BASE + 1_000,
  pullRequests: [],
  issues: [
    { openedMs: BASE + 5, closedMs: BASE + 50, points: null },
    { openedMs: BASE + 15, closedMs: null, points: null },
    { openedMs: BASE + 25, closedMs: BASE + 7_000, points: null },
  ],
};

const pointsRecord: FactoryRecord = {
  factoryId: 'simian/space',
  readAtMs: BASE + 1_000,
  pullRequests: [],
  issues: [
    { openedMs: BASE + 5, closedMs: BASE + 50, points: 3 },
    { openedMs: BASE + 10, closedMs: BASE + 30, points: 5 },
    { openedMs: BASE + 40, closedMs: BASE + 60, points: null },
  ],
};

const emptyRecord: FactoryRecord = {
  factoryId: 'empty/factory',
  readAtMs: BASE,
  pullRequests: [],
  issues: [],
};

function mulberry32(seed: number): () => number {
  let state = seed >>> 0;
  return (): number => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1) >>> 0;
    t = (t + Math.imul(t ^ (t >>> 7), t | 61)) >>> 0;
    return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
  };
}

function pseudoRandomEvents(count: number): readonly ScoreEvent[] {
  const next = mulberry32(20_240_101);
  const events: ScoreEvent[] = [];
  for (let i = 0; i < count; i += 1) {
    events.push({
      atMs: BASE + i * 1_000 + Math.floor(next() * 500),
      value: Math.floor(next() * 7),
    });
  }
  return events;
}

function plainSumAt(events: readonly ScoreEvent[], atMs: number): number {
  let total = 0;
  for (const event of events) {
    if (event.atMs <= atMs) total += event.value;
  }
  return total;
}

describe('scoreEvents', () => {
  test('merged counts one point per merged pull request', () => {
    expect(scoreEvents(mergedRecord, 'merged')).toEqual({
      events: [{ atMs: BASE + 10, value: 1 }],
      unsized: 0,
    });
  });

  test('opened counts one point per opened pull request', () => {
    expect(scoreEvents(mergedRecord, 'opened').events).toEqual([
      { atMs: BASE, value: 1 },
      { atMs: BASE + 20, value: 1 },
      { atMs: BASE + 30, value: 1 },
    ]);
  });

  test('closed counts one point per closed issue', () => {
    expect(scoreEvents(issueRecord, 'closed').events).toEqual([{ atMs: BASE + 50, value: 1 }]);
  });

  test('points uses the issue size at the closing moment', () => {
    expect(scoreEvents(pointsRecord, 'points').events).toEqual([
      { atMs: BASE + 30, value: 5 },
      { atMs: BASE + 50, value: 3 },
    ]);
  });

  test('unsized counts closed issues without points, and only for points', () => {
    expect(scoreEvents(pointsRecord, 'points').unsized).toBe(1);
    expect(scoreEvents(pointsRecord, 'closed').unsized).toBe(0);
    expect(scoreEvents(mergedRecord, 'merged').unsized).toBe(0);
    expect(scoreEvents(mergedRecord, 'opened').unsized).toBe(0);
  });

  test('events after readAtMs are left out', () => {
    expect(scoreEvents(mergedRecord, 'merged').events).toHaveLength(1);
    expect(scoreEvents(issueRecord, 'closed').events).toHaveLength(1);
    expect(scoreEvents(pointsRecord, 'points').events).toHaveLength(2);
  });

  test('an empty record scores nothing', () => {
    expect(scoreEvents(emptyRecord, 'merged')).toEqual({ events: [], unsized: 0 });
    expect(scoreEvents(emptyRecord, 'points')).toEqual({ events: [], unsized: 0 });
  });

  test('scoreEvents never mutates the record', () => {
    const before = JSON.stringify(pointsRecord);
    scoreEvents(pointsRecord, 'points');
    expect(JSON.stringify(pointsRecord)).toBe(before);
  });
});

describe('birthOf and racerOf', () => {
  test('birthOf takes the earliest opening of pull requests and issues', () => {
    expect(birthOf(mergedRecord)).toBe(BASE);
    expect(birthOf(issueRecord)).toBe(BASE + 5);
    expect(birthOf(emptyRecord)).toBeNull();
  });

  test('racerOf carries identity, life span, and events', () => {
    expect(racerOf(mergedRecord, 'merged')).toEqual({
      factoryId: 'simian/space',
      birthMs: BASE,
      readAtMs: BASE + 1_000,
      events: [{ atMs: BASE + 10, value: 1 }],
    });
  });

  test('racerOf is null for a factory that never opened', () => {
    expect(racerOf(emptyRecord, 'merged')).toBeNull();
  });
});

describe('cumulative and totalAt', () => {
  test('totalAt is null before birth and after the last read', () => {
    const racer = racerOf(mergedRecord, 'merged');
    expect(racer).not.toBeNull();
    expect(totalAt(racer as Racer, BASE - 1)).toBeNull();
    expect(totalAt(racer as Racer, BASE + 1_001)).toBeNull();
    expect(totalAt(racer as Racer, BASE + 10)).toBe(1);
    expect(totalAt(racer as Racer, BASE + 1_000)).toBe(1);
  });

  test('a racer without events scores zero while it is alive', () => {
    const quiet: Racer = {
      factoryId: 'quiet/factory',
      birthMs: BASE,
      readAtMs: BASE + 100,
      events: [],
    };
    expect(totalAt(quiet, BASE)).toBe(0);
    expect(totalAt(quiet, BASE + 100)).toBe(0);
    expect(totalAt(quiet, BASE - 1)).toBeNull();
    expect(totalAt(quiet, BASE + 101)).toBeNull();
  });

  test('cumulative matches a plain sum for 500 pseudo-random events', () => {
    const events = pseudoRandomEvents(500);
    const sums = cumulative(events);
    expect(sums).toHaveLength(500);
    let total = 0;
    for (const event of events) {
      total += event.value;
    }
    expect(sums[499]).toBe(total);
    expect(sums[0]).toBe(events[0]?.value ?? 0);
  });

  test('binary search gives the same total as a plain sum', () => {
    const events = pseudoRandomEvents(500);
    const first = events[0];
    const last = events[499];
    const racer: Racer = {
      factoryId: 'long/race',
      birthMs: first?.atMs ?? BASE,
      readAtMs: last?.atMs ?? BASE,
      events,
    };
    const sums = cumulative(events);
    const probes = [0, 1, 123, 250, 499];
    for (const index of probes) {
      const event = events[index];
      const atMs = event?.atMs ?? BASE;
      expect(totalAt(racer, atMs, sums)).toBe(plainSumAt(events, atMs));
      expect(totalAt(racer, atMs)).toBe(plainSumAt(events, atMs));
    }
    expect(totalAt(racer, (racer.birthMs + racer.readAtMs) / 2)).toBe(
      plainSumAt(events, (racer.birthMs + racer.readAtMs) / 2),
    );
  });
});
