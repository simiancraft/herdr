/**
 * Pure nested-sphere ("onion") model and unified orthographic projection renderer.
 *
 * A celestial body is an ordered list of concentric sphere layers from the inside out:
 * surface, decal, cloud decks, and outer shells of orbiting points (moons).
 * Every layer has a radius, a tiltable rotation axis and angle, an opacity, and either:
 *   - `map`: a procedural or geometric sampler evaluated by `(lat, lon, localVec3)`, or
 *   - `points`: a set of points on the sphere projected to 2D coordinates with signed depth.
 *
 * One projection function (`projectOnionLayer` / `projectOnionLayerAsync`) handles both
 * content kinds while keeping the key light strictly fixed in view space as layers turn.
 */

import { sampleBiome } from './biome-sample.ts';
import { fbm3, noise3, smoothstep } from './noise.ts';
import { GENERATED_BIOME_PALETTES, type GeneratedBiomePalette } from './palettes.ts';
import {
  clampUnit,
  GENERATED_MOON_PROFILES,
  type GeneratedBodySpec,
  SPHERE_RADIUS_FRAC,
} from './spec.ts';

export const LIGHT_X = -0.62;
export const LIGHT_Y = -0.46;
const LIGHT_Z = 0.635;

const HALF_LEN = Math.hypot(LIGHT_X, LIGHT_Y, LIGHT_Z + 1);
const HALF_X = LIGHT_X / HALF_LEN;
const HALF_Y = LIGHT_Y / HALF_LEN;
const HALF_Z = (LIGHT_Z + 1) / HALF_LEN;

