/**
 * Pure live textured-sphere renderer and equirectangular diffuse-map engine.
 *
 * Nothing is baked ahead per rotation:
 * 1. Each sphere layer owns a mutable equirectangular RGBA diffuse map sampled on the unit sphere
 *    with the existing 3D noise field (seamless across longitude wrap and pinch-free at the poles).
 * 2. One Geometry LUT per `(size, tilt)` maps each active disc pixel to fixed-point `(u, v)` at
 *    rotation zero; spinning around the layer's tilted axis is a pure integer longitude offset
 *    with zero trigonometry per frame.
 * 3. One Shading LUT per `size` holds fixed view-space diffuse, terminator twilight, specular,
 *    Fresnel rim, and outer atmospheric halo tables shared by all bodies.
 * 4. Output writes zero-copy straight into a pre-headered PAM (`P7` RGBA) frame buffer for
 *    sub-millisecond encoding and direct decoding by the host's `image()` element.
 */

import { sampleBiome } from './biome-sample.ts';
import { smoothstep } from './noise.ts';
import {
  clampByte,
  type EquirectangularDiffuseMap,
  LIGHT_X,
  LIGHT_Y,
  normalizeVec3,
  ONION_SURFACE_AXIS,
  type OnionSphereLayer,
  tiltedAxis,
  type Vec3,
} from './onion.ts';
import { GENERATED_BIOME_PALETTES } from './palettes.ts';
import {
  type GeneratedBodySpec,
  type LiveMapResolution,
  type LiveSphereSizePx,
  nowPerfMs,
  SPHERE_RADIUS_FRAC,
} from './spec.ts';

const LIGHT_Z = 0.635;
const HALF_LEN = Math.hypot(LIGHT_X, LIGHT_Y, LIGHT_Z + 1);
const HALF_X = LIGHT_X / HALF_LEN;
const HALF_Y = LIGHT_Y / HALF_LEN;
const HALF_Z = (LIGHT_Z + 1) / HALF_LEN;

export const LIVE_SURFACE_TILT_X = 0.22;
export const LIVE_SURFACE_TILT_Z = -0.14;

export interface PamFrameBuffer {
  readonly width: number;
  readonly height: number;
  readonly headerLen: number;
  /** Full PAM (`P7` RGBA) file bytes ready to write straight to disk with zero encoding cost. */
  readonly bytes: Uint8Array;
  /** Clamped mutable RGBA pixel view aliased directly inside `bytes` after the ASCII PAM header. */
  readonly pixels: Uint8ClampedArray;
}

export interface SphereGeometryLut {
  readonly key: string;
  readonly size: number;
  readonly tiltXRad: number;
  readonly tiltZRad: number;
  readonly pixelCount: number;
  /** Byte offset into the output RGBA buffer for each active disc pixel. */
  readonly pixelOffset: Uint32Array;
  /** Normalized longitude at angle 0 in `[0, 65535]` (wraps cleanly by `& 0xffff`). */
  readonly uFixed: Uint16Array;
  /** Normalized latitude in `[0, 65535]` (`0` = north pole top, `65535` = south pole bottom). */
  readonly vFixed: Uint16Array;
  /** Smooth anti-aliased sphere disc coverage (`0..255`). */
  readonly discAlpha: Uint8Array;
}

export interface SphereShadingLut {
  readonly size: number;
  readonly pixelCount: number;
  /** 8.8 fixed-point diffuse * limb darkening multiplier (`256` = 1.0x). */
  readonly shadeMul: Uint16Array;
  /** Warm terminator twilight blend weight (`0..255`). */
  readonly twilightAmt: Uint8Array;
  /** View-space specular highlight intensity (`0..255`), modulated by map `specMask`. */
  readonly specAdd: Uint8Array;
  /** Fresnel atmospheric rim blend weight (`0..255`). */
  readonly rimAmt: Uint8Array;
  /** Byte offsets of outer atmospheric halo pixels outside the sphere disc. */
  readonly haloOffset: Uint32Array;
  /** Alpha (`0..255`) for each outer halo pixel. */
  readonly haloAlpha: Uint8Array;
}

export interface LiveSurfaceRenderStats {
  readonly scriptMs: number;
  readonly activePixels: number;
  readonly byteLength: number;
}

