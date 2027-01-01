import { expect, spyOn, test } from 'bun:test';
import { createFlatTerrainBake } from '../../../../../src/mods/simian-space/model/planet/flat-terrain.ts';
import { planetPresets } from '../../../../../src/mods/simian-space/model/planet/presets.ts';

test('an in-between picture goes after its last use, and none is left at the end', () => {
  const kept = new Set<Map<unknown, unknown>>();
  const original = Map.prototype.set;
  const set = spyOn(Map.prototype, 'set').mockImplementation(function (
    this: Map<unknown, unknown>,
    key: unknown,
    value: unknown,
  ) {
    if (value instanceof Float64Array) kept.add(this);
    return original.call(this, key, value);
  });
  let time = 0;
  try {
    const job = createFlatTerrainBake(
      planetPresets.ocean,
      32,
      16,
      896,
      448,
      () => (time += 0.5),
      'periodic',
      true,
    );
    let most = 0;
    const count = () => [...kept].reduce((sum, pictures) => sum + pictures.size, 0);
    while (!job.step(1).done) most = Math.max(most, count());
    expect(most).toBe(3);
    expect(count()).toBe(0);
  } finally {
    set.mockRestore();
  }
});
