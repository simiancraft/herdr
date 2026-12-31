import { describe, expect, test } from 'bun:test';
import {
  buildActivityAxis,
  validLastVisit,
} from '../../../../../src/mods/simian-space/model/activity/axis.ts';
import { formatLocalDateKey } from '../../../../../src/mods/simian-space/model/history/time.ts';
import { HOUR, localMs, MINUTE } from './fixtures.ts';

/** Every local wall-clock minute mark in `[fromMs, toMs]` whose minute of day divides `every`. */
function bruteClockMarks(fromMs: number, toMs: number, everyMinutes: number): number[] {
  const out: number[] = [];
  for (let t = Math.ceil(fromMs / MINUTE) * MINUTE; t <= toMs; t += MINUTE) {
    const d = new Date(t);
    if ((d.getHours() * 60 + d.getMinutes()) % everyMinutes === 0) out.push(t);
  }
  return out;
}

function bruteMidnights(fromMs: number, toMs: number): number[] {
  const out: number[] = [];
  for (let t = Math.ceil(fromMs / MINUTE) * MINUTE + MINUTE; t <= toMs; t += MINUTE) {
    if (formatLocalDateKey(t - MINUTE) !== formatLocalDateKey(t)) out.push(t);
  }
  return out;
}

describe('activity axis', () => {
  test('day ticks fall every three local hours, also across both clock changes', () => {
    for (const nowMs of [localMs(2026, 11, 1, 12, 7), localMs(2026, 3, 8, 12, 7)]) {
      const axis = buildActivityAxis('24h', nowMs, null);
      expect(axis.toMs - axis.fromMs).toBe(24 * HOUR);
      expect(axis.ticks.map((t) => t.atMs)).toEqual(bruteClockMarks(axis.fromMs, axis.toMs, 180));
      expect(axis.ticks.every((t) => /^\d\d:00$/.test(t.label))).toBe(true);
      expect(axis.midnights.map((m) => m.atMs)).toEqual(bruteMidnights(axis.fromMs, axis.toMs));
    }
  });

  test('hour ticks fall every ten local minutes, also inside a repeated hour', () => {
    for (const nowMs of [localMs(2026, 11, 1, 1, 30), localMs(2026, 6, 16, 9, 4)]) {
      const axis = buildActivityAxis('1h', nowMs, null);
      expect(axis.ticks.map((t) => t.atMs)).toEqual(bruteClockMarks(axis.fromMs, axis.toMs, 10));
    }
  });

  test('the 14-day axis covers whole local days, today as the last one', () => {
    for (const nowMs of [localMs(2026, 11, 5, 10), localMs(2026, 3, 12, 0, 5)]) {
      const axis = buildActivityAxis('14d', nowMs, null);
      const start = new Date(nowMs);
      expect(axis.fromMs).toBe(
        localMs(start.getFullYear(), start.getMonth() + 1, start.getDate() - 13),
      );
      expect(axis.midnights.map((m) => m.atMs)).toEqual(bruteMidnights(axis.fromMs, axis.toMs));
      expect(axis.midnights).toHaveLength(13);
      expect(axis.ticks.map((t) => t.atMs)).toEqual([
        axis.fromMs,
        ...axis.midnights.map((m) => m.atMs),
      ]);
    }
    const autumn = buildActivityAxis('14d', localMs(2026, 11, 5, 10), null);
    expect(autumn.ticks[0]?.label).toBe('Oct 23');
    expect(autumn.midnights.find((m) => m.date === '2026-11-01')?.label).toBe('Nov 1');
  });

  test('places the last visit only when one is stored and not in the future', () => {
    const nowMs = localMs(2026, 6, 16, 9);
    expect(buildActivityAxis('1h', nowMs, null).lastVisit).toEqual({ kind: 'not-stored' });
    expect(buildActivityAxis('1h', nowMs, nowMs + 1).lastVisit).toEqual({ kind: 'not-stored' });
    expect(buildActivityAxis('1h', nowMs, nowMs - 2 * HOUR).lastVisit).toEqual({
      kind: 'before-range',
      atMs: nowMs - 2 * HOUR,
    });
    expect(buildActivityAxis('1h', nowMs, nowMs - MINUTE).lastVisit).toEqual({
      kind: 'in-range',
      atMs: nowMs - MINUTE,
    });
    expect(validLastVisit(Number.NaN, nowMs)).toBeNull();
  });
});
