import { expect, test } from 'bun:test';
import { createPlanetSphereBake } from '../../../../../src/mods/simian-space/model/planet/bake-sphere.ts';
import { planetPresets } from '../../../../../src/mods/simian-space/model/planet/presets.ts';

test('sphere job yields through every PNG row before completing', () => {
  const size = 32;
  let time = 0;
  const job = createPlanetSphereBake(planetPresets.ocean, size, () => time++);
  // Each one-tick step advances one generator yield. Geometry yields every 16 pixels.
  const geometrySteps = size * (size / 16);
  for (let step = 0; step < geometrySteps + 1 + size; step++) {
    expect(job.step(2).done).toBe(false);
    expect(() => job.result()).toThrow();
  }
  expect(job.step(2).done).toBe(true);
  expect(job.result().map.length).toBeGreaterThan(size * size * 4);
});
