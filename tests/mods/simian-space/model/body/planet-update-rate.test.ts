import { expect, test } from 'bun:test';
import { planetUpdateRate } from '../../../../../src/mods/simian-space/model/body/planet-update-rate.ts';

test('scales picture frequency linearly by drawn size', () => {
  for (const [size, rate] of [
    [32, 8],
    [74, 11],
    [86, 11.857142857],
    [96, 12.571428571],
    [98, 12.714285714],
    [256, 24],
  ]) {
    expect(planetUpdateRate(size ?? 0)).toBeCloseTo(rate ?? 0, 7);
  }
});
test('holds the endpoints outside the supported sizes', () => {
  expect(planetUpdateRate(0)).toBe(8);
  expect(planetUpdateRate(512)).toBe(24);
  expect(planetUpdateRate(Number.NaN)).toBe(8);
});
