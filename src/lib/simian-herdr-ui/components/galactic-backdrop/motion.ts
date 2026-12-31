/**
 * Pure stationary cover geometry and independent localized star-glint
 * scheduling for `galactic-backdrop`.
 *
 * Nothing translates and no full-window layer animates: nebula gas, copper
 * dust, and the entire starfield stay completely static while a small set of
 * individual bright stars carry tiny localized glints with unique prime
 * periods, staggered starting states, and varied peak strengths.
 *
 * For canonical presets (`seed === null`), glint coordinates are read from the
 * build-time table in `glint-table.ts` so the procedural star generator never
 * runs during a host render.
 */

import { PRECOMPUTED_SKY_GLINT_STARS } from './glint-table.ts';
import {
  extractSkyBrightStars,
  SHOOTING_STAR_TRAJECTORIES,
  type ShootingStarPalette,
  SKY_HEIGHT,
  SKY_WIDTH,
  type SkyBrightStar,
  type SkyName,
} from './skies.ts';

type GalacticPlaneId = 'base' | 'distant-stars' | 'foreground-stars';
export type GalacticTransitionStagePlane = GalacticPlaneId | 'glints';
type GlintEasing = 'ease-in' | 'ease-out' | 'ease-in-out';

export interface GalacticPlaneSpec {
  readonly id: GalacticPlaneId;
  readonly assetSuffix: string;
}

export interface LayerTransitionPolicy {
  readonly duration: number;
  readonly delay: number;
  readonly easing: GlintEasing;
}

export interface ShootingStarPlan {
  readonly sequence: number;
  readonly palette: ShootingStarPalette;
  readonly trajectoryIndex: number;
  readonly trajectorySuffix: string;
  readonly width: number;
  readonly height: number;
  readonly startLeft: number;
  readonly startTop: number;
  readonly endLeft: number;
  readonly endTop: number;
  readonly flightMs: number;
  readonly fadeInMs: number;
  readonly fadeOutDelayMs: number;
  readonly fadeOutMs: number;
}

export interface GalacticGlintSpec {
  readonly id: string;
  readonly normX: number;
  readonly normY: number;
  readonly sizePx: number;
  readonly fromOpacity: number;
  readonly toOpacity: number;
  readonly periodMs: number;
  readonly easing: GlintEasing;
  /** Star's generator spectral class (`0..4`) when this glint is one of the few tinted hero stars; `null` for neutral white. */
  readonly tintSpectrum: number | null;
}

export interface GalacticCoverBox {
  readonly width: number;
  readonly height: number;
  readonly centerLeft: number;
  readonly centerTop: number;
}

export interface ProjectedGlintBox {
  readonly left: number;
  readonly top: number;
  readonly size: number;
}

/** Default count of independent localized star glints (tunable by host measurements). */
export const DEFAULT_GLINT_COUNT = 60;

/** Maximum number of precomputed glints stored per canonical sky preset. */
export const MAX_GLINT_COUNT = 60;

/** Maximum number of bright stars given a spectral tint so colored stars stay few. */
export const MAX_COLORED_GLINTS = 5;

/** Default total duration (ms) for staggered depth-ordered sky transitions. */
export const DEFAULT_TRANSITION_MS = 1080;

const SKY_COVER_OVERSCAN = 1.04;
const SKY_COVER_MIN_BLEED_PX = 64;
const GLINT_EDGE_MARGIN = 0.04;

/**
 * Three completely static full-bleed layers shared by both `cygnus` and `cinder`:
 * - `base`: filtered nebula gas (and Cinder copper shell) rasterized at 728x408.
 * - `distant-stars`: deep faint starfield, fading in after the nebula fog settles.
 * - `foreground-stars`: bright foreground beacons and anchors, crystallizing last.
 */
const SKY_STATIC_PLANES: readonly GalacticPlaneSpec[] = [
  { id: 'base', assetSuffix: 'base' },
  { id: 'distant-stars', assetSuffix: 'distant-stars' },
  { id: 'foreground-stars', assetSuffix: 'foreground-stars' },
];

const INCOMING_PLANE_TIMINGS: Readonly<
  Record<
    GalacticTransitionStagePlane,
    { readonly delayFrac: number; readonly durationFrac: number; readonly easing: GlintEasing }
  >
