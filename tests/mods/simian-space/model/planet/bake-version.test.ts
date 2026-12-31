import { expect, test } from 'bun:test';
import { createHash } from 'node:crypto';
import {
  bakePlanet,
  PLANET_BAKE_VERSION,
} from '../../../../../src/mods/simian-space/model/planet/bake.ts';
import { bakePlanetSphere } from '../../../../../src/mods/simian-space/model/planet/bake-sphere.ts';
import { planetPresets } from '../../../../../src/mods/simian-space/model/planet/presets.ts';

// Keep old fixtures. New bytes require a new version and a new digest entry.
const fixtures: Readonly<Record<string, string>> = {
  'periodic-1': '0ad5e13b09d3b1c4c59783b470fa8f11b3fdefacab96576a542baac2cba877b6',
};
test('disk bake version pins texture and sphere bytes across all four presets', () => {
  const hash = createHash('sha256');
  for (const definition of Object.values(planetPresets)) {
    for (const [key, value] of Object.entries({
      ...bakePlanet(definition, 32),
      ...bakePlanetSphere(definition, 16),
    })) {
      hash.update(key);
      hash.update(value instanceof Uint8Array ? value : String(value));
    }
  }
  const expected = fixtures[PLANET_BAKE_VERSION];
  if (expected === undefined) throw new Error('Add a digest fixture for the new bake version');
  expect(hash.digest('hex')).toBe(expected);
});
