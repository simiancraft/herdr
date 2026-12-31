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
  SKY_HEIGHT,
  SKY_WIDTH,
  type SkyBrightStar,
  type SkyName,
} from './skies.ts';

type GalacticPlaneId = 'base' | 'stars';
type GlintEasing = 'ease-in' | 'ease-out' | 'ease-in-out';

export interface GalacticPlaneSpec {
  readonly id: GalacticPlaneId;
  readonly assetSuffix: string;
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

const SKY_COVER_OVERSCAN = 1.04;
const SKY_COVER_MIN_BLEED_PX = 64;
const GLINT_EDGE_MARGIN = 0.04;

/**
 * Two completely static full-bleed layers shared by both `cygnus` and `cinder`:
 * - `base`: filtered nebula gas (and Cinder copper shell) rasterized at 728x408.
 * - `stars`: complete static starfield (distant stars, foreground beacons, anchors).
 */
const SKY_STATIC_PLANES: readonly GalacticPlaneSpec[] = [
  { id: 'base', assetSuffix: 'base' },
  { id: 'stars', assetSuffix: 'stars' },
];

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
