import { describe, expect, test } from 'bun:test';

import {
  doneWithin,
  heartbeat,
  shiftOf,
  weeklyFlow,
  weekReport,
  weekStart,
} from '../../../../../src/mods/simian-space/model/factory/week.ts';

function at(
  year: number,
  month: number,
  day: number,
  hour = 0,
  minute = 0,
  second = 0,
  ms = 0,
): number {
  return new Date(year, month, day, hour, minute, second, ms).getTime();
}

const NOW = at(2024, 5, 12, 14, 30, 0, 0);
const WEEK0 = at(2024, 5, 10, 0, 0, 0, 0);
const WEEK_M1 = at(2024, 5, 3, 0, 0, 0, 0);
const WEEK_M2 = at(2024, 4, 27, 0, 0, 0, 0);
const BIRTH_OLD = at(2023, 0, 1);

describe('weekStart', () => {
  test('returns the same local Monday midnight on a Monday', () => {
    expect(weekStart(at(2024, 5, 10, 0, 0, 0, 0))).toBe(WEEK0);
    expect(weekStart(at(2024, 5, 10, 23, 59, 59, 999))).toBe(WEEK0);
  });

  test('returns the preceding Monday on a Sunday', () => {
    expect(weekStart(at(2024, 5, 16, 23, 59, 59, 999))).toBe(WEEK0);
    expect(weekStart(at(2024, 5, 16, 0, 0, 0, 0))).toBe(WEEK0);
  });

  test('crosses a year boundary', () => {
    expect(weekStart(at(2025, 0, 2, 3, 0, 0, 0))).toBe(at(2024, 11, 30, 0, 0, 0, 0));
  });

  test('moves by whole local weeks with a negative or positive offset', () => {
    expect(weekStart(WEEK0, -1)).toBe(WEEK_M1);
    expect(weekStart(WEEK0, 1)).toBe(at(2024, 5, 17, 0, 0, 0, 0));
    expect(weekStart(WEEK0, 0)).toBe(WEEK0);
  });
});

describe('shiftOf', () => {
  test('maps the local hour borders to night, day, and evening', () => {
    expect(shiftOf(at(2024, 5, 10, 0, 0, 0, 0))).toBe('night');
    expect(shiftOf(at(2024, 5, 10, 7, 59, 59, 999))).toBe('night');
    expect(shiftOf(at(2024, 5, 10, 8, 0, 0, 0))).toBe('day');
    expect(shiftOf(at(2024, 5, 10, 15, 59, 59, 999))).toBe('day');
    expect(shiftOf(at(2024, 5, 10, 16, 0, 0, 0))).toBe('evening');
    expect(shiftOf(at(2024, 5, 10, 23, 59, 59, 999))).toBe('evening');
  });
});

