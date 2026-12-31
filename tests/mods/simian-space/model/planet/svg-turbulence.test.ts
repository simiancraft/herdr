import { expect, test } from 'bun:test';
import { createFlatTerrainBake } from '../../../../../src/mods/simian-space/model/planet/flat-terrain.ts';
import { planetPresets } from '../../../../../src/mods/simian-space/model/planet/presets.ts';
import { createSvgTurbulence } from '../../../../../src/mods/simian-space/model/planet/svg-turbulence.ts';

test('matches compiled SVG specification reference C values', () => {
  const sample = createSvgTurbulence(17);
  const reference = [
    0.45000811317602069, 0.5056047816734609, 0.30293254635803091, 0.59194091974030982,
  ];
  for (let c = 0; c < 4; c++)
    expect(sample(c, 123.25, 87.5, 0.0055, 0.0055, 8, true, 896, 448)).toBeCloseTo(
      reference[c] ?? 0,
      13,
    );
});
test('stitching joins both axes and terrain execution is deterministic', () => {
  const sample = createSvgTurbulence(17);
  for (const fractal of [true, false])
    for (let c = 0; c < 4; c++) {
      expect(sample(c, 0, 87.5, 0.0055, 0.0055, 8, fractal, 896, 448)).toBeCloseTo(
        sample(c, 896, 87.5, 0.0055, 0.0055, 8, fractal, 896, 448),
        12,
      );
      expect(sample(c, 123.25, 0, 0.0055, 0.0055, 8, fractal, 896, 448)).toBeCloseTo(
        sample(c, 123.25, 448, 0.0055, 0.0055, 8, fractal, 896, 448),
        12,
      );
    }
  const run = () => {
    const job = createFlatTerrainBake(planetPresets.ocean, 32, 16);
    while (!job.step(1000).done) {}
    return job.result();
  };
  expect(run()).toEqual(run());
});

test('resvg raster tile origin and corner coordinates match captured alpha samples', () => {
  const sample = createSvgTurbulence(17);
  expect(Math.round(255 * sample(3, 123, 87, 0.0055, 0.0055, 1))).toBe(162);
  expect(
    Math.round(255 * sample(3, 123 * 3.5, 87 * 3.5, 0.0055, 0.0055, 8, true, 256, 128, 123, 87)),
  ).toBe(85);
  const zero = createSvgTurbulence(0);
  expect(
    Math.round(255 * zero(3, 123 * 3.5, 87 * 3.5, 0.0055, 0.0055, 8, true, 256, 128, 123, 87)),
  ).toBe(114);
});
