import { describe, expect, test } from 'bun:test';
import {
  clusterTickMoments,
  findNearestCluster,
} from '../../../../src/lib/simian-herdr-ui/behaviors/tick-geometry.ts';
import { randomNumbers } from '../random.ts';

const OPTIONS = {
  left: 0,
  width: 100,
  minGap: 2,
  steps: 3,
  countRoom: (digits: number) => 4 + digits * 7,
};
const DOMAIN = { min: 0, max: 100 };

function moments(...ats: readonly number[]) {
  return ats.map((at, index) => ({ id: `m${index}`, at, label: `Moment ${index}` }));
}

describe('behaviors/tick-geometry', () => {
  test('merges ticks closer than the least gap and counts them', () => {
    const ticks = clusterTickMoments(moments(50, 10, 11, 90, 140), DOMAIN, OPTIONS);
    expect(ticks.map(({ x, count, ids }) => ({ x, count, ids }))).toEqual([
      { x: 10.5, count: 2, ids: ['m1', 'm2'] },
      { x: 50, count: 1, ids: ['m0'] },
      { x: 90, count: 1, ids: ['m3'] },
    ]);
  });

  test('a long run of close moments does not collapse into one tick', () => {
    const run = Array.from({ length: 60 }, (_unused, index) => 20 + index);
    const ticks = clusterTickMoments(moments(...run), DOMAIN, OPTIONS);
    expect(ticks.length).toBe(20);
  });

  test('no moment is lost and no two ticks stand closer than the least gap', () => {
    const random = randomNumbers(23);
    for (let round = 0; round < 100; round += 1) {
      const ats = Array.from({ length: Math.floor(random() * 80) }, () => random() * 120 - 10);
      const ticks = clusterTickMoments(moments(...ats), DOMAIN, OPTIONS);
      const inside = ats.filter((at) => at >= 0 && at <= 100).length;
      expect(ticks.reduce((sum, tick) => sum + tick.count, 0)).toBe(inside);
      expect(new Set(ticks.flatMap((tick) => tick.ids)).size).toBe(inside);
      ticks.forEach((tick, index) => {
        const before = ticks[index - 1];
        if (before !== undefined) expect(tick.x - before.x).toBeGreaterThanOrEqual(2 - 1e-9);
      });
    }
  });

  test('weights pick a height relative to the heaviest; without weights all have the full height', () => {
    const weighted = moments(10, 20, 30, 40).map((moment, index) => ({
      ...moment,
      weight: [1, 5, 9, undefined][index],
    }));
    expect(clusterTickMoments(weighted, DOMAIN, OPTIONS).map((tick) => tick.step)).toEqual([
      1, 2, 3, 1,
    ]);
    expect(clusterTickMoments(moments(10, 20), DOMAIN, OPTIONS).map((tick) => tick.step)).toEqual([
      3, 3,
    ]);
  });

  test('shows a count only where it fits before the next tick or the end', () => {
    const ticks = clusterTickMoments(moments(10, 10, 15, 50, 50, 99, 99), DOMAIN, OPTIONS);
    expect(ticks.map((tick) => tick.showCount)).toEqual([false, false, true, false]);
  });

  test('finds the nearest tick within reach', () => {
    const ticks = clusterTickMoments(moments(10, 50), DOMAIN, OPTIONS);
    expect(findNearestCluster(ticks, 14, 8)).toBe(0);
    expect(findNearestCluster(ticks, 44, 8)).toBe(1);
    expect(findNearestCluster(ticks, 30, 8)).toBe(-1);
    expect(findNearestCluster([], 30, 8)).toBe(-1);
  });
});
