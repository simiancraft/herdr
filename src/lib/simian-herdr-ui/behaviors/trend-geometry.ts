/**
 * Pure geometry for `trend-chart` and `tick-strip`: lines over a real-valued
 * horizontal axis (time in milliseconds, days of age) with gaps, clipping at
 * the domain edges, reading stops, nearest-line hit tests, and hatched gap
 * bands. Where names and the reading panel stand is in `label-placement.ts`.
 *
 * Pure TypeScript with zero host or UI-layer imports.
 */

import {
  type ChartPlotBox,
  computeNiceLinearDomain,
  createLinearScale,
  type LinearDomainResult,
} from './chart-geometry.ts';

export type TrendDash = 'solid' | 'dashed' | 'dotted' | 'long-dash';

export interface TrendPoint {
  readonly x: number;
  readonly y: number | null;
}

export interface TrendRange {
  readonly min: number;
  readonly max: number;
}

export interface TrendGap {
  readonly from: number;
  readonly to: number;
  readonly label?: string | undefined;
}

export type TrendPixel = readonly [number, number];

export interface TrendVertex {
  readonly x: number;
  readonly value: number;
  readonly px: number;
  readonly py: number;
}

export interface TrendLinePath {
  /** Unbroken stretches with at least two points. */
  readonly segments: readonly (readonly TrendPixel[])[];
  /** Points with no neighbour on either side; a stroke alone would not show them. */
  readonly loners: readonly TrendPixel[];
  readonly vertices: readonly TrendVertex[];
  readonly end: TrendPixel | null;
  /** The line goes on beyond the right edge of the domain. */
  readonly clipped: boolean;
}

export interface TrendGapBand {
  readonly left: number;
  readonly right: number;
  readonly label: string | undefined;
}

export interface TrendHitLine {
  readonly id: string;
  readonly path: Pick<TrendLinePath, 'segments' | 'vertices'>;
}

export const TREND_DASH_PATTERNS: Readonly<Record<TrendDash, readonly number[] | undefined>> = {
  solid: undefined,
  dashed: [6, 3],
  dotted: [2, 3],
  'long-dash': [12, 4],
};

/**
 * A long line is simplified in stretches of so many points, each of which keeps its ends: on one
 * that goes up and down all the time, the work would otherwise grow with the square of its length.
 */
const SIMPLIFY_STRETCH = 16;

/** Reports whether any line has something to draw inside the domain. */
export function hasTrendData(
  lines: readonly (readonly TrendPoint[])[],
  domain: TrendRange,
  gaps: readonly TrendGap[],
): boolean {
  if (!(Number.isFinite(domain.min) && Number.isFinite(domain.max) && domain.max > domain.min)) {
    return false;
  }
  for (const points of lines) {
    for (const { x, y } of points) {
      if (y === null || !Number.isFinite(y)) continue;
      if (x >= domain.min && x <= domain.max && !isInsideGap(x, gaps)) return true;
    }
  }
  // No point inside: a line may still cross the whole domain between two outer points.
  let crosses = false;
  const mark = (): void => {
    crosses = true;
  };
  const sink: TrendWalkSink = { vertex: mark, moveTo: mark, lineTo: mark, clipEnd: noop };
  for (const points of lines) walkTrendLine(points, domain, gaps, sink);
  return crosses;
}

/** Returns the last known value of a line inside the domain, or `null`. */
export function lastTrendValue(
  points: readonly TrendPoint[],
  domain: TrendRange,
  gaps: readonly TrendGap[],
): number | null {
  let last: number | null = null;
  walkTrendLine(points, domain, gaps, {
    vertex: (_x, y) => {
      last = y;
    },
    moveTo: noop,
    lineTo: noop,
    clipEnd: noop,
  });
  return last;
}

/**
 * Computes a rounded vertical domain covering every visible value, including
 * the values where a line crosses a domain edge. `atLeast` states a range the
 * axis covers in any case; it stays exact unless a value lies outside it, so
 * no value is ever drawn at a place it does not have. Whole numbers get whole
 * ticks.
 */
