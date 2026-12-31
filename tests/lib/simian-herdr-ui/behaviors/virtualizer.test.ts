import { describe, expect, test } from 'bun:test';
import {
  buildCalendarMonthGrid,
  CALENDAR_MONTH_NAMES,
  CALENDAR_WEEKDAY_SHORT,
  computeVirtualWindow,
  isCalendarDateDisabled,
  scrollOffsetForIndex,
  stepCalendarIsoDate,
  stepCalendarMonth,
} from '../../../../src/lib/simian-herdr-ui/behaviors/virtualizer.ts';

describe('behaviors/virtualizer & calendar-grid', () => {
  test('computes fixed and variable virtualized ranges and reveal scroll offsets', () => {
    const empty = computeVirtualWindow({
      count: 0,
      itemSizes: 32,
      scrollTop: 0,
      viewportHeight: 120,
    });
    expect(empty.start).toBe(0);
    expect(empty.end).toBe(0);

    const fixed = computeVirtualWindow({
      count: 100,
      itemSizes: 30,
      scrollTop: 300,
      viewportHeight: 90,
      overscan: 1,
    });
    expect(fixed.totalSize).toBe(3000);
    expect(fixed.start).toBe(9);
    expect(fixed.end).toBe(14);
    expect(fixed.offsetStart).toBe(270);

    expect(scrollOffsetForIndex(fixed, 20, 300, 90)).toBe(540);
    expect(scrollOffsetForIndex(fixed, 2, 300, 90)).toBe(60);
  });

  test('builds deterministic 6x7 UTC calendar month grids, steps months/days, and checks disabled dates', () => {
    expect(CALENDAR_MONTH_NAMES.length).toBe(12);
    expect(CALENDAR_WEEKDAY_SHORT.length).toBe(7);

    const dec2026 = buildCalendarMonthGrid(2026, 12);
    expect(dec2026.length).toBe(6);
    expect(dec2026[0]?.length).toBe(7);
    expect(dec2026.flat().filter((c) => c.inCurrentMonth).length).toBe(31);

    expect(stepCalendarMonth(2026, 12, 1)).toEqual({ year: 2027, month: 1 });
    expect(stepCalendarMonth(2026, 1, -1)).toEqual({ year: 2025, month: 12 });
    expect(stepCalendarIsoDate('2026-12-30', 2)).toBe('2027-01-01');

    expect(
      isCalendarDateDisabled('2026-12-27', {
        min: '2026-12-01',
        max: '2026-12-31',
        disableWeekends: true,
      }),
    ).toBe(true);
    expect(
      isCalendarDateDisabled('2026-12-15', {
        disabledDates: ['2026-12-15'],
      }),
    ).toBe(true);
  });
});
