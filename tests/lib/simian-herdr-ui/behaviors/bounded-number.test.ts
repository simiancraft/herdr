import { describe, expect, test } from 'bun:test';
import {
  clamp,
  finiteOr,
  resolvePositive,
} from '../../../../src/lib/simian-herdr-ui/behaviors/bounded-number.ts';

describe('bounded-number', () => {
  test('clamp holds a number between its limits, and the upper limit wins', () => {
    expect(clamp(5, 0, 10)).toBe(5);
    expect(clamp(-1, 0, 10)).toBe(0);
    expect(clamp(11, 0, 10)).toBe(10);
    expect(clamp(Number.POSITIVE_INFINITY, 0, 10)).toBe(10);
    expect(clamp(5, 10, 0)).toBe(0);
    expect(clamp(Number.NaN, 0, 10)).toBeNaN();
  });

  test('finiteOr takes the other number when one is missing or not finite', () => {
    expect(finiteOr(0, 7)).toBe(0);
    expect(finiteOr(undefined, 7)).toBe(7);
    expect(finiteOr(Number.NaN, 7)).toBe(7);
    expect(finiteOr(Number.POSITIVE_INFINITY, 7)).toBe(7);
  });

  test('resolvePositive takes the other number when one is missing, not finite, or not above zero', () => {
    expect(resolvePositive(0.5, 7)).toBe(0.5);
    expect(resolvePositive(0, 7)).toBe(7);
    expect(resolvePositive(-3, 7)).toBe(7);
    expect(resolvePositive(undefined, 7)).toBe(7);
    expect(resolvePositive(Number.NaN, 7)).toBe(7);
    expect(resolvePositive(Number.POSITIVE_INFINITY, 7)).toBe(7);
  });
});