describe('weekReport', () => {
  test('counts events up to and including nowMs and ignores later ones', () => {
    const report = weekReport([WEEK0, NOW, NOW + 1], BIRTH_OLD, NOW, 0, 1);
    expect(report.weekStartMs).toBe(WEEK0);
    expect(report.total.count).toBe(2);
    expect(report.total.weeks).toBe(0);
    expect(report.total.median).toBeNull();
  });

  test('ignores events before the running week start', () => {
    const report = weekReport([at(2024, 5, 9, 23, 59, 59, 999)], BIRTH_OLD, NOW, 0, 1);
    expect(report.total.count).toBe(0);
  });

  test('compares only the same local part of the earlier week', () => {
    const exact = weekReport([at(2024, 5, 5, 14, 30, 0, 0)], BIRTH_OLD, NOW, 1, 1);
    expect(exact.total.weeks).toBe(1);
    expect(exact.total.median).toBe(1);
    const later = weekReport([at(2024, 5, 5, 14, 30, 0, 1)], BIRTH_OLD, NOW, 1, 1);
    expect(later.total.weeks).toBe(1);
    expect(later.total.median).toBe(0);
  });

  test('takes the median of an odd number of weeks', () => {
    const times = [
      at(2024, 5, 3, 9, 0),
      at(2024, 4, 28, 9, 0),
      at(2024, 4, 28, 10, 0),
      at(2024, 4, 28, 11, 0),
      at(2024, 4, 20, 8, 0),
      at(2024, 4, 21, 8, 0),
      at(2024, 4, 21, 9, 0),
      at(2024, 4, 22, 14, 0, 0, 0),
      at(2024, 4, 22, 14, 30, 0, 0),
    ];
    const report = weekReport(times, BIRTH_OLD, NOW, 3, 2);
    expect(report.total.weeks).toBe(3);
    expect(report.total.median).toBe(3);
  });

  test('averages the middle two counts for an even number of weeks', () => {
    const times = [at(2024, 5, 3, 8, 0), at(2024, 4, 28, 8, 0), at(2024, 4, 28, 9, 0)];
    const report = weekReport(times, BIRTH_OLD, NOW, 2, 2);
    expect(report.total.weeks).toBe(2);
    expect(report.total.median).toBe(1.5);
  });

  test('keeps the median null with 3 weeks and a number with 4', () => {
    const times = [
      at(2024, 5, 3, 9, 0),
      at(2024, 4, 27, 9, 0),
      at(2024, 4, 20, 9, 0),
      at(2024, 4, 13, 9, 0),
    ];
    const three = weekReport(times, BIRTH_OLD, NOW, 3, 4);
    expect(three.total.weeks).toBe(3);
    expect(three.total.median).toBeNull();
    const four = weekReport(times, BIRTH_OLD, NOW, 4, 4);
    expect(four.total.weeks).toBe(4);
    expect(four.total.median).toBe(1);
  });

  test('drops a week whose Monday starts 1 ms before birthMs', () => {
    const exact = weekReport([], WEEK_M1, NOW, 12, 4);
    expect(exact.total.weeks).toBe(1);
    const late = weekReport([], WEEK_M1 + 1, NOW, 12, 4);
    expect(late.total.weeks).toBe(0);
  });

  test('ignores a week that started before a mid-week birth but keeps the running week', () => {
    const report = weekReport([at(2024, 5, 11, 9, 0)], at(2024, 5, 6, 0, 0, 0), NOW);
    expect(report.total.weeks).toBe(0);
    expect(report.total.count).toBe(1);
    expect(report.total.median).toBeNull();
  });

  test('keeps the median null for a young factory', () => {
    const report = weekReport([at(2024, 5, 4, 9, 0)], WEEK_M1, NOW);
    expect(report.total.weeks).toBe(1);
    expect(report.total.median).toBeNull();
    expect(report.shifts.night.weeks).toBe(1);
    expect(report.shifts.night.median).toBeNull();
  });

  test('caps earlier weeks at maxWeeks', () => {
    const times = [at(2024, 5, 3, 9, 0)];
    const capped = weekReport(times, BIRTH_OLD, NOW, 1, 1);
    expect(capped.total.weeks).toBe(1);
    expect(capped.total.median).toBe(1);
    const full = weekReport(times, BIRTH_OLD, NOW);
    expect(full.total.weeks).toBe(12);
    expect(full.total.median).toBe(0);
  });

  test('reports each shift over the same weeks', () => {
    const times = [
      at(2024, 5, 10, 2, 0),
      at(2024, 5, 10, 10, 0),
      at(2024, 5, 10, 18, 0),
      at(2024, 5, 3, 10, 0),
    ];
    const report = weekReport(times, BIRTH_OLD, NOW, 1, 1);
    expect(report.total.count).toBe(3);
    expect(report.total.median).toBe(1);
    expect(report.shifts.night.count).toBe(1);
    expect(report.shifts.night.median).toBe(0);
    expect(report.shifts.day.count).toBe(1);
    expect(report.shifts.day.median).toBe(1);
    expect(report.shifts.evening.count).toBe(1);
    expect(report.shifts.evening.median).toBe(0);
  });

  test('does not mutate the given times', () => {
    const times = [at(2024, 5, 10, 1, 0), at(2024, 5, 3, 2, 0), NOW];
    const copy = [...times];
    weekReport(times, BIRTH_OLD, NOW, 2, 1);
    expect(times).toEqual(copy);
  });

  test('reports zeros and a zero median when there are no events', () => {
    const report = weekReport([], BIRTH_OLD, NOW);
    expect(report.weekStartMs).toBe(WEEK0);
    expect(report.total.count).toBe(0);
    expect(report.total.weeks).toBe(12);
    expect(report.total.median).toBe(0);
    expect(report.shifts.evening.count).toBe(0);
  });
});

describe('heartbeat', () => {
  test('returns merged items in ascending order', () => {
    const items = [
      { number: 3, mergedMs: at(2024, 4, 20, 8, 0) },
      { number: 1, mergedMs: at(2024, 4, 14, 0, 0, 0, 0) },
      { number: 2, mergedMs: NOW },
    ];
    const beats = heartbeat(items, NOW, 30);
    expect(beats.map((b) => b.number)).toEqual([1, 3, 2]);
    expect(beats.map((b) => b.atMs)).toEqual([
      at(2024, 4, 14, 0, 0, 0, 0),
      at(2024, 4, 20, 8, 0),
      NOW,
    ]);
  });

  test('drops unmerged items and items outside the local window', () => {
    const beats = heartbeat(
      [
        { number: 1, mergedMs: at(2024, 4, 13, 23, 59, 59, 999) },
        { number: 2, mergedMs: NOW + 1 },
        { number: 3, mergedMs: null },
      ],
      NOW,
      30,
    );
    expect(beats).toEqual([]);
  });

  test('keeps only today when days is 1', () => {
    const beats = heartbeat(
      [
        { number: 1, mergedMs: at(2024, 5, 11, 23, 59, 59, 999) },
        { number: 2, mergedMs: at(2024, 5, 12, 0, 0, 0, 0) },
      ],
      NOW,
      1,
    );
    expect(beats.map((b) => b.number)).toEqual([2]);
  });
});