> = {
  base: { delayFrac: 0, durationFrac: 540 / 1080, easing: 'ease-out' },
  'distant-stars': { delayFrac: 300 / 1080, durationFrac: 460 / 1080, easing: 'ease-out' },
  'foreground-stars': { delayFrac: 540 / 1080, durationFrac: 380 / 1080, easing: 'ease-out' },
  glints: { delayFrac: 820 / 1080, durationFrac: 260 / 1080, easing: 'ease-out' },
};

const OUTGOING_PLANE_TIMINGS: Readonly<
  Record<
    GalacticTransitionStagePlane,
    { readonly delayFrac: number; readonly durationFrac: number; readonly easing: GlintEasing }
  >
> = {
  glints: { delayFrac: 0, durationFrac: 180 / 1080, easing: 'ease-in' },
  'foreground-stars': { delayFrac: 40 / 1080, durationFrac: 320 / 1080, easing: 'ease-in' },
  'distant-stars': { delayFrac: 80 / 1080, durationFrac: 420 / 1080, easing: 'ease-in-out' },
  base: { delayFrac: 120 / 1080, durationFrac: 520 / 1080, easing: 'ease-in-out' },
};

/**
 * 60 prime periods (in ms) spaced across 2.3 s to 18.5 s so no two
 * glints share a period, beat together, or divide one another.
 */
const GLINT_PRIME_PERIODS_MS: readonly number[] = [
  2311, 8597, 14869, 4783, 11047, 17327, 7229, 13513, 3407, 9689, 15971, 5861, 12143, 18427, 8317,
  14621, 4507, 10781, 17053, 6959, 13241, 3137, 9413, 15727, 5591, 11867, 18149, 8053, 14323, 4229,
  10501, 16787, 6679, 12959, 2857, 9137, 15427, 5323, 11593, 17881, 7789, 14051, 3967, 10243, 16519,
  6421, 12689, 2591, 8863, 15149, 5051, 11321, 17599, 7499, 13781, 3677, 9967, 16249, 6133, 12413,
];

/** Discrete sprite sizes (px) keep GPUI's cached glint textures tiny and bounded. */
const GLINT_SIZE_BUCKETS_PX: readonly [number, number, number] = [10, 14, 20];

const DEFAULT_GLINT_CACHE = new Map<string, readonly GalacticGlintSpec[]>();

/** Returns the ordered back-to-front static full-bleed planes for `scene`. */
export function resolveGalacticPlanes(_scene: SkyName): readonly GalacticPlaneSpec[] {
  return SKY_STATIC_PLANES;
}

/**
 * Computes staggered depth-ordered opacity transition timing for one backdrop
 * plane. Incoming layers emerge from fog (`base`) -> `distant-stars` ->
 * `foreground-stars` -> `glints`; outgoing layers recede in reverse order so
 * foreground beacons never double-expose across skies.
 */
export function resolveLayerTransitionPolicy(
  planeId: GalacticTransitionStagePlane,
  direction: 'in' | 'out',
  totalMs: number = DEFAULT_TRANSITION_MS,
): LayerTransitionPolicy {
  const safeTotal = Math.max(1, Math.round(finiteOr(totalMs, DEFAULT_TRANSITION_MS)));
  const spec =
    direction === 'in' ? INCOMING_PLANE_TIMINGS[planeId] : OUTGOING_PLANE_TIMINGS[planeId];
  const delay = Math.min(safeTotal - 1, Math.max(0, Math.round(spec.delayFrac * safeTotal)));
  const remaining = Math.max(1, safeTotal - delay);
  const duration = Math.min(remaining, Math.max(1, Math.round(spec.durationFrac * safeTotal)));
  return { duration, delay, easing: spec.easing };
}

/** Maps an active sky preset and optional per-place palette index (`0..3`) to a shooting-star palette. */
export function resolveShootingStarPalette(
  scene: SkyName,
  placePalette?: number | null,
): ShootingStarPalette {
  if (placePalette === 0) return 'place-0';
  if (placePalette === 1) return 'place-1';
  if (placePalette === 2) return 'place-2';
  if (placePalette === 3) return 'place-3';
  return scene;
}

/**
 * Plans one deterministic diagonal shooting star across the upper sky, aligned
 * strictly with its pre-baked SVG trajectory so velocity stays fast enough
 * (~650-760 px/s) that integer layout positions glide smoothly.
 */
