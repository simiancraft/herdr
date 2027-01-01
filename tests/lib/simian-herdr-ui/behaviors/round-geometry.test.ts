import { describe, expect, test } from 'bun:test';
import {
  computePieChartGeometry,
  computeRadarChartGeometry,
  computeRadialChartGeometry,
  type PieSliceGeometry,
  type RadarPolygonGeometry,
  type RadarSpokeGeometry,
} from '../../../../src/lib/simian-herdr-ui/behaviors/round-geometry.ts';

describe('round-geometry', () => {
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
});