export function computeTrendYDomain(
  lines: readonly (readonly TrendPoint[])[],
  domain: TrendRange,
  gaps: readonly TrendGap[],
  options?: { readonly includeZero?: boolean; readonly atLeast?: TrendRange | undefined },
): LinearDomainResult {
  let lo = Number.POSITIVE_INFINITY;
  let hi = Number.NEGATIVE_INFINITY;
  let integer = true;
  const cover = (_x: number, y: number): void => {
    lo = Math.min(lo, y);
    hi = Math.max(hi, y);
  };
  const sink: TrendWalkSink = {
    vertex: (x, y) => {
      cover(x, y);
      integer &&= Number.isInteger(y);
    },
    moveTo: cover,
    lineTo: cover,
    clipEnd: noop,
  };
  for (const points of lines) walkTrendLine(points, domain, gaps, sink);

  const range = options?.atLeast;
  if (range !== undefined && Number.isFinite(range.min) && Number.isFinite(range.max)) {
    const min = Math.min(range.min, range.max);
    const max = Math.max(range.min, range.max);
    if (max > min && !(lo < min) && !(hi > max)) {
      const nice = computeNiceLinearDomain([min, max], { includeZero: false, integer });
      return { min, max, step: nice.step, ticks: nice.ticks.filter((t) => t >= min && t <= max) };
    }
    lo = Math.min(lo, min);
    hi = Math.max(hi, max);
  }
  return computeNiceLinearDomain([lo, hi], { includeZero: options?.includeZero ?? true, integer });
}

/**
 * Projects one line into pixels. A `null`, a point inside a gap, or a gap
 * between two points interrupts the line; a part beyond the domain is cut at
 * the edge.
 */
export function computeTrendLinePath(
  points: readonly TrendPoint[],
  domain: TrendRange,
  yDomain: TrendRange,
  plot: ChartPlotBox,
  gaps: readonly TrendGap[],
): TrendLinePath {
  const xScale = createLinearScale(domain.min, domain.max, plot.x, plot.x + plot.width);
  const yScale = createLinearScale(yDomain.min, yDomain.max, plot.y + plot.height, plot.y);

  const segments: TrendPixel[][] = [];
  const loners: TrendPixel[] = [];
  const vertices: TrendVertex[] = [];
  let current: TrendPixel[] = [];
  let edge: TrendPixel | null = null;

  const flush = (): void => {
    const only = current[0];
    if (current.length >= 2) segments.push(current);
    else if (only !== undefined) loners.push(only);
    current = [];
  };

  walkTrendLine(points, domain, gaps, {
    vertex: (x, y) => {
      vertices.push({ x, value: y, px: xScale(x), py: yScale(y) });
    },
    moveTo: (x, y) => {
      flush();
      current = [[xScale(x), yScale(y)]];
    },
    lineTo: (x, y) => {
      current.push([xScale(x), yScale(y)]);
    },
    clipEnd: (x, y) => {
      edge = [xScale(x), yScale(y)];
    },
  });
  flush();

  const last = vertices[vertices.length - 1];
  const end: TrendPixel | null = edge ?? (last !== undefined ? [last.px, last.py] : null);
  return { segments, loners, vertices, end, clipped: edge !== null };
}

/** Returns the sorted, unique x values at which at least one line has a visible point. */
export function collectTrendStops(vertexLists: readonly (readonly TrendVertex[])[]): number[] {
  const xs: number[] = [];
  for (const list of vertexLists) {
    for (const vertex of list) xs.push(vertex.x);
  }
  xs.sort((a, b) => a - b);
  const unique: number[] = [];
  for (const x of xs) {
    if (unique.length === 0 || unique[unique.length - 1] !== x) unique.push(x);
  }
  return unique;
}

/** Finds the value in ascending `sorted` nearest to `value` (the lower one on a tie). */
export function findNearestSorted(sorted: readonly number[], value: number): number | null {
  if (sorted.length === 0 || !Number.isFinite(value)) return null;
  let lo = 0;
  let hi = sorted.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if ((sorted[mid] ?? 0) < value) lo = mid + 1;
    else hi = mid;
  }
  const above = sorted[lo] ?? 0;
  const below = sorted[lo - 1];
  if (below !== undefined && value - below <= above - value) return below;
  return above;
}

/** Steps `delta` stops from `current` in ascending `sorted`, starting at an end when `current` is `null`. */
export function stepSorted(
  sorted: readonly number[],
  current: number | null,
  delta: number,
): number | null {
  if (sorted.length === 0) return null;
  const step = Math.trunc(delta);
  if (current === null) {
    return step >= 0 ? (sorted[0] ?? null) : (sorted[sorted.length - 1] ?? null);
  }
  const nearest = findNearestSorted(sorted, current);
  const index = nearest === null ? 0 : sorted.indexOf(nearest);
  const next = clamp(index + step, 0, sorted.length - 1);
  return sorted[next] ?? null;
}

