/**
 * Computed-pixel ray-sphere shader encoded to PNG via `zlib`.
 *
 * Produces separate RGBA layers for a `GeneratedBodySpec`:
 * - surface: fixed upper-left light, terminator, night side, biome elevation/bands, specular
 *   glint, atmospheric Fresnel rim glow, and optional back/front planetary rings with cast shadow.
 * - cumulus clouds: swirling broken cloud cover under the same fixed light direction.
 * - overcast clouds: full-coverage illuminated cloud deck that fades in above ~50% context
 *   so `contextShare = 1` hides the surface without regenerating any PNG.
 *
 * Supports cooperative async row-chunk yielding (`yieldFn`) so 256px generation never hits
 * QuickJS's single-turn execution interrupt watchdog inside the host runtime.
 */

import { fbm3, noise3, ridged3, smoothstep } from './noise.ts';
import { GENERATED_BIOME_PALETTES, mixRgb } from './palettes.ts';
import { encodeRgbaPng } from './png.ts';
import {
  type GeneratedBodyBiome,
  type GeneratedBodySpec,
  nowPerfMs,
  RING_WIDTH_FRAC,
  SPHERE_RADIUS_FRAC,
} from './spec.ts';

const LIGHT_X = -0.62;
const LIGHT_Y = -0.46;
const LIGHT_Z = 0.635;

const HALF_LEN = Math.hypot(LIGHT_X, LIGHT_Y, LIGHT_Z + 1);
const HALF_X = LIGHT_X / HALF_LEN;
const HALF_Y = LIGHT_Y / HALF_LEN;
const HALF_Z = (LIGHT_Z + 1) / HALF_LEN;

function octavesForSize(size: number): number {
  if (size <= 16) return 2;
  if (size <= 32) return 2;
  if (size <= 96) return 3;
  return 4;
}

function clampByte(value: number): number {
  if (value <= 0) return 0;
  if (value >= 255) return 255;
  return Math.round(value);
}

interface SurfaceSample {
  readonly r: number;
  readonly g: number;
  readonly b: number;
  readonly specularMask: number;
}