export function planShootingStar(
  sequence: number,
  viewportWidth: number,
  viewportHeight: number,
  palette: ShootingStarPalette,
  trajectoryOverride?: number,
): ShootingStarPlan {
  const seq = Math.max(1, Math.trunc(finiteOr(sequence, 1)));
  const vw = Math.max(240, finiteOr(viewportWidth, SKY_WIDTH));
  const vh = Math.max(160, finiteOr(viewportHeight, SKY_HEIGHT));
  const r0 = unitHash(seq, 0x9e3779b1);
  const r1 = unitHash(seq, 0x85ebca77);
  const r2 = unitHash(seq, 0xc2b2ae3d);
  const r3 = unitHash(seq, 0x27d4eb2f);

  const count = SHOOTING_STAR_TRAJECTORIES.length;
  const rawIdx =
    trajectoryOverride !== undefined && Number.isFinite(trajectoryOverride)
      ? Math.trunc(trajectoryOverride)
      : seq - 1 + Math.floor(r0 * count);
  const trajIdx = ((rawIdx % count) + count) % count;
  const traj = SHOOTING_STAR_TRAJECTORIES[trajIdx] ?? SHOOTING_STAR_TRAJECTORIES[0];
  if (!traj) throw new Error('Missing shooting-star trajectory');

  const maxSpan = Math.min(440, Math.max(220, Math.round(vw * 0.42)));
  const minSpan = Math.min(maxSpan, 310);
  const travelPx = Math.round(minSpan + (maxSpan - minSpan) * r1);
  const dx = Math.round(traj.dxUnit * travelPx);
  const dy = Math.round(traj.dyUnit * travelPx);

  // Choose an origin in the upper ~52% of open sky so the full streak stays legible.
  const startNormX = traj.dxUnit < 0 ? 0.44 + r2 * 0.44 : 0.08 + r2 * 0.36;
  const startNormY = 0.06 + r3 * 0.36;
  const startLeft = Math.round(startNormX * vw - traj.headX);
  const startTop = Math.round(startNormY * vh - traj.headY);

  const flightMs = Math.round(520 + r0 * 120);
  const fadeInMs = 110;
  const fadeOutDelayMs = Math.round(flightMs * 0.38);
  const fadeOutMs = Math.max(180, flightMs - fadeOutDelayMs);

  return {
    sequence: seq,
    palette,
    trajectoryIndex: traj.index,
    trajectorySuffix: traj.suffix,
    width: traj.width,
    height: traj.height,
    startLeft,
    startTop,
    endLeft: startLeft + dx,
    endTop: startTop + dy,
    flightMs,
    fadeInMs,
    fadeOutDelayMs,
    fadeOutMs,
  };
}

/**
 * Returns the calm quiet interval (in ms) before the next periodic shooting star.
 * Initial entry waits 10-15 s; subsequent intervals space across 22-38 s.
 */
export function nextShootingStarDelayMs(sequence: number, initial = false): number {
  const seq = Math.max(0, Math.trunc(finiteOr(sequence, 0)));
  const mix = unitHash(seq + 17, 0x165667b1);
  if (initial) {
    return Math.round(10_000 + mix * 5_000);
  }
  return Math.round(22_000 + mix * 16_000);
}

/**
 * Selects up to `count` spatially spread bright stars from `candidates`,
 * excluding the outer overscan border so glints remain visible inside the frame.
 */
export function selectBrightStarsForGlints(
  candidates: readonly SkyBrightStar[],
  count: number,
): readonly SkyBrightStar[] {
  const eligible = candidates.filter(
    (s) =>
      s.normX >= GLINT_EDGE_MARGIN &&
      s.normX <= 1 - GLINT_EDGE_MARGIN &&
      s.normY >= GLINT_EDGE_MARGIN &&
      s.normY <= 1 - GLINT_EDGE_MARGIN,
  );
  return pickSpatiallySpreadStars(eligible.length > 0 ? eligible : candidates, count);
}

/**
 * Selects up to `count` spatially distributed bright stars for `scene` and
 * assigns each star an independent prime period, staggered starting point,
 * easing curve, size, and peak strength.
 *
 * Reads the precomputed constant table when `seed === null` so default renders
 * never invoke the procedural star generator.
 */
