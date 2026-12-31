/**
 * Pure stationary cover geometry and asynchronous star-twinkle band definitions
 * for `galactic-backdrop`.
 *
 * Nothing translates: nebula gas, copper dust, anchored highlights, and the
 * majority of background stars stay locked at exact pixel positions while four
 * small disjoint star bands breathe in opacity at mutually-prime periods.
 */

import { SKY_HEIGHT, SKY_WIDTH, type SkyName } from './skies.ts';

type GalacticPlaneId = 'base' | 'steady' | 'twinkle-a' | 'twinkle-b' | 'twinkle-c' | 'twinkle-d';

interface GalacticTwinkleSpec {
  readonly fromOpacity: number;
  readonly toOpacity: number;
  readonly periodMs: number;
}

export interface GalacticPlaneSpec {
  readonly id: GalacticPlaneId;
  readonly assetSuffix: string;
  readonly twinkle?: GalacticTwinkleSpec | undefined;
}

export interface GalacticCoverBox {
  readonly width: number;
  readonly height: number;
  readonly centerLeft: number;
  readonly centerTop: number;
}

/**
 * Six stationary back-to-front layers shared by both `cygnus` and `cinder`:
 * - `base`: filtered nebula gas (and Cinder copper shell) rasterized at 728x408.
 * - `steady`: majority of distant stars + anchored nebula lights (static).
 * - `twinkle-a/b/c`: three subtle bright-star bands with prime-tenth periods (5.3s, 7.9s, 10.7s).
 * - `twinkle-d`: a curated subset of bright flare stars with deeper scintillation (3.7s).
 *
 * Bands `b` and `d` begin high-to-low while `a` and `c` begin low-to-high so the
 * sky shimmers asynchronously from the first frame and never drops to zero.
 */
const SKY_TWINKLE_PLANES: readonly GalacticPlaneSpec[] = [
  { id: 'base', assetSuffix: 'base' },
  { id: 'steady', assetSuffix: 'steady' },
  {
    id: 'twinkle-a',
    assetSuffix: 'twinkle-a',
    twinkle: { fromOpacity: 0.5, toOpacity: 1, periodMs: 6700 },
  },
  {
    id: 'twinkle-b',
    assetSuffix: 'twinkle-b',
    twinkle: { fromOpacity: 1, toOpacity: 0.45, periodMs: 9700 },
  },
  {
    id: 'twinkle-c',
    assetSuffix: 'twinkle-c',
    twinkle: { fromOpacity: 0.2, toOpacity: 1, periodMs: 5300 },
  },
  {
    id: 'twinkle-d',
    assetSuffix: 'twinkle-d',
    twinkle: { fromOpacity: 1, toOpacity: 0.18, periodMs: 3700 },
  },
];

const SKY_COVER_OVERSCAN = 1.04;
const SKY_COVER_MIN_BLEED_PX = 64;

/** Returns the ordered back-to-front stationary and twinkling planes for `scene`. */
export function resolveGalacticPlanes(_scene: SkyName): readonly GalacticPlaneSpec[] {
  return SKY_TWINKLE_PLANES;
}

/**
 * Computes an aspect-preserving cover rectangle with safety bleed past every
 * viewport edge so quantized host measurements never expose a gap on any side.
 */
export function computeSkyCoverBox(
  viewportWidth: number,
  viewportHeight: number,
): GalacticCoverBox {
  const vw = Math.max(1, finiteOr(viewportWidth, SKY_WIDTH));
  const vh = Math.max(1, finiteOr(viewportHeight, SKY_HEIGHT));
  const aspect = SKY_WIDTH / SKY_HEIGHT;
  const targetW = Math.max(Math.ceil(vw * SKY_COVER_OVERSCAN), vw + SKY_COVER_MIN_BLEED_PX);
  const targetH = Math.max(Math.ceil(vh * SKY_COVER_OVERSCAN), vh + SKY_COVER_MIN_BLEED_PX);
  const width = Math.max(targetW, Math.ceil(targetH * aspect));
  const height = Math.max(targetH, Math.ceil(targetW / aspect));
  return {
    width,
    height,
    centerLeft: Math.round((vw - width) / 2),
    centerTop: Math.round((vh - height) / 2),
  };
}

function finiteOr(raw: number | undefined, fallback: number): number {
  return typeof raw === 'number' && Number.isFinite(raw) ? raw : fallback;
}
