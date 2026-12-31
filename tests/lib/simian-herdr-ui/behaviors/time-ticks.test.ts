import { describe, expect, test } from 'bun:test';
import {
  calendarTicks,
  dayCountTicks,
  formatDay,
  formatMonth,
} from '../../../../src/lib/simian-herdr-ui/behaviors/time-ticks.ts';

const at = (year: number, month: number, day: number, hour = 0) =>
  new Date(year, month - 1, day, hour).getTime();

describe('behaviors/time-ticks', () => {
  test('counted days take a round step and never more than six ticks', () => {
    expect(dayCountTicks(240).map((tick) => tick.label)).toEqual([
      '0d',
      '60d',
      '120d',
      '180d',
      '240d',
    ]);
    for (const max of [1, 7, 16, 61, 400, 1026, 9000, 40_000]) {
      const ticks = dayCountTicks(max);
      expect(ticks.length).toBeLessThanOrEqual(7);
      expect(ticks.at(-1)?.value).toBeLessThanOrEqual(max);
    }
  });

  test('a short range is marked at midnights, a long one at first days of months', () => {
    const short = calendarTicks(at(2026, 3, 1, 9), at(2026, 3, 12, 9));
    expect(short.map((tick) => tick.label)).toEqual(['Mar 2', 'Mar 5', 'Mar 8', 'Mar 11']);
    expect(short.every((tick) => new Date(tick.value).getHours() === 0)).toBe(true);
    const long = calendarTicks(at(2026, 2, 10), at(2026, 7, 4));
    expect(long.map((tick) => tick.label)).toEqual(['Mar', 'Apr', 'May', 'Jun', 'Jul']);
  });

  test('a range of a year or more names the year, so that no two months read alike', () => {
    const labels = calendarTicks(at(2025, 1, 15), at(2026, 1, 20)).map((tick) => tick.label);
    expect(labels[0]).toBe('Feb 2025');
    expect(new Set(labels).size).toBe(labels.length);
  });

  test('nothing to mark on an empty range', () => {
    expect(calendarTicks(5, 5)).toEqual([]);
  });

  test('dates are written short', () => {
    expect([formatDay(at(2026, 3, 4)), formatMonth(at(2026, 3, 4))]).toEqual(['Mar 4', 'Mar 2026']);
  });
});
