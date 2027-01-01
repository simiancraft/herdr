/**
 * Pure registry of Simian Space artwork and SVG icon paths under `mods/simian-space/`.
 * Zero `herdr` or `gpui-kit` imports so `bun test` can verify every file exists on disk.
 */

export const ART = {
  sky: 'mods/simian-space/sky.svg',
  galaxy: 'mods/simian-space/galaxy.webp',
  system: 'mods/simian-space/system.png',
  /** The glow and the rays of a sun on the map: a mask that takes the color of its machine. */
  starGlow: 'mods/simian-space/star-glow.svg',
  orbit: 'mods/simian-space/orbit.svg',
  orbitDashed: 'mods/simian-space/orbit-dashed.svg',
  galaxyVariants: [
    'mods/simian-space/galaxy.webp',
    'mods/simian-space/galaxy-14.webp',
    'mods/simian-space/galaxy-15.webp',
    'mods/simian-space/galaxy-16.webp',
  ] as const,
  clouds: [
    'mods/simian-space/clouds-11.webp',
    'mods/simian-space/clouds-12.webp',
    'mods/simian-space/clouds-13.webp',
  ] as const,
  rings: ['mods/simian-space/rings-9.png', 'mods/simian-space/rings-10.png'] as const,
} as const;

/** 24px monochrome stroke SVG mask icons rendered via `svg(ICONS.<name>)`. */
export const ICONS = {
  terminal: 'mods/simian-space/terminal.svg',
  layoutFlat: 'mods/simian-space/layout-flat.svg',
  layoutStaggered: 'mods/simian-space/layout-staggered.svg',
  layoutCompact: 'mods/simian-space/layout-compact.svg',
  layoutRadial: 'mods/simian-space/layout-radial.svg',
  layoutFan: 'mods/simian-space/layout-fan.svg',
  backgrounds: 'mods/simian-space/backgrounds.svg',
  universe: 'mods/simian-space/universe.svg',
  machine: 'mods/simian-space/machine.svg',
  solarSystem: 'mods/simian-space/solar-system.svg',
  sun: 'mods/simian-space/sun.svg',
  planet: 'mods/simian-space/planet.svg',
  moon: 'mods/simian-space/moon.svg',
  tree: 'mods/simian-space/tree.svg',
  factory: 'mods/simian-space/factory.svg',
  station: 'mods/simian-space/station.svg',
  workstation: 'mods/simian-space/workstation.svg',
  card: 'mods/simian-space/card.svg',
  kindFeature: 'mods/simian-space/kind-feature.svg',
  kindFix: 'mods/simian-space/kind-fix.svg',
  kindTest: 'mods/simian-space/kind-test.svg',
  kindRefactor: 'mods/simian-space/kind-refactor.svg',
  kindDocs: 'mods/simian-space/kind-docs.svg',
  events: 'mods/simian-space/events.svg',
  agents: 'mods/simian-space/agents.svg',
  message: 'mods/simian-space/message.svg',
  tokens: 'mods/simian-space/tokens.svg',
  context: 'mods/simian-space/context.svg',
  time: 'mods/simian-space/time.svg',
  branch: 'mods/simian-space/branch.svg',
  working: 'mods/simian-space/working.svg',
  waiting: 'mods/simian-space/waiting.svg',
  idle: 'mods/simian-space/idle.svg',
  finished: 'mods/simian-space/finished.svg',
  failed: 'mods/simian-space/failed.svg',
  activity: 'mods/simian-space/activity.svg',
  attention: 'mods/simian-space/attention.svg',
  back: 'mods/simian-space/back.svg',
  chevronLeft: 'mods/simian-space/chevron-left.svg',
  chevronRight: 'mods/simian-space/chevron-right.svg',
  chevronUp: 'mods/simian-space/chevron-up.svg',
  chevronDown: 'mods/simian-space/chevron-down.svg',
  close: 'mods/simian-space/close.svg',
  pin: 'mods/simian-space/pin.svg',
  focus: 'mods/simian-space/focus.svg',
  center: 'mods/simian-space/center.svg',
  zoom: 'mods/simian-space/zoom.svg',
  refresh: 'mods/simian-space/refresh.svg',
  plus: 'mods/simian-space/plus.svg',
  minus: 'mods/simian-space/minus.svg',
  external: 'mods/simian-space/external.svg',
  exits: 'mods/simian-space/exits.svg',
  replay: 'mods/simian-space/replay.svg',
  live: 'mods/simian-space/live.svg',
  info: 'mods/simian-space/info.svg',
  legend: 'mods/simian-space/legend.svg',
  settings: 'mods/simian-space/settings.svg',
  components: 'mods/simian-space/components.svg',
  brandSimiancraft: 'mods/simian-space/brand-simiancraft.svg',
  brandGithub: 'mods/simian-space/brand-github.svg',
  brandX: 'mods/simian-space/brand-x.svg',
  brandKofi: 'mods/simian-space/brand-kofi.svg',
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
  return `mods/simian-space/planet-${index}.webp`;
}

export function planetThumbPath(seed: string): string {
  return `mods/simian-space/thumb-${stableHash(seed) % PLANET_COUNT}.png`;
}
