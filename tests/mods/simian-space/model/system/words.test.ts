import { describe, expect, test } from 'bun:test';
import { DAY_MS } from '../../../../../src/mods/simian-space/model/system/day.ts';
import {
  type DayFigures,
  dayFigures,
  formatDuration,
  formatMeasure,
  planetFacts,
} from '../../../../../src/mods/simian-space/model/system/words.ts';

const NOW = new Date(2026, 0, 15, 12).getTime();

describe('model/system/words', () => {
  test('writes durations and values', () => {
    expect(formatDuration(48 * 60_000)).toBe('48m');
    expect(formatDuration(125 * 60_000)).toBe('2h 5m');
    expect(formatMeasure('context', 82.6)).toBe('83%');
    expect(formatMeasure('tokens', 0)).toBe('0');
  });

  test('says what is not known once', () => {
    const facts = (isUnreadable: boolean) =>
      planetFacts({
        day: undefined,
        isUnreadable,
        sinceMs: null,
        nowMs: NOW,
        repository: null,
        branch: null,
      });
    expect(facts(false)).toEqual({
      day: ['No record yet · start unknown', 'No record yet', 'No record yet'],
      place: 'Repository not known',
    });
    // There may be a record: it only could not be read.
    expect(facts(true).day.at(-1)).toBe('Record not readable');
  });

  test('says that a part of the day was recorded, and dates a start of another day', () => {
    const facts = (atLeast: boolean, workedMs: number, turnCount: number) =>
      planetFacts({
        day: {
          working: [],
          turns: [],
          waiting: [],
          partial: new Set(),
          missed: new Set(),
          known: true,
          atLeast,
          workedMs,
          turnCount,
        },
        isUnreadable: false,
        sinceMs: new Date(2026, 0, 13, 9).getTime(),
        nowMs: NOW,
        repository: 'example/repo',
        branch: 'main',
      });
    expect(facts(false, 3_600_000, 1)).toEqual({
      day: [
        '24h: 1h 0m worked · 1 turn · since 1/13',
        '24h: 1h 0m worked · 1 turn',
        '24h: 1h 0m · 1 turn',
      ],
      place: 'example/repo · main',
    });
    expect(facts(true, 3_600_000, 1).day[1]).toBe('Recorded: 1h 0m worked · 1 turn');
    // A zero of the record is a zero, never "at least zero".
    expect(facts(true, 0, 0).day.at(-1)).toBe('Recorded: 0m · 0 turns');
  });

  test('the period says how much was recorded, and where it cannot the numbers are lower bounds', () => {
    const figures = (change: Partial<DayFigures>, chars = 80): string | undefined =>
      dayFigures(
        { recordedMs: 70 * 60_000, turns: 0, workedMs: 111 * 60_000, missed: false, ...change },
        chars,
      )?.join(' ');
    expect(figures({ recordedMs: DAY_MS, turns: 1 })).toBe('Last 24h: 1 turn · 1h 51m worked');
    expect(figures({})).toBe('Recorded 1h 10m of 24h: 0 turns · 1h 51m worked');
    expect(figures({}, 42)).toBe('Recorded 1h 10m: 0 turns · 1h 51m worked');
    expect(figures({}, 39)).toBe('Last 24h: ≥0 turns · ≥1h 51m worked');
    expect(figures({}, 30)).toBeUndefined();
    // What was missed of the record itself stays a lower bound in every form.
    expect(figures({ missed: true })).toBe('Recorded 1h 10m of 24h: ≥0 turns · ≥1h 51m worked');
    expect(figures({ recordedMs: DAY_MS, missed: true })).toContain('≥0 turns');
  });
});
