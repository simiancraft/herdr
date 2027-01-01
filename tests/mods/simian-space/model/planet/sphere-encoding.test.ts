import { expect, test } from 'bun:test';
import { createPlanetBake } from '../../../../../src/mods/simian-space/model/planet/bake.ts';
import { createPlanetSphereBake } from '../../../../../src/mods/simian-space/model/planet/bake-sphere.ts';
import { planetPresets } from '../../../../../src/mods/simian-space/model/planet/presets.ts';

test('sphere job yields through every PNG row before completing', () => {
  const size = 32;
  let time = 0;
  const job = createPlanetSphereBake(planetPresets.ocean, size, () => time++);
  // Each one-tick step advances one generator yield. Geometry yields every 16 pixels.
  const geometrySteps = size * (size / 16);
  const pictures = 4;
  let steps = 0;
  while (!job.step(2).done) {
    expect(() => job.result()).toThrow();
    steps++;
  }
  expect(steps).toBeGreaterThan(geometrySteps + pictures * size);
  const result = job.result();
  for (const picture of [result.map, result.light, result.air, result.glint])
    expect(picture.length).toBeGreaterThan(100);
});

test('no slice compresses two pictures, however much time is left', () => {
  // The clock stands still, so only the encoder's own rests can end a slice.
  const sphere = createPlanetSphereBake(planetPresets.ocean, 32, () => 0);
  const textures = createPlanetBake(planetPresets.ocean, 32, () => 0);
  for (const job of [sphere, textures]) {
    let slices = 1;
    while (!job.step(1000).done) slices++;
    // Four pictures with a rest on both sides of each compression.
    expect(slices).toBe(9);
  }
});