const geometryLutCache = new Map<string, SphereGeometryLut>();
const shadingLutCache = new Map<number, SphereShadingLut>();

/** Returns exact power-of-two width and height for a `LiveMapResolution` preset. */
export function liveMapDimensions(resolution: LiveMapResolution): {
  readonly width: 128 | 256 | 512;
  readonly height: 64 | 128 | 256;
} {
  switch (resolution) {
    case '128x64':
      return { width: 128, height: 64 };
    case '256x128':
      return { width: 256, height: 128 };
    case '512x256':
      return { width: 512, height: 256 };
  }
}

/**
 * Allocates a reusable PAM (`P7` `RGB_ALPHA`) frame buffer whose pixel slice aliases the file
 * body directly, reducing per-frame image encoding overhead to zero.
 */
export function createPamFrameBuffer(width: number, height: number): PamFrameBuffer {
  const header = `P7\nWIDTH ${width}\nHEIGHT ${height}\nDEPTH 4\nMAXVAL 255\nTUPLTYPE RGB_ALPHA\nENDHDR\n`;
  const headerLen = header.length;
  const bytes = new Uint8Array(headerLen + width * height * 4);
  for (let i = 0; i < headerLen; i += 1) {
    bytes[i] = header.charCodeAt(i);
  }
  return {
    width,
    height,
    headerLen,
    bytes,
    pixels: new Uint8ClampedArray(bytes.buffer, headerLen, width * height * 4),
  };
}

/** Encodes a standalone RGBA bitmap (such as a flat diffuse map preview) as a PAM (`P7`) file. */
export function encodePamRgba(width: number, height: number, rgba: Uint8Array): Uint8Array {
  const buf = createPamFrameBuffer(width, height);
  buf.pixels.set(rgba);
  return buf.bytes;
}

/**
 * Generates an equirectangular RGBA diffuse map synchronously from `(seed, biome)` using the
 * existing 3D unit-sphere noise sampler so longitude wraps seamlessly and poles stay pinch-free.
 */
export function buildSurfaceDiffuseMap(
  spec: Pick<GeneratedBodySpec, 'seed' | 'biome'>,
  resolution: LiveMapResolution,
): EquirectangularDiffuseMap {
  const { width, height } = liveMapDimensions(resolution);
  const rgba = new Uint8Array(width * height * 4);
  const specMask = new Uint8Array(width * height);
  const octaves = width >= 512 ? 4 : width >= 256 ? 3 : 2;
  fillSurfaceDiffuseRows(rgba, specMask, spec, width, height, octaves, 0, height);
  return { width, height, rgba, specMask, version: 1 };
}

/**
 * Cooperative async version of `buildSurfaceDiffuseMap` yielding between row chunks so building
 * a 512x256 diffuse map never trips QuickJS's execution-time watchdog.
 */
export async function buildSurfaceDiffuseMapAsync(
  spec: Pick<GeneratedBodySpec, 'seed' | 'biome'>,
  resolution: LiveMapResolution,
  yieldFn: () => Promise<void>,
): Promise<EquirectangularDiffuseMap> {
  const { width, height } = liveMapDimensions(resolution);
  const rgba = new Uint8Array(width * height * 4);
  const specMask = new Uint8Array(width * height);
  const octaves = width >= 512 ? 4 : width >= 256 ? 3 : 2;
  const chunkRows = width >= 256 ? 24 : height;
  for (let y = 0; y < height; y += chunkRows) {
    fillSurfaceDiffuseRows(
      rgba,
      specMask,
      spec,
      width,
      height,
      octaves,
      y,
      Math.min(height, y + chunkRows),
    );
    if (y + chunkRows < height) {
      await yieldFn();
    }
  }
  return { width, height, rgba, specMask, version: 1 };
}

/** Wraps a mutable surface diffuse map into an `OnionSphereLayer` rotated to `angleRad`. */
export function createLiveSurfaceLayer(
  map: EquirectangularDiffuseMap,
  biome: GeneratedBodySpec['biome'],
  angleRad: number,
  axis: Vec3 = ONION_SURFACE_AXIS,
): OnionSphereLayer {
  const palette = GENERATED_BIOME_PALETTES[biome];
  return {
    id: 'live-surface',
    radius: 1.0,
    rotation: { axis, angleRad },
    opacity: 1,
    content: {
      kind: 'diffuse-map',
      shading: 'surface',
      map,
      rimColor: palette.rim,
    },
  };
}

