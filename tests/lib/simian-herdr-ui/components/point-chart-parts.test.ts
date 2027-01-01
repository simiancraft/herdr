import { describe, expect, test } from 'bun:test';
import type { InspectableNode } from '../../../../src/lib/simian-herdr-ui/testing/tree.ts';
import { setupKitTestEnv } from '../standin.ts';

await setupKitTestEnv();

const { computeCartesianLineGeometry } = await import(
  '../../../../src/lib/simian-herdr-ui/behaviors/category-geometry.ts'
);
const { pointChartGuides, pointChartPlotBox, renderPointChartOverlay } = await import(
  '../../../../src/lib/simian-herdr-ui/components/point-chart-parts.ts'
);
const { resolveKitTokens } = await import('../../../../src/lib/simian-herdr-ui/skins/tokens.ts');
const { collectNodeText, readLastCallArg } = await import(
  '../../../../src/lib/simian-herdr-ui/testing/tree.ts'
);

const tokens = resolveKitTokens();
const plotBox = pointChartPlotBox(500, 220);

function chartOf(count: number) {
  const values = Array.from({ length: count }, (_unused, index) => index);
  const categories = values.map((value) => `Day ${value}`);
  return computeCartesianLineGeometry(categories, [{ id: 'a', label: 'A', values }], plotBox);
}

function overlayOf(count: number, activeCategoryIndex: number | null, showMarkers = true) {
  return renderPointChartOverlay({
    id: 'c',
    geometry: chartOf(count),
    plotBox,
    surfaceWidth: 500,
    activeCategoryIndex,
    showMarkers,
    format: (value) => `${value} u`,
    tokens,
  }) as unknown as InspectableNode[];
}

const idsWith = (nodes: readonly InspectableNode[], part: string) =>
  nodes.flatMap(({ idName }) => (idName?.includes(part) ? [idName.replace(`c-${part}-`, '')] : []));

describe('components/point-chart-parts', () => {
  test('draws a grid line for every tick, and a crosshair only at an active category', () => {
    expect(plotBox).toEqual({ x: 44, y: 12, width: 444, height: 184 });
    const geometry = chartOf(3);
    const quiet = pointChartGuides('c', geometry, plotBox, null, tokens);
    expect(quiet.map(({ id }) => id)).toEqual(geometry.yTicks.map((_tick, i) => `c-grid-${i}`));
    const read = pointChartGuides('c', geometry, plotBox, 1, tokens);
    expect(read.slice(0, -1)).toEqual(quiet);
    expect(read[read.length - 1]).toMatchObject({
      id: 'c-crosshair',
      points: [
        [266, 12],
        [266, 196],
      ],
      dashArray: [3, 3],
    });
    expect(pointChartGuides('c', geometry, plotBox, 9, tokens)).toEqual(quiet);
  });

  test('fills seven category labels, colors the active one, and keeps the ends inside', () => {
    const nodes = overlayOf(9, 4);
    // `pickEvenly` would keep five of the nine at one regular distance.
    expect(idsWith(nodes, 'xlabel')).toEqual(['0', '1', '3', '4', '5', '7', '8']);
    const label = (index: number) => nodes.find(({ idName }) => idName === `c-xlabel-${index}`);
    const read = (index: number, method: string) => {
      const node = label(index);
      return node === undefined ? undefined : readLastCallArg(node, method);
    };
    expect([0, 4, 8].map((index) => read(index, 'left'))).toEqual([44, 238, 432]);
    expect([0, 4].map((index) => read(index, 'text_color'))).toEqual([
      tokens.colors.muted,
      tokens.colors.accent,
    ]);
    expect(nodes.flatMap(collectNodeText)).toContain('0 u');
  });

  test('marks every vertex of a short series, and the ends and the active one of a long series', () => {
    expect(idsWith(overlayOf(16, 5), 'marker-a')).toHaveLength(16);
    expect(idsWith(overlayOf(17, 5), 'marker-a')).toEqual(['0', '5', '16']);
    expect(idsWith(overlayOf(17, null), 'marker-a')).toEqual(['0', '16']);
    expect(idsWith(overlayOf(17, 16), 'marker-a')).toEqual(['0', '16']);
    expect(idsWith(overlayOf(3, null, false), 'marker-a')).toEqual([]);
  });
});
