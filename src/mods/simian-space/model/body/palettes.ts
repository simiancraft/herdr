/**
 * Biome color ramps, atmosphere hues, and ring colors for generated bodies.
 */

import type { GeneratedBodyBiome } from './spec.ts';

type Rgb = readonly [number, number, number];

export interface GeneratedBiomePalette {
  readonly label: string;
  readonly deep: Rgb;
  readonly shallow: Rgb;
  readonly low: Rgb;
  readonly high: Rgb;
  readonly peak: Rgb;
  readonly rim: Rgb;
  readonly ringOuter: Rgb;
  readonly ringInner: Rgb;
  readonly specularStrength: number;
}

export const GENERATED_BIOME_PALETTES: Readonly<Record<GeneratedBodyBiome, GeneratedBiomePalette>> =
  {
    verdant: {
      label: 'Verdant',
      deep: [15, 45, 86],
      shallow: [32, 128, 152],
      low: [52, 136, 76],
      high: [148, 146, 84],
      peak: [232, 238, 244],
      rim: [98, 212, 255],
      ringOuter: [217, 202, 165],
      ringInner: [143, 180, 201],
      specularStrength: 0.42,
    },
    arid: {
      label: 'Arid',
      deep: [96, 36, 24],
      shallow: [148, 62, 36],
      low: [196, 102, 56],
      high: [228, 162, 102],
      peak: [245, 214, 168],
      rim: [255, 184, 122],
      ringOuter: [223, 194, 157],
      ringInner: [158, 117, 92],
      specularStrength: 0.08,
    },
    ocean: {
      label: 'Ocean',
      deep: [10, 34, 78],
      shallow: [18, 108, 168],
      low: [42, 186, 196],
      high: [56, 74, 88],
      peak: [204, 224, 232],
      rim: [94, 234, 212],
      ringOuter: [165, 216, 232],
      ringInner: [93, 158, 196],
      specularStrength: 0.65,
    },
    ice: {
      label: 'Ice',
      deep: [44, 72, 108],
      shallow: [104, 148, 188],
      low: [176, 212, 236],
      high: [218, 236, 248],
      peak: [246, 251, 255],
      rim: [186, 230, 253],
      ringOuter: [219, 234, 254],
      ringInner: [147, 197, 253],
      specularStrength: 0.34,
    },
    gas: {
      label: 'Gas',
      deep: [78, 66, 98],
      shallow: [146, 94, 72],
      low: [204, 134, 82],
      high: [236, 194, 138],
      peak: [250, 234, 198],
      rim: [249, 199, 132],
      ringOuter: [235, 210, 170],
      ringInner: [181, 141, 103],
      specularStrength: 0.12,
    },
  };

export function mixRgb(a: Rgb, b: Rgb, t: number): [number, number, number] {
  const k = Math.max(0, Math.min(1, t));
  return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
}
