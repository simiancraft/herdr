import { expect, test } from 'bun:test';
import {
  groupMoments,
  momentsInWindow,
} from '../../../../../src/mods/simian-space/model/activity/moments.ts';
import { MINUTE } from './fixtures.ts';

const axis = { fromMs: 0, toMs: 100 * MINUTE };
const at = (minutes: number, key = `m${minutes}`) => ({ key, atMs: minutes * MINUTE });

test('combines moments closer than the smallest distance into one mark with a count', () => {
  const moments = [at(30), at(0), at(1), at(2), at(10), at(10.5), at(120)];
  const groups = groupMoments(moments, axis, 100, 3);
  expect(groups.map((g) => [g.x, g.count, g.keys])).toEqual([
    [0, 3, ['m0', 'm1', 'm2']],
    [10, 2, ['m10', 'm10.5']],
    [30, 1, ['m30']],
  ]);
  expect(groups[1]).toMatchObject({ fromMs: 10 * MINUTE, toMs: 10.5 * MINUTE });
  for (let i = 1; i < groups.length; i += 1) {
    expect((groups[i]?.x ?? 0) - (groups[i - 1]?.x ?? 0)).toBeGreaterThanOrEqual(3);
  }
  expect(groupMoments(moments, axis, 1000, 6).map((g) => g.count)).toEqual([1, 1, 1, 2, 1]);
  expect(groupMoments(moments, axis, 0, 3)).toEqual([]);
});

test('finds the moments inside a window, both ends included', () => {
  const sorted = [at(1), at(2), at(3), at(4)];
  expect(momentsInWindow(sorted, 2 * MINUTE, 3 * MINUTE).map((m) => m.key)).toEqual(['m2', 'm3']);
  expect(momentsInWindow(sorted, 0, 10 * MINUTE)).toBe(sorted);
  expect(momentsInWindow(sorted, 5 * MINUTE, 9 * MINUTE)).toEqual([]);
});