function sampleBiome(
  biome: GeneratedBodyBiome,
  sx: number,
  sy: number,
  sz: number,
  seed: number,
  octaves: number,
): SurfaceSample {
  const palette = GENERATED_BIOME_PALETTES[biome];
  const lat = Math.abs(sy);

  if (biome === 'gas') {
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

  const wx = noise3(sx * 1.9 + 3.1, sy * 1.9 - 1.7, sz * 1.9 + 2.3, seed + 31);
  const wy = noise3(sx * 1.9 - 2.4, sy * 1.9 + 4.2, sz * 1.9 - 1.1, seed + 59);
  const elev = fbm3(
    sx * 2.45 + (wx - 0.5) * 0.9,
    sy * 2.45 + (wy - 0.5) * 0.9,
    sz * 2.45 + (wx - wy) * 0.45,
    seed,
    octaves,
  );

  if (biome === 'verdant') {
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

  if (biome === 'ocean') {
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

  if (biome === 'arid') {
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

function renderSurfaceRows(
  rgba: Uint8Array,
  spec: Pick<GeneratedBodySpec, 'seed' | 'biome'>,
  size: number,
  lonOffsetRad: number,
  yStart: number,
  yEnd: number,
): void {
  const palette = GENERATED_BIOME_PALETTES[spec.biome];
  const half = size * 0.5;
  const radius = size * SPHERE_RADIUS_FRAC;
  const invR = 1 / radius;
  const aaWidth = Math.max(0.012, 1.35 * invR);
  const octaves = octavesForSize(size);

  const seedAngle = (((spec.seed >>> 0) * 0.6180339887) % 1) * Math.PI * 2 + lonOffsetRad;
  const cosA = Math.cos(seedAngle);
  const sinA = Math.sin(seedAngle);
  const tilt = (((spec.seed >>> 0) % 19) - 9) * 0.035;
  const cosT = Math.cos(tilt);
  const sinT = Math.sin(tilt);

  for (let y = yStart; y < yEnd; y += 1) {
    const ny = (y + 0.5 - half) * invR;
    const ny2 = ny * ny;
    for (let x = 0; x < size; x += 1) {
      const nx = (x + 0.5 - half) * invR;
      const d2 = nx * nx + ny2;
      const idx = (y * size + x) * 4;

      if (d2 >= 1 + aaWidth * 4) {
        const dist = Math.sqrt(d2);
        if (dist < 1.14) {
          const haloFalloff = smoothstep(1.14, 1.0, dist);
          const litSide = smoothstep(-0.35, 0.75, nx * LIGHT_X + ny * LIGHT_Y + 0.25);
          const haloAlpha = haloFalloff * haloFalloff * (0.12 + 0.44 * litSide);
          rgba[idx] = clampByte(palette.rim[0]);
          rgba[idx + 1] = clampByte(palette.rim[1]);
          rgba[idx + 2] = clampByte(palette.rim[2]);
          rgba[idx + 3] = clampByte(haloAlpha * 255);
        }
        continue;
      }

      const dist = Math.sqrt(d2);
      const discAlpha = smoothstep(1 + aaWidth, 1 - aaWidth, dist);
      const nz = Math.sqrt(Math.max(0, 1 - Math.min(1, d2)));

      const ty = ny * cosT - nz * sinT;
      const tz = ny * sinT + nz * cosT;
      const sx = nx * cosA + tz * sinA;
      const sz = -nx * sinA + tz * cosA;
      const sy = ty;

      const sample = sampleBiome(spec.biome, sx, sy, sz, spec.seed >>> 0, octaves);

      const ndotl = nx * LIGHT_X + ny * LIGHT_Y + nz * LIGHT_Z;
      const diffuse = smoothstep(-0.14, 0.92, ndotl);
      const twilight = Math.exp(-((ndotl + 0.02) * (ndotl + 0.02)) / 0.028) * 0.22;
      const litFactor = 0.09 + 0.95 * diffuse ** 0.88;
      const limbDark = 0.72 + 0.28 * nz ** 0.45;

      const ndoth = Math.max(0, nx * HALF_X + ny * HALF_Y + nz * HALF_Z);
      const specular =
        ndoth ** 28 * palette.specularStrength * sample.specularMask * Math.max(0, ndotl);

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
      const finalAlpha = Math.min(1, discAlpha + haloAlpha);

      if (finalAlpha > 0) {
        const wDisc = discAlpha / finalAlpha;
        const wHalo = 1 - wDisc;
        rgba[idx] = clampByte(r * wDisc + palette.rim[0] * wHalo);
        rgba[idx + 1] = clampByte(g * wDisc + palette.rim[1] * wHalo);
        rgba[idx + 2] = clampByte(b * wDisc + palette.rim[2] * wHalo);
        rgba[idx + 3] = clampByte(finalAlpha * 255);
      }
    }
  }
}

/** Synchronous full surface RGBA render. */
export function renderSphereSurfaceRgba(
  spec: Pick<GeneratedBodySpec, 'seed' | 'biome'>,
  size: number,
  lonOffsetRad = 0,
): Uint8Array {
  const rgba = new Uint8Array(size * size * 4);
  renderSurfaceRows(rgba, spec, size, lonOffsetRad, 0, size);
  return rgba;
}

/** Cooperative async surface RGBA render yielding between row chunks for host safety. */
async function renderSphereSurfaceRgbaAsync(
  spec: Pick<GeneratedBodySpec, 'seed' | 'biome'>,
  size: number,
  lonOffsetRad: number,
  yieldFn: () => Promise<void>,
): Promise<Uint8Array> {
  const rgba = new Uint8Array(size * size * 4);
  const chunkRows = size >= 256 ? 32 : size;
  for (let y = 0; y < size; y += chunkRows) {
    renderSurfaceRows(rgba, spec, size, lonOffsetRad, y, Math.min(size, y + chunkRows));
    if (y + chunkRows < size) {
      await yieldFn();
    }
  }
  return rgba;
}

function renderCloudRows(
  cumulus: Uint8Array,
  overcast: Uint8Array,
  seed: number,
  size: number,
  lonOffsetRad: number,
  yStart: number,
  yEnd: number,
): void {
  const half = size * 0.5;
  const radius = size * SPHERE_RADIUS_FRAC;
  const invR = 1 / radius;
  const aaWidth = Math.max(0.012, 1.35 * invR);
  const octaves = Math.min(3, octavesForSize(size));
  const cloudSeed = ((seed >>> 0) + 4099) >>> 0;

  const angle = ((cloudSeed * 0.381966011) % 1) * Math.PI * 2 + lonOffsetRad;
  const cosA = Math.cos(angle);
  const sinA = Math.sin(angle);

  for (let y = yStart; y < yEnd; y += 1) {
    const ny = (y + 0.5 - half) * invR;
    const ny2 = ny * ny;
    for (let x = 0; x < size; x += 1) {
      const nx = (x + 0.5 - half) * invR;
      const d2 = nx * nx + ny2;
      if (d2 >= 1 + aaWidth) continue;

      const dist = Math.sqrt(d2);
      const discAlpha = smoothstep(1 + aaWidth, 1 - aaWidth, dist);
      const nz = Math.sqrt(Math.max(0, 1 - Math.min(1, d2)));

      const sx = nx * cosA + nz * sinA;
      const sz = -nx * sinA + nz * cosA;
      const sy = ny;

      const swirl = noise3(sx * 2.4, sy * 3.1, sz * 2.4, cloudSeed + 23);
      const bandShear = Math.sin(sy * 5.2 + swirl * 3.6) * 0.32;
      const cloudField = fbm3(
        sx * 3.1 + bandShear,
        sy * 3.8 + (swirl - 0.5) * 0.9,
        sz * 3.1 - bandShear,
        cloudSeed,
        octaves,
      );

      const ndotl = nx * LIGHT_X + ny * LIGHT_Y + nz * LIGHT_Z;
      const lit = smoothstep(-0.18, 0.88, ndotl);
      const shade = 0.14 + 0.88 * lit ** 0.82;
      const cloudR = clampByte((242 + 12 * lit) * shade);
      const cloudG = clampByte((246 + 8 * lit) * shade);
      const cloudB = clampByte(255 * shade + (1 - lit) * 18);

      const idx = (y * size + x) * 4;

      const wispAlpha = smoothstep(0.45, 0.72, cloudField) * discAlpha * 0.95;
      if (wispAlpha > 0.004) {
        cumulus[idx] = cloudR;
        cumulus[idx + 1] = cloudG;
        cumulus[idx + 2] = cloudB;
        cumulus[idx + 3] = clampByte(wispAlpha * 255);
      }

      const deckDetail = 0.84 + 0.16 * cloudField;
      overcast[idx] = clampByte(cloudR * deckDetail);
      overcast[idx + 1] = clampByte(cloudG * deckDetail);
      overcast[idx + 2] = clampByte(cloudB * deckDetail);
      const rimPreservingEdge = smoothstep(1.0, 0.9, dist);
      overcast[idx + 3] = clampByte(discAlpha * (0.8 + 0.2 * rimPreservingEdge) * 255);
    }
  }
}

/** Synchronous separate cumulus + overcast cloud buffers. */
export function renderSphereCloudsRgba(
  seed: number,
  size: number,
  lonOffsetRad = 0,
): { readonly cumulus: Uint8Array; readonly overcast: Uint8Array } {
  const cumulus = new Uint8Array(size * size * 4);
  const overcast = new Uint8Array(size * size * 4);
  renderCloudRows(cumulus, overcast, seed, size, lonOffsetRad, 0, size);
  return { cumulus, overcast };
}

async function renderSphereCloudsRgbaAsync(
  seed: number,
  size: number,
  lonOffsetRad: number,
  yieldFn: () => Promise<void>,
): Promise<{ readonly cumulus: Uint8Array; readonly overcast: Uint8Array }> {
  const cumulus = new Uint8Array(size * size * 4);
  const overcast = new Uint8Array(size * size * 4);
  const chunkRows = size >= 256 ? 32 : size;
  for (let y = 0; y < size; y += chunkRows) {
    renderCloudRows(cumulus, overcast, seed, size, lonOffsetRad, y, Math.min(size, y + chunkRows));
    if (y + chunkRows < size) {
      await yieldFn();
    }
  }
  return { cumulus, overcast };
}

/**
 * Renders separate back-half and front-half tilted planetary ring RGBA buffers
 * with Cassini banding and planet shadow cast onto the night-side back ring.
 */
export function renderRingsRgba(
  spec: Pick<GeneratedBodySpec, 'seed' | 'biome'>,
  size: number,
): {
  readonly width: number;
  readonly height: number;
  readonly back: Uint8Array;
  readonly front: Uint8Array;
} {
  const width = Math.round(size * RING_WIDTH_FRAC);
  const height = size;
  const back = new Uint8Array(width * height * 4);
  const front = new Uint8Array(width * height * 4);
  const palette = GENERATED_BIOME_PALETTES[spec.biome];

  const cx = width * 0.5;
  const cy = height * 0.5;
  const sphereR = size * SPHERE_RADIUS_FRAC;
  const innerR = sphereR * 1.11;
  const outerR = sphereR * 1.33;
  const tiltY = 0.34;
  const rollRad = -0.2;
  const cosRoll = Math.cos(rollRad);
  const sinRoll = Math.sin(rollRad);
  const seedShift = ((spec.seed >>> 0) % 97) * 0.13;

  for (let y = 0; y < height; y += 1) {
    const py = y + 0.5 - cy;
    for (let x = 0; x < width; x += 1) {
      const px = x + 0.5 - cx;
      const rx = px * cosRoll - py * sinRoll;
      const ry = px * sinRoll + py * cosRoll;
      const planeY = ry / tiltY;
      const radial = Math.hypot(rx, planeY);

      if (radial < innerR - 1.5 || radial > outerR + 1.5) continue;

      const t = (radial - innerR) / (outerR - innerR);
      const edgeFade = smoothstep(0, 0.08, t) * smoothstep(1, 0.9, t);
      if (edgeFade <= 0.005) continue;

      const band1 = 0.5 + 0.5 * Math.sin(t * 28 + seedShift);
      const band2 = 0.5 + 0.5 * Math.sin(t * 67 + seedShift * 2.1);
      const cassiniGap = 1 - 0.82 * Math.exp(-((t - 0.62) * (t - 0.62)) / 0.0022);
      const density = (0.36 + 0.42 * band1 + 0.22 * band2) * cassiniGap * edgeFade;

      const col = mixRgb(palette.ringInner, palette.ringOuter, t * 0.7 + band1 * 0.3);

      let shadow = 1;
      if (planeY < 0) {
        const alongLight = (rx * -LIGHT_X + planeY * -LIGHT_Y) / sphereR;
        const perpLight = Math.abs(rx * LIGHT_Y - planeY * LIGHT_X) / sphereR;
        if (alongLight > 0 && perpLight < 1.02) {
          shadow = 0.22 + 0.78 * smoothstep(0.82, 1.02, perpLight);
        }
      }

      const ringLit = (0.72 + 0.28 * smoothstep(-outerR, outerR, rx * LIGHT_X)) * shadow;
      const target = planeY >= 0 ? front : back;
      const idx = (y * width + x) * 4;
      target[idx] = clampByte(col[0] * ringLit);
      target[idx + 1] = clampByte(col[1] * ringLit);
      target[idx + 2] = clampByte(col[2] * ringLit);
      target[idx + 3] = clampByte(density * 0.9 * 255);
    }
  }
  return { width, height, back, front };
}

export interface EncodedPixelLayers {
  readonly surfacePng: Uint8Array;
  readonly cumulusPng: Uint8Array;
  readonly overcastPng: Uint8Array;
  readonly ringBackPng: Uint8Array | null;
  readonly ringFrontPng: Uint8Array | null;
  readonly ringWidth: number;
  readonly ringHeight: number;
  readonly surfaceMs: number;
  readonly cloudMs: number;
  readonly ringMs: number;
}

/** Synchronous generator (used by unit tests). */
export function generatePixelBodyPngs(
  spec: Pick<GeneratedBodySpec, 'seed' | 'biome' | 'rings'>,
  size: number,
  lonOffsetRad = 0,
): EncodedPixelLayers {
  const t0 = nowPerfMs();
  const surfacePng = encodeRgbaPng(size, size, renderSphereSurfaceRgba(spec, size, lonOffsetRad));
  const t1 = nowPerfMs();

  const clouds = renderSphereCloudsRgba(spec.seed, size, lonOffsetRad);
  const cumulusPng = encodeRgbaPng(size, size, clouds.cumulus);
  const overcastPng = encodeRgbaPng(size, size, clouds.overcast);
  const t2 = nowPerfMs();

  let ringBackPng: Uint8Array | null = null;
  let ringFrontPng: Uint8Array | null = null;
  let ringWidth = Math.round(size * RING_WIDTH_FRAC);
  let ringHeight = size;
  if (spec.rings) {
    const rings = renderRingsRgba(spec, size);
    ringWidth = rings.width;
    ringHeight = rings.height;
    ringBackPng = encodeRgbaPng(rings.width, rings.height, rings.back);
    ringFrontPng = encodeRgbaPng(rings.width, rings.height, rings.front);
  }
  const t3 = nowPerfMs();

  return {
    surfacePng,
    cumulusPng,
    overcastPng,
    ringBackPng,
    ringFrontPng,
    ringWidth,
    ringHeight,
    surfaceMs: t1 - t0,
    cloudMs: t2 - t1,
    ringMs: t3 - t2,
  };
}

/** Cooperative async generator that yields between chunks so QuickJS never interrupts at 256px. */
export async function generatePixelBodyPngsAsync(
  spec: Pick<GeneratedBodySpec, 'seed' | 'biome' | 'rings'>,
  size: number,
  yieldFn: () => Promise<void>,
  lonOffsetRad = 0,
): Promise<EncodedPixelLayers> {
  const t0 = nowPerfMs();
  const surfaceRgba = await renderSphereSurfaceRgbaAsync(spec, size, lonOffsetRad, yieldFn);
  await yieldFn();
  const surfacePng = encodeRgbaPng(size, size, surfaceRgba);
  const t1 = nowPerfMs();

  await yieldFn();
  const clouds = await renderSphereCloudsRgbaAsync(spec.seed, size, lonOffsetRad, yieldFn);
  await yieldFn();
  const cumulusPng = encodeRgbaPng(size, size, clouds.cumulus);
  const overcastPng = encodeRgbaPng(size, size, clouds.overcast);
  const t2 = nowPerfMs();

  let ringBackPng: Uint8Array | null = null;
  let ringFrontPng: Uint8Array | null = null;
  let ringWidth = Math.round(size * RING_WIDTH_FRAC);
  let ringHeight = size;
  if (spec.rings) {
    await yieldFn();
    const rings = renderRingsRgba(spec, size);
    ringWidth = rings.width;
    ringHeight = rings.height;
    ringBackPng = encodeRgbaPng(rings.width, rings.height, rings.back);
    ringFrontPng = encodeRgbaPng(rings.width, rings.height, rings.front);
  }
  const t3 = nowPerfMs();

  return {
    surfacePng,
    cumulusPng,
    overcastPng,
    ringBackPng,
    ringFrontPng,
    ringWidth,
    ringHeight,
    surfaceMs: t1 - t0,
    cloudMs: t2 - t1,
    ringMs: t3 - t2,
  };
}
