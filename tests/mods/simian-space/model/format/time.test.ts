import { describe, expect, test } from 'bun:test';
import {
  formatAge,
  formatAgeAgo,
  formatAgeLabel,
  formatClock,
  formatEventInspectorTime,
  formatEventRowTime,
  formatShortAge,
} from '../../../../../src/mods/simian-space/model/format/time.ts';

const NOW = Date.UTC(2026, 4, 10, 12, 0, 0);
const SEC = 1_000;
const MIN = 60 * SEC;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;

describe('formatAge', () => {
  test('returns null when sinceMs is null', () => {
    expect(formatAge(null, NOW)).toBeNull();
  });

  test('clamps negative deltas to 0s', () => {
    expect(formatAge(NOW + 15 * SEC, NOW)).toBe('0s');
    expect(formatAge(NOW + 5 * MIN, NOW)).toBe('0s');
  });

  test('formats seconds, minutes, hours, and days across boundaries', () => {
    expect(formatAge(NOW, NOW)).toBe('0s');
    expect(formatAge(NOW - 59 * SEC - 999, NOW)).toBe('59s');
    expect(formatAge(NOW - 1 * MIN, NOW)).toBe('1m');
    expect(formatAge(NOW - 59 * MIN - 59 * SEC, NOW)).toBe('59m');
    expect(formatAge(NOW - 1 * HOUR, NOW)).toBe('1h 0m');
    expect(formatAge(NOW - (23 * HOUR + 59 * MIN), NOW)).toBe('23h 59m');
    expect(formatAge(NOW - 1 * DAY, NOW)).toBe('1d');
    // Review 8 step 7 (gap 10): floor days, never round 36h or 47h up to 2d
    expect(formatAge(NOW - 36 * HOUR, NOW)).toBe('1d');
    expect(formatAge(NOW - 47 * HOUR, NOW)).toBe('1d');
    expect(formatAge(NOW - 48 * HOUR, NOW)).toBe('2d');
    expect(formatAge(NOW - 4 * DAY, NOW)).toBe('4d');
  });
});

describe('formatAgeLabel', () => {
  test('returns Unknown when sinceMs is null regardless of source', () => {
    expect(formatAgeLabel(null, NOW)).toBe('Unknown');
    expect(formatAgeLabel(null, NOW, null)).toBe('Unknown');
    expect(formatAgeLabel(null, NOW, 'agent')).toBe('Unknown');
    expect(formatAgeLabel(null, NOW, 'terminal')).toBe('Unknown');
  });

  test('marks terminal-sourced ages as estimated', () => {
    expect(formatAgeLabel(NOW - 4 * MIN, NOW, 'terminal')).toBe('~4m (est.)');
    expect(formatAgeLabel(NOW - (1 * HOUR + 15 * MIN), NOW, 'terminal')).toBe('~1h 15m (est.)');
  });

  test('returns bare age for agent, null, or omitted source', () => {
    expect(formatAgeLabel(NOW - 4 * MIN, NOW, 'agent')).toBe('4m');
    expect(formatAgeLabel(NOW - 4 * MIN, NOW, null)).toBe('4m');
    expect(formatAgeLabel(NOW - 4 * MIN, NOW)).toBe('4m');
  });
});

describe('formatShortAge', () => {
  test('returns null when sinceMs is null', () => {
    expect(formatShortAge(null, NOW)).toBeNull();
    expect(formatShortAge(null, NOW, 'terminal')).toBeNull();
  });

  test('formats compact single-unit ages without rounding up (90m -> 1h, 36h -> 1d)', () => {
    expect(formatShortAge(NOW - 45_000, NOW)).toBe('45s');
    expect(formatShortAge(NOW - 18 * 60_000, NOW)).toBe('18m');
    expect(formatShortAge(NOW - 90 * 60_000, NOW)).toBe('1h');
    expect(formatShortAge(NOW - (2 * 60 + 10) * 60_000, NOW)).toBe('2h');
    expect(formatShortAge(NOW - (8 * 60 + 59) * 60_000, NOW)).toBe('8h');
    expect(formatShortAge(NOW - (23 * 60 + 40) * 60_000, NOW)).toBe('23h');
    expect(formatShortAge(NOW - 36 * 3_600_000, NOW)).toBe('1d');
    expect(formatShortAge(NOW - 50 * 3_600_000, NOW)).toBe('2d');
  });

  test('prefixes ~ for terminal-sourced estimates without long (est.) suffix', () => {
    expect(formatShortAge(NOW - (8 * 60 + 59) * 60_000, NOW, 'terminal')).toBe('~8h');
    expect(formatShortAge(NOW - (8 * 60 + 59) * 60_000, NOW, 'agent')).toBe('8h');
  });
});

