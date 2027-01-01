/** Where line, area, and bar charts draw their values over named categories. */

import {
  type ChartSeriesColorKey,
  resolveSeriesColorKey,
  resolveSeriesDashPattern,
  resolveSeriesMarker,
} from './series-look.ts';
import {
  type ChartPlotBox,
  computeNiceLinearDomain,
  createLinearScale,
  type LinearDomainResult,
} from './value-axis.ts';

export interface CartesianSeriesInput {
  readonly id: string;
  readonly label: string;
  readonly values: readonly (number | null)[];
}

export interface CartesianAxisTick {
  readonly value: number;
  readonly y: number;
}

export interface CartesianCategoryAnchor {
  readonly index: number;
  readonly label: string;
  readonly x: number;
}

export interface CartesianDatumVertex {
  readonly categoryIndex: number;
  readonly categoryLabel: string;
  readonly x: number;
  readonly y: number;
  readonly value: number;
}

export interface CartesianLineSeriesGeometry {
  readonly id: string;
  readonly label: string;
  readonly seriesIndex: number;
  readonly colorKey: ChartSeriesColorKey;
  readonly marker: string;
  readonly dashPattern: readonly number[] | undefined;
  readonly segments: ReadonlyArray<ReadonlyArray<readonly [number, number]>>;
  readonly points: readonly CartesianDatumVertex[];
}

export interface CartesianLineChartGeometry {
  readonly domain: LinearDomainResult;
  readonly yTicks: readonly CartesianAxisTick[];
  readonly xAnchors: readonly CartesianCategoryAnchor[];
  readonly series: readonly CartesianLineSeriesGeometry[];
}

export interface CartesianAreaSeriesGeometry {
  readonly id: string;
  readonly label: string;
  readonly seriesIndex: number;
  readonly colorKey: ChartSeriesColorKey;
  readonly marker: string;
  readonly polygon: ReadonlyArray<readonly [number, number]>;
  readonly strokePoints: ReadonlyArray<readonly [number, number]>;
  readonly points: readonly CartesianDatumVertex[];
}

export interface CartesianAreaChartGeometry {
  readonly domain: LinearDomainResult;
  readonly yTicks: readonly CartesianAxisTick[];
  readonly xAnchors: readonly CartesianCategoryAnchor[];
  readonly series: readonly CartesianAreaSeriesGeometry[];
}

