import { describe, expect, test } from 'bun:test';
import {
  clampInt,
  clampIsoToMonth,
  formatHeading,
  initialFocusIso,
  isMonthOutOfBounds,
  normalizeIso,
  parseIso,
  resolveNavTarget,
} from '../../../../src/lib/simian-herdr-ui/components/calendar/iso-dates.ts';

describe('iso dates of the calendar', () => {
  test('an arrow key goes one day or one week, also over the end of a year', () => {
    expect(resolveNavTarget('2026-12-31', 'ArrowRight', false)).toBe('2027-01-01');
    expect(resolveNavTarget('2027-01-01', 'ArrowLeft', false)).toBe('2026-12-31');
    expect(resolveNavTarget('2026-12-31', 'ArrowDown', false)).toBe('2027-01-07');
    expect(resolveNavTarget('2026-12-03', 'ArrowUp', false)).toBe('2026-11-26');
  });

  test('Home and End go to the Sunday and the Saturday of the week', () => {
    expect(resolveNavTarget('2026-12-31', 'Home', false)).toBe('2026-12-27');
    expect(resolveNavTarget('2026-12-31', 'End', false)).toBe('2027-01-02');
  });

  test('a page key goes one month or, with Shift, one year, and stays inside a shorter month', () => {
    expect(resolveNavTarget('2026-01-31', 'PageDown', false)).toBe('2026-02-28');
    expect(resolveNavTarget('2026-03-31', 'PageUp', false)).toBe('2026-02-28');
    expect(resolveNavTarget('2028-02-29', 'PageUp', true)).toBe('2027-02-28');
    expect(resolveNavTarget('2027-02-28', 'PageDown', true)).toBe('2028-02-28');
    expect(resolveNavTarget('2026-12-31', 'Enter', false)).toBeNull();
  });

  test('a month is outside the limits only when all of its days are', () => {
    expect(isMonthOutOfBounds(2026, 11, '2026-11-30', undefined)).toBe(false);
    expect(isMonthOutOfBounds(2026, 11, '2026-12-01', undefined)).toBe(true);
    expect(isMonthOutOfBounds(2026, 12, undefined, '2026-12-01')).toBe(false);
    expect(isMonthOutOfBounds(2026, 12, undefined, '2026-11-30')).toBe(true);
  });

  test('the first day with the focus is the chosen one, then today, then the first', () => {
    expect(initialFocusIso(2026, 12, '2026-12-24', '2026-12-31')).toBe('2026-12-24');
    expect(initialFocusIso(2026, 12, '2026-11-24', '2026-12-31')).toBe('2026-12-31');
    expect(initialFocusIso(2026, 12, null, null)).toBe('2026-12-01');
    expect(clampIsoToMonth('2026-12-31', 2027, 2)).toBe('2027-02-28');
  });

  test('a date is read only when it is written in full', () => {
    expect(normalizeIso('2026-12-31')).toBe('2026-12-31');
    expect(normalizeIso('2026-12-3')).toBeNull();
    expect(normalizeIso(undefined)).toBeNull();
    expect(parseIso('2026-12-31')).toEqual({ year: 2026, month: 12, day: 31 });
    expect(clampInt(13.7, 1, 12)).toBe(12);
    expect(clampInt(Number.NaN, 1, 12)).toBe(1);
    expect(formatHeading(2026, 12)).toBe('December 2026');
  });
});
