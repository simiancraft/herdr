/**
 * Pure unit tests for the nested-sphere ("onion") model and unified orthographic projector.
 * Verifies inside-out layer order, axis-angle rotation, fixed view-space lighting,
 * decal limb foreshortening and far-side occlusion, and tilted moon shell depth/ring agreement.
 */

import { describe, expect, test } from 'bun:test';
import {
  buildOnionBodyModel,
  createCloudLayer,
  createDecalLayer,
  createMoonShellLayer,
  createSurfaceLayer,
  normalizeVec3,
  ONION_CLOUD_AXIS,
  ONION_MOON_TILT_X,
  ONION_MOON_TILT_Z,
  ONION_SURFACE_AXIS,
  projectMoonShellRingPolylines,
  projectOnionLayer,
  projectOnionLayerAsync,
  rotateVec3,
  tiltedAxis,
} from '../../../../../src/mods/simian-space/model/body/onion.ts';

function lumaAt(rgba: Uint8Array, size: number, x: number, y: number): number {
  const idx = (y * size + x) * 4;
  return (rgba[idx] ?? 0) * 0.299 + (rgba[idx + 1] ?? 0) * 0.587 + (rgba[idx + 2] ?? 0) * 0.114;
}

function opaqueBounds(
  rgba: Uint8Array,
  size: number,
): {
  readonly count: number;
  readonly width: number;
  readonly height: number;
} {
  let count = 0;
  let minX = size;
  let maxX = -1;
  let minY = size;
  let maxY = -1;
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      if ((rgba[(y * size + x) * 4 + 3] ?? 0) > 40) {
        count += 1;
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }
  return {
    count,
    width: maxX >= minX ? maxX - minX + 1 : 0,
    height: maxY >= minY ? maxY - minY + 1 : 0,
  };
}

