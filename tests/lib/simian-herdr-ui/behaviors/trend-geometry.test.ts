import { describe, expect, test } from 'bun:test';
import {
  collectTrendStops,
  computeGapBands,
  computeHatchLines,
  computeTrendLinePath,
  computeTrendYDomain,
  findNearestLine,
  findNearestSorted,
  findVertexAt,
  hasTrendData,
  heightOfPathAt,
  lastTrendValue,
  simplifyPolyline,
  stepSorted,
  type TrendPoint,
  topOfPathBetween,
} from '../../../../src/lib/simian-herdr-ui/behaviors/trend-geometry.ts';
import { randomNumbers } from '../random.ts';

const PLOT = { x: 0, y: 0, width: 100, height: 100 };
const DOMAIN = { min: 0, max: 10 };
const RANGE = { min: 0, max: 10 };

function path(points: readonly TrendPoint[], gaps: readonly { from: number; to: number }[] = []) {
  return computeTrendLinePath(points, DOMAIN, RANGE, PLOT, gaps);
}

function line(...ys: readonly (number | null)[]): readonly TrendPoint[] {
  return ys.map((y, x) => ({ x, y }));
}

describe('behaviors/trend-geometry: lines', () => {
  test('projects uneven x values onto the plot and keeps the end', () => {
    const result = path([
      { x: 0, y: 0 },
      { x: 1, y: 10 },
      { x: 10, y: 5 },
    ]);
    expect(result.segments).toEqual([
      [
        [0, 100],
        [10, 0],
        [100, 50],
      ],
    ]);
    expect(result.end).toEqual([100, 50]);
    expect(result.clipped).toBe(false);
  });

  test('a missing value interrupts the line and leaves a lone point visible', () => {
    const result = path(line(1, 2, null, 4, null, 6, 7));
    expect(result.segments.map((segment) => segment.length)).toEqual([2, 2]);
    expect(result.loners).toEqual([[30, 60]]);
    expect(result.vertices.map((vertex) => vertex.x)).toEqual([0, 1, 3, 5, 6]);
  });

  test('a gap cuts between its edges, drops points inside it, and keeps points on the edges', () => {
    const cut = path(line(1, 2, 3, 4, 5), [{ from: 1, to: 3 }]);
    expect(cut.vertices.map((vertex) => vertex.x)).toEqual([0, 1, 3, 4]);
    expect(cut.segments.map((segment) => segment.map(([x]) => x))).toEqual([
      [0, 10],
      [30, 40],
    ]);
    // Between two points, with none inside, and with the edges named the wrong way around.
    const between = path(line(1, 2, 3), [{ from: 1.8, to: 1.2 }]);
    expect(between.segments.map((segment) => segment.map(([x]) => x))).toEqual([[0, 10]]);
    expect(between.loners).toEqual([[20, 70]]);
  });

  test('a line beyond the domain is cut at the edge at the height it has there', () => {
    const result = path([
      { x: -5, y: 0 },
      { x: 5, y: 10 },
      { x: 15, y: 0 },
      { x: 20, y: 9 },
    ]);
    expect(result.clipped).toBe(true);
    expect(result.segments).toEqual([
      [
        [0, 50],
        [50, 0],
        [100, 50],
      ],
    ]);
    expect(result.end).toEqual([100, 50]);
    expect(result.vertices.map((vertex) => vertex.x)).toEqual([5]);
  });

  test('a line that ends exactly on the edge is not cut', () => {
    const result = path([
      { x: 5, y: 1 },
      { x: 10, y: 2 },
    ]);
    expect(result.clipped).toBe(false);
    expect(result.end).toEqual([100, 80]);
  });

  test('a point on the edge followed by one beyond it is cut there', () => {
    const result = path([
      { x: 5, y: 1 },
      { x: 10, y: 2 },
      { x: 12, y: 9 },
    ]);
    expect(result.clipped).toBe(true);
    expect(result.end).toEqual([100, 80]);
    expect(result.segments[0]?.length).toBe(2);
  });

  test('unsorted points are read from left to right', () => {
    const result = path([
      { x: 4, y: 4 },
      { x: 0, y: 0 },
      { x: 2, y: 2 },
    ]);
    expect(result.segments[0]?.map(([x]) => x)).toEqual([0, 20, 40]);
  });

  test('knows whether there is anything to draw', () => {
    const outside = [
      { x: -5, y: 1 },
      { x: 15, y: 1 },
    ];
    expect(hasTrendData([line(1)], DOMAIN, [])).toBe(true);
    expect(hasTrendData([outside], DOMAIN, [])).toBe(true);
    expect(hasTrendData([outside], DOMAIN, [{ from: 2, to: 3 }])).toBe(false);
    expect(hasTrendData([line(null, Number.NaN)], DOMAIN, [])).toBe(false);
    expect(hasTrendData([], DOMAIN, [])).toBe(false);
    expect(hasTrendData([line(1, 2)], { min: 5, max: 5 }, [])).toBe(false);
    expect(hasTrendData([[{ x: 2, y: 1 }]], DOMAIN, [{ from: 1, to: 3 }])).toBe(false);
  });

  test('the last value is the last one inside the domain that is known', () => {
    expect(lastTrendValue(line(1, 2, 3, null), DOMAIN, [])).toBe(3);
    expect(lastTrendValue([...line(1, 2), { x: 40, y: 9 }], DOMAIN, [])).toBe(2);
    expect(lastTrendValue(line(null), DOMAIN, [])).toBeNull();
  });
});

