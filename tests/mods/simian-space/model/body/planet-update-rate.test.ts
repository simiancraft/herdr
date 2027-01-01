import { expect, test } from 'bun:test';
import { planetUpdateRate } from '../../../../../src/mods/simian-space/model/body/planet-update-rate.ts';

test('the surface of every disk moves half a pixel from picture to picture', () => {
  for (const diameter of [12, 17, 30, 54, 94, 114]) {
    const pixelsPerSecond = (Math.PI * diameter) / 60;
    expect(pixelsPerSecond / planetUpdateRate(diameter)).toBeCloseTo(0.5, 7);
  }
});
test('a large disk takes longer steps instead of more than 12 pictures a second', () => {
  for (const diameter of [115, 256, 501]) expect(planetUpdateRate(diameter)).toBe(12);
});
test('the smallest disks still turn', () => {
  for (const diameter of [0, 4, Number.NaN]) expect(planetUpdateRate(diameter)).toBe(1);
});