export interface Vec3 {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

export interface SphereRotation {
  /** Unit axis of rotation in view space (tiltable). */
  readonly axis: Vec3;
  /** Rotation angle around `axis` in radians. */
  readonly angleRad: number;
}

interface SphereMapSample {
  readonly r: number;
  readonly g: number;
  readonly b: number;
  readonly a: number;
  readonly specularMask?: number;
}

type SphereMapSampler = (lat: number, lon: number, local: Vec3) => SphereMapSample;

interface SpherePointItem {
  readonly id: string;
  readonly lat: number;
  readonly lon: number;
}

interface SphereMapContent {
  readonly kind: 'map';
  readonly shading: 'surface' | 'cloud' | 'decal';
  readonly sample: SphereMapSampler;
  readonly palette?: GeneratedBiomePalette;
}

interface SpherePointsContent {
  readonly kind: 'points';
  readonly items: readonly SpherePointItem[];
}

export interface EquirectangularDiffuseMap {
  readonly width: number;
  readonly height: number;
  /** Mutable row-major equirectangular RGBA bitmap (`width * height * 4`). */
  readonly rgba: Uint8Array;
  /** Optional per-texel specular reflectivity (`0..255`, `width * height`) for surface maps. */
  readonly specMask?: Uint8Array;
  /** Monotonic edit counter incremented whenever texels are modified in place. */
  version: number;
}

interface SphereDiffuseMapContent {
  readonly kind: 'diffuse-map';
  readonly shading: 'surface' | 'cloud' | 'decal';
  readonly map: EquirectangularDiffuseMap;
  readonly rimColor?: readonly [number, number, number];
}

export interface OnionSphereLayer {
  readonly id: string;
  /** Layer radius relative to the base planet sphere (`1.0` = planet surface). */
  readonly radius: number;
  readonly rotation: SphereRotation;
  /** Layer opacity in [0, 1]. */
  readonly opacity: number;
  readonly content: SphereMapContent | SpherePointsContent | SphereDiffuseMapContent;
}

export interface OnionBodyModel {
  /** Concentric layers ordered from the inside out. */
  readonly layers: readonly OnionSphereLayer[];
}

interface ProjectedSpherePoint {
  readonly id: string;
  /** Screen X coordinate relative to the stage origin. */
  readonly x: number;
  /** Screen Y coordinate relative to the stage origin. */
  readonly y: number;
  /** Signed view-space depth (`> 0` in front of planet center, `< 0` behind). */
  readonly depth: number;
  /** True when this point passes in front of the planet center. */
  readonly inFront: boolean;
  /** Gentle depth scale cue derived from signed depth. */
  readonly scale: number;
}

export type OnionLayerProjection =
  | {
      readonly kind: 'pixels';
      readonly width: number;
      readonly height: number;
      readonly rgba: Uint8Array;
    }
  | {
      readonly kind: 'points';
      readonly points: readonly ProjectedSpherePoint[];
    };

export interface ProjectOnionOptions {
  /** Output canvas width/height in pixels for `map` layers, or stage box reference for `points`. */
  readonly size: number;
  /** Optional stage center X in pixels (defaults to `size * 0.5`). */
  readonly centerX?: number;
  /** Optional stage center Y in pixels (defaults to `size * 0.5`). */
  readonly centerY?: number;
  /** Base planet radius in pixels (defaults to `size * SPHERE_RADIUS_FRAC`). */
  readonly baseRadiusPx?: number;
}

/** Clamps and rounds a numeric channel value into the unsigned byte range [0, 255]. */
export function clampByte(value: number): number {
  if (value <= 0) return 0;
  if (value >= 255) return 255;
  return Math.round(value);
}

/** Normalizes a 3D vector, falling back to the upright Y axis `(0, 1, 0)` on zero length. */
export function normalizeVec3(v: Vec3): Vec3 {
  const len = Math.hypot(v.x, v.y, v.z);
  if (len <= 1e-9) return { x: 0, y: 1, z: 0 };
  return { x: v.x / len, y: v.y / len, z: v.z / len };
}

/**
 * Builds a normalized tiltable spin axis starting from upright `(0, 1, 0)`,
 * tilted by `tiltXRad` (nod toward/away from viewer) and `tiltZRad` (obliquity lean).
 */
export function tiltedAxis(tiltXRad: number, tiltZRad = 0): Vec3 {
  // Start with (0, 1, 0), rotate around X by tiltXRad, then around Z by tiltZRad.
  const y1 = Math.cos(tiltXRad);
  const z1 = Math.sin(tiltXRad);
  const x2 = -y1 * Math.sin(tiltZRad);
  const y2 = y1 * Math.cos(tiltZRad);
  return normalizeVec3({ x: x2, y: y2, z: z1 });
}

/** Rotates vector `v` around unit `axis` by `angleRad` using Rodrigues' rotation formula. */
export function rotateVec3(v: Vec3, axis: Vec3, angleRad: number): Vec3 {
  const u = normalizeVec3(axis);
  const cos = Math.cos(angleRad);
  const sin = Math.sin(angleRad);
  const oneMinusCos = 1 - cos;
  const dot = u.x * v.x + u.y * v.y + u.z * v.z;

  const cx = u.y * v.z - u.z * v.y;
  const cy = u.z * v.x - u.x * v.z;
  const cz = u.x * v.y - u.y * v.x;

  return {
    x: v.x * cos + cx * sin + u.x * dot * oneMinusCos,
    y: v.y * cos + cy * sin + u.y * dot * oneMinusCos,
    z: v.z * cos + cz * sin + u.z * dot * oneMinusCos,
  };
}

/**
 * Projects a single sphere layer (`map` -> RGBA pixels, or `points` -> 2D projected points
 * with depth) synchronously. The key light stays fixed in view space while the layer turns.
 */
export function projectOnionLayer(
  layer: OnionSphereLayer,
  options: ProjectOnionOptions,
): OnionLayerProjection {
  if (layer.content.kind === 'points') {
    return {
      kind: 'points',
      points: projectPointsLayer(layer, layer.content, options),
    };
  }
  if (layer.content.kind === 'diffuse-map') {
    return {
      kind: 'pixels',
      width: options.size,
      height: options.size,
      rgba: new Uint8Array(options.size * options.size * 4),
    };
  }
  const rgba = new Uint8Array(options.size * options.size * 4);
  renderMapLayerRows(rgba, layer, layer.content, options, 0, options.size);
  return {
    kind: 'pixels',
    width: options.size,
    height: options.size,
    rgba,
  };
}

/**
 * Cooperative async version of `projectOnionLayer` yielding between row chunks at 256 px so
 * QuickJS never hits its single-turn execution interrupt watchdog.
 */
export async function projectOnionLayerAsync(
  layer: OnionSphereLayer,
  options: ProjectOnionOptions,
  yieldFn: () => Promise<void>,
): Promise<OnionLayerProjection> {
  if (layer.content.kind === 'points') {
    return {
      kind: 'points',
      points: projectPointsLayer(layer, layer.content, options),
    };
  }
  if (layer.content.kind === 'diffuse-map') {
    return {
      kind: 'pixels',
      width: options.size,
      height: options.size,
      rgba: new Uint8Array(options.size * options.size * 4),
    };
  }
  const size = options.size;
  const rgba = new Uint8Array(size * size * 4);
  const chunkRows = size >= 256 ? 32 : size;
  for (let y = 0; y < size; y += chunkRows) {
    renderMapLayerRows(rgba, layer, layer.content, options, y, Math.min(size, y + chunkRows));
    if (y + chunkRows < size) {
      await yieldFn();
    }
  }
  return {
    kind: 'pixels',
    width: size,
    height: size,
    rgba,
  };
}

/**
 * Samples the tilted equator (`lat = 0`) of a point-shell layer into back (`depth < 0`) and
 * front (`depth >= 0`) 2D polyline segments so drawn orbital tracks agree exactly with moons.
 */
export function projectMoonShellRingPolylines(
  layer: OnionSphereLayer,
  options: ProjectOnionOptions,
  segments = 64,
): {
  readonly back: readonly (readonly { readonly x: number; readonly y: number }[])[];
  readonly front: readonly (readonly { readonly x: number; readonly y: number }[])[];
} {
  const items: SpherePointItem[] = [];
  for (let i = 0; i <= segments; i += 1) {
    items.push({ id: `seg-${i}`, lat: 0, lon: (i / segments) * Math.PI * 2 });
  }
  const ringLayer: OnionSphereLayer = {
    ...layer,
    rotation: { axis: layer.rotation.axis, angleRad: 0 },
    content: { kind: 'points', items },
  };
  const projected = projectPointsLayer(ringLayer, { kind: 'points', items }, options);
  const back: Array<Array<{ readonly x: number; readonly y: number }>> = [];
  const front: Array<Array<{ readonly x: number; readonly y: number }>> = [];

  let currentList: Array<{ readonly x: number; readonly y: number }> | null = null;
  let currentFront: boolean | null = null;

  for (const pt of projected) {
    if (currentFront !== pt.inFront || currentList === null) {
      if (currentList !== null && currentList.length > 0) {
        // Overlap boundary point so front/back arcs meet cleanly at the limb.
        currentList.push({ x: pt.x, y: pt.y });
      }
      currentList = [{ x: pt.x, y: pt.y }];
      currentFront = pt.inFront;
      if (pt.inFront) {
        front.push(currentList);
      } else {
        back.push(currentList);
      }
    } else {
      currentList.push({ x: pt.x, y: pt.y });
    }
  }

  return { back, front };
}

/** Builds a procedural surface sphere layer from a body spec, rotation, and target pixel size. */
export function createSurfaceLayer(
  spec: Pick<GeneratedBodySpec, 'seed' | 'biome'>,
  size: number,
  rotation: SphereRotation,
  opacity = 1,
): OnionSphereLayer {
  const seed = spec.seed >>> 0;
  const palette = GENERATED_BIOME_PALETTES[spec.biome];
  const octaves = octavesForSize(size);
  const seedAngle = ((seed * 0.6180339887) % 1) * Math.PI * 2;
  const cosS = Math.cos(seedAngle);
  const sinS = Math.sin(seedAngle);
  const seedTilt = ((seed % 19) - 9) * 0.035;
  const cosT = Math.cos(seedTilt);
  const sinT = Math.sin(seedTilt);

  return {
    id: 'surface',
    radius: 1.0,
    rotation,
    opacity,
    content: {
      kind: 'map',
      shading: 'surface',
      palette,
      sample: (_lat, _lon, local) => {
        const ty = local.y * cosT - local.z * sinT;
        const tz = local.y * sinT + local.z * cosT;
        const sx = local.x * cosS + tz * sinS;
        const sz = -local.x * sinS + tz * cosS;
        const res = sampleBiome(spec.biome, sx, ty, sz, seed, octaves);
        return { r: res.r, g: res.g, b: res.b, a: 1, specularMask: res.specularMask };
      },
    },
  };
}

/** Builds a procedural cloud sphere layer (cumulus or overcast) on its own rotation axis. */
export function createCloudLayer(
  seed: number,
  size: number,
  deck: 'cumulus' | 'overcast',
  rotation: SphereRotation,
  opacity = 1,
): OnionSphereLayer {
  const octaves = Math.min(3, octavesForSize(size));
  const cloudSeed = ((seed >>> 0) + 4099) >>> 0;
  const baseAngle = ((cloudSeed * 0.381966011) % 1) * Math.PI * 2;
  const cosA = Math.cos(baseAngle);
  const sinA = Math.sin(baseAngle);

  return {
    id: deck === 'cumulus' ? 'clouds-cumulus' : 'clouds-overcast',
    radius: 1.02,
    rotation,
    opacity,
    content: {
      kind: 'map',
      shading: 'cloud',
      sample: (_lat, _lon, local) => {
        const sx = local.x * cosA + local.z * sinA;
        const sz = -local.x * sinA + local.z * cosA;
        const sy = local.y;

        const swirl = noise3(sx * 2.4, sy * 3.1, sz * 2.4, cloudSeed + 23);
        const bandShear = Math.sin(sy * 5.2 + swirl * 3.6) * 0.32;
        const cloudField = fbm3(
          sx * 3.1 + bandShear,
          sy * 3.8 + (swirl - 0.5) * 0.9,
          sz * 3.1 - bandShear,
          cloudSeed,
          octaves,
        );

        if (deck === 'cumulus') {
          const wispAlpha = smoothstep(0.45, 0.72, cloudField) * 0.95;
          return { r: 248, g: 250, b: 255, a: wispAlpha };
        }
        const detail = 0.84 + 0.16 * cloudField;
        return { r: 248 * detail, g: 250 * detail, b: 255 * detail, a: 0.96 };
      },
    },
  };
}

/**
 * Builds a pure geometric decal sphere layer wrapped in `(lat, lon)` just outside the surface
 * (`radius = 1.015`). Draws an original concentric ring + diamond chevron + beacon dot centered
 * at `(lat = 0.08, lon = 0)` so limb foreshortening and far-side occlusion are unmistakable.
 */
export function createDecalLayer(rotation: SphereRotation, opacity = 1): OnionSphereLayer {
  const centerLat = 0.08;
  const centerLon = 0;

  return {
    id: 'decal',
    radius: 1.015,
    rotation,
    opacity,
    content: {
      kind: 'map',
      shading: 'decal',
      sample: (lat, lon) => {
        // Wrap delta longitude to [-pi, pi].
        let dLon = lon - centerLon;
        while (dLon > Math.PI) dLon -= Math.PI * 2;
        while (dLon < -Math.PI) dLon += Math.PI * 2;
        const dLat = lat - centerLat;

        // Tangent-plane angular distance around the crest center.
        const u = dLon * Math.cos(centerLat);
        const v = dLat;
        const r = Math.hypot(u, v);
        if (r > 0.52) return { r: 0, g: 0, b: 0, a: 0 };

        // Outer beacon ring (cyan-white)
        const ringMask = smoothstep(0.48, 0.44, r) * smoothstep(0.37, 0.41, r);

        // Inner diamond frame (warm gold)
        const manhattan = Math.abs(u) + Math.abs(v);
        const diamondOuter = smoothstep(0.31, 0.28, manhattan);
        const diamondInner = smoothstep(0.18, 0.21, manhattan);
        const diamondMask = diamondOuter * diamondInner;

        // Upward chevron bar + center pip (bright cyan)
        const pipMask = smoothstep(0.1, 0.06, r);
        const topTick = Math.abs(u) < 0.045 && v < -0.26 && v > -0.44 ? 1 : 0;

        const goldAlpha = diamondMask * 0.94;
        const cyanAlpha = Math.max(ringMask * 0.92, pipMask * 0.98, topTick * 0.92);
        const totalAlpha = Math.max(goldAlpha, cyanAlpha);
        if (totalAlpha <= 0.01) return { r: 0, g: 0, b: 0, a: 0 };

        if (goldAlpha >= cyanAlpha) {
          return { r: 252, g: 196, b: 74, a: goldAlpha };
        }
        return { r: 108, g: 236, b: 255, a: cyanAlpha };
      },
    },
  };
}

/**
 * Builds an outer tilted sphere shell carrying `moonCount` orbiting bodies around its equator.
 * Rotating this shell (`angleRad`) IS the orbital motion; projected `depth` orders moons behind
 * or in front of the planet.
 */
export function createMoonShellLayer(
  moonCount: number,
  orbitRadiusRatio: number,
  tiltXRad: number,
  tiltZRad: number,
  angleRad: number,
): OnionSphereLayer {
  const count = Math.max(0, Math.min(GENERATED_MOON_PROFILES.length, Math.trunc(moonCount)));
  const items: SpherePointItem[] = [];
  for (let i = 0; i < count; i += 1) {
    const profile = GENERATED_MOON_PROFILES[i];
    if (profile === undefined) continue;
    items.push({
      id: profile.id,
      lat: 0,
      lon: (i / Math.max(1, count)) * Math.PI * 2 + 0.35,
    });
  }
  return {
    id: 'moon-shell',
    radius: orbitRadiusRatio,
    rotation: {
      axis: tiltedAxis(tiltXRad, tiltZRad),
      angleRad,
    },
    opacity: 1,
    content: {
      kind: 'points',
      items,
    },
  };
}

/** Default tilted axes for the Onion section (distinct axes for surface vs clouds vs moon shell). */
export const ONION_SURFACE_AXIS: Vec3 = tiltedAxis(0.14, 0.2);
export const ONION_CLOUD_AXIS: Vec3 = tiltedAxis(-0.24, -0.44);
export const ONION_MOON_TILT_X = 0.36;
export const ONION_MOON_TILT_Z = -0.16;

/** Assembles a complete inside-out onion body model (surface -> decal -> clouds -> moon shell). */
export function buildOnionBodyModel(params: {
  readonly spec: Pick<GeneratedBodySpec, 'seed' | 'biome'>;
  readonly size: number;
  readonly surfaceAngleRad: number;
  readonly cloudAngleRad: number;
  readonly moonAngleRad: number;
  readonly moonCount: number;
  readonly cloudOpacity?: number;
  readonly decalOpacity?: number;
  readonly moonOrbitRadiusRatio?: number;
}): OnionBodyModel {
  const layers: OnionSphereLayer[] = [
    createSurfaceLayer(params.spec, params.size, {
      axis: ONION_SURFACE_AXIS,
      angleRad: params.surfaceAngleRad,
    }),
    createDecalLayer(
      {
        axis: ONION_SURFACE_AXIS,
        angleRad: params.surfaceAngleRad,
      },
      params.decalOpacity ?? 1,
    ),
    createCloudLayer(
      params.spec.seed,
      params.size,
      'cumulus',
      {
        axis: ONION_CLOUD_AXIS,
        angleRad: params.cloudAngleRad,
      },
      params.cloudOpacity ?? 1,
    ),
    createMoonShellLayer(
      params.moonCount,
      params.moonOrbitRadiusRatio ?? 2.35,
      ONION_MOON_TILT_X,
      ONION_MOON_TILT_Z,
      params.moonAngleRad,
    ),
  ];
  layers.sort((a, b) => a.radius - b.radius);
  return { layers };
}

/** Chooses noise octave count for a target pixel size to keep small discs crisp and fast. */
function octavesForSize(size: number): number {
  if (size <= 32) return 2;
  if (size <= 96) return 3;
  return 4;
}

/** Converts `(lat, lon)` on a unit sphere into a local 3D Cartesian point. */
function latLonToUnitVec3(lat: number, lon: number): Vec3 {
  const cosLat = Math.cos(lat);
  return {
    x: Math.sin(lon) * cosLat,
    y: Math.sin(lat),
    z: Math.cos(lon) * cosLat,
  };
}

/**
 * Builds an orthonormal basis `(right, up, forward)` whose pole `up` aligns with `axis`,
 * so `lat = 0` points lie cleanly on the layer's tilted equatorial plane.
 */
function basisForAxis(axis: Vec3): {
  readonly right: Vec3;
  readonly up: Vec3;
  readonly forward: Vec3;
} {
  const up = normalizeVec3(axis);
  const ref: Vec3 = Math.abs(up.z) < 0.9 ? { x: 0, y: 0, z: 1 } : { x: 1, y: 0, z: 0 };
  // right = normalize(up x ref)
  const right = normalizeVec3({
    x: up.y * ref.z - up.z * ref.y,
    y: up.z * ref.x - up.x * ref.z,
    z: up.x * ref.y - up.y * ref.x,
  });
  // forward = right x up
  const forward = normalizeVec3({
    x: right.y * up.z - right.z * up.y,
    y: right.z * up.x - right.x * up.z,
    z: right.x * up.y - right.y * up.x,
  });
  return { right, up, forward };
}

function projectPointsLayer(
  layer: OnionSphereLayer,
  content: SpherePointsContent,
  options: ProjectOnionOptions,
): ProjectedSpherePoint[] {
  const cx = options.centerX ?? options.size * 0.5;
  const cy = options.centerY ?? options.size * 0.5;
  const baseR = options.baseRadiusPx ?? options.size * SPHERE_RADIUS_FRAC;
  const rPx = baseR * layer.radius;
  const basis = basisForAxis(layer.rotation.axis);

  return content.items.map((item) => {
    const lon = item.lon + layer.rotation.angleRad;
    const local = latLonToUnitVec3(item.lat, lon);
    // Transform local point into tilted view space via the layer axis basis.
    const vx = basis.right.x * local.x + basis.up.x * local.y + basis.forward.x * local.z;
    const vy = basis.right.y * local.x + basis.up.y * local.y + basis.forward.y * local.z;
    const vz = basis.right.z * local.x + basis.up.z * local.y + basis.forward.z * local.z;

    const depth = vz * layer.radius;
    const scale = clampUnit(0.86 + 0.14 * vz, 0.72, 1.08);
    return {
      id: item.id,
      x: cx + vx * rPx,
      y: cy + vy * rPx,
      depth,
      inFront: depth >= 0,
      scale,
    };
  });
}

function renderMapLayerRows(
  rgba: Uint8Array,
  layer: OnionSphereLayer,
  content: SphereMapContent,
  options: ProjectOnionOptions,
  yStart: number,
  yEnd: number,
): void {
  const size = options.size;
  const half = size * 0.5;
  const baseR = options.baseRadiusPx ?? size * SPHERE_RADIUS_FRAC;
  const radius = baseR * layer.radius;
  const invR = 1 / radius;
  const aaWidth = Math.max(0.012, 1.35 * invR);
  const layerOpacity = clampUnit(layer.opacity, 0, 1);
  if (layerOpacity <= 0) return;

  // Precompute inverse Rodrigues rotation constants for fast per-pixel projection.
  const u = normalizeVec3(layer.rotation.axis);
  const invAngle = -layer.rotation.angleRad;
  const cos = Math.cos(invAngle);
  const sin = Math.sin(invAngle);
  const oneMinusCos = 1 - cos;
  const palette = content.palette;

  for (let y = yStart; y < yEnd; y += 1) {
    const ny = (y + 0.5 - half) * invR;
    const ny2 = ny * ny;
    for (let x = 0; x < size; x += 1) {
      const nx = (x + 0.5 - half) * invR;
      const d2 = nx * nx + ny2;
      const idx = (y * size + x) * 4;

      if (content.shading === 'surface' && palette !== undefined && d2 >= 1 + aaWidth * 4) {
        writeOuterHaloPixel(rgba, idx, palette, nx, ny, d2, layerOpacity);
        continue;
      }
      if (d2 >= 1 + aaWidth) continue;

      const dist = Math.sqrt(d2);
      const discAlpha = smoothstep(1 + aaWidth, 1 - aaWidth, dist);
      const nz = Math.sqrt(Math.max(0, 1 - Math.min(1, d2)));

      // Inverse-rotate view-space point (nx, ny, nz) into layer's local sphere frame.
      const dot = u.x * nx + u.y * ny + u.z * nz;
      const cx = u.y * nz - u.z * ny;
      const cy = u.z * nx - u.x * nz;
      const cz = u.x * ny - u.y * nx;
      const lx = nx * cos + cx * sin + u.x * dot * oneMinusCos;
      const ly = ny * cos + cy * sin + u.y * dot * oneMinusCos;
      const lz = nz * cos + cz * sin + u.z * dot * oneMinusCos;

      const lat = Math.asin(clampUnit(ly, -1, 1));
      const lon = Math.atan2(lx, lz);
      const sample = content.sample(lat, lon, { x: lx, y: ly, z: lz });

      if (content.shading === 'surface' && palette !== undefined) {
        writeShadedSurfacePixel(
          rgba,
          idx,
          sample,
          palette,
          nx,
          ny,
          nz,
          dist,
          discAlpha,
          layerOpacity,
        );
      } else if (content.shading === 'cloud') {
        writeShadedCloudPixel(rgba, idx, sample, nx, ny, nz, discAlpha, layerOpacity);
      } else {
        writeShadedDecalPixel(rgba, idx, sample, nx, ny, nz, discAlpha, layerOpacity);
      }
    }
  }
}

function writeOuterHaloPixel(
  rgba: Uint8Array,
  idx: number,
  palette: GeneratedBiomePalette,
  nx: number,
  ny: number,
  d2: number,
  layerOpacity: number,
): void {
  const dist = Math.sqrt(d2);
  if (dist >= 1.14) return;
  const haloFalloff = smoothstep(1.14, 1.0, dist);
  const litSide = smoothstep(-0.35, 0.75, nx * LIGHT_X + ny * LIGHT_Y + 0.25);
  const haloAlpha = haloFalloff * haloFalloff * (0.12 + 0.44 * litSide) * layerOpacity;
  rgba[idx] = clampByte(palette.rim[0]);
  rgba[idx + 1] = clampByte(palette.rim[1]);
  rgba[idx + 2] = clampByte(palette.rim[2]);
  rgba[idx + 3] = clampByte(haloAlpha * 255);
}

function writeShadedSurfacePixel(
  rgba: Uint8Array,
  idx: number,
  sample: SphereMapSample,
  palette: GeneratedBiomePalette,
  nx: number,
  ny: number,
  nz: number,
  dist: number,
  discAlpha: number,
  layerOpacity: number,
): void {
  const ndotl = nx * LIGHT_X + ny * LIGHT_Y + nz * LIGHT_Z;
  const diffuse = smoothstep(-0.14, 0.92, ndotl);
  const twilight = Math.exp(-((ndotl + 0.02) * (ndotl + 0.02)) / 0.028) * 0.22;
  const litFactor = 0.09 + 0.95 * diffuse ** 0.88;
  const limbDark = 0.72 + 0.28 * nz ** 0.45;

  const ndoth = Math.max(0, nx * HALF_X + ny * HALF_Y + nz * HALF_Z);
  const specular =
    ndoth ** 28 * palette.specularStrength * (sample.specularMask ?? 0) * Math.max(0, ndotl);

  const fresnel = (1 - nz) ** 2.75;
  const rimStrength = fresnel * (0.15 + 0.78 * smoothstep(-0.25, 0.65, ndotl));

  let r = sample.r * litFactor * limbDark + twilight * palette.rim[0] * 0.45 + specular * 245;
  let g = sample.g * litFactor * limbDark + twilight * palette.rim[1] * 0.35 + specular * 248;
  let b =
    sample.b * litFactor * limbDark +
    (1 - diffuse) * 8 +
    twilight * palette.rim[2] * 0.55 +
    specular * 255;

  r = r * (1 - rimStrength * 0.72) + palette.rim[0] * rimStrength * 0.88;
  g = g * (1 - rimStrength * 0.72) + palette.rim[1] * rimStrength * 0.88;
  b = b * (1 - rimStrength * 0.72) + palette.rim[2] * rimStrength * 0.88;

  const outerHalo = smoothstep(1.14, 0.98, dist) * (1 - discAlpha);
  const litHalo = smoothstep(-0.35, 0.75, nx * LIGHT_X + ny * LIGHT_Y + 0.25);
  const haloAlpha = outerHalo * outerHalo * (0.12 + 0.44 * litHalo);
  const finalAlpha = Math.min(1, discAlpha + haloAlpha) * layerOpacity;

  if (finalAlpha > 0) {
    const wDisc = (discAlpha * layerOpacity) / finalAlpha;
    const wHalo = 1 - wDisc;
    rgba[idx] = clampByte(r * wDisc + palette.rim[0] * wHalo);
    rgba[idx + 1] = clampByte(g * wDisc + palette.rim[1] * wHalo);
    rgba[idx + 2] = clampByte(b * wDisc + palette.rim[2] * wHalo);
    rgba[idx + 3] = clampByte(finalAlpha * 255);
  }
}

function writeShadedCloudPixel(
  rgba: Uint8Array,
  idx: number,
  sample: SphereMapSample,
  nx: number,
  ny: number,
  nz: number,
  discAlpha: number,
  layerOpacity: number,
): void {
  const alpha = sample.a * discAlpha * layerOpacity;
  if (alpha <= 0.004) return;
  const ndotl = nx * LIGHT_X + ny * LIGHT_Y + nz * LIGHT_Z;
  const lit = smoothstep(-0.18, 0.88, ndotl);
  const shade = 0.14 + 0.88 * lit ** 0.82;
  rgba[idx] = clampByte(sample.r * shade);
  rgba[idx + 1] = clampByte(sample.g * shade);
  rgba[idx + 2] = clampByte(sample.b * shade + (1 - lit) * 18);
  rgba[idx + 3] = clampByte(alpha * 255);
}

function writeShadedDecalPixel(
  rgba: Uint8Array,
  idx: number,
  sample: SphereMapSample,
  nx: number,
  ny: number,
  nz: number,
  discAlpha: number,
  layerOpacity: number,
): void {
  // Fade gracefully right at the silhouette limb so the decal wraps cleanly around the sphere.
  const limbFade = smoothstep(0.06, 0.24, nz);
  const alpha = sample.a * discAlpha * limbFade * layerOpacity;
  if (alpha <= 0.004) return;
  const ndotl = nx * LIGHT_X + ny * LIGHT_Y + nz * LIGHT_Z;
  const lit = smoothstep(-0.2, 0.9, ndotl);
  const shade = 0.22 + 0.84 * lit ** 0.85;
  rgba[idx] = clampByte(sample.r * shade);
  rgba[idx + 1] = clampByte(sample.g * shade);
  rgba[idx + 2] = clampByte(sample.b * shade);
  rgba[idx + 3] = clampByte(alpha * 255);
}