describe('onion nested-sphere model and unified projector', () => {
  test('normalizeVec3, tiltedAxis, and rotateVec3 preserve length and rotate cleanly around arbitrary axes', () => {
    expect(normalizeVec3({ x: 0, y: 0, z: 0 })).toEqual({ x: 0, y: 1, z: 0 });
    const axis = tiltedAxis(0.3, -0.4);
    expect(Math.hypot(axis.x, axis.y, axis.z)).toBeCloseTo(1, 6);

    const v = { x: 0, y: 0, z: 1 };
    const r90 = rotateVec3(v, { x: 0, y: 1, z: 0 }, Math.PI * 0.5);
    expect(r90.x).toBeCloseTo(1, 5);
    expect(r90.y).toBeCloseTo(0, 5);
    expect(r90.z).toBeCloseTo(0, 5);

    // Vector parallel to axis stays invariant under rotation.
    const unchanged = rotateVec3(axis, axis, 1.23);
    expect(unchanged.x).toBeCloseTo(axis.x, 5);
    expect(unchanged.y).toBeCloseTo(axis.y, 5);
    expect(unchanged.z).toBeCloseTo(axis.z, 5);
  });

  test('buildOnionBodyModel orders concentric layers strictly from the inside out', () => {
    const model = buildOnionBodyModel({
      spec: { seed: 42, biome: 'verdant' },
      size: 64,
      surfaceAngleRad: 0.4,
      cloudAngleRad: 0.9,
      moonAngleRad: 1.2,
      moonCount: 3,
    });
    expect(model.layers.map((l) => l.id)).toEqual([
      'surface',
      'decal',
      'clouds-cumulus',
      'moon-shell',
    ]);
    for (let i = 1; i < model.layers.length; i += 1) {
      expect(model.layers[i]?.radius ?? 0).toBeGreaterThan(model.layers[i - 1]?.radius ?? 0);
    }
  });

  test('fixed view-space lighting keeps the upper-left limb brighter than the lower-right night side across rotations', () => {
    const size = 48;
    for (const angleRad of [0, Math.PI * 0.5, Math.PI, Math.PI * 1.5]) {
      const layer = createSurfaceLayer({ seed: 42, biome: 'verdant' }, size, {
        axis: ONION_SURFACE_AXIS,
        angleRad,
      });
      const proj = projectOnionLayer(layer, { size });
      expect(proj.kind).toBe('pixels');
      if (proj.kind === 'pixels') {
        expect(lumaAt(proj.rgba, size, 18, 18)).toBeGreaterThan(lumaAt(proj.rgba, size, 32, 32));
      }
    }
  });

  test('decal sphere wraps around the surface, foreshortens toward the limb, and vanishes on the far side', () => {
    const size = 96;
    const axis = tiltedAxis(0, 0);

    const frontProj = projectOnionLayer(createDecalLayer({ axis, angleRad: 0 }), { size });
    const limbProj = projectOnionLayer(createDecalLayer({ axis, angleRad: 1.1 }), { size });
    const farProj = projectOnionLayer(createDecalLayer({ axis, angleRad: Math.PI }), { size });

    expect(frontProj.kind).toBe('pixels');
    expect(limbProj.kind).toBe('pixels');
    expect(farProj.kind).toBe('pixels');
    if (frontProj.kind !== 'pixels' || limbProj.kind !== 'pixels' || farProj.kind !== 'pixels') {
      return;
    }

    const front = opaqueBounds(frontProj.rgba, size);
    const limb = opaqueBounds(limbProj.rgba, size);
    const far = opaqueBounds(farProj.rgba, size);

    // Front-facing crest is prominent and roughly circular/square.
    expect(front.count).toBeGreaterThan(150);
    expect(Math.abs(front.width - front.height)).toBeLessThanOrEqual(4);

    // Near the limb (~63 deg), horizontal width foreshortens sharply relative to height.
    expect(limb.count).toBeGreaterThan(40);
    expect(limb.width).toBeLessThan(front.width * 0.72);
    expect(limb.width).toBeLessThan(limb.height);

    // On the far side (180 deg), the decal is completely hidden behind the sphere.
    expect(far.count).toBe(0);
  });

  test('cloud sphere on a distinct tilted axis varies across rotation angles and async projection matches sync', async () => {
    const size = 32;
    const layerA = createCloudLayer(42, size, 'cumulus', { axis: ONION_CLOUD_AXIS, angleRad: 0 });
    const layerB = createCloudLayer(42, size, 'cumulus', { axis: ONION_CLOUD_AXIS, angleRad: 1.5 });
    const syncA = projectOnionLayer(layerA, { size });
    const asyncA = await projectOnionLayerAsync(layerA, { size }, () => Promise.resolve());
    const syncB = projectOnionLayer(layerB, { size });

    expect(syncA.kind).toBe('pixels');
    expect(asyncA.kind).toBe('pixels');
    expect(syncB.kind).toBe('pixels');
    if (syncA.kind === 'pixels' && asyncA.kind === 'pixels' && syncB.kind === 'pixels') {
      expect(Buffer.compare(Buffer.from(syncA.rgba), Buffer.from(asyncA.rgba))).toBe(0);
      expect(Buffer.compare(Buffer.from(syncA.rgba), Buffer.from(syncB.rgba))).not.toBe(0);
    }
  });

  test('moon shell rotates points from front to back by depth and agrees with projected ring polylines', () => {
    const opts = { size: 96, centerX: 180, centerY: 140, baseRadiusPx: 36 };
    const layer0 = createMoonShellLayer(1, 2.35, ONION_MOON_TILT_X, ONION_MOON_TILT_Z, 0);
    const layerPi = createMoonShellLayer(1, 2.35, ONION_MOON_TILT_X, ONION_MOON_TILT_Z, Math.PI);

    const p0 = projectOnionLayer(layer0, opts);
    const pPi = projectOnionLayer(layerPi, opts);
    expect(p0.kind).toBe('points');
    expect(pPi.kind).toBe('points');
    if (p0.kind !== 'points' || pPi.kind !== 'points') return;

    const m0 = p0.points[0];
    const mPi = pPi.points[0];
    expect(m0).toBeDefined();
    expect(mPi).toBeDefined();
    if (m0 === undefined || mPi === undefined) return;

    // Rotating the shell by PI flips depth sign (front <-> back).
    expect(m0.inFront).not.toBe(mPi.inFront);
    expect(m0.depth + mPi.depth).toBeCloseTo(0, 4);

    // Every projected moon lies directly on the matching front or back orbital polyline.
    const rings = projectMoonShellRingPolylines(layer0, opts, 128);
    expect(rings.back.length).toBeGreaterThan(0);
    expect(rings.front.length).toBeGreaterThan(0);

    for (const moon of [m0, mPi]) {
      const targetSegs = moon.inFront ? rings.front : rings.back;
      let minDist = Number.POSITIVE_INFINITY;
      for (const seg of targetSegs) {
        for (const pt of seg) {
          const d = Math.hypot(pt.x - moon.x, pt.y - moon.y);
          if (d < minDist) minDist = d;
        }
      }
      expect(minDist).toBeLessThan(2.5);
    }
  });
});
