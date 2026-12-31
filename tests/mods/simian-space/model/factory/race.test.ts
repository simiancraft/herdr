import { describe, expect, test } from 'bun:test';

import {
  leadChanges,
  rankAt,
  scoreLine,
} from '../../../../../src/mods/simian-space/model/factory/race.ts';

describe('scoreLine', () => {
  test('samples birth, each event time, and read exactly', () => {
    const line = scoreLine({
      factoryId: 'a',
      birthMs: 1000,
      readAtMs: 2000,
      events: [
        { atMs: 1200, value: 5 },
        { atMs: 1500, value: 7 },
      ],
    });
    expect(line.length).toBe(4);
    expect(line[0]).toEqual({ atMs: 1000, total: 0 });
    expect(line[1]).toEqual({ atMs: 1200, total: 5 });
    expect(line[2]).toEqual({ atMs: 1500, total: 12 });
    expect(line[3]).toEqual({ atMs: 2000, total: 12 });
  });

  test('caps a 5000 event life at 160 ascending points that never fall', () => {
    const birthMs = 1_000_000;
    const events: { atMs: number; value: number }[] = [];
    for (let i = 1; i <= 5000; i += 1) {
      events.push({ atMs: birthMs + i, value: 1 });
    }
    const line = scoreLine({
      factoryId: 'big',
      birthMs,
      readAtMs: birthMs + 5000,
      events,
    });
    expect(line.length).toBe(160);
    expect(line[0]).toEqual({ atMs: birthMs, total: 0 });
    expect(line[159]).toEqual({ atMs: birthMs + 5000, total: 5000 });
    let previousAt = line[0]?.atMs;
    let previousTotal = line[0]?.total;
    for (const point of line.slice(1)) {
      if (previousAt !== undefined && previousTotal !== undefined) {
        expect(point.atMs).toBeGreaterThan(previousAt);
        expect(point.total).toBeGreaterThanOrEqual(previousTotal);
      }
      previousAt = point.atMs;
      previousTotal = point.total;
    }
  });

  test('returns exactly one point when birth equals read', () => {
    const line = scoreLine({
      factoryId: 'flash',
      birthMs: 5000,
      readAtMs: 5000,
      events: [{ atMs: 5000, value: 3 }],
    });
    expect(line).toEqual([{ atMs: 5000, total: 3 }]);
  });

  test('merges several events at one moment into a single point', () => {
    const line = scoreLine({
      factoryId: 'burst',
      birthMs: 1000,
      readAtMs: 2000,
      events: [
        { atMs: 1500, value: 1 },
        { atMs: 1500, value: 2 },
        { atMs: 1500, value: 3 },
      ],
    });
    expect(line.length).toBe(3);
    expect(line[0]).toEqual({ atMs: 1000, total: 0 });
    expect(line[1]).toEqual({ atMs: 1500, total: 6 });
    expect(line[2]).toEqual({ atMs: 2000, total: 6 });
  });

  test('never duplicates the read point when an event lands on read', () => {
    const line = scoreLine({
      factoryId: 'tail',
      birthMs: 1000,
      readAtMs: 2000,
      events: [
        { atMs: 1500, value: 2 },
        { atMs: 2000, value: 3 },
      ],
    });
    expect(line.length).toBe(3);
    expect(line[1]).toEqual({ atMs: 1500, total: 2 });
    expect(line[2]).toEqual({ atMs: 2000, total: 5 });
  });

  test('honors a small maxPoints budget', () => {
    const line = scoreLine(
      {
        factoryId: 'tiny',
        birthMs: 1000,
        readAtMs: 2000,
        events: [
          { atMs: 1200, value: 1 },
          { atMs: 1300, value: 1 },
          { atMs: 1400, value: 1 },
          { atMs: 1500, value: 1 },
          { atMs: 1600, value: 1 },
          { atMs: 1800, value: 1 },
        ],
      },
      4,
    );
    expect(line.length).toBe(4);
    expect(line[0]).toEqual({ atMs: 1000, total: 0 });
    expect(line[3]).toEqual({ atMs: 2000, total: 6 });
  });
});

describe('rankAt', () => {
  test('shares places on ties and keeps input order', () => {
    const ranks = rankAt(
      [
        {
          factoryId: 'a',
          birthMs: 0,
          readAtMs: 1000,
          events: [{ atMs: 500, value: 10 }],
        },
        {
          factoryId: 'b',
          birthMs: 0,
          readAtMs: 1000,
          events: [{ atMs: 500, value: 7 }],
        },
        {
          factoryId: 'c',
          birthMs: 0,
          readAtMs: 1000,
          events: [{ atMs: 600, value: 7 }],
        },
        {
          factoryId: 'd',
          birthMs: 0,
          readAtMs: 1000,
          events: [{ atMs: 500, value: 3 }],
        },
      ],
      'date',
      1000,
    );
    expect(ranks.map((rank) => [rank.factoryId, rank.total, rank.place])).toEqual([
      ['a', 10, 1],
      ['b', 7, 2],
      ['c', 7, 2],
      ['d', 3, 4],
    ]);
  });

  test('puts a racer too young on the age axis last with no place', () => {
    const ranks = rankAt(
      [
        {
          factoryId: 'old',
          birthMs: 0,
          readAtMs: 1000,
          events: [{ atMs: 500, value: 10 }],
        },
        {
          factoryId: 'young',
          birthMs: 500,
          readAtMs: 600,
          events: [{ atMs: 550, value: 4 }],
        },
      ],
      'age',
      600,
    );
    expect(ranks[0]).toEqual({ factoryId: 'old', total: 10, place: 1 });
    expect(ranks[1]).toEqual({ factoryId: 'young', total: null, place: null });
  });
});

