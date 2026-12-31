/**
 * Pure parallax travel, 48-second figure-eight pose math, overscan cover
 * geometry, and GPUI native loop-bound calculators for `galactic-backdrop`.
 *
 * Implements the exact paint order, depth-plane travel budgets, 1.04x overscan
 * scale, and Cinder anchored-light plane assignments from the sky spec.
 */

import { SKY_HEIGHT, SKY_WIDTH, type SkyName } from './skies.ts';

type GalacticPlaneId = 'gas' | 'shell' | 'distant' | 'foreground' | 'gas-anchors' | 'shell-anchors';

export interface GalacticPlaneSpec {
  readonly id: GalacticPlaneId;
  readonly assetSuffix: string;
  readonly maxX: number;
  readonly maxY: number;
}

export interface GalacticCoverBox {
  readonly width: number;
  readonly height: number;
  readonly centerLeft: number;
  readonly centerTop: number;
  readonly scaleX: number;
  readonly scaleY: number;
}

export interface GalacticLayerPose {
  readonly tx: number;
  readonly ty: number;
  readonly scale: number;
}

export interface GalacticLoopBounds {
  readonly leftFrom: number;
  readonly leftTo: number;
  readonly topFrom: number;
  readonly topTo: number;
  readonly periodXMs: number;
  readonly periodYMs: number;
}

export const SKY_PARALLAX_PERIOD_SECONDS = 48;
export const SKY_PARALLAX_SCALE = 1.04;
const SKY_CAMERA_WEIGHT = 0.65;
const SKY_DRIFT_WEIGHT = 0.35;

const CYGNUS_PLANES: readonly GalacticPlaneSpec[] = [
  { id: 'gas', assetSuffix: 'gas', maxX: 3, maxY: 1.5 },
  { id: 'distant', assetSuffix: 'distant', maxX: 10, maxY: 5 },
  { id: 'foreground', assetSuffix: 'foreground', maxX: 22, maxY: 11 },
];

const CINDER_PLANES: readonly GalacticPlaneSpec[] = [
  { id: 'gas', assetSuffix: 'gas', maxX: 3, maxY: 1.5 },
  { id: 'shell', assetSuffix: 'shell', maxX: 6, maxY: 3 },
  { id: 'distant', assetSuffix: 'distant', maxX: 10, maxY: 5 },
  { id: 'foreground', assetSuffix: 'foreground', maxX: 22, maxY: 11 },
  { id: 'gas-anchors', assetSuffix: 'gas-anchors', maxX: 3, maxY: 1.5 },
  { id: 'shell-anchors', assetSuffix: 'shell-anchors', maxX: 6, maxY: 3 },
];

/** Returns the ordered back-to-front parallax depth planes for `scene`. */
export function resolveGalacticPlanes(scene: SkyName): readonly GalacticPlaneSpec[] {
  return scene === 'cinder' ? CINDER_PLANES : CYGNUS_PLANES;
}

/** Clamps normalized camera coordinates to `[-1, 1]`. */
export function clampCameraAxis(raw: number | undefined): number {
  if (raw === undefined || !Number.isFinite(raw)) return 0;
  return Math.max(-1, Math.min(1, raw));
}

/**
 * Computes the exact figure-eight SVG-space transform (`tx`, `ty`, `scale`) for
 * one depth plane at elapsed `seconds` and normalized `(cameraX, cameraY)`.
 * Closes seamlessly in position and velocity at `seconds = 0` and `periodSeconds`.
 */
export function computeSkyLayerPose(
  plane: Pick<GalacticPlaneSpec, 'maxX' | 'maxY'>,
  seconds: number,
  cameraX = 0,
  cameraY = 0,
  options?: {
    readonly periodSeconds?: number | undefined;
    readonly amplitudeScale?: number | undefined;
  },
): GalacticLayerPose {
  const period = positiveOr(options?.periodSeconds, SKY_PARALLAX_PERIOD_SECONDS);
  const amp = clampAmplitude(options?.amplitudeScale);
  const wrapped = ((finiteOr(seconds, 0) % period) + period) % period;
  const phase = 2 * Math.PI * (wrapped / period);
  const x = SKY_CAMERA_WEIGHT * clampCameraAxis(cameraX) + SKY_DRIFT_WEIGHT * Math.sin(phase);
  const y = SKY_CAMERA_WEIGHT * clampCameraAxis(cameraY) + SKY_DRIFT_WEIGHT * Math.sin(2 * phase);
  const baseOffsetX = -((SKY_WIDTH * (SKY_PARALLAX_SCALE - 1)) / 2);
  const baseOffsetY = -((SKY_HEIGHT * (SKY_PARALLAX_SCALE - 1)) / 2);
  return {
    tx: +(baseOffsetX - plane.maxX * amp * x).toFixed(4),
    ty: +(baseOffsetY - plane.maxY * amp * y).toFixed(4),
    scale: SKY_PARALLAX_SCALE,
  };
}

