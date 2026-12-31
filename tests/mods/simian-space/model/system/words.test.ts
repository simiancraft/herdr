import { describe, expect, test } from 'bun:test';
import {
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
    expect(
      planetFacts({ day: undefined, sinceMs: null, nowMs: NOW, repository: null, branch: null }),
    ).toEqual(['Day not recorded · start unknown', 'Repository not known']);
  });

  test('marks a lower bound and dates a start of another day', () => {
    const [first, second] = planetFacts({
      day: {
        working: [],
        turns: [],
        waiting: [],
        partial: new Set(),
        known: true,
        atLeast: true,
        workedMs: 3_600_000,
        turnCount: 1,
      },
      sinceMs: new Date(2026, 0, 13, 9).getTime(),
      nowMs: NOW,
      repository: 'example/repo',
      branch: 'main',
    });
    expect(first).toBe('24h: ≥1h 0m · ≥1 turn · since 1/13');
    expect(second).toBe('example/repo · main');
  });
});
