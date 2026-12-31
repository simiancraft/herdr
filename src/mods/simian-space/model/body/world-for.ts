/**
 * Deterministic identity-to-world generator (`worldFor(seed)`).
 * Maps any stable numeric or string identity seed into a validated `PlanetDefinition`
 * derived from one of the four preset world families, varying per-role seeds, continent
 * size, sea level, ruggedness, cloud cover, cloud softness, palette hue/tint, and
 * matching atmosphere glow inside the generator's validated ranges.
 *
 * Stays outside `model/planet/` and accesses preset shapes only through `svg-planet-adapter.ts`.
 */

import {
  getPresetPlanetDefinition,
  type PlanetDefinition,
  type RGB,
  type SeedRole,
  SVG_SEEDED_PAGE_SIZE,
  type SvgPlanetDefinition,
  type SvgPlanetWorldId,
} from './svg-planet-adapter.ts';

const WORLD_FAMILIES: readonly SvgPlanetWorldId[] = ['ocean', 'arid', 'ice', 'vesper'];
const MAX_GENERATOR_SEED = 2147483645;
const DISTINCT_LOAD_BASE_SEED = 1001;

interface FamilyTraitRanges {
  readonly continentSize: readonly [number, number];
  readonly seaLevel: readonly [number, number];
  readonly ruggedness: readonly [number, number];
  readonly cloudCover: readonly [number, number];
  readonly softness: readonly [number, number];
  readonly atmoStrength: readonly [number, number];
  readonly waterHueDeg: number;
  readonly landHueDeg: number;
}

const FAMILY_RANGES: Readonly<Record<SvgPlanetWorldId, FamilyTraitRanges>> = {
  ocean: {
    continentSize: [0.55, 1.85],
    seaLevel: [0.34, 0.64],
    ruggedness: [0.22, 0.78],
    cloudCover: [0.16, 0.47],
    softness: [0.09, 0.2],
    atmoStrength: [0.36, 0.72],
    waterHueDeg: 22,
    landHueDeg: 26,
  },
  arid: {
    continentSize: [0.85, 2.35],
    seaLevel: [0.06, 0.26],
    ruggedness: [0.42, 0.92],
    cloudCover: [0.05, 0.26],
    softness: [0.11, 0.24],
    atmoStrength: [0.18, 0.46],
    waterHueDeg: 18,
    landHueDeg: 20,
  },
  ice: {
    continentSize: [0.45, 1.55],
    seaLevel: [0.2, 0.52],
    ruggedness: [0.48, 0.92],
    cloudCover: [0.12, 0.38],
    softness: [0.09, 0.2],
    atmoStrength: [0.28, 0.6],
    waterHueDeg: 22,
    landHueDeg: 18,
  },
  vesper: {
    continentSize: [0.5, 1.65],
    seaLevel: [0.42, 0.72],
    ruggedness: [0.34, 0.86],
    cloudCover: [0.18, 0.47],
    softness: [0.08, 0.18],
    atmoStrength: [0.38, 0.74],
    waterHueDeg: 24,
    landHueDeg: 22,
  },
};

/**
 * Pure deterministic world generator: turns any stable integer or string identity seed into a
 * valid `PlanetDefinition` whose traits and shifted palette pass the generator's validation.
 */
export function worldFor(seed: number | string): PlanetDefinition {
  return buildWorldForSeed(seed).definition;
}

/** Wraps `worldFor(seed)` into an `SvgPlanetDefinition` ready for `SvgPlanetAssetStore`. */
export function seededSvgPlanetDefinition(seed: number | string): SvgPlanetDefinition {
  const { family, normalizedSeed, definition } = buildWorldForSeed(seed);
  const key =
    typeof seed === 'string' ? `id-${normalizedSeed.toString(16)}` : `seed-${normalizedSeed}`;
  const label =
    typeof seed === 'string'
      ? `${definition.name}`
      : `#${normalizedSeed} · ${getPresetPlanetDefinition(family).name}`;
  return {
    world: family,
    key,
    label,
    seed: normalizedSeed,
    planet: definition,
  };
}

/** Builds a page of `count` (default 12) distinct seeded world definitions for `startSeed..startSeed+count-1`. */
export function buildSeededWorldPage(
  startSeed: number,
  count: number = SVG_SEEDED_PAGE_SIZE,
): readonly SvgPlanetDefinition[] {
  const base = Math.max(1, Math.trunc(Number.isFinite(startSeed) ? startSeed : 1));
  const safeCount = Math.max(0, Math.trunc(count));
  const out: SvgPlanetDefinition[] = [];
  for (let i = 0; i < safeCount; i += 1) {
    out.push(seededSvgPlanetDefinition(base + i));
  }
  return out;
}

/** Builds `count` distinct seeded world definitions for the SVG load test (`1`, `20`, or `200`). */
export function buildDistinctLoadTestDefinitions(
  count: number,
  baseSeed: number = DISTINCT_LOAD_BASE_SEED,
): readonly SvgPlanetDefinition[] {
  return buildSeededWorldPage(baseSeed, count);
}

