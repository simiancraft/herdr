import { describe, expect, test } from 'bun:test';
import {
  computeNiceLinearDomain,
  createLinearScale,
} from '../../../../src/lib/simian-herdr-ui/behaviors/value-axis.ts';

describe('value-axis', () => {
  test('a round range covers the values, and a scale puts a value in its place', () => {
    const domain = computeNiceLinearDomain([12, 47, 79], { includeZero: true, tickCount: 5 });
    expect(domain.min).toBe(0);
    expect(domain.max).toBe(80);
    expect(domain.ticks).toEqual([0, 20, 40, 60, 80]);

    const domain50 = computeNiceLinearDomain([12, 47, 83], { includeZero: true, tickCount: 5 });
    expect(domain50.ticks).toEqual([0, 50, 100]);

    const scale = createLinearScale(0, 100, 200, 0);
    expect(scale(25)).toBe(150);
  });
});
