/**
 * Pure scale, stack, arc, polar web, and nearest-datum geometry for
 * `sparkline`, `line-chart`, `area-chart`, `bar-chart`, `pie-chart`,
 * `radar-chart`, `radial-chart`, and `chart-tooltip`.
 *
 * Pure TypeScript with zero host or UI-layer imports.
 */

export type ChartSeriesColorKey =
  'series1' | 'series2' | 'series3' | 'series4' | 'series5' | 'series6';

export interface ChartPlotBox {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

export interface LinearDomainResult {
  readonly min: number;
  readonly max: number;
  readonly step: number;
  readonly ticks: readonly number[];
}

export interface SparklineGeometry {
  readonly points: ReadonlyArray<readonly [number, number]>;
  readonly areaPolygon: ReadonlyArray<readonly [number, number]>;
  readonly minIndex: number;
  readonly maxIndex: number;
  readonly minValue: number;
  readonly maxValue: number;
  readonly lastValue: number | null;
  readonly baselineY: number;
}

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

export interface PieDatumInput {
  readonly id: string;
  readonly label: string;
  readonly value: number;
}

export interface PieSliceGeometry {
  readonly id: string;
  readonly label: string;
  readonly value: number;
  readonly fraction: number;
  readonly percent: number;
  readonly seriesIndex: number;
  readonly colorKey: ChartSeriesColorKey;
  readonly marker: string;
  readonly startAngleRad: number;
  readonly midAngleRad: number;
  readonly endAngleRad: number;
  readonly polygon: ReadonlyArray<readonly [number, number]>;
  readonly labelAnchor: { readonly x: number; readonly y: number };
}

export interface PieChartGeometry {
  readonly total: number;
  readonly slices: readonly PieSliceGeometry[];
}

export interface RadialRingInput {
  readonly id: string;
  readonly label: string;
  readonly value: number;
  readonly max?: number | undefined;
}

export interface RadialRingGeometry {
  readonly id: string;
  readonly label: string;
  readonly value: number;
  readonly max: number;
  readonly fraction: number;
  readonly percent: number;
  readonly seriesIndex: number;
  readonly colorKey: ChartSeriesColorKey;
  readonly marker: string;
  readonly innerRadius: number;
  readonly outerRadius: number;
  readonly trackPolygon: ReadonlyArray<readonly [number, number]>;
  readonly fillPolygon: ReadonlyArray<readonly [number, number]>;
  readonly labelAnchor: { readonly x: number; readonly y: number };
}

export interface RadarSeriesInput {
  readonly id: string;
  readonly label: string;
  readonly values: readonly number[];
}

export interface RadarSpokeGeometry {
  readonly index: number;
  readonly label: string;
  readonly x1: number;
  readonly y1: number;
  readonly x2: number;
  readonly y2: number;
  readonly labelX: number;
  readonly labelY: number;
}

export interface RadarPolygonGeometry {
  readonly id: string;
  readonly label: string;
  readonly seriesIndex: number;
  readonly colorKey: ChartSeriesColorKey;
  readonly marker: string;
  readonly polygon: ReadonlyArray<readonly [number, number]>;
  readonly vertices: ReadonlyArray<{
    readonly axisIndex: number;
    readonly axisLabel: string;
    readonly value: number;
    readonly x: number;
    readonly y: number;
  }>;
}

export interface RadarChartGeometry {
  readonly maxValue: number;
  readonly levels: readonly number[];
  readonly gridRings: ReadonlyArray<ReadonlyArray<readonly [number, number]>>;
  readonly spokes: readonly RadarSpokeGeometry[];
  readonly series: readonly RadarPolygonGeometry[];
}

export const CHART_SERIES_KEYS: readonly ChartSeriesColorKey[] = [
  'series1',
  'series2',
  'series3',
  'series4',
  'series5',
  'series6',
];

export const CHART_SERIES_MARKERS = ['●', '■', '▲', '◆', '✚', '★'] as const;

const CHART_SERIES_DASHES: ReadonlyArray<readonly number[] | undefined> = [
  undefined,
  [6, 3],
  [2, 2],
  [8, 3, 2, 3],
  [4, 4],
  [10, 3],
];

/** Maps any 0-based series index to a deterministic `KitTokens.colors.series1..6` key. */
export function resolveSeriesColorKey(seriesIndex: number): ChartSeriesColorKey {
  const safe = Math.abs(Math.trunc(seriesIndex)) % CHART_SERIES_KEYS.length;
  return CHART_SERIES_KEYS[safe] ?? 'series1';
}

/** Maps any 0-based series index to a grayscale-distinct point marker glyph. */
export function resolveSeriesMarker(seriesIndex: number): string {
  const safe = Math.abs(Math.trunc(seriesIndex)) % CHART_SERIES_MARKERS.length;
  return CHART_SERIES_MARKERS[safe] ?? '●';
}

/** Maps any 0-based series index to an optional stroke dash pattern for non-color distinction. */
export function resolveSeriesDashPattern(seriesIndex: number): readonly number[] | undefined {
  const safe = Math.abs(Math.trunc(seriesIndex)) % CHART_SERIES_DASHES.length;
  return CHART_SERIES_DASHES[safe];
}

/** Computes a rounded 1-2-5 linear axis domain and tick array covering `values`. */
export function computeNiceLinearDomain(
  values: readonly number[],
  options?: {
    readonly includeZero?: boolean;
    readonly tickCount?: number;
    readonly integer?: boolean | undefined;
  },
): LinearDomainResult {
  const finite = values.filter((v) => Number.isFinite(v));
  const includeZero = options?.includeZero ?? true;
  const targetTicks = Math.max(2, Math.round(options?.tickCount ?? 5));

  if (finite.length === 0) {
    return { min: 0, max: 100, step: 25, ticks: [0, 25, 50, 75, 100] };
  }

  let rawMin = Math.min(...finite);
  let rawMax = Math.max(...finite);
  if (includeZero) {
    rawMin = Math.min(0, rawMin);
    rawMax = Math.max(0, rawMax);
  }
  if (rawMin === rawMax) {
    if (rawMax === 0) {
      rawMax = 10;
    } else if (rawMax > 0) {
      rawMin = includeZero ? 0 : rawMax * 0.5;
      rawMax = rawMax * 1.2;
    } else {
      rawMax = includeZero ? 0 : rawMin * 0.5;
      rawMin = rawMin * 1.2;
    }
  }

  const span = rawMax - rawMin;
  const rawStep = span / Math.max(1, targetTicks - 1);
  const step = computeNiceStep(options?.integer === true ? Math.max(1, rawStep) : rawStep);
  const min = Math.floor(rawMin / step) * step;
  const max = Math.ceil(rawMax / step) * step;

  const ticks: number[] = [];
  const count = Math.max(1, Math.round((max - min) / step));
  for (let i = 0; i <= count; i += 1) {
    ticks.push(roundClean(min + i * step));
  }

  return { min: roundClean(min), max: roundClean(max), step: roundClean(step), ticks };
}

/** Creates a pure linear projection from `[domainMin, domainMax]` to `[rangeStart, rangeEnd]`. */
export function createLinearScale(
  domainMin: number,
  domainMax: number,
  rangeStart: number,
  rangeEnd: number,
): (value: number) => number {
  const span = domainMax - domainMin;
  if (!Number.isFinite(span) || span === 0) {
    return () => (rangeStart + rangeEnd) / 2;
  }
  return (value: number) => rangeStart + ((value - domainMin) / span) * (rangeEnd - rangeStart);
}

/** Computes compact inline sparkline polyline and closed area polygon coordinates. */
export function computeSparklineGeometry(
  values: readonly number[],
  bounds: { readonly width: number; readonly height: number; readonly pad?: number },
): SparklineGeometry {
  const pad = Math.max(0, bounds.pad ?? 2);
  const innerW = Math.max(1, bounds.width - pad * 2);
  const innerH = Math.max(1, bounds.height - pad * 2);
  const baselineY = pad + innerH;
  const finite = values.filter((v) => Number.isFinite(v));

  if (finite.length === 0) {
    return {
      points: [],
      areaPolygon: [],
      minIndex: -1,
      maxIndex: -1,
      minValue: 0,
      maxValue: 0,
      lastValue: null,
      baselineY,
    };
  }

  let minValue = finite[0] ?? 0;
  let maxValue = finite[0] ?? 0;
  let minIndex = 0;
  let maxIndex = 0;

  for (let i = 0; i < finite.length; i += 1) {
    const v = finite[i] ?? 0;
    if (v < minValue) {
      minValue = v;
      minIndex = i;
    }
    if (v > maxValue) {
      maxValue = v;
      maxIndex = i;
    }
  }

  const yScale =
    minValue === maxValue
      ? () => pad + innerH / 2
      : createLinearScale(minValue, maxValue, pad + innerH, pad);

  const points: Array<readonly [number, number]> = [];
  for (let i = 0; i < finite.length; i += 1) {
    const x = finite.length === 1 ? pad + innerW / 2 : pad + (i / (finite.length - 1)) * innerW;
    const y = yScale(finite[i] ?? 0);
    points.push([x, y]);
  }

  const firstPt = points[0];
  const lastPt = points[points.length - 1];
  const areaPolygon: Array<readonly [number, number]> =
    firstPt !== undefined && lastPt !== undefined && points.length >= 2
      ? [[firstPt[0], baselineY], ...points, [lastPt[0], baselineY]]
      : [];

  return {
    points,
    areaPolygon,
    minIndex,
    maxIndex,
    minValue,
    maxValue,
    lastValue: finite[finite.length - 1] ?? null,
    baselineY,
  };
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

/** Computes pie or donut slice sector polygons, percentages, and direct callout anchors. */
export function computePieChartGeometry(
  slices: readonly PieDatumInput[],
  options: {
    readonly cx: number;
    readonly cy: number;
    readonly outerRadius: number;
    readonly innerRadius?: number;
    readonly padAngleRad?: number;
    readonly stepsPerSlice?: number;
  },
): PieChartGeometry {
  const positive = slices.map((s) => ({
    ...s,
    value: Number.isFinite(s.value) && s.value > 0 ? s.value : 0,
  }));
  const total = positive.reduce((sum, item) => sum + item.value, 0);
  const outerR = Math.max(1, options.outerRadius);
  const innerR = Math.max(0, Math.min(outerR - 1, options.innerRadius ?? 0));
  const nonZeroCount = positive.filter((s) => s.value > 0).length;
  const padAngle = nonZeroCount > 1 ? Math.max(0, options.padAngleRad ?? 0.02) : 0;
  const steps = Math.max(8, Math.round(options.stepsPerSlice ?? 24));

  let cursor = -Math.PI / 2;
  const built: PieSliceGeometry[] = positive.map((item, idx) => {
    const fraction = total > 0 ? item.value / total : 0;
    const sweep = fraction * Math.PI * 2;
    const startAngleRad = cursor + (sweep > padAngle ? padAngle / 2 : 0);
    const endAngleRad = cursor + sweep - (sweep > padAngle ? padAngle / 2 : 0);
    const midAngleRad = cursor + sweep / 2;
    cursor += sweep;

    const polygon =
      item.value > 0 && endAngleRad > startAngleRad
        ? sampleSectorPolygon(
            options.cx,
            options.cy,
            innerR,
            outerR,
            startAngleRad,
            endAngleRad,
            steps,
          )
        : [];
    const labelR = innerR > 0 ? (innerR + outerR) / 2 : outerR * 0.68;

    return {
      id: item.id,
      label: item.label,
      value: item.value,
      fraction,
      percent: roundClean(fraction * 100),
      seriesIndex: idx,
      colorKey: resolveSeriesColorKey(idx),
      marker: resolveSeriesMarker(idx),
      startAngleRad,
      midAngleRad,
      endAngleRad,
      polygon,
      labelAnchor: {
        x: options.cx + Math.cos(midAngleRad) * labelR,
        y: options.cy + Math.sin(midAngleRad) * labelR,
      },
    };
  });

  return { total, slices: built };
}

/** Computes concentric radial progress/gauge ring track and active fill polygons. */
export function computeRadialChartGeometry(
  rings: readonly RadialRingInput[],
  options: {
    readonly cx: number;
    readonly cy: number;
    readonly outerRadius: number;
    readonly ringThickness: number;
    readonly ringGap: number;
    readonly startAngleRad?: number;
    readonly sweepAngleRad?: number;
    readonly steps?: number;
  },
): readonly RadialRingGeometry[] {
  const startAngle = options.startAngleRad ?? -Math.PI / 2;
  const fullSweep = options.sweepAngleRad ?? Math.PI * 2;
  const steps = Math.max(12, Math.round(options.steps ?? 36));
  const thickness = Math.max(2, options.ringThickness);
  const gap = Math.max(0, options.ringGap);

  return rings.map((ring, idx) => {
    const outerR = Math.max(thickness + 1, options.outerRadius - idx * (thickness + gap));
    const innerR = Math.max(1, outerR - thickness);
    const max =
      ring.max !== undefined && Number.isFinite(ring.max) && ring.max > 0 ? ring.max : 100;
    const clampedVal = Math.min(max, Math.max(0, Number.isFinite(ring.value) ? ring.value : 0));
    const fraction = clampedVal / max;
    const activeSweep = fullSweep * fraction;

    const trackPolygon = sampleSectorPolygon(
      options.cx,
      options.cy,
      innerR,
      outerR,
      startAngle,
      startAngle + fullSweep,
      steps,
    );
    const fillPolygon =
      activeSweep > 0.001
        ? sampleSectorPolygon(
            options.cx,
            options.cy,
            innerR,
            outerR,
            startAngle,
            startAngle + activeSweep,
            Math.max(6, Math.round(steps * Math.max(0.15, fraction))),
          )
        : [];
    const midR = (innerR + outerR) / 2;

    return {
      id: ring.id,
      label: ring.label,
      value: clampedVal,
      max,
      fraction,
      percent: roundClean(fraction * 100),
      seriesIndex: idx,
      colorKey: resolveSeriesColorKey(idx),
      marker: resolveSeriesMarker(idx),
      innerRadius: innerR,
      outerRadius: outerR,
      trackPolygon,
      fillPolygon,
      labelAnchor: {
        x: options.cx,
        y: options.cy - midR,
      },
    };
  });
}

/** Computes polar web rings, spoke axes, label coordinates, and series polygons for `radar-chart`. */
export function computeRadarChartGeometry(
  axes: readonly string[],
  series: readonly RadarSeriesInput[],
  options: {
    readonly cx: number;
    readonly cy: number;
    readonly radius: number;
    readonly maxValue?: number;
    readonly levels?: number;
    readonly labelOffset?: number;
  },
): RadarChartGeometry {
  const axisCount = Math.max(3, axes.length);
  const levelCount = Math.max(2, Math.round(options.levels ?? 4));
  const labelOffset = options.labelOffset ?? 16;
  const radius = Math.max(8, options.radius);

  let observedMax = 0;
  for (const s of series) {
    for (const v of s.values) {
      if (Number.isFinite(v) && v > observedMax) observedMax = v;
    }
  }
  const maxValue =
    options.maxValue !== undefined && Number.isFinite(options.maxValue) && options.maxValue > 0
      ? options.maxValue
      : observedMax > 0
        ? computeNiceLinearDomain([0, observedMax], {
            includeZero: true,
            tickCount: levelCount + 1,
          }).max
        : 100;

  const levels: number[] = [];
  const gridRings: Array<ReadonlyArray<readonly [number, number]>> = [];
  for (let lvl = 1; lvl <= levelCount; lvl += 1) {
    const frac = lvl / levelCount;
    levels.push(roundClean(maxValue * frac));
    const ringPts: Array<readonly [number, number]> = [];
    for (let a = 0; a < axisCount; a += 1) {
      const angle = radarAxisAngle(a, axisCount);
      ringPts.push([
        options.cx + Math.cos(angle) * radius * frac,
        options.cy + Math.sin(angle) * radius * frac,
      ]);
    }
    gridRings.push(ringPts);
  }

  const spokes: RadarSpokeGeometry[] = axes.map((label, index) => {
    const angle = radarAxisAngle(index, axisCount);
    return {
      index,
      label,
      x1: options.cx,
      y1: options.cy,
      x2: options.cx + Math.cos(angle) * radius,
      y2: options.cy + Math.sin(angle) * radius,
      labelX: options.cx + Math.cos(angle) * (radius + labelOffset),
      labelY: options.cy + Math.sin(angle) * (radius + labelOffset),
    };
  });

  const builtSeries: RadarPolygonGeometry[] = series.map((s, seriesIndex) => {
    const polygon: Array<readonly [number, number]> = [];
    const vertices: Array<{
      readonly axisIndex: number;
      readonly axisLabel: string;
      readonly value: number;
      readonly x: number;
      readonly y: number;
    }> = [];

    for (let a = 0; a < axes.length; a += 1) {
      const raw = Math.max(0, Number.isFinite(s.values[a] ?? NaN) ? (s.values[a] ?? 0) : 0);
      const frac = Math.min(1, raw / maxValue);
      const angle = radarAxisAngle(a, axisCount);
      const x = options.cx + Math.cos(angle) * radius * frac;
      const y = options.cy + Math.sin(angle) * radius * frac;
      polygon.push([x, y]);
      vertices.push({
        axisIndex: a,
        axisLabel: axes[a] ?? '',
        value: raw,
        x,
        y,
      });
    }

    return {
      id: s.id,
      label: s.label,
      seriesIndex,
      colorKey: resolveSeriesColorKey(seriesIndex),
      marker: resolveSeriesMarker(seriesIndex),
      polygon,
      vertices,
    };
  });

  return { maxValue, levels, gridRings, spokes, series: builtSeries };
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

function sampleSectorPolygon(
  cx: number,
  cy: number,
  innerRadius: number,
  outerRadius: number,
  startAngle: number,
  endAngle: number,
  steps: number,
): ReadonlyArray<readonly [number, number]> {
  const pts: Array<readonly [number, number]> = [];
  for (let i = 0; i <= steps; i += 1) {
    const angle = startAngle + ((endAngle - startAngle) * i) / steps;
    pts.push([cx + Math.cos(angle) * outerRadius, cy + Math.sin(angle) * outerRadius]);
  }
  if (innerRadius <= 0) {
    if (endAngle - startAngle < Math.PI * 2 - 0.001) {
      pts.push([cx, cy]);
    }
    return pts;
  }
  for (let i = steps; i >= 0; i -= 1) {
    const angle = startAngle + ((endAngle - startAngle) * i) / steps;
    pts.push([cx + Math.cos(angle) * innerRadius, cy + Math.sin(angle) * innerRadius]);
  }
  return pts;
}

function radarAxisAngle(index: number, count: number): number {
  return -Math.PI / 2 + (index / count) * Math.PI * 2;
}

function computeNiceStep(rawStep: number): number {
  if (!Number.isFinite(rawStep) || rawStep <= 0) return 1;
  const exponent = Math.floor(Math.log10(rawStep));
  const power = 10 ** exponent;
  const fraction = rawStep / power;
  if (fraction <= 1) return 1 * power;
  if (fraction <= 2) return 2 * power;
  if (fraction <= 5) return 5 * power;
  return 10 * power;
}

function roundClean(value: number): number {
  return Math.round(value * 1_000_000) / 1_000_000;
}
