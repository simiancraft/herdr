import { color, type PlanetDefinition, range, type SeedRole } from './definition.ts';
import { resolveLighting } from './lighting.ts';
import { paletteTables } from './palettes.ts';
import { warpTable } from './profile.ts';

export function resolvePlanet(definition: PlanetDefinition) {
  const { geology, weather, atmosphere } = definition;
  const radius = range(definition.geometry.radius, 64, 432, 'Radius');
  const scale = radius / 416;
  const master = seed(geology.seed);
  const roles = ['continents', 'rock', 'wind', 'vapor', 'pressure'] as const;
  const seeds = Object.fromEntries(
    roles.map((role) => [role, seed(geology.seeds?.[role] ?? roleSeed(master, role))]),
  ) as Record<SeedRole, number>;
  const continentSize = range(geology.continentSize, 0.25, 4, 'Continent size');
  const ruggedness = range(geology.ruggedness, 0, 1, 'Ruggedness');
  const seaLevel = range(geology.seaLevel, 0, 1, 'Sea level');
  if (geology.palette.length !== 41) throw new RangeError('Palette needs 41 RGB samples');
  const palette = geology.palette.map(color);
  const cover = range(weather.cloudCover, 0, 1, 'Cloud cover');
  const softness = range(weather.softness, 0.02, 0.5, 'Cloud softness');
  // Cover shifts onset, while softness controls the distance to saturation.
  const onset = 1 - cover * (1 + softness);
  const gain = 1 / softness;
  const bias = -onset * gain;
  const heightBias = -0.875 + 0.5 - seaLevel;
  const heightRow = `0 0 0 2.45 ${heightBias}`;
  return {
    name: definition.name,
    scale,
    seeds,
    geometry: {
      size: 896,
      center: 448,
      radius,
      near: 448 - radius,
      far: 448 + radius,
      projectionScale: 2 * radius * 0.365,
    },
    warp: warpTable(),
    continentFrequency: String(0.0055 / continentSize / scale),
    rockFrequency: String(0.056 / scale),
    rockMix: ruggedness * 0.35,
    heightMatrix: `${heightRow} ${heightRow} ${heightRow} 0 0 0 0 1`,
    palette: paletteTables(palette),
    frequencies: {
      wind: `${0.005 / scale} ${0.007 / scale}`,
      vapor: `${0.039 / scale} ${0.095 / scale}`,
      pressure: `${0.006 / scale} ${0.013 / scale}`,
    },
    lengths: {
      wisps: 178 * scale,
      fronts: 190 * scale,
      globeBlur: 0.62 * scale,
      lightBlur: 3.4 * scale,
      // Directions come in 256 steps, which the sharp highlight turns into a grid; this hides it.
      glintBlur: 9 * scale,
    },
    cloud: { onset, saturation: onset + softness, gain, bias },
    light: resolveLighting(definition.lighting.direction, scale),
    atmosphere: {
      color: color(atmosphere.color),
      amplitude: atmosphere.color.map((v) => v * atmosphere.strength * 2),
      offset: atmosphere.color.map((v) => v * atmosphere.strength * 0.12),
      strength: range(atmosphere.strength, 0, 1, 'Atmosphere strength'),
    },
  };
}

export type ResolvedPlanet = ReturnType<typeof resolvePlanet>;

function seed(value: number): number {
  range(value, 0, 2147483646, 'Seed');
  if (!Number.isInteger(value)) throw new RangeError('Seed must be an integer');
  return value;
}

/** FNV-1a over decimal master seed, colon, and role; independent of role order. */
function roleSeed(master: number, role: SeedRole): number {
  let hash = 2166136261;
  for (const character of `${master}:${role}`) {
    hash = Math.imul(hash ^ character.charCodeAt(0), 16777619) >>> 0;
  }
  return hash % 2147483647;
}
