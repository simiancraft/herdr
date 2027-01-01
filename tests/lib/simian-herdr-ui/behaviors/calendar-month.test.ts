import { describe, expect, test } from 'bun:test';
import {
  buildCalendarMonthGrid,
  CALENDAR_MONTH_NAMES,
  CALENDAR_WEEKDAY_SHORT,
  isCalendarDateDisabled,
  stepCalendarIsoDate,
  stepCalendarMonth,
} from '../../../../src/lib/simian-herdr-ui/behaviors/calendar-month.ts';

describe('behaviors/calendar-month', () => {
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
