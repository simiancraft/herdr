import { expect, test } from 'bun:test';
import {
  formatDayProblems,
  formatTooMuchSince,
  formatUnsavedSince,
} from '../../../../../src/mods/simian-space/model/format/history-days.ts';
import type { DayProblem } from '../../../../../src/mods/simian-space/model/history/types.ts';
import { HOUR, localMs } from '../activity/fixtures.ts';

const midnight = localMs(2026, 6, 16);
const unreadable = (days: readonly string[]) =>
  new Map(days.map((day): [string, DayProblem] => [day, 'unreadable']));

test('names the one day that matters, or counts them', () => {
  const from = localMs(2026, 6, 10, 9);
  const to = midnight + 9 * HOUR;
  expect(formatDayProblems(unreadable(['2026-06-12']), from, to)).toBe(
    'The record for Jun 12 cannot be read.',
  );
  expect(formatDayProblems(unreadable(['2026-06-10', '2026-06-16']), from, to)).toBe(
    '2 daily records cannot be read. The latest is Jun 16.',
  );
});

test('days outside the shown time do not matter', () => {
  expect(formatDayProblems(unreadable([]), 0, midnight)).toBeUndefined();
  expect(
    formatDayProblems(unreadable(['2026-06-14']), midnight - 24 * HOUR, midnight),
  ).toBeUndefined();
  // A range that ends at midnight does not touch the new day.
  expect(formatDayProblems(unreadable(['2026-06-16']), midnight - HOUR, midnight)).toBeUndefined();
  expect(formatDayProblems(unreadable(['2026-06-16']), midnight - HOUR, midnight + 1)).toContain(
    'Jun 16',
  );
});

test('tells a part that is missing from a whole day, and an empty file from both', () => {
  const say = (...problems: [string, DayProblem][]) =>
    formatDayProblems(new Map(problems), localMs(2026, 6, 10), midnight);
  expect(say(['2026-06-12', 'partly'])).toBe('Part of the record for Jun 12 cannot be read.');
  expect(say(['2026-06-12', 'empty'])).toBe('The record for Jun 12 was found empty.');
  expect(say(['2026-06-13', 'unreadable'], ['2026-06-12', 'partly'])).toBe(
    '2 daily records are not whole. The latest is Jun 13.',
  );
});

test('a failed save names the time since which nothing is saved, and the day if it is another', () => {
  const since = midnight - HOUR;
  expect(formatUnsavedSince(since, since + HOUR / 2)).toBe(
    'What is recorded since 23:00 cannot be saved.',
  );
  expect(formatUnsavedSince(since, midnight)).toBe(
    'What is recorded since Jun 15, 23:00 cannot be saved.',
  );
  expect(formatTooMuchSince(since, midnight)).toBe(
    'What was recorded from Jun 15, 23:00 on was too much for one file. The oldest of it is lost.',
  );
});
