/**
 * Biome surface color and specular-mask samplers for procedural spheres.
 * Dispatches through a closed lookup table keyed by `GeneratedBodyBiome`.
 */

import { fbm3, noise3, ridged3, smoothstep } from './noise.ts';
import { GENERATED_BIOME_PALETTES, type GeneratedBiomePalette, mixRgb } from './palettes.ts';
import type { GeneratedBodyBiome } from './spec.ts';

export interface SurfaceSample {
  readonly r: number;
  readonly g: number;
  readonly b: number;
  readonly specularMask: number;
}

type BiomeSampler = (
  palette: GeneratedBiomePalette,
  sx: number,
  sy: number,
  sz: number,
  seed: number,
  octaves: number,
) => SurfaceSample;

const BIOME_SAMPLERS: Readonly<Record<GeneratedBodyBiome, BiomeSampler>> = {
  gas: sampleGasBiome,
  verdant: sampleVerdantBiome,
  ocean: sampleOceanBiome,
  arid: sampleAridBiome,
  ice: sampleIceBiome,
};

/** Samples unlit RGB albedo and specular reflectivity on the unit sphere for `biome`. */
export function sampleBiome(
  biome: GeneratedBodyBiome,
  sx: number,
  sy: number,
  sz: number,
  seed: number,
  octaves: number,
): SurfaceSample {
  return BIOME_SAMPLERS[biome](GENERATED_BIOME_PALETTES[biome], sx, sy, sz, seed, octaves);
}

function sampleElevation(
  sx: number,
  sy: number,
  sz: number,
  seed: number,
  octaves: number,
): number {
  const wx = noise3(sx * 1.9 + 3.1, sy * 1.9 - 1.7, sz * 1.9 + 2.3, seed + 31);
  const wy = noise3(sx * 1.9 - 2.4, sy * 1.9 + 4.2, sz * 1.9 - 1.1, seed + 59);
  return fbm3(
    sx * 2.45 + (wx - 0.5) * 0.9,
    sy * 2.45 + (wy - 0.5) * 0.9,
    sz * 2.45 + (wx - wy) * 0.45,
    seed,
    octaves,
  );
}

function sampleGasBiome(
  palette: GeneratedBiomePalette,
  sx: number,
  sy: number,
  sz: number,
  seed: number,
  octaves: number,
): SurfaceSample {
  const warp = noise3(sx * 2.1, sy * 2.1, sz * 2.1, seed + 17);
  const swirl = fbm3(
    sx * 3.8 + warp * 1.2,
    sy * 6.0,
    sz * 3.8 - warp * 1.2,
    seed + 71,
    Math.min(3, octaves),
  );
  const bandCoord = sy * 6.8 + (warp - 0.5) * 2.0 + (swirl - 0.5) * 0.75;
  const band = 0.5 + 0.5 * Math.sin(bandCoord * Math.PI);
  const t = Math.max(0, Math.min(1, band * 0.72 + swirl * 0.28));

  let col: [number, number, number];
  if (t < 0.25) {
    col = mixRgb(palette.deep, palette.shallow, t / 0.25);
  } else if (t < 0.55) {
    col = mixRgb(palette.shallow, palette.low, (t - 0.25) / 0.3);
  } else if (t < 0.82) {
    col = mixRgb(palette.low, palette.high, (t - 0.55) / 0.27);
  } else {
    col = mixRgb(palette.high, palette.peak, (t - 0.82) / 0.18);
  }

  const stormLat = (((seed * 73) % 40) - 20) / 100;
  const stormLon = (((seed * 137) % 100) - 50) / 100;
  const dx = (sx - stormLon * 0.65) * 2.6;
  const dy = (sy - stormLat) * 5.2;
  const stormDist = Math.hypot(dx, dy);
  if (stormDist < 0.55 && sz > 0.15) {
    const stormMix = smoothstep(0.55, 0.12, stormDist);
    col = mixRgb(col, [238, 128, 84], stormMix * 0.65);
  }
  return { r: col[0], g: col[1], b: col[2], specularMask: 0.15 };
}