export interface BarRectGeometry {
  readonly diamond?: boolean;
  readonly seriesId: string;
  readonly seriesLabel: string;
  readonly seriesIndex: number;
  readonly colorKey: ChartSeriesColorKey;
  readonly marker: string;
  readonly categoryIndex: number;
  readonly categoryLabel: string;
  readonly value: number;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

export interface BarChartGeometry {
  readonly domain: LinearDomainResult;
  readonly ticks: ReadonlyArray<{ readonly value: number; readonly pos: number }>;
  readonly categoryAnchors: ReadonlyArray<{
    readonly index: number;
    readonly label: string;
    readonly center: number;
  }>;
  readonly bars: readonly BarRectGeometry[];
}

/** Reports whether any series has a known value in any of the categories. */
export function hasCartesianData(
  categories: readonly string[],
  series: readonly CartesianSeriesInput[],
): boolean {
  return series.some(({ values }) =>
    categories.some((_category, index) => Number.isFinite(values[index])),
  );
}

/** Adds up what the series stack in one category; a missing or negative value adds nothing. */
export function computeCategoryTotal(
  series: readonly CartesianSeriesInput[],
  categoryIndex: number,
): number {
  let total = 0;
  for (const { values } of series) {
    const value = values[categoryIndex] ?? null;
    if (value !== null && Number.isFinite(value)) total += Math.max(0, value);
  }
  return total;
}

/** Computes multi-series cartesian line geometry, splitting cleanly across `null` gaps. */
export function computeCartesianLineGeometry(
  categories: readonly string[],
  series: readonly CartesianSeriesInput[],
  plotBox: ChartPlotBox,
  options?: { readonly includeZero?: boolean; readonly tickCount?: number },
): CartesianLineChartGeometry {
  const allValues: number[] = [];
  for (const s of series) {
    for (const v of s.values) {
      if (v !== null && Number.isFinite(v)) allValues.push(v);
    }
  }

  const domain = computeNiceLinearDomain(allValues, options);
  const yScale = createLinearScale(domain.min, domain.max, plotBox.y + plotBox.height, plotBox.y);
  const yTicks = domain.ticks.map((value) => ({ value, y: yScale(value) }));
  const xAnchors = buildPointCategoryAnchors(categories, plotBox);

  const builtSeries: CartesianLineSeriesGeometry[] = series.map((s, seriesIndex) => {
    const segments: Array<Array<readonly [number, number]>> = [];
    let currentSegment: Array<readonly [number, number]> = [];
    const points: CartesianDatumVertex[] = [];

    for (let i = 0; i < categories.length; i += 1) {
      const anchor = xAnchors[i];
      const raw = s.values[i] ?? null;
      if (anchor === undefined || raw === null || !Number.isFinite(raw)) {
        if (currentSegment.length >= 2) {
          segments.push(currentSegment);
        }
        currentSegment = [];
        continue;
      }
      const y = yScale(raw);
      currentSegment.push([anchor.x, y]);
      points.push({
        categoryIndex: i,
        categoryLabel: anchor.label,
        x: anchor.x,
        y,
        value: raw,
      });
    }
    if (currentSegment.length >= 2) {
      segments.push(currentSegment);
    }

    return {
      id: s.id,
      label: s.label,
      seriesIndex,
      colorKey: resolveSeriesColorKey(seriesIndex),
      marker: resolveSeriesMarker(seriesIndex),
      dashPattern: resolveSeriesDashPattern(seriesIndex),
      segments,
      points,
    };
  });

  return { domain, yTicks, xAnchors, series: builtSeries };
}

/** Computes layered or stacked cartesian area polygons and top stroke polylines. */
export function computeCartesianAreaGeometry(
  categories: readonly string[],
  series: readonly CartesianSeriesInput[],
  plotBox: ChartPlotBox,
  options?: { readonly stacked?: boolean; readonly tickCount?: number },
): CartesianAreaChartGeometry {
  const stacked = options?.stacked ?? false;
  const xAnchors = buildPointCategoryAnchors(categories, plotBox);
  const runningTotals = new Array<number>(categories.length).fill(0);

  const domainValues: number[] = [0];
  for (const s of series) {
    for (let i = 0; i < categories.length; i += 1) {
      const v = Math.max(0, Number.isFinite(s.values[i] ?? NaN) ? (s.values[i] ?? 0) : 0);
      if (stacked) {
        runningTotals[i] = (runningTotals[i] ?? 0) + v;
        domainValues.push(runningTotals[i] ?? 0);
      } else {
        domainValues.push(v);
      }
    }
  }

  const domain = computeNiceLinearDomain(domainValues, {
    includeZero: true,
    ...(options?.tickCount !== undefined ? { tickCount: options.tickCount } : {}),
  });
  const yScale = createLinearScale(domain.min, domain.max, plotBox.y + plotBox.height, plotBox.y);
  const yTicks = domain.ticks.map((value) => ({ value, y: yScale(value) }));

  const baseAcc = new Array<number>(categories.length).fill(0);
  const builtSeries: CartesianAreaSeriesGeometry[] = series.map((s, seriesIndex) => {
    const topPts: Array<readonly [number, number]> = [];
    const bottomPts: Array<readonly [number, number]> = [];
    const points: CartesianDatumVertex[] = [];

    for (let i = 0; i < categories.length; i += 1) {
      const anchor = xAnchors[i];
      if (anchor === undefined) continue;
      const raw = Math.max(0, Number.isFinite(s.values[i] ?? NaN) ? (s.values[i] ?? 0) : 0);
      const y0Val = stacked ? (baseAcc[i] ?? 0) : 0;
      const y1Val = y0Val + raw;
      if (stacked) {
        baseAcc[i] = y1Val;
      }
      const y0 = yScale(y0Val);
      const y1 = yScale(y1Val);
      topPts.push([anchor.x, y1]);
      bottomPts.push([anchor.x, y0]);
      points.push({
        categoryIndex: i,
        categoryLabel: anchor.label,
        x: anchor.x,
        y: y1,
        value: raw,
      });
    }

    const polygon: Array<readonly [number, number]> =
      topPts.length >= 2 ? [...topPts, ...[...bottomPts].reverse()] : [];

    return {
      id: s.id,
      label: s.label,
      seriesIndex,
      colorKey: resolveSeriesColorKey(seriesIndex),
      marker: resolveSeriesMarker(seriesIndex),
      polygon,
      strokePoints: topPts,
      points,
    };
  });

  return { domain, yTicks, xAnchors, series: builtSeries };
}

/** Computes grouped or stacked categorical bar rectangles in vertical or horizontal orientation. */
export function computeBarChartGeometry(
  categories: readonly string[],
  series: readonly CartesianSeriesInput[],
  plotBox: ChartPlotBox,
  options?: {
    readonly mode?: 'grouped' | 'stacked';
    readonly orientation?: 'vertical' | 'horizontal';
    readonly tickCount?: number;
    readonly domainMax?: number | undefined;
    readonly markSubpixel?: boolean | undefined;
    readonly integer?: boolean | undefined;
  },
): BarChartGeometry {
  const mode = options?.mode ?? 'grouped';
  const orientation = options?.orientation ?? 'vertical';
  const totals = new Array<number>(categories.length).fill(0);
  const domainValues: number[] = [0];
  const bound = options?.domainMax;
  if (bound !== undefined && Number.isFinite(bound) && bound > 0) domainValues.push(bound);

  for (const s of series) {
    for (let i = 0; i < categories.length; i += 1) {
      const v = Math.max(0, Number.isFinite(s.values[i] ?? NaN) ? (s.values[i] ?? 0) : 0);
      if (mode === 'stacked') {
        totals[i] = (totals[i] ?? 0) + v;
        domainValues.push(totals[i] ?? 0);
      } else {
        domainValues.push(v);
      }
    }
  }

  const domain = computeNiceLinearDomain(domainValues, {
    includeZero: true,
    ...(options?.tickCount !== undefined ? { tickCount: options.tickCount } : {}),
    ...(options?.integer !== undefined ? { integer: options.integer } : {}),
  });

  const isVertical = orientation === 'vertical';
  const valueScale = isVertical
    ? createLinearScale(domain.min, domain.max, plotBox.y + plotBox.height, plotBox.y)
    : createLinearScale(domain.min, domain.max, plotBox.x, plotBox.x + plotBox.width);
  const ticks = domain.ticks.map((value) => ({ value, pos: valueScale(value) }));

  const catSpanStart = isVertical ? plotBox.x : plotBox.y;
  const catSpanLength = isVertical ? plotBox.width : plotBox.height;
  const bands = computeBandPositions(categories.length, catSpanStart, catSpanStart + catSpanLength);
  const categoryAnchors = categories.map((label, index) => ({
    index,
    label,
    center: (bands.positions[index] ?? catSpanStart) + bands.bandWidth / 2,
  }));

  const bars: BarRectGeometry[] = [];
  const seriesCount = Math.max(1, series.length);
  const innerGap = mode === 'grouped' && seriesCount > 1 ? 2 : 0;
  const subBandWidth =
    mode === 'grouped'
      ? Math.max(2, (bands.bandWidth - innerGap * (seriesCount - 1)) / seriesCount)
      : bands.bandWidth;

  for (let catIdx = 0; catIdx < categories.length; catIdx += 1) {
    const bandStart = bands.positions[catIdx] ?? catSpanStart;
    const categoryLabel = categories[catIdx] ?? '';
    let stackAcc = 0;

    for (let sIdx = 0; sIdx < series.length; sIdx += 1) {
      const s = series[sIdx];
      if (s === undefined) continue;
      const raw = Math.max(
        0,
        Number.isFinite(s.values[catIdx] ?? NaN) ? (s.values[catIdx] ?? 0) : 0,
      );
      const startVal = mode === 'stacked' ? stackAcc : 0;
      const endVal = startVal + raw;
      if (mode === 'stacked') {
        stackAcc = endVal;
      }

      const catPos = mode === 'grouped' ? bandStart + sIdx * (subBandWidth + innerGap) : bandStart;
      const p0 = valueScale(startVal);
      const p1 = valueScale(endVal);

      if (isVertical) {
        const diamond =
          options?.markSubpixel && mode === 'grouped' && raw > 0 && Math.abs(p0 - p1) < 1;
        const height = diamond ? 4 : Math.max(raw > 0 ? 1 : 0, Math.abs(p0 - p1));
        const top = diamond ? p0 - height : Math.min(p0, p1);
        bars.push({
          ...(diamond ? { diamond: true } : {}),
          seriesId: s.id,
          seriesLabel: s.label,
          seriesIndex: sIdx,
          colorKey: resolveSeriesColorKey(sIdx),
          marker: resolveSeriesMarker(sIdx),
          categoryIndex: catIdx,
          categoryLabel,
          value: raw,
          x: catPos,
          y: top,
          width: subBandWidth,
          height,
        });
      } else {
        const left = Math.min(p0, p1);
        const width = Math.max(raw > 0 ? 1 : 0, Math.abs(p1 - p0));
        bars.push({
          seriesId: s.id,
          seriesLabel: s.label,
          seriesIndex: sIdx,
          colorKey: resolveSeriesColorKey(sIdx),
          marker: resolveSeriesMarker(sIdx),
          categoryIndex: catIdx,
          categoryLabel,
          value: raw,
          x: left,
          y: catPos,
          width,
          height: subBandWidth,
        });
      }
    }
  }

  return { domain, ticks, categoryAnchors, bars };
}

/** Distributes `count` categorical bands across `[rangeStart, rangeEnd]`. */
export function computeBandPositions(
  count: number,
  rangeStart: number,
  rangeEnd: number,
  paddingRatio = 0.24,
): { readonly bandWidth: number; readonly step: number; readonly positions: readonly number[] } {
  const safeCount = Math.max(1, count);
  const total = Math.max(1, rangeEnd - rangeStart);
  const clampedPad = Math.min(0.6, Math.max(0, paddingRatio));
  const step = total / safeCount;
  const bandWidth = Math.max(2, step * (1 - clampedPad));
  const offset = (step - bandWidth) / 2;
  const positions: number[] = [];
  for (let i = 0; i < count; i += 1) {
    positions.push(rangeStart + i * step + offset);
  }
  return { bandWidth, step, positions };
}

/** Finds the closest category index to `pointerX` for shared chart-tooltip hover/focus snapping. */
export function findNearestCategoryIndex(
  anchors: ReadonlyArray<{ readonly index: number; readonly x: number }>,
  pointerX: number,
): number {
  const first = anchors[0];
  if (first === undefined) return -1;
  let bestIndex = first.index;
  let bestDist = Math.abs(pointerX - first.x);
  for (let i = 1; i < anchors.length; i += 1) {
    const candidate = anchors[i];
    if (candidate === undefined) continue;
    const dist = Math.abs(pointerX - candidate.x);
    if (dist < bestDist) {
      bestDist = dist;
      bestIndex = candidate.index;
    }
  }
  return bestIndex;
}

function buildPointCategoryAnchors(
  categories: readonly string[],
  plotBox: ChartPlotBox,
): readonly CartesianCategoryAnchor[] {
  if (categories.length === 0) return [];
  if (categories.length === 1) {
    return [{ index: 0, label: categories[0] ?? '', x: plotBox.x + plotBox.width / 2 }];
  }
  return categories.map((label, index) => ({
    index,
    label,
    x: plotBox.x + (index / (categories.length - 1)) * plotBox.width,
  }));
}