/**
 * Computes an aspect-preserving overscan cover rectangle sized to `scale`
 * (default `1.04x`) so parallax travel never exposes any viewport edge.
 */
export function computeSkyCoverBox(
  viewportWidth: number,
  viewportHeight: number,
  overscanScale = SKY_PARALLAX_SCALE,
): GalacticCoverBox {
  const vw = Math.max(1, finiteOr(viewportWidth, SKY_WIDTH));
  const vh = Math.max(1, finiteOr(viewportHeight, SKY_HEIGHT));
  const aspect = SKY_WIDTH / SKY_HEIGHT;
  const baseW = Math.max(vw, Math.ceil(vh * aspect));
  const baseH = Math.max(vh, Math.ceil(vw / aspect));
  const scale = Math.max(1, finiteOr(overscanScale, SKY_PARALLAX_SCALE));
  const width = Math.ceil(baseW * scale);
  const height = Math.ceil(baseH * scale);
  return {
    width,
    height,
    centerLeft: Math.round((vw - width) / 2),
    centerTop: Math.round((vh - height) / 2),
    scaleX: baseW / SKY_WIDTH,
    scaleY: baseH / SKY_HEIGHT,
  };
}

/**
 * Converts a depth plane's travel budget and camera bias into GPUI native
 * `.loop('left', ...)` and `.loop('top', ...)` pixel bounds (1:2 X:Y period
 * ratio reproducing the 48-second figure-eight autonomously in the compositor).
 */
export function computeSkyLoopBounds(
  cover: GalacticCoverBox,
  plane: Pick<GalacticPlaneSpec, 'maxX' | 'maxY'>,
  cameraX = 0,
  cameraY = 0,
  options?: {
    readonly periodSeconds?: number | undefined;
    readonly amplitudeScale?: number | undefined;
  },
): GalacticLoopBounds {
  const periodSec = positiveOr(options?.periodSeconds, SKY_PARALLAX_PERIOD_SECONDS);
  const amp = clampAmplitude(options?.amplitudeScale);
  const camX = clampCameraAxis(cameraX);
  const camY = clampCameraAxis(cameraY);
  const maxPxX = plane.maxX * amp * cover.scaleX;
  const maxPxY = plane.maxY * amp * cover.scaleY;
  const biasX = -maxPxX * SKY_CAMERA_WEIGHT * camX;
  const biasY = -maxPxY * SKY_CAMERA_WEIGHT * camY;
  const driftX = maxPxX * SKY_DRIFT_WEIGHT;
  const driftY = maxPxY * SKY_DRIFT_WEIGHT;
  const periodXMs = Math.max(200, Math.round(periodSec * 1000));
  const periodYMs = Math.max(100, Math.round(periodXMs / 2));

  return {
    leftFrom: Math.round((cover.centerLeft + biasX - driftX) * 10) / 10,
    leftTo: Math.round((cover.centerLeft + biasX + driftX) * 10) / 10,
    topFrom: Math.round((cover.centerTop + biasY - driftY) * 10) / 10,
    topTo: Math.round((cover.centerTop + biasY + driftY) * 10) / 10,
    periodXMs,
    periodYMs,
  };
}

function finiteOr(raw: number | undefined, fallback: number): number {
  return typeof raw === 'number' && Number.isFinite(raw) ? raw : fallback;
}

function positiveOr(raw: number | undefined, fallback: number): number {
  return typeof raw === 'number' && Number.isFinite(raw) && raw > 0 ? raw : fallback;
}

function clampAmplitude(raw: number | undefined): number {
  if (raw === undefined || !Number.isFinite(raw)) return 1;
  return Math.max(0, Math.min(2, raw));
}
