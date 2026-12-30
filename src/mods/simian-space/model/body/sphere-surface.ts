/**
 * Ray-sphere surface shader: upper-left key light, terminator twilight, limb darkening,
 * specular glint, atmospheric Fresnel rim glow, and cooperative async row chunking.
 */

import { sampleBiome } from './biome-sample.ts';
import { smoothstep } from './noise.ts';
import { GENERATED_BIOME_PALETTES, type GeneratedBiomePalette } from './palettes.ts';
import { type GeneratedBodySpec, SPHERE_RADIUS_FRAC } from './spec.ts';

export const LIGHT_X = -0.62;
export const LIGHT_Y = -0.46;
export const LIGHT_Z = 0.635;

const HALF_LEN = Math.hypot(LIGHT_X, LIGHT_Y, LIGHT_Z + 1);
const HALF_X = LIGHT_X / HALF_LEN;
const HALF_Y = LIGHT_Y / HALF_LEN;
const HALF_Z = (LIGHT_Z + 1) / HALF_LEN;

/** Chooses noise octave count for a target pixel size to keep small discs crisp and fast. */
export function octavesForSize(size: number): number {
  if (size <= 16) return 2;
  if (size <= 32) return 2;
  if (size <= 96) return 3;
  return 4;
}

/** Clamps and rounds a numeric channel value into the unsigned byte range [0, 255]. */
export function clampByte(value: number): number {
  if (value <= 0) return 0;
  if (value >= 255) return 255;
  return Math.round(value);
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
export async function renderSphereSurfaceRgbaAsync(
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
  const seed = spec.seed >>> 0;

  const seedAngle = ((seed * 0.6180339887) % 1) * Math.PI * 2 + lonOffsetRad;
  const cosA = Math.cos(seedAngle);
  const sinA = Math.sin(seedAngle);
  const tilt = ((seed % 19) - 9) * 0.035;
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
        writeOuterHaloPixel(rgba, idx, palette, nx, ny, d2);
        continue;
      }

      shadeSurfacePixel(
        rgba,
        idx,
        spec.biome,
        palette,
        seed,
        octaves,
        nx,
        ny,
        d2,
        aaWidth,
        cosA,
        sinA,
        cosT,
        sinT,
      );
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
): void {
  const dist = Math.sqrt(d2);
  if (dist >= 1.14) return;
  const haloFalloff = smoothstep(1.14, 1.0, dist);
  const litSide = smoothstep(-0.35, 0.75, nx * LIGHT_X + ny * LIGHT_Y + 0.25);
  const haloAlpha = haloFalloff * haloFalloff * (0.12 + 0.44 * litSide);
  rgba[idx] = clampByte(palette.rim[0]);
  rgba[idx + 1] = clampByte(palette.rim[1]);
  rgba[idx + 2] = clampByte(palette.rim[2]);
  rgba[idx + 3] = clampByte(haloAlpha * 255);
}

function shadeSurfacePixel(
  rgba: Uint8Array,
  idx: number,
  biome: GeneratedBodySpec['biome'],
  palette: GeneratedBiomePalette,
  seed: number,
  octaves: number,
  nx: number,
  ny: number,
  d2: number,
  aaWidth: number,
  cosA: number,
  sinA: number,
  cosT: number,
  sinT: number,
): void {
  const dist = Math.sqrt(d2);
  const discAlpha = smoothstep(1 + aaWidth, 1 - aaWidth, dist);
  const nz = Math.sqrt(Math.max(0, 1 - Math.min(1, d2)));

  const ty = ny * cosT - nz * sinT;
  const tz = ny * sinT + nz * cosT;
  const sx = nx * cosA + tz * sinA;
  const sz = -nx * sinA + tz * cosA;
  const sy = ty;

  const sample = sampleBiome(biome, sx, sy, sz, seed, octaves);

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
