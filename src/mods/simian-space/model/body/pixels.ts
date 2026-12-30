/**
 * Computed-pixel layer orchestrator encoding procedural sphere surfaces, cumulus and overcast
 * cloud decks, and optional planetary rings into PNG byte arrays.
 *
 * Supports cooperative async row-chunk yielding (`yieldFn`) so 256px generation never hits
 * QuickJS's single-turn execution interrupt watchdog inside the host runtime.
 */

import { renderRingsRgba } from './planetary-rings.ts';
import { encodeRgbaPng } from './png.ts';
import { type GeneratedBodySpec, nowPerfMs, RING_WIDTH_FRAC } from './spec.ts';
import { renderSphereCloudsRgba, renderSphereCloudsRgbaAsync } from './sphere-clouds.ts';
import { renderSphereSurfaceRgba, renderSphereSurfaceRgbaAsync } from './sphere-surface.ts';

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

  const rings = encodeOptionalRings(spec, size);
  const t3 = nowPerfMs();

  return {
    surfacePng,
    cumulusPng,
    overcastPng,
    ...rings,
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

  if (spec.rings) {
    await yieldFn();
  }
  const rings = encodeOptionalRings(spec, size);
  const t3 = nowPerfMs();

  return {
    surfacePng,
    cumulusPng,
    overcastPng,
    ...rings,
    surfaceMs: t1 - t0,
    cloudMs: t2 - t1,
    ringMs: t3 - t2,
  };
}

function encodeOptionalRings(
  spec: Pick<GeneratedBodySpec, 'seed' | 'biome' | 'rings'>,
  size: number,
): {
  readonly ringBackPng: Uint8Array | null;
  readonly ringFrontPng: Uint8Array | null;
  readonly ringWidth: number;
  readonly ringHeight: number;
} {
  if (!spec.rings) {
    return {
      ringBackPng: null,
      ringFrontPng: null,
      ringWidth: Math.round(size * RING_WIDTH_FRAC),
      ringHeight: size,
    };
  }
  const rings = renderRingsRgba(spec, size);
  return {
    ringBackPng: encodeRgbaPng(rings.width, rings.height, rings.back),
    ringFrontPng: encodeRgbaPng(rings.width, rings.height, rings.front),
    ringWidth: rings.width,
    ringHeight: rings.height,
  };
}