/** Finds the vertex of ascending `vertices` whose x equals `x` exactly. */
export function findVertexAt(vertices: readonly TrendVertex[], x: number): TrendVertex | null {
  let lo = 0;
  let hi = vertices.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const candidate = vertices[mid];
    if (candidate === undefined) return null;
    if (candidate.x === x) return candidate;
    if (candidate.x < x) lo = mid + 1;
    else hi = mid - 1;
  }
  return null;
}

/** Returns the id of the line nearest to `(px, py)` within `maxDistance`, or `null`. */
export function findNearestLine(
  lines: readonly TrendHitLine[],
  px: number,
  py: number,
  maxDistance: number,
): string | null {
  if (!(Number.isFinite(px) && Number.isFinite(py))) return null;
  let bestId: string | null = null;
  let bestDistance = maxDistance;
  for (const line of lines) {
    for (const segment of line.path.segments) {
      for (let i = 1; i < segment.length; i += 1) {
        const a = segment[i - 1];
        const b = segment[i];
        if (a === undefined || b === undefined || b[0] < px - maxDistance) continue;
        if (a[0] > px + maxDistance) break;
        const distance = distanceToSegment(px, py, a, b);
        if (distance <= bestDistance) {
          bestDistance = distance;
          bestId = line.id;
        }
      }
    }
    for (const vertex of line.path.vertices) {
      if (vertex.px < px - maxDistance) continue;
      if (vertex.px > px + maxDistance) break;
      const distance = Math.hypot(px - vertex.px, py - vertex.py);
      if (distance <= bestDistance) {
        bestDistance = distance;
        bestId = line.id;
      }
    }
  }
  return bestId;
}

/** Returns the height of a path at pixel column `px`, or `null` where it is interrupted. */
export function heightOfPathAt(path: Pick<TrendLinePath, 'segments'>, px: number): number | null {
  for (const segment of path.segments) {
    for (let i = 1; i < segment.length; i += 1) {
      const a = segment[i - 1];
      const b = segment[i];
      if (a === undefined || b === undefined || px < a[0] || px > b[0]) continue;
      return interpolate(a[0], a[1], b[0], b[1], px);
    }
  }
  return null;
}

/** Returns the topmost pixel row a path reaches between two columns, or `null` when it is not there. */
export function topOfPathBetween(
  path: Pick<TrendLinePath, 'segments' | 'vertices'>,
  left: number,
  right: number,
): number | null {
  let top: number | null = null;
  const reach = (y: number | null): void => {
    if (y !== null) top = top === null ? y : Math.min(top, y);
  };
  reach(heightOfPathAt(path, left));
  reach(heightOfPathAt(path, right));
  for (const vertex of path.vertices) {
    if (vertex.px >= left && vertex.px <= right) reach(vertex.py);
  }
  return top;
}

/**
 * Leaves out points that no eye would miss: the line through the others passes
 * them within `tolerance` pixels. Steps and level stretches shrink the most.
 * The host copies every point of a path in every render, so fewer points make
 * a chart cheaper to draw. Both ends are kept.
 */
export function simplifyPolyline(
  points: readonly TrendPixel[],
  tolerance: number,
): readonly TrendPixel[] {
  if (points.length <= 2) return points;
  const kept = new Set([0]);
  const open: (readonly [from: number, to: number])[] = [];
  for (let from = 0; from < points.length - 1; from += SIMPLIFY_STRETCH) {
    const to = Math.min(points.length - 1, from + SIMPLIFY_STRETCH);
    kept.add(to);
    open.push([from, to]);
  }
  for (let span = open.pop(); span !== undefined; span = open.pop()) {
    const [from, to] = span;
    const a = points[from];
    const b = points[to];
    if (a === undefined || b === undefined) continue;
    let farthest = -1;
    let most = tolerance;
    for (let index = from + 1; index < to; index += 1) {
      const point = points[index];
      if (point === undefined) continue;
      const distance = distanceToSegment(point[0], point[1], a, b);
      if (distance > most) {
        most = distance;
        farthest = index;
      }
    }
    if (farthest === -1) continue;
    kept.add(farthest);
    open.push([from, farthest], [farthest, to]);
  }
  return points.filter((_point, index) => kept.has(index));
}

/** Projects stated gaps into pixel bands clipped to the domain, dropping bands outside it. */
export function computeGapBands(
  gaps: readonly TrendGap[],
  domain: TrendRange,
  plot: Pick<ChartPlotBox, 'x' | 'width'>,
): TrendGapBand[] {
  const xScale = createLinearScale(domain.min, domain.max, plot.x, plot.x + plot.width);
  const bands: TrendGapBand[] = [];
  for (const gap of gaps) {
    const lo = Math.max(domain.min, Math.min(gap.from, gap.to));
    const hi = Math.min(domain.max, Math.max(gap.from, gap.to));
    if (!(hi > lo)) continue;
    bands.push({ left: xScale(lo), right: xScale(hi), label: gap.label });
  }
  return bands;
}

