import { expect, test } from 'bun:test';
import { momentsInWindow } from '../../../../../src/mods/simian-space/model/activity/moments.ts';
import { MINUTE } from './fixtures.ts';

const at = (minutes: number, key = `m${minutes}`) => ({ key, atMs: minutes * MINUTE });

test('finds the moments inside a window, both ends included', () => {
  const sorted = [at(1), at(2), at(3), at(4)];
  expect(momentsInWindow(sorted, 2 * MINUTE, 3 * MINUTE).map((m) => m.key)).toEqual(['m2', 'm3']);
  expect(momentsInWindow(sorted, 0, 10 * MINUTE)).toBe(sorted);
  expect(momentsInWindow(sorted, 5 * MINUTE, 9 * MINUTE)).toEqual([]);
});