describe('formatAgeAgo', () => {
  test('returns null when sinceMs is null (never "unknown ago")', () => {
    expect(formatAgeAgo(null, NOW)).toBeNull();
  });

  test('appends ago suffix for valid timestamps', () => {
    expect(formatAgeAgo(NOW + 5 * SEC, NOW)).toBe('0s ago');
    expect(formatAgeAgo(NOW - 42 * SEC, NOW)).toBe('42s ago');
    expect(formatAgeAgo(NOW - 7 * MIN, NOW)).toBe('7m ago');
    expect(formatAgeAgo(NOW - (2 * HOUR + 5 * MIN), NOW)).toBe('2h 5m ago');
    expect(formatAgeAgo(NOW - 3 * DAY, NOW)).toBe('3d ago');
  });
});

describe('formatClock', () => {
  test('formats 24-hour HH:MM without seconds', () => {
    const midnight = new Date(2026, 0, 15, 0, 0, 47).getTime();
    const morning = new Date(2026, 0, 15, 9, 5, 59).getTime();
    const evening = new Date(2026, 0, 15, 23, 59, 12).getTime();

    expect(formatClock(midnight)).toBe('00:00');
    expect(formatClock(morning)).toBe('09:05');
    expect(formatClock(evening)).toBe('23:59');
    expect(formatClock(morning)).toMatch(/^\d{2}:\d{2}$/);
  });

  test('H10: invalid timestamps (NaN, Infinity, negative, 1e21) never render NaN:NaN or false ages', () => {
    for (const bad of [
      Number.NaN,
      Number.POSITIVE_INFINITY,
      Number.NEGATIVE_INFINITY,
      -5000,
      1e21,
    ]) {
      expect(formatClock(bad), `clock(${bad})`).toBe('--:--');
      expect(formatAge(bad, NOW), `age(${bad})`).toBeNull();
      expect(formatShortAge(bad, NOW), `shortAge(${bad})`).toBeNull();
      expect(formatAgeAgo(bad, NOW), `ageAgo(${bad})`).toBeNull();
      expect(formatAgeLabel(bad, NOW), `ageLabel(${bad})`).toBe('Unknown');
      expect(formatEventRowTime(bad, NOW, 'Updated'), `eventRow(${bad})`).toBe(
        'Updated: Not reported',
      );
      expect(formatEventInspectorTime(bad, NOW, 'State change'), `eventInsp(${bad})`).toEqual({
        value: 'Not reported',
        muted: true,
        subtitle: 'State change · Time not reported',
      });
    }
  });
});

describe('formatEventRowTime and formatEventInspectorTime', () => {
  test('formats unreported event timestamps honestly without crashing or inventing a clock', () => {
    expect(formatEventRowTime(null, NOW, 'State since')).toBe('State since: Not reported');
    expect(formatEventRowTime(NOW - 5 * MIN, NOW, 'State since')).toBe(
      `State since ${formatClock(NOW - 5 * MIN)} · 5m ago`,
    );

    expect(formatEventInspectorTime(null, NOW, 'Reported state')).toEqual({
      value: 'Not reported',
      muted: true,
      subtitle: 'Reported state · Time not reported',
    });
    expect(formatEventInspectorTime(NOW - 5 * MIN, NOW, 'Reported state')).toEqual({
      value: `${formatClock(NOW - 5 * MIN)} (5m ago)`,
      muted: false,
      subtitle: `Reported state · ${formatClock(NOW - 5 * MIN)}`,
    });
  });
});
