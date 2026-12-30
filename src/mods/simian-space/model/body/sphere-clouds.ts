/**
 * Procedural spherical cloud layer adapter delegating directly to the unified `onion.ts`
 * sphere projector so cumulus and overcast decks share the exact same projection and lighting.
 */

import {
  createCloudLayer,
  projectOnionLayer,
  projectOnionLayerAsync,
  tiltedAxis,
} from './onion.ts';

const UPRIGHT_AXIS = tiltedAxis(0, 0);

/** Synchronous separate cumulus and overcast cloud buffers via the unified onion projector. */
export function renderSphereCloudsRgba(
  seed: number,
  size: number,
  lonOffsetRad = 0,
): { readonly cumulus: Uint8Array; readonly overcast: Uint8Array } {
  const rot = { axis: UPRIGHT_AXIS, angleRad: lonOffsetRad };
  const cumLayer = createCloudLayer(seed, size, 'cumulus', rot);
  const overLayer = createCloudLayer(seed, size, 'overcast', rot);
  const cumProj = projectOnionLayer(cumLayer, { size });
  const overProj = projectOnionLayer(overLayer, { size });
  return {
    cumulus: cumProj.kind === 'pixels' ? cumProj.rgba : new Uint8Array(size * size * 4),
    overcast: overProj.kind === 'pixels' ? overProj.rgba : new Uint8Array(size * size * 4),
  };
}

/** Cooperative async cumulus and overcast cloud buffers yielding between row chunks. */
export async function renderSphereCloudsRgbaAsync(
  seed: number,
  size: number,
  lonOffsetRad: number,
  yieldFn: () => Promise<void>,
): Promise<{ readonly cumulus: Uint8Array; readonly overcast: Uint8Array }> {
  const rot = { axis: UPRIGHT_AXIS, angleRad: lonOffsetRad };
  const cumLayer = createCloudLayer(seed, size, 'cumulus', rot);
  const overLayer = createCloudLayer(seed, size, 'overcast', rot);
  const cumProj = await projectOnionLayerAsync(cumLayer, { size }, yieldFn);
  await yieldFn();
  const overProj = await projectOnionLayerAsync(overLayer, { size }, yieldFn);
  return {
    cumulus: cumProj.kind === 'pixels' ? cumProj.rgba : new Uint8Array(size * size * 4),
    overcast: overProj.kind === 'pixels' ? overProj.rgba : new Uint8Array(size * size * 4),
  };
}