describe('weeklyFlow', () => {
  test('returns exactly weeks entries, oldest first, ending with the running week', () => {
    const all = weeklyFlow([], BIRTH_OLD, NOW);
    expect(all.length).toBe(12);
    expect(all[0]?.startMs).toBe(weekStart(NOW, -11));
    expect(all[11]?.startMs).toBe(WEEK0);
    const three = weeklyFlow([], BIRTH_OLD, NOW, 3);
    expect(three.map((w) => w.startMs)).toEqual([WEEK_M2, WEEK_M1, WEEK0]);
  });

  test('reports null for weeks before birth and counts later weeks', () => {
    const items = [
      { openedMs: at(2024, 5, 4, 9, 0), closedMs: at(2024, 5, 4, 10, 0) },
      { openedMs: at(2024, 5, 11, 9, 0), closedMs: at(2024, 5, 11, 12, 0) },
      { openedMs: NOW + 1000, closedMs: null },
    ];
    const weeks = weeklyFlow(items, at(2024, 5, 6, 0, 0, 0), NOW, 4);
    expect(weeks[0]).toEqual({
      startMs: at(2024, 4, 20, 0, 0, 0, 0),
      opened: null,
      closed: null,
      partial: false,
    });
    expect(weeks[1]).toEqual({
      startMs: WEEK_M2,
      opened: null,
      closed: null,
      partial: false,
    });
    expect(weeks[2]).toEqual({
      startMs: WEEK_M1,
      opened: 1,
      closed: 1,
      partial: true,
    });
    expect(weeks[3]).toEqual({
      startMs: WEEK0,
      opened: 1,
      closed: 1,
      partial: true,
    });
  });

  test('marks the week that starts exactly at birthMs as not partial', () => {
    const weeks = weeklyFlow([], WEEK_M1, NOW, 2);
    expect(weeks[0]?.startMs).toBe(WEEK_M1);
    expect(weeks[0]?.partial).toBe(false);
    expect(weeks[1]?.startMs).toBe(WEEK0);
    expect(weeks[1]?.partial).toBe(true);
  });
});

describe('doneWithin', () => {
  test('counts ripe items and merges exactly at the limit', () => {
    const items = [
      { openedMs: at(2024, 5, 4, 10, 0), mergedMs: null },
      { openedMs: at(2024, 5, 5, 14, 30, 0, 0), mergedMs: at(2024, 5, 12, 14, 30, 0, 0) },
      { openedMs: at(2024, 5, 5, 15, 0, 0, 0), mergedMs: null },
      { openedMs: at(2024, 5, 6, 14, 30, 0, 0), mergedMs: at(2024, 5, 13, 0, 0, 0, 0) },
      { openedMs: at(2024, 5, 10, 1, 0), mergedMs: null },
    ];
    const weeks = doneWithin(items, at(2024, 4, 1), NOW, 7, 2);
    expect(weeks[0]).toEqual({ startMs: WEEK_M1, done: 1, of: 2, ripe: false });
    expect(weeks[1]).toEqual({ startMs: WEEK0, done: 0, of: 0, ripe: false });
  });

  test('reports null weeks that ended before birth and ripe old weeks', () => {
    const weeks = doneWithin([], at(2024, 5, 6, 0, 0, 0), NOW, 7, 4);
    expect(weeks.map((w) => w.done)).toEqual([null, null, 0, 0]);
    expect(weeks.map((w) => w.of)).toEqual([null, null, 0, 0]);
    expect(weeks.map((w) => w.ripe)).toEqual([true, true, false, false]);
  });

  test('groups items by the week of openedMs', () => {
    const items = [
      { openedMs: at(2024, 5, 3, 9, 0), mergedMs: at(2024, 5, 5, 9, 0) },
      { openedMs: at(2024, 5, 11, 10, 0), mergedMs: null },
    ];
    const weeks = doneWithin(items, at(2024, 4, 1), NOW, 7, 2);
    expect(weeks[0]).toEqual({ startMs: WEEK_M1, done: 1, of: 1, ripe: false });
    expect(weeks[1]).toEqual({ startMs: WEEK0, done: 0, of: 0, ripe: false });
  });
});

test('weekStart walks 60 weeks and every result is a local Monday at 00:00', () => {
  for (let i = 0; i < 60; i += 1) {
    const ms = weekStart(NOW, -60 + i);
    const d = new Date(ms);
    expect(d.getDay()).toBe(1);
    expect(d.getHours()).toBe(0);
    expect(d.getMinutes()).toBe(0);
    expect(d.getSeconds()).toBe(0);
    expect(d.getMilliseconds()).toBe(0);
  }
});
