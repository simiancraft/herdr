import { describe, expect, test } from 'bun:test';
import {
  type BarRectGeometry,
  type CartesianAreaSeriesGeometry,
  type CartesianAxisTick,
  type CartesianCategoryAnchor,
  type CartesianDatumVertex,
  type CartesianLineSeriesGeometry,
  CHART_SERIES_KEYS,
  CHART_SERIES_MARKERS,
  computeBandPositions,
  computeBarChartGeometry,
  computeCartesianAreaGeometry,
  computeCartesianLineGeometry,
  computeCategoryTotal,
  computeNiceLinearDomain,
  computePieChartGeometry,
  computeRadarChartGeometry,
  computeRadialChartGeometry,
  computeSparklineGeometry,
  createLinearScale,
  findNearestCategoryIndex,
  hasCartesianData,
  type PieSliceGeometry,
  type RadarPolygonGeometry,
  type RadarSpokeGeometry,
  resolveSeriesColorKey,
  resolveSeriesDashPattern,
  resolveSeriesMarker,
} from '../../../../src/lib/simian-herdr-ui/behaviors/chart-geometry.ts';

describe('behaviors/chart-geometry (pure model, no host)', () => {
  test('computes nice linear domains, series color keys, distinct markers, and nearest-datum hit tests', () => {
    const domain = computeNiceLinearDomain([12, 47, 79], { includeZero: true, tickCount: 5 });
    expect(domain.min).toBe(0);
    expect(domain.max).toBe(80);
    expect(domain.ticks).toEqual([0, 20, 40, 60, 80]);

    const domain50 = computeNiceLinearDomain([12, 47, 83], { includeZero: true, tickCount: 5 });
    expect(domain50.ticks).toEqual([0, 50, 100]);

    expect(CHART_SERIES_KEYS.length).toBe(6);
    expect(CHART_SERIES_MARKERS.length).toBe(6);
    expect(resolveSeriesDashPattern(0)).toBeUndefined();
    expect(resolveSeriesDashPattern(1)).toEqual([6, 3]);

    const scale = createLinearScale(0, 100, 200, 0);
    expect(scale(25)).toBe(150);

    const bands = computeBandPositions(4, 0, 200, 0.2);
    expect(bands.positions.length).toBe(4);
    expect(bands.bandWidth).toBeCloseTo(40, 5);

    const markers = new Set([0, 1, 2, 3, 4, 5].map(resolveSeriesMarker));
    expect(markers.size).toBe(6);
    expect(resolveSeriesColorKey(0)).toBe('series1');
    expect(resolveSeriesColorKey(5)).toBe('series6');
    expect(resolveSeriesColorKey(6)).toBe('series1');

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

  test('computes sparkline, line-chart (with null gap splitting), and stacked/layered area-chart geometry', () => {
    const spark = computeSparklineGeometry([10, 25, 15, 40], { width: 100, height: 28, pad: 2 });
    expect(spark.points.length).toBe(4);
    expect(spark.areaPolygon.length).toBe(6);
    expect(spark.minIndex).toBe(0);
    expect(spark.maxIndex).toBe(3);
    expect(spark.lastValue).toBe(40);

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

  test('computes pie/donut sectors, radial concentric rings, and radar polar polygons', () => {
    const pie = computePieChartGeometry(
      [
        { id: 'active', label: 'Active', value: 60 },
        { id: 'idle', label: 'Idle', value: 30 },
        { id: 'offline', label: 'Offline', value: 10 },
      ],
      { cx: 100, cy: 100, outerRadius: 80, innerRadius: 36 },
    );
    expect(pie.total).toBe(100);
    expect(pie.slices.map((s) => s.percent)).toEqual([60, 30, 10]);
    const firstSlice: PieSliceGeometry | undefined = pie.slices[0];
    expect(firstSlice?.polygon.length).toBeGreaterThan(10);

    const radial = computeRadialChartGeometry(
      [
        { id: 'mem', label: 'Memory', value: 75, max: 100 },
        { id: 'io', label: 'Storage', value: 40, max: 100 },
      ],
      { cx: 100, cy: 100, outerRadius: 84, ringThickness: 12, ringGap: 6 },
    );
    expect(radial.length).toBe(2);
    expect(radial[0]?.percent).toBe(75);
    expect(radial[1]?.outerRadius).toBeLessThan(radial[0]?.innerRadius ?? 0);

    const radar = computeRadarChartGeometry(
      ['Throughput', 'Latency', 'Reliability', 'Capacity', 'Efficiency'],
      [{ id: 'cluster-a', label: 'Cluster A', values: [80, 65, 92, 74, 88] }],
      { cx: 120, cy: 120, radius: 80, maxValue: 100, levels: 4 },
    );
    expect(radar.gridRings.length).toBe(4);
    expect(radar.spokes.length).toBe(5);
    const firstSpoke: RadarSpokeGeometry | undefined = radar.spokes[0];
    const firstPoly: RadarPolygonGeometry | undefined = radar.series[0];
    expect(firstSpoke?.label).toBe('Throughput');
    expect(firstPoly?.polygon.length).toBe(5);
    expect(firstPoly?.vertices.length).toBe(5);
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
