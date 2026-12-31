import { describe, expect, test } from 'bun:test';
import { computeNiceLinearDomain } from '../../../../src/lib/simian-herdr-ui/behaviors/chart-geometry.ts';

const HIGHEST = [0, 1, 2, 3, 7, 92] as const;

describe('computeNiceLinearDomain integer option', () => {
  for (const highest of HIGHEST) {
    test(`highest value ${highest} yields whole ticks`, () => {
      const values = [0, highest, 0];
      const result = computeNiceLinearDomain(values, { integer: true });
      expect(result.min).toBeLessThanOrEqual(0);
      expect(result.max).toBeGreaterThanOrEqual(highest);
      expect(Number.isInteger(result.step)).toBe(true);
      expect(result.step).toBeGreaterThanOrEqual(1);
      for (const tick of result.ticks) {
        expect(Number.isInteger(tick)).toBe(true);
      }
      expect(result.ticks).toContain(0);
    });
  }

  test('all-zero counts keep a whole axis', () => {
    const result = computeNiceLinearDomain([0, 0, 0], { integer: true });
    expect(result.min).toBe(0);
    expect(result.step).toBeGreaterThanOrEqual(1);
    for (const tick of result.ticks) expect(Number.isInteger(tick)).toBe(true);
  });

  test('without the option a highest value of 1 keeps fractional ticks', () => {
    const result = computeNiceLinearDomain([0, 1]);
    expect(result.step).toBe(0.5);
    expect(result.ticks).toEqual([0, 0.5, 1]);
  });
});