/**
 * Returns the cached Geometry LUT for `(size, tiltXRad, tiltZRad)`, building it once and sharing
 * it across every planet of that drawn size and tilt.
 */
export function getSphereGeometryLut(
  size: number,
  tiltXRad = LIVE_SURFACE_TILT_X,
  tiltZRad = LIVE_SURFACE_TILT_Z,
): SphereGeometryLut {
  const key = `${size}_${tiltXRad.toFixed(4)}_${tiltZRad.toFixed(4)}`;
  const cached = geometryLutCache.get(key);
  if (cached !== undefined) return cached;

  const lut = buildSphereGeometryLut(size, tiltXRad, tiltZRad, key);
  geometryLutCache.set(key, lut);
  return lut;
}

/**
 * Returns the cached fixed-light Shading LUT for `size`, building it once and sharing it across
 * every planet of that drawn size.
 */
export function getSphereShadingLut(size: number): SphereShadingLut {
  const cached = shadingLutCache.get(size);
  if (cached !== undefined) return cached;

  const lut = buildSphereShadingLut(size);
  shadingLutCache.set(size, lut);
  return lut;
}

/**
 * Primes the static outer atmospheric halo pixels into `frameBuf` once per `(size, rimColor)`
 * change so per-frame rotation renders only the active sphere disc pixels.
 */
export function primeLiveFrameHalo(
  frameBuf: PamFrameBuffer,
  size: number,
  rimColor: readonly [number, number, number],
): void {
  const shading = getSphereShadingLut(size);
  const pixels = frameBuf.pixels;
  pixels.fill(0);
  const r = rimColor[0];
  const g = rimColor[1];
  const b = rimColor[2];
  const offsets = shading.haloOffset;
  const alphas = shading.haloAlpha;
  for (let i = 0; i < offsets.length; i += 1) {
    const off = offsets[i] ?? 0;
    pixels[off] = r;
    pixels[off + 1] = g;
    pixels[off + 2] = b;
    pixels[off + 3] = alphas[i] ?? 0;
  }
}

/**
 * Renders one live frame of a `diffuse-map` `OnionSphereLayer` directly into `frameBuf.pixels`
 * using precomputed Geometry and Shading LUTs. Zero trigonometry and zero heap allocations.
 */
export function renderLiveSphereSurfaceFrame(
  layer: OnionSphereLayer,
  size: LiveSphereSizePx,
  frameBuf: PamFrameBuffer,
  tiltXRad = LIVE_SURFACE_TILT_X,
  tiltZRad = LIVE_SURFACE_TILT_Z,
  clockMs: () => number = nowPerfMs,
): LiveSurfaceRenderStats {
  const t0 = clockMs();
  if (layer.content.kind !== 'diffuse-map') {
    return { scriptMs: 0, activePixels: 0, byteLength: frameBuf.bytes.length };
  }

  const geom = getSphereGeometryLut(size, tiltXRad, tiltZRad);
  const shade = getSphereShadingLut(size);
  const map = layer.content.map;
  const mapRgba = map.rgba;
  const specMask = map.specMask;
  const mapW = map.width;
  const mapH = map.height;
  const uShift = widthToRightShift(mapW);

  const rimColor = layer.content.rimColor ?? GENERATED_BIOME_PALETTES.verdant.rim;
  const rimR = rimColor[0];
  const rimG = rimColor[1];
  const rimB = rimColor[2];

  // Positive angleRad turns the planet eastward (left-to-right across the front face).
  const rawShift = Math.round((-layer.rotation.angleRad / (Math.PI * 2)) * 65536);
  const spinFixed = ((rawShift % 65536) + 65536) & 0xffff;

  const out = frameBuf.pixels;
  const offsets = geom.pixelOffset;
  const uArr = geom.uFixed;
  const vArr = geom.vFixed;
  const alphaArr = geom.discAlpha;
  const shadeArr = shade.shadeMul;
  const twArr = shade.twilightAmt;
  const specArr = shade.specAdd;
  const rimArr = shade.rimAmt;
  const count = geom.pixelCount;

  for (let k = 0; k < count; k += 1) {
    const tx = (((uArr[k] ?? 0) + spinFixed) & 0xffff) >>> uShift;
    const ty = ((vArr[k] ?? 0) * mapH) >>> 16;
    const texPx = ty * mapW + tx;
    const tIdx = texPx << 2;

    const sm = shadeArr[k] ?? 0;
    const tw = twArr[k] ?? 0;
    const rm = rimArr[k] ?? 0;
    const spRaw = specArr[k] ?? 0;
    const sp = specMask !== undefined && spRaw > 0 ? (spRaw * (specMask[texPx] ?? 0)) >> 8 : 0;

    let r = ((mapRgba[tIdx] ?? 0) * sm) >> 8;
    let g = ((mapRgba[tIdx + 1] ?? 0) * sm) >> 8;
    let b = ((mapRgba[tIdx + 2] ?? 0) * sm) >> 8;

    if (tw > 0) {
      r += (tw * 42) >> 8;
      g += (tw * 18) >> 8;
      b += (tw * 14) >> 8;
    }
    if (sp > 0) {
      r += sp;
      g += sp;
      b += (sp * 245) >> 8;
    }
    if (rm > 0) {
      const invRm = 255 - rm;
      r = (r * invRm + rimR * rm) >> 8;
      g = (g * invRm + rimG * rm) >> 8;
      b = (b * invRm + rimB * rm) >> 8;
    }

    const off = offsets[k] ?? 0;
    out[off] = r;
    out[off + 1] = g;
    out[off + 2] = b;
    out[off + 3] = alphaArr[k] ?? 0;
  }

  return {
    scriptMs: clockMs() - t0,
    activePixels: count,
    byteLength: frameBuf.bytes.length,
  };
}

