/**
 * Ray-sphere surface adapter delegating directly to the unified `onion.ts` sphere projector.
 * Keeps upper-left view-space lighting, limb darkening, specular glint, and atmospheric rim glow
 * without forking a second renderer.
 */

import {
  createSurfaceLayer,
  projectOnionLayer,
  projectOnionLayerAsync,
  tiltedAxis,
} from './onion.ts';
import type { GeneratedBodySpec } from './spec.ts';

const UPRIGHT_AXIS = tiltedAxis(0, 0);

/** Synchronous full surface RGBA render through the unified onion projector. */
export function renderSphereSurfaceRgba(
  spec: Pick<GeneratedBodySpec, 'seed' | 'biome'>,
  size: number,
  lonOffsetRad = 0,
): Uint8Array {
  const layer = createSurfaceLayer(spec, size, {
    axis: UPRIGHT_AXIS,
    angleRad: lonOffsetRad,
  });
  const projected = projectOnionLayer(layer, { size });
  return projected.kind === 'pixels' ? projected.rgba : new Uint8Array(size * size * 4);
}

/** Cooperative async surface RGBA render yielding between row chunks for host safety. */
export async function renderSphereSurfaceRgbaAsync(
  spec: Pick<GeneratedBodySpec, 'seed' | 'biome'>,
  size: number,
  lonOffsetRad: number,
  yieldFn: () => Promise<void>,
): Promise<Uint8Array> {
  const layer = createSurfaceLayer(spec, size, {
    axis: UPRIGHT_AXIS,
    angleRad: lonOffsetRad,
  });
  const projected = await projectOnionLayerAsync(layer, { size }, yieldFn);
  return projected.kind === 'pixels' ? projected.rgba : new Uint8Array(size * size * 4);
}
