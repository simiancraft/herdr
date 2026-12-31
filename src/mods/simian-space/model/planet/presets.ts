import type { PlanetDefinition } from './definition.ts';
import { oceanPalette, paletteRamp } from './palettes.ts';

const ocean: PlanetDefinition = {
  name: 'Pelagos',
  geometry: { radius: 416 },
  geology: {
    seed: 17,
    seeds: { continents: 17, rock: 149, wind: 73, vapor: 44, pressure: 5 },
    continentSize: 1,
    seaLevel: 0.5,
    ruggedness: 0.124 / 0.35,
    palette: oceanPalette,
  },
  atmosphere: { color: [0.25, 0.55, 1], strength: 0.6 },
  weather: { cloudCover: (1 - 3.738 / 7.4) / (1 + 1 / 7.4), softness: 1 / 7.4 },
  lighting: { direction: [-0.76, -0.46, 0.46] },
};

/** Custom Pelagos derives its light; use profile pelagos-v1 for literal reference parity. */
export const planetPresets: Readonly<
  Record<'ocean' | 'arid' | 'ice' | 'vesper', PlanetDefinition>
> = {
  ocean,
  arid: {
    ...ocean,
    name: 'Sirocco',
    geology: {
      seed: 3801,
      continentSize: 1.7,
      seaLevel: 0.12,
      ruggedness: 0.8,
      palette: paletteRamp(
        [0.1, 0.055, 0.035],
        [0.32, 0.19, 0.1],
        [0.55, 0.28, 0.12],
        [0.96, 0.79, 0.5],
      ),
    },
    weather: { cloudCover: 0.18, softness: 0.17 },
    atmosphere: { color: [1, 0.48, 0.19], strength: 0.25 },
  },
  ice: {
    ...ocean,
    name: 'Nacre',
    geology: {
      seed: 902,
      continentSize: 0.55,
      seaLevel: 0.32,
      ruggedness: 0.9,
      palette: paletteRamp(
        [0.025, 0.12, 0.22],
        [0.16, 0.5, 0.65],
        [0.49, 0.72, 0.79],
        [0.98, 1, 1],
      ),
    },
    weather: { cloudCover: 0.32, softness: 0.12 },
    atmosphere: { color: [0.4, 0.83, 1], strength: 0.4 },
  },
  vesper: {
    ...ocean,
    name: 'Vesper',
    geology: {
      seed: 713,
      continentSize: 0.7,
      seaLevel: 0.63,
      ruggedness: 0.65,
      palette: paletteRamp(
        [0.025, 0.012, 0.065],
        [0.21, 0.085, 0.29],
        [0.45, 0.22, 0.09],
        [0.94, 0.69, 0.4],
      ),
    },
    weather: { cloudCover: 0.49, softness: 0.09 },
    atmosphere: { color: [0.74, 0.32, 0.9], strength: 0.65 },
  },
};