/**
 * Stamps a simple geometric target/emblem onto `map` in spherical coordinates around
 * `(latRad, lonRad)` so live edits appear on both the flat map and the turning sphere immediately.
 */
export function stampDecalOnDiffuseMap(
  map: EquirectangularDiffuseMap,
  latRad: number,
  lonRad: number,
  angularRadiusRad = 0.28,
): void {
  const { width, height, rgba, specMask } = map;
  const cx = Math.sin(lonRad) * Math.cos(latRad);
  const cy = Math.sin(latRad);
  const cz = Math.cos(lonRad) * Math.cos(latRad);
  const cosMax = Math.cos(angularRadiusRad);

  // Tangent basis around stamp center for clean spherical glyph coordinates.
  const center: Vec3 = { x: cx, y: cy, z: cz };
  const ref: Vec3 = Math.abs(cy) > 0.92 ? { x: 1, y: 0, z: 0 } : { x: 0, y: 1, z: 0 };
  const east = normalizeVec3(crossVec3(ref, center));
  const north = normalizeVec3(crossVec3(center, east));

  for (let ty = 0; ty < height; ty += 1) {
    const lat = ((ty + 0.5) / height) * Math.PI - Math.PI * 0.5;
    const sinLat = Math.sin(lat);
    const cosLat = Math.cos(lat);
    for (let tx = 0; tx < width; tx += 1) {
      const lon = ((tx + 0.5) / width) * Math.PI * 2 - Math.PI;
      const sx = Math.sin(lon) * cosLat;
      const sy = sinLat;
      const sz = Math.cos(lon) * cosLat;
      const dot = sx * cx + sy * cy + sz * cz;
      if (dot < cosMax) continue;

      const u = (sx * east.x + sy * east.y + sz * east.z) / angularRadiusRad;
      const v = (sx * north.x + sy * north.y + sz * north.z) / angularRadiusRad;
      const d = Math.hypot(u, v);
      const outerRing = Math.abs(d - 0.78) < 0.14;
      const innerDiamond = Math.abs(u) + Math.abs(v) < 0.42;
      if (!(outerRing || innerDiamond)) continue;

      const pxIdx = ty * width + tx;
      const idx = pxIdx << 2;
      if (innerDiamond) {
        rgba[idx] = 248;
        rgba[idx + 1] = 250;
        rgba[idx + 2] = 255;
      } else {
        rgba[idx] = 72;
        rgba[idx + 1] = 224;
        rgba[idx + 2] = 255;
      }
      rgba[idx + 3] = 255;
      if (specMask !== undefined) specMask[pxIdx] = 200;
    }
  }
  map.version += 1;
}