describe('behaviors/trend-geometry: vertical range', () => {
  test('starts at zero unless told otherwise, and covers the height at a cut edge', () => {
    expect(computeTrendYDomain([line(41, 48)], DOMAIN, []).min).toBe(0);
    expect(computeTrendYDomain([line(41, 48)], DOMAIN, [], { includeZero: false }).min).toBe(40);
    const rising = [
      { x: 0, y: 0 },
      { x: 20, y: 100 },
    ];
    // The only point inside is 0, but the line leaves the plot at 50.
    expect(computeTrendYDomain([rising], DOMAIN, []).max).toBeGreaterThanOrEqual(50);
  });

  test('a stated range stays exact while it holds all values, and widens when it does not', () => {
    const held = computeTrendYDomain([line(5, 52)], DOMAIN, [], { atLeast: { min: 0, max: 60 } });
    expect([held.min, held.max]).toEqual([0, 60]);
    expect(held.ticks[0]).toBe(0);
    expect(held.ticks[held.ticks.length - 1]).toBe(60);
    const widened = computeTrendYDomain([line(5, 75)], DOMAIN, [], {
      atLeast: { min: 0, max: 60 },
    });
    expect(widened.max).toBeGreaterThanOrEqual(75);
  });
});

describe('behaviors/trend-geometry: reading', () => {
  test('collects every place where some line has a point, once and in order', () => {
    const a = path(line(1, null, 3)).vertices;
    const b = path([
      { x: 0, y: 2 },
      { x: 1.5, y: 2 },
    ]).vertices;
    expect(collectTrendStops([a, b])).toEqual([0, 1.5, 2]);
  });

  test('finds the nearest stop like a slow search does', () => {
    const random = randomNumbers(7);
    for (let round = 0; round < 300; round += 1) {
      const stops = [
        ...new Set(Array.from({ length: 1 + Math.floor(random() * 12) }, () => random() * 100)),
      ].sort((x, y) => x - y);
      const wanted = random() * 140 - 20;
      const slow = stops.reduce((best, stop) =>
        Math.abs(stop - wanted) < Math.abs(best - wanted) ? stop : best,
      );
      expect(findNearestSorted(stops, wanted)).toBe(slow);
    }
    expect(findNearestSorted([], 3)).toBeNull();
    expect(findNearestSorted([1, 3], 2)).toBe(1);
  });

  test('steps between stops, stays at the ends, and enters from the side of the key', () => {
    const stops = [2, 5, 9];
    expect(stepSorted(stops, null, 1)).toBe(2);
    expect(stepSorted(stops, null, -1)).toBe(9);
    expect(stepSorted(stops, 2, 1)).toBe(5);
    expect(stepSorted(stops, 9, 1)).toBe(9);
    expect(stepSorted(stops, 2, -1)).toBe(2);
    expect(stepSorted([], 2, 1)).toBeNull();
  });

  test('finds the point of a line at a stop, and nothing where it has none', () => {
    const { vertices } = path(line(1, null, 3, 4));
    expect(findVertexAt(vertices, 2)?.value).toBe(3);
    expect(findVertexAt(vertices, 1)).toBeNull();
    expect(findVertexAt([], 1)).toBeNull();
  });
});

