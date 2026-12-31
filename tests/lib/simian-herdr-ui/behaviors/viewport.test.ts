import { describe, expect, test } from 'bun:test';
import {
  clampCropRect,
  clampViewportZoom,
  DEFAULT_VIEWPORT_TRANSFORM,
  fitBoundsToViewport,
  nudgeCropRect,
  panViewport,
  screenToWorld,
  stepViewportZoom,
  worldToScreen,
  zoomViewportAtPoint,
} from '../../../../src/lib/simian-herdr-ui/behaviors/viewport.ts';

describe('behaviors/viewport (pure model, no host)', () => {
  test('projects world <-> screen reversibly and pans cleanly', () => {
    const t0 = panViewport(DEFAULT_VIEWPORT_TRANSFORM, 40, -25);
    expect(t0).toEqual({ panX: 40, panY: -25, zoom: 1 });

    const t1 = { panX: 120, panY: -60, zoom: 2 };
    const screen = worldToScreen({ x: 35, y: 50 }, t1);
    expect(screen).toEqual({ x: 190, y: 40 });
    expect(screenToWorld(screen, t1)).toEqual({ x: 35, y: 50 });
  });

  test('zoomViewportAtPoint and stepViewportZoom keep the world point under pointer stationary', () => {
    const initial = { panX: 50, panY: 30, zoom: 1.25 };
    const pointer = { x: 260, y: 180 };
    const worldUnderPointerBefore = screenToWorld(pointer, initial);

    const zoomedIn = zoomViewportAtPoint(initial, 2.5, pointer, { minZoom: 0.25, maxZoom: 4 });
    const screenAfter = worldToScreen(worldUnderPointerBefore, zoomedIn);
    expect(screenAfter.x).toBeCloseTo(pointer.x, 6);
    expect(screenAfter.y).toBeCloseTo(pointer.y, 6);

    const steppedOut = stepViewportZoom(zoomedIn, 0.5, pointer, { minZoom: 0.25, maxZoom: 4 });
    const screenAfterStep = worldToScreen(worldUnderPointerBefore, steppedOut);
    expect(steppedOut.zoom).toBeCloseTo(1.25, 6);
    expect(screenAfterStep.x).toBeCloseTo(pointer.x, 6);
    expect(screenAfterStep.y).toBeCloseTo(pointer.y, 6);

    expect(clampViewportZoom(99, { minZoom: 0.5, maxZoom: 3 })).toBe(3);
    expect(clampViewportZoom(0.01, { minZoom: 0.5, maxZoom: 3 })).toBe(0.5);
    expect(clampViewportZoom(Number.NaN, { minZoom: 0.5, maxZoom: 3 })).toBe(1);
  });

  test('fitBoundsToViewport centers content bounds within viewport padding', () => {
    const fitted = fitBoundsToViewport(
      { x: 100, y: 50, width: 400, height: 200 },
      { width: 500, height: 300 },
      { padding: 50, minZoom: 0.2, maxZoom: 4 },
    );
    expect(fitted.zoom).toBeCloseTo(1, 6);
    const centerScreen = worldToScreen({ x: 300, y: 150 }, fitted);
    expect(centerScreen.x).toBeCloseTo(250, 6);
    expect(centerScreen.y).toBeCloseTo(150, 6);
  });

  test('clampCropRect and nudgeCropRect keep crop region bounded and enforce aspectRatio', () => {
    const img = { width: 320, height: 200 };
    const square = clampCropRect({ x: 260, y: 150, width: 120, height: 80 }, img, {
      aspectRatio: 1,
      minWidth: 32,
      minHeight: 32,
    });
    expect(square.width).toBe(120);
    expect(square.height).toBe(120);
    expect(square.x + square.width).toBeLessThanOrEqual(img.width);
    expect(square.y + square.height).toBeLessThanOrEqual(img.height);

    const nudged = nudgeCropRect(square, 50, -300, img, { aspectRatio: 1 });
    expect(nudged.x).toBe(200);
    expect(nudged.y).toBe(0);
    expect(nudged.width).toBe(120);
    expect(nudged.height).toBe(120);
  });
});
