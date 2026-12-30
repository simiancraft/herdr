/**
 * Pure registry of Spaces Plus artwork and SVG icon paths under `mods/spaces-plus/`.
 * Zero `herdr` or `gpui-kit` imports so `bun test` can verify every file exists on disk.
 */

export const ART = {
  sky: 'mods/spaces-plus/sky.jpg',
  galaxy: 'mods/spaces-plus/galaxy.webp',
  system: 'mods/spaces-plus/system.png',
  orbit: 'mods/spaces-plus/orbit.svg',
  orbitDashed: 'mods/spaces-plus/orbit-dashed.svg',
  galaxyVariants: [
    'mods/spaces-plus/galaxy.webp',
    'mods/spaces-plus/galaxy-14.webp',
    'mods/spaces-plus/galaxy-15.webp',
    'mods/spaces-plus/galaxy-16.webp',
  ] as const,
  clouds: [
    'mods/spaces-plus/clouds-11.webp',
    'mods/spaces-plus/clouds-12.webp',
    'mods/spaces-plus/clouds-13.webp',
  ] as const,
  rings: ['mods/spaces-plus/rings-9.png', 'mods/spaces-plus/rings-10.png'] as const,
} as const;

/** 24px monochrome stroke SVG mask icons rendered via `svg(ICONS.<name>)`. */
export const ICONS = {
  universe: 'mods/spaces-plus/universe.svg',
  agents: 'mods/spaces-plus/agents.svg',
  factory: 'mods/spaces-plus/factory.svg',
  activity: 'mods/spaces-plus/activity.svg',
  attention: 'mods/spaces-plus/attention.svg',
  back: 'mods/spaces-plus/back.svg',
  close: 'mods/spaces-plus/close.svg',
  pin: 'mods/spaces-plus/pin.svg',
  peek: 'mods/spaces-plus/peek.svg',
  focus: 'mods/spaces-plus/focus.svg',
  assist: 'mods/spaces-plus/assist.svg',
  replay: 'mods/spaces-plus/replay.svg',
  live: 'mods/spaces-plus/live.svg',
} as const;

const PLANET_COUNT = 6;

/** Deterministic FNV-1a hash so each body keeps the same planet artwork across redraws. */
export function stableHash(seed: string): number {
  let hash = 2166136261;
  for (let i = 0; i < seed.length; i += 1) {
    hash ^= seed.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

export function planetArtPath(seed: string): string {
  const index = stableHash(seed) % PLANET_COUNT;
  return `mods/spaces-plus/planet-${index}.webp`;
}

export function planetThumbPath(seed: string): string {
  return `mods/spaces-plus/thumb-${stableHash(seed) % PLANET_COUNT}.png`;
}