export function selectSkyGlints(
  scene: SkyName,
  seed: number | null = null,
  count: number = DEFAULT_GLINT_COUNT,
): readonly GalacticGlintSpec[] {
  const clampedCount = Math.max(
    0,
    Math.min(MAX_GLINT_COUNT, Math.trunc(finiteOr(count, DEFAULT_GLINT_COUNT))),
  );
  if (clampedCount === 0) return [];

  if (seed === null) {
    const cacheKey = `${scene}:${clampedCount}`;
    const cached = DEFAULT_GLINT_CACHE.get(cacheKey);
    if (cached !== undefined) return cached;
    const precomputed = PRECOMPUTED_SKY_GLINT_STARS[scene].slice(0, clampedCount);
    const computed = buildGlintSpecsFromStars(precomputed);
    DEFAULT_GLINT_CACHE.set(cacheKey, computed);
    return computed;
  }

  const chosen = selectBrightStarsForGlints(extractSkyBrightStars(scene, seed), clampedCount);
  return buildGlintSpecsFromStars(chosen);
}

/**
 * Computes an aspect-preserving cover rectangle with safety bleed past every
 * viewport edge so quantized host measurements never expose a gap on any side.
 */
export function computeSkyCoverBox(
  viewportWidth: number,
  viewportHeight: number,
): GalacticCoverBox {
  const vw = Math.max(1, finiteOr(viewportWidth, SKY_WIDTH));
  const vh = Math.max(1, finiteOr(viewportHeight, SKY_HEIGHT));
  const aspect = SKY_WIDTH / SKY_HEIGHT;
  const targetW = Math.max(Math.ceil(vw * SKY_COVER_OVERSCAN), vw + SKY_COVER_MIN_BLEED_PX);
  const targetH = Math.max(Math.ceil(vh * SKY_COVER_OVERSCAN), vh + SKY_COVER_MIN_BLEED_PX);
  const width = Math.max(targetW, Math.ceil(targetH * aspect));
  const height = Math.max(targetH, Math.ceil(targetW / aspect));
  return {
    width,
    height,
    centerLeft: Math.round((vw - width) / 2),
    centerTop: Math.round((vh - height) / 2),
  };
}

/** Projects a normalized star glint coordinate onto integer pixels inside `cover`. */
export function projectGlintBox(
  glint: GalacticGlintSpec,
  cover: GalacticCoverBox,
): ProjectedGlintBox {
  const half = glint.sizePx / 2;
  return {
    left: Math.round(cover.centerLeft + glint.normX * cover.width - half),
    top: Math.round(cover.centerTop + glint.normY * cover.height - half),
    size: glint.sizePx,
  };
}

function buildGlintSpecsFromStars(stars: readonly SkyBrightStar[]): readonly GalacticGlintSpec[] {
  const coloredIndices = pickColoredHeroIndices(stars, Math.min(MAX_COLORED_GLINTS, stars.length));
  let coloredOrder = 0;
  return stars.map((star, index): GalacticGlintSpec => {
    const periodMs = GLINT_PRIME_PERIODS_MS[index] ?? 5381 + index * 317;
    const isColored = coloredIndices.has(index);
    // Roughly 30% start near peak and drop swiftly (`ease-out`), while ~70% start
    // quiet and briefly flare (`ease-in`) so few stars are bright at any moment.
    // Stagger colored hero stars independently so 2 start gleaming and 3 start quiet.
    const startsBright = isColored ? coloredOrder % 3 === 0 : index % 3 === 1;
    if (isColored) coloredOrder += 1;
    const strength = isColored
      ? +Math.min(1, Math.max(0.84, computeGlintStrength(star, index) + 0.14)).toFixed(2)
      : computeGlintStrength(star, index);
    const sizePx = isColored ? GLINT_SIZE_BUCKETS_PX[2] : selectGlintSize(star, index);
    // A loop has no delay. Offset both endpoints so the first frame varies too.
    const offset = ((index * 37) % 61) / 61;
    const floor = 0.16 * offset;
    const peak = strength * (0.91 + 0.09 * offset);
    return {
      id: `g${index}`,
      normX: star.normX,
      normY: star.normY,
      sizePx,
      fromOpacity: startsBright ? peak : floor,
      toOpacity: startsBright ? floor : peak,
      periodMs,
      easing: startsBright ? 'ease-out' : 'ease-in',
      tintSpectrum: isColored ? star.spectrum : null,
    };
  });
}

