import { describe, expect, test } from 'bun:test';
import { buildSeedList, dateSeed, FIXED_ORDER_SEEDS } from './test-order.ts';

describe('test-order seed helpers', () => {
  test('dateSeed derives a YYYYMMDD integer in UTC', () => {
    expect(dateSeed(new Date('2026-04-09T23:30:00Z'))).toBe(20260409);
    expect(dateSeed(new Date('2026-12-30T00:05:00Z'))).toBe(20261230);
  });

  test('buildSeedList appends the date seed to fixed seeds without duplicates', () => {
    const d = new Date('2026-12-30T12:00:00Z');
    expect(buildSeedList(FIXED_ORDER_SEEDS, d)).toEqual([1, 2, 3, 20261230]);
    expect(buildSeedList([1, 20261230], d)).toEqual([1, 20261230]);
  });
});
