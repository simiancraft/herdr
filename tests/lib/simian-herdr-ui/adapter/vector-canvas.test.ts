import { describe, expect, test } from 'bun:test';
import type { RecordedNode } from '../../../mods/simian-space/kit-standin.ts';
import { setupKitTestEnv } from '../standin.ts';

await setupKitTestEnv();

const { hasVectorCanvasSupport, paintVectorShape, renderVectorSurface } = await import(
  '../../../../src/lib/simian-herdr-ui/adapter/vector-canvas.ts'
);
const { resolveKitTokens } = await import('../../../../src/lib/simian-herdr-ui/skins/tokens.ts');
const { findNodeById } = await import('../../../../src/lib/simian-herdr-ui/testing/tree.ts');
const { mountKit } = await import('../standin.ts');

describe('adapter/vector-canvas', () => {
  test('paints open polylines, dashed strokes, and closed filled polygons via PathBuilder and window.paint_path', () => {
    expect(hasVectorCanvasSupport()).toBe(true);
    const tokens = resolveKitTokens();

    expect(
      paintVectorShape({
        id: 'too-short',
        points: [[0, 0]],
        strokeColor: tokens.colors.series1,
        strokeWidth: 2,
      }),
    ).toBeNull();

    const driver = mountKit(() =>
      renderVectorSurface({
        id: 'vec-surface',
        width: 240,
        height: 120,
        shapes: [
          {
            id: 'vec-area',
            closed: true,
            points: [
              [10, 100],
              [10, 40],
              [120, 25],
              [220, 60],
              [220, 100],
            ],
            fill: tokens.colors.series1,
            fillOpacity: 0.2,
            strokeColor: tokens.colors.series1,
            strokeWidth: 1.5,
          },
          {
            id: 'vec-line',
            points: [
              [10, 80],
              [120, 50],
              [220, 30],
            ],
            strokeColor: tokens.colors.series2,
            strokeWidth: 2,
            dashArray: [6, 3],
          },
        ],
      }),
    );

    try {
      const root = driver.root();
      expect(findNodeById(root, 'vec-surface')).not.toBeNull();
      expect(findNodeById(root, 'vec-area')).not.toBeNull();
      expect(findNodeById(root, 'vec-line')).not.toBeNull();
    } finally {
      driver.dispose();
    }
  });

  test('fades a fill downward and strokes several lines with one opacity', () => {
    const paintsOf = (shape: Parameters<typeof paintVectorShape>[0]) => {
      const layer = paintVectorShape(shape) as unknown as RecordedNode | null;
      return layer?.childNodes.map((child) => child.paintColor) ?? [];
    };
    const points = [
      [0, 0],
      [10, 0],
      [10, 10],
    ] as const;
    expect(
      paintsOf({
        id: 'fade',
        closed: true,
        points,
        fill: '#336699',
        fillOpacity: 0.5,
        fillOpacityBelow: 0,
      }),
    ).toMatchObject([{ kind: 'linear_gradient', angle: 180, from: '#33669980', to: '#33669900' }]);
    // A color with its own alpha cannot fade; it is painted evenly instead of wrongly.
    expect(
      paintsOf({
        id: 'even',
        closed: true,
        points,
        fill: '#33669980',
        fillOpacity: 0.5,
        fillOpacityBelow: 0,
      }),
    ).toMatchObject([{ kind: 'solid', color: '#33669980' }]);
    expect(paintsOf({ id: 'plain', points, strokeColor: '#336699', strokeWidth: 1 })).toEqual([
      '#336699',
    ]);
    expect(
      paintsOf({
        id: 'parts',
        points,
        moreLines: [points],
        strokeColor: '#336699',
        strokeOpacity: 0.3,
        strokeWidth: 1,
      }),
    ).toMatchObject([{ kind: 'solid', color: '#336699' }]);
  });

  test('traces every line into one path and prefixes shared shape ids', () => {
    const tokens = resolveKitTokens();
    const shape = {
      id: 'marks',
      closed: true,
      points: [
        [0, 0],
        [4, 0],
        [4, 4],
      ],
      moreLines: [
        [
          [10, 0],
          [14, 0],
          [14, 4],
        ],
      ],
      fill: tokens.colors.accent,
    } as const;
    const driver = mountKit(() =>
      renderVectorSurface({
        id: 'row',
        width: 20,
        height: 8,
        shapes: [shape],
        reusePaths: true,
        shapeIdPrefix: 'row-',
      }),
    );
    try {
      const layer = findNodeById(driver.root(), 'row-marks') as unknown as RecordedNode;
      const path = layer.childNodes[0]?.paintPathArg;
      expect(path?.contours).toBe(2);
      const again = findNodeById(driver.rerender(), 'row-marks') as unknown as RecordedNode;
      expect(again.childNodes[0]?.paintPathArg).toBe(path);
    } finally {
      driver.dispose();
    }
  });
});
