import { expect, test } from 'bun:test';
import { createFlatTerrainBake } from '../../../../../src/mods/simian-space/model/planet/flat-terrain.ts';
import { planetPresets } from '../../../../../src/mods/simian-space/model/planet/presets.ts';

test('periodic surface and water wrap differences stay within ordinary neighbour differences', () => {
  for (const definition of Object.values(planetPresets)) {
    const job = createFlatTerrainBake(definition, 256, 128, 896, 448, Date.now, 'periodic');
    while (!job.step(1000).done) {
      /* Complete the job. */
    }
    for (const pixels of [job.result(), job.water()]) {
      const differences = new Float64Array(256);
      const maxima = new Uint8Array(256);
      for (let x = 0; x < 256; x++) {
        for (let y = 0; y < 128; y++)
          for (let c = 0; c < 4; c++) {
            const delta = Math.abs(
              (pixels[(y * 256 + x) * 4 + c] ?? 0) -
                (pixels[(y * 256 + ((x + 1) % 256)) * 4 + c] ?? 0),
            );
            differences[x] = (differences[x] ?? 0) + delta;
            maxima[x] = Math.max(maxima[x] ?? 0, delta);
          }
      }
      expect(differences[255]).toBeLessThanOrEqual(Math.max(...differences.slice(0, 255)));
      expect(maxima[255]).toBeLessThanOrEqual(Math.max(...maxima.slice(0, 255)));
    }
  }
});

test('resvg remains the default executor mode for renderer parity', () => {
  const run = (mode?: 'resvg' | 'periodic') => {
    const job = createFlatTerrainBake(planetPresets.ocean, 32, 16, 896, 448, Date.now, mode);
    while (!job.step(1000).done) {
      /* Complete the job. */
    }
    return job.result();
  };
  expect(run()).toEqual(run('resvg'));
  expect(run()).not.toEqual(run('periodic'));
});