describe('behaviors/trend-geometry: nearest line', () => {
  test('agrees with a slow search over densely sampled lines', () => {
    const random = randomNumbers(11);
    for (let round = 0; round < 60; round += 1) {
      const lines = Array.from({ length: 4 }, (_unused, index) => ({
        id: `line-${index}`,
        path: path(
          Array.from({ length: 11 }, (_point, x) => ({
            x,
            y: random() < 0.15 ? null : random() * 10,
          })),
        ),
      }));
      const px = random() * 100;
      const py = random() * 100;
      const distances = lines.map((candidate) => {
        let best = Number.POSITIVE_INFINITY;
        const visit = (x: number, y: number): void => {
          best = Math.min(best, Math.hypot(px - x, py - y));
        };
        for (const segment of candidate.path.segments) {
          for (let i = 1; i < segment.length; i += 1) {
            const [x0, y0] = segment[i - 1] ?? [0, 0];
            const [x1, y1] = segment[i] ?? [0, 0];
            for (let k = 0; k <= 400; k += 1) {
              visit(x0 + ((x1 - x0) * k) / 400, y0 + ((y1 - y0) * k) / 400);
            }
          }
        }
        for (const [x, y] of candidate.path.loners) visit(x, y);
        return { id: candidate.id, best };
      });
      distances.sort((a, b) => a.best - b.best);
      const [first, second] = distances;
      if (first === undefined || second === undefined) throw new Error('four lines expected');
      // Sampling is not exact: leave out ties and distances at the very limit.
      if (second.best - first.best < 0.3 || Math.abs(first.best - 10) < 0.3) continue;
      expect(findNearestLine(lines, px, py, 10)).toBe(first.best < 10 ? first.id : null);
    }
  });

  test('does not count the space inside a gap as part of a line', () => {
    const lines = [{ id: 'only', path: path(line(5, 5, 5, 5, 5, 5, 5), [{ from: 1, to: 5 }]) }];
    expect(findNearestLine(lines, 5, 53, 10)).toBe('only');
    expect(findNearestLine(lines, 30, 50, 10)).toBeNull();
    expect(findNearestLine(lines, Number.NaN, 50, 10)).toBeNull();
  });
});

describe('behaviors/trend-geometry: fewer points', () => {
  test('keeps both ends and every point that is off the drawn line', () => {
    const steps = [
      [0, 50],
      [10, 50],
      [20, 50],
      [30, 40],
      [40, 30],
      [50, 30],
    ] as const;
    expect(simplifyPolyline(steps, 0.1)).toEqual([
      [0, 50],
      [20, 50],
      [40, 30],
      [50, 30],
    ]);
    expect(simplifyPolyline(steps.slice(0, 2), 0.1)).toEqual(steps.slice(0, 2));
    const random = randomNumbers(31);
    for (let round = 0; round < 100; round += 1) {
      // Also longer than one stretch.
      const length = round % 2 === 0 ? 60 : 200;
      const full = Array.from({ length }, (_unused, x) => [x * 4, random() * 3] as const);
      const less = simplifyPolyline(full, 0.5);
      expect([less[0], less[less.length - 1]]).toEqual([full[0], full[full.length - 1]]);
      for (const [x, y] of full) {
        const after = less.findIndex(([place]) => place >= x);
        const [x1, y1] = less[after] ?? [0, 0];
        const [x0, y0] = less[Math.max(0, after - 1)] ?? [0, 0];
        const height = x1 === x0 ? y1 : y0 + ((y1 - y0) * (x - x0)) / (x1 - x0);
        // The distance to the line is never more than the distance straight up or down to it.
        const slope = x1 === x0 ? 0 : (y1 - y0) / (x1 - x0);
        expect(Math.abs(y - height) / Math.hypot(1, slope)).toBeLessThanOrEqual(0.5 + 1e-9);
      }
    }
  });
});

describe('behaviors/trend-geometry: heights, gaps, and hatching', () => {
  test('reads the height of a path between its points', () => {
    const rising = path([
      { x: 0, y: 0 },
      { x: 10, y: 10 },
    ]);
    expect(heightOfPathAt(rising, 25)).toBe(75);
    expect(heightOfPathAt(rising, 101)).toBeNull();
    expect(topOfPathBetween(rising, 20, 40)).toBe(60);
    const peak = path(line(0, 0, 9, 0));
    expect(topOfPathBetween(peak, 12, 28)).toBeCloseTo(10);
    expect(topOfPathBetween(peak, 60, 80)).toBeNull();
  });

  test('clips gap bands to the domain and leaves out those beside it', () => {
    expect(
      computeGapBands(
        [
          { from: 8, to: 20, label: 'late' },
          { from: -5, to: -1 },
          { from: 4, to: 2 },
        ],
        DOMAIN,
        PLOT,
      ),
    ).toEqual([
      { left: 80, right: 100, label: 'late' },
      { left: 20, right: 40, label: undefined },
    ]);
  });

  test('hatching stays inside its band and runs at 45 degrees', () => {
    const strokes = computeHatchLines(10, 40, 5, 95, 6);
    expect(strokes.length).toBeGreaterThan(10);
    for (const [[x0, y0], [x1, y1]] of strokes) {
      for (const x of [x0, x1]) expect(x >= 10 && x <= 40).toBe(true);
      for (const y of [y0, y1]) expect(y >= 5 && y <= 95).toBe(true);
      expect(x1 - x0).toBeCloseTo(y0 - y1);
    }
    expect(computeHatchLines(10, 10, 5, 95, 6)).toEqual([]);
  });
});