function buildWorldForSeed(seed: number | string): {
  readonly family: SvgPlanetWorldId;
  readonly normalizedSeed: number;
  readonly definition: PlanetDefinition;
} {
  const normalizedSeed = normalizeSeed(seed);
  const rng = createSplitMix(normalizedSeed ^ 0x9e3779b9);

  // Rotate family across consecutive seeds while hashing strings uniformly across all four families.
  const familyIndex = Math.abs(normalizedSeed - 1) % WORLD_FAMILIES.length;
  const family = WORLD_FAMILIES[familyIndex] ?? 'ocean';
  const base = getPresetPlanetDefinition(family);
  const ranges = FAMILY_RANGES[family];

  const masterSeed = nextIntSeed(rng);
  const roles: readonly SeedRole[] = ['continents', 'rock', 'wind', 'vapor', 'pressure'];
  const roleSeeds = {} as Record<SeedRole, number>;
  for (const role of roles) {
    roleSeeds[role] = nextIntSeed(rng);
  }

  const continentSize = round4(lerpRange(ranges.continentSize, rng()));
  const seaLevel = round4(lerpRange(ranges.seaLevel, rng()));
  const ruggedness = round4(lerpRange(ranges.ruggedness, rng()));
  const cloudCover = round4(lerpRange(ranges.cloudCover, rng()));
  const softness = round4(lerpRange(ranges.softness, rng()));
  const atmoStrength = round4(lerpRange(ranges.atmoStrength, rng()));

  const sharedHueBias = rng() * 2 - 1;
  const waterHueShift = (sharedHueBias * 0.6 + (rng() * 2 - 1) * 0.4) * ranges.waterHueDeg;
  const landHueShift = (sharedHueBias * 0.6 + (rng() * 2 - 1) * 0.4) * ranges.landHueDeg;
  const satScale = 0.86 + rng() * 0.22;
  const valScale = 0.9 + rng() * 0.16;

  const palette: RGB[] = base.geology.palette.map((rgb, idx) => {
    const isWater = idx <= 17;
    // Keep bright polar/high-summit snow caps close to neutral white.
    const summitFade = idx >= 37 ? 1 - (idx - 36) * 0.2 : 1;
    const hueDeg = (isWater ? waterHueShift : landHueShift) * summitFade;
    const sat = 1 + (satScale - 1) * summitFade;
    const val = 1 + (valScale - 1) * summitFade;
    return shiftRgb(rgb, hueDeg, sat, val);
  });

  const atmoHueShift = (waterHueShift * 0.6 + landHueShift * 0.4) * 0.85;
  const atmoColor = shiftRgb(base.atmosphere.color, atmoHueShift, 1.0, 1.0);

  const definition: PlanetDefinition = {
    name: `${base.name} #${normalizedSeed}`,
    geometry: { radius: base.geometry.radius },
    geology: {
      seed: masterSeed,
      seeds: roleSeeds,
      continentSize,
      seaLevel,
      ruggedness,
      palette,
    },
    atmosphere: {
      color: atmoColor,
      strength: atmoStrength,
    },
    weather: {
      cloudCover,
      softness,
    },
    lighting: {
      direction: base.lighting.direction,
    },
  };

  return { family, normalizedSeed, definition };
}

function normalizeSeed(seed: number | string): number {
  if (typeof seed === 'string') {
    let hash = 2166136261;
    for (let i = 0; i < seed.length; i += 1) {
      hash ^= seed.charCodeAt(i);
      hash = Math.imul(hash, 16777619) >>> 0;
    }
    return (hash % MAX_GENERATOR_SEED) + 1;
  }
  if (!Number.isFinite(seed)) return 1;
  const n = Math.abs(Math.trunc(seed));
  return n % MAX_GENERATOR_SEED;
}

function createSplitMix(initial: number): () => number {
  let state = initial >>> 0;
  return () => {
    state = (state + 0x9e3779b9) >>> 0;
    let z = state;
    z = Math.imul(z ^ (z >>> 16), 0x85ebca6b) >>> 0;
    z = Math.imul(z ^ (z >>> 13), 0xc2b2ae35) >>> 0;
    z = (z ^ (z >>> 16)) >>> 0;
    return z / 4294967296;
  };
}

function nextIntSeed(rng: () => number): number {
  return Math.max(1, Math.min(MAX_GENERATOR_SEED, Math.floor(rng() * MAX_GENERATOR_SEED) + 1));
}

function lerpRange(pair: readonly [number, number], t: number): number {
  return pair[0] + (pair[1] - pair[0]) * clamp01(t);
}

function clamp01(value: number): number {
  if (value <= 0) return 0;
  if (value >= 1) return 1;
  return value;
}

function round4(value: number): number {
  return Math.round(value * 10000) / 10000;
}

/** Shifts an RGB triplet cleanly in HSV space and clamps every output channel to `[0, 1]`. */
function shiftRgb(rgb: RGB, hueDeltaDeg: number, satMul: number, valMul: number): RGB {
  const r = clamp01(rgb[0]);
  const g = clamp01(rgb[1]);
  const b = clamp01(rgb[2]);
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const delta = max - min;

  let h = 0;
  if (delta > 1e-6) {
    if (max === r) h = (((g - b) / delta) % 6) * 60;
    else if (max === g) h = ((b - r) / delta + 2) * 60;
    else h = ((r - g) / delta + 4) * 60;
  }
  if (h < 0) h += 360;

  const s = max > 1e-6 ? delta / max : 0;
  const v = max;

  const nh = (((h + hueDeltaDeg) % 360) + 360) % 360;
  const ns = clamp01(s * satMul);
  const nv = clamp01(v * valMul);

  const c = nv * ns;
  const x = c * (1 - Math.abs(((nh / 60) % 2) - 1));
  const m = nv - c;

  let rr = 0;
  let gg = 0;
  let bb = 0;
  if (nh < 60) {
    rr = c;
    gg = x;
  } else if (nh < 120) {
    rr = x;
    gg = c;
  } else if (nh < 180) {
    gg = c;
    bb = x;
  } else if (nh < 240) {
    gg = x;
    bb = c;
  } else if (nh < 300) {
    rr = x;
    bb = c;
  } else {
    rr = c;
    bb = x;
  }

  return [round4(clamp01(rr + m)), round4(clamp01(gg + m)), round4(clamp01(bb + m))];
}