function widthToRightShift(width: number): number {
  if (width === 512) return 7;
  if (width === 256) return 8;
  return 9;
}

function fillSurfaceDiffuseRows(
  rgba: Uint8Array,
  specMask: Uint8Array,
  spec: Pick<GeneratedBodySpec, 'seed' | 'biome'>,
  width: number,
  height: number,
  octaves: number,
  yStart: number,
  yEnd: number,
): void {
  const seed = Math.trunc(spec.seed) >>> 0;
  for (let ty = yStart; ty < yEnd; ty += 1) {
    const lat = ((ty + 0.5) / height) * Math.PI - Math.PI * 0.5;
    const sinLat = Math.sin(lat);
    const cosLat = Math.cos(lat);
    const rowOff = ty * width;
    for (let tx = 0; tx < width; tx += 1) {
      const lon = ((tx + 0.5) / width) * Math.PI * 2 - Math.PI;
      const sx = Math.sin(lon) * cosLat;
      const sy = sinLat;
      const sz = Math.cos(lon) * cosLat;
      const sample = sampleBiome(spec.biome, sx, sy, sz, seed, octaves);
      const pxIdx = rowOff + tx;
      const idx = pxIdx << 2;
      rgba[idx] = clampByte(sample.r);
      rgba[idx + 1] = clampByte(sample.g);
      rgba[idx + 2] = clampByte(sample.b);
      rgba[idx + 3] = 255;
      specMask[pxIdx] = clampByte(sample.specularMask * 255);
    }
  }
}

function crossVec3(a: Vec3, b: Vec3): Vec3 {
  return {
    x: a.y * b.z - a.z * b.y,
    y: a.z * b.x - a.x * b.z,
    z: a.x * b.y - a.y * b.x,
  };
}

function buildSphereGeometryLut(
  size: number,
  tiltXRad: number,
  tiltZRad: number,
  key: string,
): SphereGeometryLut {
  const half = size * 0.5;
  const radius = size * SPHERE_RADIUS_FRAC;
  const invR = 1 / radius;
  const aaWidth = Math.max(0.014, 1.35 * invR);
  const maxDist = 1 + aaWidth;
  const maxDist2 = maxDist * maxDist;

  // Orthonormal tilted sphere frame where `up` is the spin axis.
  const up = tiltedAxis(tiltXRad, tiltZRad);
  const right = normalizeVec3(crossVec3(up, { x: 0, y: 0, z: 1 }));
  const forward = normalizeVec3(crossVec3(right, up));

  // Pass 1: count active disc pixels to allocate exact-size typed arrays.
  let count = 0;
  for (let y = 0; y < size; y += 1) {
    const ny = (y + 0.5 - half) * invR;
    const ny2 = ny * ny;
    for (let x = 0; x < size; x += 1) {
      const nx = (x + 0.5 - half) * invR;
      if (nx * nx + ny2 < maxDist2) count += 1;
    }
  }

  const pixelOffset = new Uint32Array(count);
  const uFixed = new Uint16Array(count);
  const vFixed = new Uint16Array(count);
  const discAlpha = new Uint8Array(count);

  let k = 0;
  for (let y = 0; y < size; y += 1) {
    const ny = (y + 0.5 - half) * invR;
    const ny2 = ny * ny;
    for (let x = 0; x < size; x += 1) {
      const nx = (x + 0.5 - half) * invR;
      const d2 = nx * nx + ny2;
      if (d2 >= maxDist2) continue;

      const dist = Math.sqrt(d2);
      const cov = smoothstep(1 + aaWidth, 1 - aaWidth, dist);
      // Normalize (nx, ny, nz) onto the unit sphere for edge anti-aliasing pixels.
      const sx = dist > 1 ? nx / dist : nx;
      const sy = dist > 1 ? ny / dist : ny;
      const sz = dist > 1 ? 0 : Math.sqrt(Math.max(0, 1 - d2));

      const lx = sx * right.x + sy * right.y + sz * right.z;
      const ly = sx * up.x + sy * up.y + sz * up.z;
      const lz = sx * forward.x + sy * forward.y + sz * forward.z;

      const clampedLy = Math.max(-1, Math.min(1, ly));
      const lat = Math.asin(clampedLy);
      const lon = Math.atan2(lx, lz);
      const uNorm = (lon + Math.PI) / (Math.PI * 2);
      const vNorm = (lat + Math.PI * 0.5) / Math.PI;

      pixelOffset[k] = (y * size + x) * 4;
      uFixed[k] = Math.floor(uNorm * 65536) & 0xffff;
      vFixed[k] = Math.min(65535, Math.max(0, Math.floor(vNorm * 65536)));
      discAlpha[k] = clampByte(cov * 255);
      k += 1;
    }
  }

  return {
    key,
    size,
    tiltXRad,
    tiltZRad,
    pixelCount: count,
    pixelOffset,
    uFixed,
    vFixed,
    discAlpha,
  };
}

