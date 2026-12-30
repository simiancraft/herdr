/**
 * Procedural spherical cloud layer renderer producing paired cumulus and overcast RGBA buffers.
 * Uses the same fixed upper-left key light as `sphere-surface.ts` with cooperative async chunking.
 */

import { fbm3, noise3, smoothstep } from './noise.ts';
import { SPHERE_RADIUS_FRAC } from './spec.ts';
import { clampByte, LIGHT_X, LIGHT_Y, LIGHT_Z, octavesForSize } from './sphere-surface.ts';

/** Synchronous separate cumulus and overcast cloud buffers. */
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

/** Cooperative async cumulus and overcast cloud buffers yielding between row chunks. */
export async function renderSphereCloudsRgbaAsync(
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
