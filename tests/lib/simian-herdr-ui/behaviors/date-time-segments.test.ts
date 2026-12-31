import { describe, expect, test } from 'bun:test';
import {
  appendDateSegmentDigit,
  appendTimeSegmentDigit,
  DATE_SEGMENT_ORDER,
  daysInCalendarMonth,
  formatDateSegments,
  formatTimeSegments,
  parseDateToSegments,
  parseTimeToSegments,
  resolveTimeSegmentOrder,
  stepDateSegment,
  stepTimeSegment,
  validateDateSegments,
  validateTimeSegments,
} from '../../../../src/lib/simian-herdr-ui/behaviors/date-time-segments.ts';

describe('behaviors/date-time-segments', () => {
  test('parses, validates per-segment errors, steps, and types digits across YYYY-MM-DD date segments', () => {
    expect(DATE_SEGMENT_ORDER).toEqual(['year', 'month', 'day']);
    expect(daysInCalendarMonth(2024, 2)).toBe(29);
    expect(daysInCalendarMonth(2026, 2)).toBe(28);
    expect(daysInCalendarMonth(2026, 4)).toBe(30);

    const feb30 = parseDateToSegments('2026-02-30');
    const febCheck = validateDateSegments(feb30);
    expect(febCheck.valid).toBe(false);
    expect(febCheck.invalidSegments).toEqual(['day']);

    const badMonth = validateDateSegments(parseDateToSegments('2026-14-10'));
    expect(badMonth.valid).toBe(false);
    expect(badMonth.invalidSegments).toEqual(['month']);

    const good = validateDateSegments(parseDateToSegments('2026-12-30'), {
      min: '2026-01-01',
      max: '2026-12-31',
    });
    expect(good.valid).toBe(true);
    expect(good.isoValue).toBe('2026-12-30');
    expect(formatDateSegments(parseDateToSegments('2026-12-30'))).toBe('2026-12-30');

    const steppedMonth = stepDateSegment(parseDateToSegments('2026-12-15'), 'month', 1);
    expect(steppedMonth.month).toBe('01');

    const typedMonth = appendDateSegmentDigit(
      { year: '2026', month: '', day: '' },
      'month',
      '4',
      true,
    );
    expect(typedMonth.draft.month).toBe('04');
    expect(typedMonth.advance).toBe(true);
  });

  test('parses, validates per-segment errors, steps, and types digits across 24h and 12h time segments', () => {
    expect(resolveTimeSegmentOrder({ hourCycle: 24, includeSeconds: true })).toEqual([
      'hour',
      'minute',
      'second',
    ]);
    expect(resolveTimeSegmentOrder({ hourCycle: 12 })).toEqual(['hour', 'minute', 'period']);

    const badHour = validateTimeSegments(parseTimeToSegments('26:15'));
    expect(badHour.valid).toBe(false);
    expect(badHour.invalidSegments).toEqual(['hour']);

    const badMinSec = validateTimeSegments(
      parseTimeToSegments('14:75:90', { includeSeconds: true }),
      { includeSeconds: true },
    );
    expect(badMinSec.valid).toBe(false);
    expect(badMinSec.invalidSegments).toEqual(['minute', 'second']);

    const pmParsed = parseTimeToSegments('14:30', { hourCycle: 12 });
    expect(pmParsed).toEqual({ hour: '02', minute: '30', second: '00', period: 'PM' });
    expect(formatTimeSegments(pmParsed, { hourCycle: 12 })).toBe('02:30 PM');
    expect(validateTimeSegments(pmParsed, { hourCycle: 12 }).isoValue).toBe('14:30');

    const flipped = stepTimeSegment(pmParsed, 'period', 1, { hourCycle: 12 });
    expect(flipped.period).toBe('AM');
    expect(validateTimeSegments(flipped, { hourCycle: 12 }).isoValue).toBe('02:30');

    const typedMin = appendTimeSegmentDigit(pmParsed, 'minute', '7', true);
    expect(typedMin.draft.minute).toBe('07');
    expect(typedMin.advance).toBe(true);
  });
});
