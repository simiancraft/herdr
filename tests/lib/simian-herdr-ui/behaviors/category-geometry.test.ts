import { describe, expect, test } from 'bun:test';
import {
  type BarRectGeometry,
  type CartesianAreaSeriesGeometry,
  type CartesianAxisTick,
  type CartesianCategoryAnchor,
  type CartesianDatumVertex,
  type CartesianLineSeriesGeometry,
  computeBandPositions,
  computeBarChartGeometry,
  computeCartesianAreaGeometry,
  computeCartesianLineGeometry,
  computeCategoryTotal,
  findNearestCategoryIndex,
  hasCartesianData,
} from '../../../../src/lib/simian-herdr-ui/behaviors/category-geometry.ts';

describe('category-geometry', () => {
  test('bands share the width, and a pointer finds the nearest category', () => {
    const bands = computeBandPositions(4, 0, 200, 0.2);
    expect(bands.positions.length).toBe(4);
    expect(bands.bandWidth).toBeCloseTo(40, 5);

    const nearest = findNearestCategoryIndex(
      [
        { index: 0, x: 20 },
        { index: 1, x: 120 },
        { index: 2, x: 220 },
      ],
      145,
    );
    expect(nearest).toBe(1);
  });

  test('a missing value splits a line, and stacked areas stand on each other', () => {
    const plot = { x: 40, y: 12, width: 240, height: 140 };
    const lineGeo = computeCartesianLineGeometry(
      ['T1', 'T2', 'T3', 'T4', 'T5'],
      [{ id: 's1', label: 'Ingress', values: [20, 35, null, 50, 65] }],
      plot,
    );
    const yTick: CartesianAxisTick | undefined = lineGeo.yTicks[0];
    const xAnchor: CartesianCategoryAnchor | undefined = lineGeo.xAnchors[0];
    const firstSeries: CartesianLineSeriesGeometry | undefined = lineGeo.series[0];
    const firstPt: CartesianDatumVertex | undefined = firstSeries?.points[0];
    expect(yTick).toBeDefined();
    expect(xAnchor).toBeDefined();
    expect(firstPt).toBeDefined();
    expect(firstSeries?.segments.length).toBe(2);
    expect(firstSeries?.points.length).toBe(4);

    const stackedArea = computeCartesianAreaGeometry(
      ['Q1', 'Q2', 'Q3'],
      [
        { id: 'a', label: 'Core', values: [30, 40, 50] },
        { id: 'b', label: 'Edge', values: [20, 25, 30] },
      ],
      plot,
      { stacked: true },
    );
    expect(stackedArea.domain.max).toBeGreaterThanOrEqual(80);
    const areaSeries0: CartesianAreaSeriesGeometry | undefined = stackedArea.series[0];
    expect(areaSeries0?.polygon.length).toBe(6);
    expect(stackedArea.series[1]?.polygon.length).toBe(6);
    const s0TopY = stackedArea.series[0]?.points[2]?.y ?? 0;
    const s1TopY = stackedArea.series[1]?.points[2]?.y ?? 0;
    expect(s1TopY).toBeLessThan(s0TopY);
  });

  test('computes grouped and stacked bar-chart rectangles in vertical and horizontal orientations', () => {
    const plot = { x: 40, y: 10, width: 200, height: 120 };
    const grouped = computeBarChartGeometry(
      ['N1', 'N2'],
      [
        { id: 'cpu', label: 'CPU', values: [40, 60] },
        { id: 'gpu', label: 'GPU', values: [25, 80] },
      ],
      plot,
      { mode: 'grouped', orientation: 'vertical' },
    );
    expect(grouped.bars.length).toBe(4);
    const firstBar: BarRectGeometry | undefined = grouped.bars[0];
    expect(firstBar?.x).toBeLessThan(grouped.bars[1]?.x ?? 0);

    const stackedHorizontal = computeBarChartGeometry(
      ['N1', 'N2'],
      [
        { id: 'cpu', label: 'CPU', values: [40, 60] },
        { id: 'gpu', label: 'GPU', values: [25, 80] },
      ],
      plot,
      { mode: 'stacked', orientation: 'horizontal' },
    );
    expect(stackedHorizontal.bars.length).toBe(4);
    expect(stackedHorizontal.bars[1]?.x).toBeGreaterThan(stackedHorizontal.bars[0]?.x ?? 0);
  });

  test('finds data only inside the categories, and totals only what is known and positive', () => {
    const series = [
      { id: 'a', label: 'A', values: [null, Number.NaN, 5] },
      { id: 'b', label: 'B', values: [null, -2, 1.5] },
    ];
    expect(hasCartesianData(['x', 'y', 'z'], series)).toBe(true);
    expect(hasCartesianData(['x'], series)).toBe(false);
    expect(hasCartesianData([], series)).toBe(false);
    expect(hasCartesianData(['x'], [])).toBe(false);
    expect([0, 1, 2, 3].map((index) => computeCategoryTotal(series, index))).toEqual([
      0, 0, 6.5, 0,
    ]);
  });
});