describe('leadChanges', () => {
  test('records a single pass once', () => {
    const changes = leadChanges(
      {
        factoryId: 'self',
        birthMs: 0,
        readAtMs: 1000,
        events: [
          { atMs: 100, value: 0 },
          { atMs: 200, value: 10 },
        ],
      },
      {
        factoryId: 'other',
        birthMs: 0,
        readAtMs: 1000,
        events: [
          { atMs: 100, value: 5 },
          { atMs: 1000, value: 0 },
        ],
      },
      'date',
    );
    expect(changes).toEqual([{ atMs: 200, selfTotal: 10, otherTotal: 5 }]);
  });

  test('passes again after falling behind, with a tie in between', () => {
    const changes = leadChanges(
      {
        factoryId: 'self',
        birthMs: 0,
        readAtMs: 1000,
        events: [
          { atMs: 100, value: 0 },
          { atMs: 200, value: 10 },
          { atMs: 300, value: 0 },
          { atMs: 400, value: 0 },
          { atMs: 500, value: 0 },
          { atMs: 600, value: 15 },
        ],
      },
      {
        factoryId: 'other',
        birthMs: 0,
        readAtMs: 1000,
        events: [
          { atMs: 100, value: 5 },
          { atMs: 200, value: 0 },
          { atMs: 300, value: 5 },
          { atMs: 400, value: 5 },
          { atMs: 500, value: 0 },
          { atMs: 600, value: 0 },
        ],
      },
      'date',
    );
    expect(changes).toEqual([
      { atMs: 200, selfTotal: 10, otherTotal: 5 },
      { atMs: 600, selfTotal: 25, otherTotal: 15 },
    ]);
  });

  test('reports nothing when self never falls behind', () => {
    const changes = leadChanges(
      {
        factoryId: 'self',
        birthMs: 0,
        readAtMs: 1000,
        events: [
          { atMs: 100, value: 10 },
          { atMs: 200, value: 0 },
        ],
      },
      {
        factoryId: 'other',
        birthMs: 0,
        readAtMs: 1000,
        events: [
          { atMs: 100, value: 5 },
          { atMs: 200, value: 0 },
        ],
      },
      'date',
    );
    expect(changes).toEqual([]);
  });

  test('answers differently on the age and date axes', () => {
    const self = {
      factoryId: 'self',
      birthMs: 0,
      readAtMs: 500,
      events: [
        { atMs: 150, value: 0 },
        { atMs: 480, value: 10 },
      ],
    };
    const other = {
      factoryId: 'other',
      birthMs: 300,
      readAtMs: 500,
      events: [{ atMs: 300, value: 5 }],
    };
    expect(leadChanges(self, other, 'date')).toEqual([{ atMs: 480, selfTotal: 10, otherTotal: 5 }]);
    expect(leadChanges(self, other, 'age')).toEqual([]);
  });

  test('passes when the two never have an event at the same moment', () => {
    const changes = leadChanges(
      {
        factoryId: 'self',
        birthMs: 0,
        readAtMs: 1000,
        events: [
          { atMs: 100, value: 0 },
          { atMs: 300, value: 10 },
        ],
      },
      {
        factoryId: 'other',
        birthMs: 0,
        readAtMs: 1000,
        events: [
          { atMs: 200, value: 5 },
          { atMs: 400, value: 0 },
        ],
      },
      'date',
    );
    expect(changes).toEqual([{ atMs: 300, selfTotal: 10, otherTotal: 5 }]);
  });

  test('ignores the events of the other made before self is born', () => {
    const changes = leadChanges(
      {
        factoryId: 'self',
        birthMs: 500,
        readAtMs: 1000,
        events: [
          { atMs: 600, value: 0 },
          { atMs: 900, value: 10 },
        ],
      },
      {
        factoryId: 'other',
        birthMs: 0,
        readAtMs: 1000,
        events: [
          { atMs: 100, value: 2 },
          { atMs: 300, value: 0 },
          { atMs: 950, value: 0 },
        ],
      },
      'date',
    );
    expect(changes).toEqual([{ atMs: 900, selfTotal: 10, otherTotal: 2 }]);
  });

  test('applies every event of a moment before comparing', () => {
    const changes = leadChanges(
      {
        factoryId: 'self',
        birthMs: 0,
        readAtMs: 1000,
        events: [
          { atMs: 100, value: 0 },
          { atMs: 200, value: 3 },
          { atMs: 200, value: 4 },
        ],
      },
      {
        factoryId: 'other',
        birthMs: 0,
        readAtMs: 1000,
        events: [
          { atMs: 100, value: 5 },
          { atMs: 200, value: 0 },
          { atMs: 400, value: 0 },
        ],
      },
      'date',
    );
    expect(changes).toEqual([{ atMs: 200, selfTotal: 7, otherTotal: 5 }]);
  });
});