/** Builds 45 degree hatch strokes filling the rectangle `[left, right] x [top, bottom]`. */
export function computeHatchLines(
  left: number,
  right: number,
  top: number,
  bottom: number,
  spacing: number,
): (readonly [TrendPixel, TrendPixel])[] {
  const lines: (readonly [TrendPixel, TrendPixel])[] = [];
  const height = bottom - top;
  if (!(right > left && height > 0 && spacing > 0)) return lines;
  for (let start = left - height; start < right; start += spacing) {
    let x0 = start;
    let y0 = bottom;
    let x1 = start + height;
    let y1 = top;
    if (x0 < left) {
      y0 = bottom - (left - x0);
      x0 = left;
    }
    if (x1 > right) {
      y1 = top + (x1 - right);
      x1 = right;
    }
    if (x1 > x0)
      lines.push([
        [x0, y0],
        [x1, y1],
      ] as const);
  }
  return lines;
}

interface TrendWalkSink {
  readonly vertex: (x: number, y: number) => void;
  readonly moveTo: (x: number, y: number) => void;
  readonly lineTo: (x: number, y: number) => void;
  readonly clipEnd: (x: number, y: number) => void;
}

function walkTrendLine(
  points: readonly TrendPoint[],
  domain: TrendRange,
  gaps: readonly TrendGap[],
  sink: TrendWalkSink,
): void {
  const sorted = isSortedByX(points) ? points : [...points].sort((a, b) => a.x - b.x);
  let prevX = 0;
  let prevY = 0;
  let hasPrev = false;
  let open = false;

  for (const { x, y } of sorted) {
    if (y === null || !Number.isFinite(y) || !Number.isFinite(x) || isInsideGap(x, gaps)) {
      hasPrev = false;
      open = false;
      continue;
    }
    if (hasPrev && gapBetween(prevX, x, gaps)) {
      hasPrev = false;
      open = false;
    }
    const inside = x >= domain.min && x <= domain.max;

    if (!hasPrev) {
      if (inside) {
        sink.moveTo(x, y);
        open = true;
      }
    } else {
      if (prevX < domain.min && x >= domain.min) {
        sink.moveTo(domain.min, interpolate(prevX, prevY, x, y, domain.min));
        open = true;
      }
      if (open && inside) {
        sink.lineTo(x, y);
      } else if (open) {
        const edgeY = interpolate(prevX, prevY, x, y, domain.max);
        if (prevX < domain.max) sink.lineTo(domain.max, edgeY);
        sink.clipEnd(domain.max, edgeY);
        open = false;
      }
    }
    if (inside) sink.vertex(x, y);
    prevX = x;
    prevY = y;
    hasPrev = true;
  }
}

function isSortedByX(points: readonly TrendPoint[]): boolean {
  for (let i = 1; i < points.length; i += 1) {
    if ((points[i]?.x ?? 0) < (points[i - 1]?.x ?? 0)) return false;
  }
  return true;
}

/** A point on the edge of a gap is known; only the inside of a gap is not. */
function isInsideGap(x: number, gaps: readonly TrendGap[]): boolean {
  for (const gap of gaps) {
    if (x > Math.min(gap.from, gap.to) && x < Math.max(gap.from, gap.to)) return true;
  }
  return false;
}

function gapBetween(a: number, b: number, gaps: readonly TrendGap[]): boolean {
  for (const gap of gaps) {
    if (Math.min(gap.from, gap.to) < b && Math.max(gap.from, gap.to) > a) return true;
  }
  return false;
}

function distanceToSegment(px: number, py: number, a: TrendPixel, b: TrendPixel): number {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const lengthSquared = dx * dx + dy * dy;
  const t =
    lengthSquared === 0 ? 0 : clamp(((px - a[0]) * dx + (py - a[1]) * dy) / lengthSquared, 0, 1);
  return Math.hypot(px - (a[0] + t * dx), py - (a[1] + t * dy));
}

function interpolate(x0: number, y0: number, x1: number, y1: number, x: number): number {
  if (x1 === x0) return y1;
  return y0 + ((x - x0) / (x1 - x0)) * (y1 - y0);
}

function noop(): void {}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}