function sampleVerdantBiome(
  palette: GeneratedBiomePalette,
  sx: number,
  sy: number,
  sz: number,
  seed: number,
  octaves: number,
): SurfaceSample {
  const lat = Math.abs(sy);
  const elev = sampleElevation(sx, sy, sz, seed, octaves);
  const polar = smoothstep(0.76, 0.9, lat + (elev - 0.5) * 0.22);
  let col: [number, number, number];
  let spec = 0;
  if (elev < 0.45) {
    col = mixRgb(palette.deep, palette.shallow, smoothstep(0.22, 0.45, elev));
    spec = 1;
  } else if (elev < 0.51) {
    col = mixRgb(palette.shallow, palette.low, smoothstep(0.45, 0.51, elev));
    spec = 0.2;
  } else if (elev < 0.68) {
    col = mixRgb(palette.low, palette.high, smoothstep(0.51, 0.68, elev));
  } else {
    col = mixRgb(palette.high, palette.peak, smoothstep(0.68, 0.86, elev));
  }
  if (polar > 0) {
    col = mixRgb(col, palette.peak, polar);
    spec = spec * (1 - polar) + 0.3 * polar;
  }
  return { r: col[0], g: col[1], b: col[2], specularMask: spec };
}

function sampleOceanBiome(
  palette: GeneratedBiomePalette,
  sx: number,
  sy: number,
  sz: number,
  seed: number,
  octaves: number,
): SurfaceSample {
  const lat = Math.abs(sy);
  const elev = sampleElevation(sx, sy, sz, seed, octaves);
  const polar = smoothstep(0.84, 0.95, lat + (elev - 0.5) * 0.15);
  let col: [number, number, number];
  let spec = 1;
  if (elev < 0.56) {
    col = mixRgb(palette.deep, palette.shallow, smoothstep(0.25, 0.56, elev));
  } else if (elev < 0.66) {
    col = mixRgb(palette.shallow, palette.low, smoothstep(0.56, 0.66, elev));
    spec = 0.8;
  } else {
    col = mixRgb(palette.high, palette.peak, smoothstep(0.66, 0.82, elev));
    spec = 0.08;
  }
  if (polar > 0) {
    col = mixRgb(col, palette.peak, polar * 0.85);
    spec = 0.35;
  }
  return { r: col[0], g: col[1], b: col[2], specularMask: spec };
}

function sampleAridBiome(
  palette: GeneratedBiomePalette,
  sx: number,
  sy: number,
  sz: number,
  seed: number,
  octaves: number,
): SurfaceSample {
  const elev = sampleElevation(sx, sy, sz, seed, octaves);
  const fine = ridged3(sx * 4.2, sy * 4.2, sz * 4.2, seed + 131, 2);
  const canyon = Math.max(0, Math.min(1, elev * 0.72 + fine * 0.28));
  let col: [number, number, number];
  if (canyon < 0.38) {
    col = mixRgb(palette.deep, palette.shallow, smoothstep(0.18, 0.38, canyon));
  } else if (canyon < 0.62) {
    col = mixRgb(palette.shallow, palette.low, smoothstep(0.38, 0.62, canyon));
  } else if (canyon < 0.8) {
    col = mixRgb(palette.low, palette.high, smoothstep(0.62, 0.8, canyon));
  } else {
    col = mixRgb(palette.high, palette.peak, smoothstep(0.8, 0.94, canyon));
  }
  return { r: col[0], g: col[1], b: col[2], specularMask: 0.05 };
}

function sampleIceBiome(
  palette: GeneratedBiomePalette,
  sx: number,
  sy: number,
  sz: number,
  seed: number,
  octaves: number,
): SurfaceSample {
  const elev = sampleElevation(sx, sy, sz, seed, octaves);
  const crack = ridged3(sx * 5.0, sy * 5.0, sz * 5.0, seed + 211, Math.min(3, octaves));
  const frost = Math.max(0, Math.min(1, elev * 0.65 + (1 - crack) * 0.35));
  let col: [number, number, number];
  if (crack > 0.82) {
    col = mixRgb(palette.deep, palette.shallow, smoothstep(0.95, 0.82, crack));
  } else if (frost < 0.45) {
    col = mixRgb(palette.shallow, palette.low, smoothstep(0.15, 0.45, frost));
  } else if (frost < 0.75) {
    col = mixRgb(palette.low, palette.high, smoothstep(0.45, 0.75, frost));
  } else {
    col = mixRgb(palette.high, palette.peak, smoothstep(0.75, 0.92, frost));
  }
  return { r: col[0], g: col[1], b: col[2], specularMask: 0.55 };
}
