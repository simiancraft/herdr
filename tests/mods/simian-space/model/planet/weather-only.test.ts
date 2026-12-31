import { expect, test } from 'bun:test';
import { createPlanetBake } from '../../../../../src/mods/simian-space/model/planet/bake.ts';
import { planetPresets } from '../../../../../src/mods/simian-space/model/planet/presets.ts';

test('weather-only preparation preserves full-bake cloud bytes and omits terrain output', () => {
  const full = createPlanetBake(planetPresets.ocean, 32);
  const weather = createPlanetBake(planetPresets.ocean, 32, Date.now, { weatherOnly: true });
  while (!full.step(1000).done) {
    /* cooperative completion */
  }
  while (!weather.step(1000).done) {
    /* cooperative completion */
  }
  expect(weather.result().clouds).toEqual(full.result().clouds);
  expect(weather.result().highClouds).toEqual(full.result().highClouds);
  expect(weather.result().surface.length).toBe(0);
  expect(weather.result().water.length).toBe(0);
});
