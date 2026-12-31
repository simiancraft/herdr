import { describe, expect, test } from 'bun:test';
import {
  createLifeScoreReader,
  historyStart,
  keptOf,
  type LifeSubject,
} from '../../../../../src/mods/simian-space/model/factory/life.ts';
import { DAY, NOW, subject } from './life-fixtures.ts';

describe('model/factory/life', () => {
  const late = subject('late', 100, 1, 5);
  const steady = subject('steady', 100, 2);
  const young = subject('young', 10, 1);

  test('one line per factory with a record, a flag where the opened one passed, and its place', () => {
    const none = { id: 'none', name: 'NONE', repositories: [], state: { kind: 'not-started' } };
    const score = createLifeScoreReader()(
      [late, steady, young, none as never],
      'late',
      'merged',
      'age',
    );
    expect(score.lines.map((line) => [line.id, line.total])).toEqual([
      ['late', 300],
      ['steady', 200],
      ['young', 10],
    ]);
    expect(score.flags.map((flag) => flag.otherId)).toEqual(['steady']);
    expect(score.flags[0]?.day).toBeGreaterThan(50);
    expect(score.rank).toEqual({ place: 1, of: 2, day: 100, atMs: NOW });
    expect(score.domain.max).toBe(114);
    expect(score.pending).toBe(false);
  });

  test('one factory alone has a line and no place', () => {
    const score = createLifeScoreReader()([late], 'late', 'merged', 'date');
    expect(score.lines).toHaveLength(1);
    expect(score.rank).toBeNull();
    expect(score.flags).toEqual([]);
  });

  test('a record cut at its start counts and draws from there', () => {
    const cut = subject('cut', 100, 1, 1, 'example/cut', NOW - 20 * DAY);
    const line = createLifeScoreReader()([cut], 'cut', 'merged', 'date').lines[0];
    expect(line?.sinceMs).toBe(NOW - 20 * DAY);
    expect(line?.points[0]?.x).toBe(NOW - 20 * DAY);
    expect(line?.total).toBe(20);
    const kept = keptOf(cut.state);
    expect(kept === null ? null : historyStart(kept)).toBe(NOW - 20 * DAY);
  });

  test('a line knows its exact total between its points, also where it passed another', () => {
    const score = createLifeScoreReader()([late, steady], 'late', 'merged', 'age');
    const [own, other] = score.lines;
    const [flag] = score.flags;
    if (own === undefined || other === undefined || flag === undefined) throw new Error('missing');
    expect([own.totalAt(flag.x), other.totalAt(flag.x)]).toEqual([flag.selfTotal, flag.otherTotal]);
    expect([own.totalAt(-1), own.totalAt(101)]).toEqual([null, null]);
  });

  test('a total since some date is compared with nobody', () => {
    const cut = subject('cut', 100, 2, 2, 'example/cut', NOW - 20 * DAY);
    for (const axis of ['age', 'date'] as const) {
      const others = createLifeScoreReader()([late, cut], 'late', 'merged', axis);
      expect(others.lines).toHaveLength(2);
      expect([others.flags, others.rank]).toEqual([[], null]);
      const own = createLifeScoreReader()([late, steady, cut], 'cut', 'merged', axis);
      expect([own.flags, own.rank]).toEqual([[], null]);
    }
  });

  test('on the calendar, records read minutes apart are compared where all have been read', () => {
    const readAt = (one: LifeSubject, ms: number): LifeSubject => {
      const { state } = one;
      if (state.kind !== 'ready') throw new Error('The fixture has a record.');
      return {
        ...one,
        state: { ...state, readAtMs: ms, record: { ...state.record, readAtMs: ms } },
      };
    };
    const earlier = readAt(steady, NOW - 600_000);
    const place = createLifeScoreReader()([late, earlier], 'late', 'merged', 'date').rank;
    expect(place).toEqual({ place: 1, of: 2, day: 99, atMs: NOW - 600_000 });
    // One that has not been read for a week has no place today, and moves nobody's.
    const old = readAt(steady, NOW - 7 * DAY);
    const without = createLifeScoreReader()([late, old, young], 'late', 'merged', 'date').rank;
    expect(without).toEqual({ place: 1, of: 2, day: 100, atMs: NOW });
  });

  test('points come with the share of closed issues without a size', () => {
    const score = createLifeScoreReader()([steady], 'steady', 'points', 'age');
    expect(score.unsizedShare).toBe(0.5);
  });

  test('a closed gate leaves the passes for later and says so', () => {
    const read = createLifeScoreReader();
    const none = read([late, steady], 'late', 'merged', 'age', () => false);
    expect([none.pending, none.lines.length]).toEqual([true, 0]);
    let turns = 0;
    let score = none;
    while (score.pending) {
      let passes = 1;
      score = read([late, steady], 'late', 'merged', 'age', () => passes-- > 0);
      turns += 1;
    }
    expect(turns).toBeGreaterThan(3);
    const closed = read([late, steady], 'late', 'merged', 'age', () => false);
    expect(closed.pending).toBe(false);
    expect(closed.lines[0]?.points).toBe(score.lines[0]?.points as never);
  });
});
