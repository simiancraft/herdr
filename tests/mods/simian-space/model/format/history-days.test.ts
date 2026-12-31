import { expect, test } from 'bun:test';
import { formatUnreadableDays } from '../../../../../src/mods/simian-space/model/format/history-days.ts';
import { HOUR, localMs } from '../activity/fixtures.ts';

const midnight = localMs(2026, 6, 16);

test('names the one day that matters, or counts them', () => {
  const from = localMs(2026, 6, 10, 9);
  const to = midnight + 9 * HOUR;
  expect(formatUnreadableDays(['2026-06-12'], from, to)).toBe(
    'The record for Jun 12 cannot be read.',
  );
  expect(formatUnreadableDays(['2026-06-10', '2026-06-16'], from, to)).toBe(
    '2 daily records cannot be read. The latest is Jun 16.',
  );
});

test('days outside the shown time do not matter', () => {
  expect(formatUnreadableDays([], 0, midnight)).toBeUndefined();
  expect(formatUnreadableDays(['2026-06-14'], midnight - 24 * HOUR, midnight)).toBeUndefined();
  // A range that ends at midnight does not touch the new day.
  expect(formatUnreadableDays(['2026-06-16'], midnight - HOUR, midnight)).toBeUndefined();
  expect(formatUnreadableDays(['2026-06-16'], midnight - HOUR, midnight + 1)).toContain('Jun 16');
});
