import { describe, expect, test } from 'bun:test';
import {
  type ChartMark,
  markOutlines,
} from '../../../../src/lib/simian-herdr-ui/behaviors/mark-geometry.ts';

const SHAPES = ['circle', 'square', 'diamond', 'triangle-up', 'triangle-down', 'ring'] as const;
const MARKS: readonly ChartMark[] = SHAPES.flatMap((shape) => [shape, `${shape}-hollow`] as const);

describe('behaviors/mark-geometry', () => {
  test('all twelve marks differ from each other without color', () => {
    const drawn = MARKS.map((mark) => JSON.stringify(markOutlines(mark, 0, 0, 5)));
    expect(MARKS.length).toBe(12);
    expect(new Set(drawn).size).toBe(12);
  });

  test('every mark stands on its centre and stays near its radius, borders included', () => {
    for (const mark of MARKS) {
      for (const { points, border } of markOutlines(mark, 40, 30, 5)) {
        const xs = points.map(([x]) => x);
        expect((Math.min(...xs) + Math.max(...xs)) / 2).toBeCloseTo(40);
        for (const [x, y] of points) {
          expect(Math.hypot(x - 40, y - 30) + (border * 5) / 2).toBeLessThanOrEqual(5 * 1.45);
        }
      }
    }
  });

  test('a full mark is one solid outline, a hollow one is a border', () => {
    for (const shape of ['circle', 'square', 'diamond', 'triangle-up', 'triangle-down'] as const) {
      expect(markOutlines(shape, 0, 0, 5).map(({ solid }) => solid)).toEqual([true]);
      expect(markOutlines(`${shape}-hollow`, 0, 0, 5).map(({ solid }) => solid)).toEqual([false]);
    }
  });
});
