import { describe, expect, test } from 'bun:test';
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
});
