/**
 * Tilted planetary ring renderer producing separate back-half and front-half RGBA buffers
 * with Cassini gap banding and cast shadow from the planet sphere onto the night-side back ring.
 */

import { smoothstep } from './noise.ts';
import { GENERATED_BIOME_PALETTES, mixRgb } from './palettes.ts';
import { type GeneratedBodySpec, RING_WIDTH_FRAC, SPHERE_RADIUS_FRAC } from './spec.ts';
import { clampByte, LIGHT_X, LIGHT_Y } from './sphere-surface.ts';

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
      const shadow = computeRingShadow(rx, planeY, sphereR);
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

function computeRingShadow(rx: number, planeY: number, sphereR: number): number {
  if (planeY >= 0) return 1;
  const alongLight = (rx * -LIGHT_X + planeY * -LIGHT_Y) / sphereR;
  const perpLight = Math.abs(rx * LIGHT_Y - planeY * LIGHT_X) / sphereR;
  if (alongLight > 0 && perpLight < 1.02) {
    return 0.22 + 0.78 * smoothstep(0.82, 1.02, perpLight);
  }
  return 1;
}