function buildSphereShadingLut(size: number): SphereShadingLut {
  const half = size * 0.5;
  const radius = size * SPHERE_RADIUS_FRAC;
  const invR = 1 / radius;
  const aaWidth = Math.max(0.014, 1.35 * invR);
  const maxDist = 1 + aaWidth;
  const maxDist2 = maxDist * maxDist;
  const haloMax = 1.15;
  const haloMax2 = haloMax * haloMax;

  let discCount = 0;
  let haloCount = 0;
  for (let y = 0; y < size; y += 1) {
    const ny = (y + 0.5 - half) * invR;
    const ny2 = ny * ny;
    for (let x = 0; x < size; x += 1) {
      const nx = (x + 0.5 - half) * invR;
      const d2 = nx * nx + ny2;
      if (d2 < maxDist2) {
        discCount += 1;
      } else if (d2 < haloMax2) {
        haloCount += 1;
      }
    }
  }

  const shadeMul = new Uint16Array(discCount);
  const twilightAmt = new Uint8Array(discCount);
  const specAdd = new Uint8Array(discCount);
  const rimAmt = new Uint8Array(discCount);
  const haloOffset = new Uint32Array(haloCount);
  const haloAlpha = new Uint8Array(haloCount);

  let k = 0;
  let h = 0;
  for (let y = 0; y < size; y += 1) {
    const ny = (y + 0.5 - half) * invR;
    const ny2 = ny * ny;
    for (let x = 0; x < size; x += 1) {
      const nx = (x + 0.5 - half) * invR;
      const d2 = nx * nx + ny2;
      if (d2 < maxDist2) {
        const nz = d2 >= 1 ? 0 : Math.sqrt(1 - d2);
        const ndotl = nx * LIGHT_X + ny * LIGHT_Y + nz * LIGHT_Z;
        const litDiffuse = smoothstep(-0.24, 0.58, ndotl);
        const limbDark = 0.62 + 0.38 * nz ** 0.52;
        const shade = (0.065 + 1.02 * litDiffuse) * limbDark;
        const twilight = Math.exp(-((ndotl + 0.02) * (ndotl + 0.02)) / 0.026);
        const ndoth = Math.max(0, nx * HALF_X + ny * HALF_Y + nz * HALF_Z);
        const spec = ndoth ** 18 * 0.42 * Math.max(0, ndotl);
        const fresnel = (1 - nz) ** 2.7 * (0.14 + 0.86 * smoothstep(-0.2, 0.65, ndotl));

        shadeMul[k] = Math.min(340, Math.round(shade * 256));
        twilightAmt[k] = clampByte(twilight * 255);
        specAdd[k] = clampByte(spec * 255);
        rimAmt[k] = clampByte(Math.min(0.84, fresnel * 0.84) * 255);
        k += 1;
      } else if (d2 < haloMax2) {
        const dist = Math.sqrt(d2);
        const falloff = smoothstep(haloMax, 1.0, dist);
        const litSide = smoothstep(-0.35, 0.78, nx * LIGHT_X + ny * LIGHT_Y + 0.25);
        const alpha = falloff * falloff * (0.11 + 0.42 * litSide);
        haloOffset[h] = (y * size + x) * 4;
        haloAlpha[h] = clampByte(alpha * 255);
        h += 1;
      }
    }
  }

  return {
    size,
    pixelCount: discCount,
    shadeMul,
    twilightAmt,
    specAdd,
    rimAmt,
    haloOffset,
    haloAlpha,
  };
}
