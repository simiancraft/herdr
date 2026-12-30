/**
 * Fast, deterministic 3D value noise and fBm for seamless spherical planets and clouds.
 * Uses a precomputed permutation table so inner loops run quickly under interpreted QuickJS
 * as well as JIT runtimes, with zero polar pinching or UV seams on the unit sphere.
 */

const PERM = new Uint8Array(512);
const VAL = new Float32Array(256);

(() => {
  const p = new Uint8Array(256);
  for (let i = 0; i < 256; i += 1) p[i] = i;
  let state = 0x51a7c3f1;
  for (let i = 255; i > 0; i -= 1) {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    const j = state % (i + 1);
    const tmp = p[i] ?? 0;
    p[i] = p[j] ?? 0;
    p[j] = tmp;
  }
  for (let i = 0; i < 512; i += 1) {
    PERM[i] = p[i & 255] ?? 0;
  }
  for (let i = 0; i < 256; i += 1) {
    VAL[i] = (p[i] ?? 0) / 255;
  }
})();

/** Smooth 3D value noise in [0, 1] using permutation lookup. */
export function noise3(x: number, y: number, z: number, seed: number): number {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const zi = Math.floor(z);

  const fx = x - xi;
  const fy = y - yi;
  const fz = z - zi;

  const u = fx * fx * (3 - 2 * fx);
  const v = fy * fy * (3 - 2 * fy);
  const w = fz * fz * (3 - 2 * fz);

  const s = seed & 255;
  const X = (xi + s) & 255;
  const Y = (yi + ((seed >>> 8) & 255)) & 255;
  const Z = (zi + ((seed >>> 16) & 255)) & 255;

  const a = (PERM[X] ?? 0) + Y;
  const aa = (PERM[a] ?? 0) + Z;
  const ab = (PERM[a + 1] ?? 0) + Z;
  const b = (PERM[X + 1] ?? 0) + Y;
  const ba = (PERM[b] ?? 0) + Z;
  const bb = (PERM[b + 1] ?? 0) + Z;

  const c000 = VAL[PERM[aa] ?? 0] ?? 0;
  const c100 = VAL[PERM[ba] ?? 0] ?? 0;
  const c010 = VAL[PERM[ab] ?? 0] ?? 0;
  const c110 = VAL[PERM[bb] ?? 0] ?? 0;
  const c001 = VAL[PERM[aa + 1] ?? 0] ?? 0;
  const c101 = VAL[PERM[ba + 1] ?? 0] ?? 0;
  const c011 = VAL[PERM[ab + 1] ?? 0] ?? 0;
  const c111 = VAL[PERM[bb + 1] ?? 0] ?? 0;

  const x00 = c000 + (c100 - c000) * u;
  const x10 = c010 + (c110 - c010) * u;
  const x01 = c001 + (c101 - c001) * u;
  const x11 = c011 + (c111 - c011) * u;
  const y0 = x00 + (x10 - x00) * v;
  const y1 = x01 + (x11 - x01) * v;
  return y0 + (y1 - y0) * w;
}

/** Fractal Brownian motion in [0, 1]. */
export function fbm3(
  x: number,
  y: number,
  z: number,
  seed: number,
  octaves: number,
  lacunarity = 2.05,
  gain = 0.5,
): number {
  let sum = 0;
  let amp = 1;
  let norm = 0;
  let freq = 1;
  for (let i = 0; i < octaves; i += 1) {
    sum += amp * noise3(x * freq, y * freq, z * freq, (seed + i * 53) >>> 0);
    norm += amp;
    amp *= gain;
    freq *= lacunarity;
  }
  return norm > 0 ? sum / norm : 0;
}

/** Ridged multifractal noise in [0, 1] for ice fractures and tectonic ridges. */
export function ridged3(x: number, y: number, z: number, seed: number, octaves: number): number {
  let sum = 0;
  let amp = 1;
  let norm = 0;
  let freq = 1;
  for (let i = 0; i < octaves; i += 1) {
    const n = noise3(x * freq, y * freq, z * freq, (seed + i * 71) >>> 0);
    const ridge = 1 - Math.abs(n * 2 - 1);
    sum += amp * ridge * ridge;
    norm += amp;
    amp *= 0.52;
    freq *= 2.1;
  }
  return norm > 0 ? sum / norm : 0;
}

/** Smooth Hermite interpolation between edge0 and edge1. */
export function smoothstep(edge0: number, edge1: number, x: number): number {
  if (edge0 === edge1) return x < edge0 ? 0 : 1;
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}