/**
 * Selects up to `limit` prominent bright stars for spectral tinting, preferring
 * one brightest star per distinct spectral class first so rare warm amber and
 * deep sapphire stars are represented without exceeding `limit`.
 */
function pickColoredHeroIndices(
  stars: readonly SkyBrightStar[],
  limit: number,
): ReadonlySet<number> {
  const chosen = new Set<number>();
  if (limit <= 0 || stars.length === 0) return chosen;

  const ranked = stars
    .map((star, index) => ({
      index,
      spectrum: star.spectrum,
      prominence: star.radius * 0.6 + star.brightness * 0.4,
    }))
    .sort((a, b) => b.prominence - a.prominence);

  // First pass: at most one brightest star per spectral class (preferring warm amber/sapphire first).
  const preferredOrder: readonly number[] = [4, 3, 0, 1, 2];
  for (const spec of preferredOrder) {
    if (chosen.size >= limit) break;
    const hit = ranked.find((r) => r.spectrum === spec && !chosen.has(r.index));
    if (hit !== undefined) chosen.add(hit.index);
  }
  // Second pass: fill remaining slots (if any class was absent) by prominence.
  for (const entry of ranked) {
    if (chosen.size >= limit) break;
    chosen.add(entry.index);
  }
  return chosen;
}

function pickSpatiallySpreadStars(
  candidates: readonly SkyBrightStar[],
  count: number,
): readonly SkyBrightStar[] {
  if (candidates.length <= count) return candidates;

  // Deterministic brightness score per star so the brightest beacons lead selection,
  // giving a modest boost to prominent warm-amber/sapphire giants so real spectral
  // variety stays represented in the top glints.
  const scored = candidates.map((star) => ({
    star,
    weight:
      star.brightness * 0.6 +
      Math.min(1, star.radius / 1.5) * 0.35 +
      ((star.spectrum === 4 || star.spectrum === 3) && star.radius >= 0.9 ? 0.12 : 0),
  }));
  scored.sort((a, b) => b.weight - a.weight);

  const selected: SkyBrightStar[] = [];
  const used = new Set<number>();

  const first = scored[0];
  if (first === undefined) return [];
  selected.push(first.star);
  used.add(0);

  while (selected.length < count) {
    let bestIdx = -1;
    let bestScore = -1;
    for (let i = 0; i < scored.length; i += 1) {
      if (used.has(i)) continue;
      const entry = scored[i];
      if (entry === undefined) continue;
      let minDistSq = Number.POSITIVE_INFINITY;
      for (const prev of selected) {
        const dx = (entry.star.normX - prev.normX) * (SKY_WIDTH / SKY_HEIGHT);
        const dy = entry.star.normY - prev.normY;
        const distSq = dx * dx + dy * dy;
        if (distSq < minDistSq) minDistSq = distSq;
      }
      // Balance spatial spread with brightness so glints stay distributed across the sky.
      const combined = Math.sqrt(minDistSq) * (0.55 + 0.45 * entry.weight);
      if (combined > bestScore) {
        bestScore = combined;
        bestIdx = i;
      }
    }
    if (bestIdx < 0) break;
    const picked = scored[bestIdx];
    if (picked === undefined) break;
    selected.push(picked.star);
    used.add(bestIdx);
  }

  return selected;
}

function computeGlintStrength(star: SkyBrightStar, index: number): number {
  const base = 0.56 + Math.min(0.28, (star.radius - 0.5) * 0.24) + (index % 5) * 0.04;
  return +Math.min(1, Math.max(0.52, base)).toFixed(2);
}

function selectGlintSize(star: SkyBrightStar, index: number): number {
  if (star.radius >= 1.15 || index < 4) return GLINT_SIZE_BUCKETS_PX[2];
  if (star.radius >= 0.8 || index % 2 === 0) return GLINT_SIZE_BUCKETS_PX[1];
  return GLINT_SIZE_BUCKETS_PX[0];
}

function finiteOr(raw: number | undefined, fallback: number): number {
  return typeof raw === 'number' && Number.isFinite(raw) ? raw : fallback;
}

function unitHash(seed: number, salt: number): number {
  let h = (Math.imul(seed | 0, 0x45d9f3b) ^ salt) | 0;
  h = Math.imul(h ^ (h >>> 16), 0x45d9f3b);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}
