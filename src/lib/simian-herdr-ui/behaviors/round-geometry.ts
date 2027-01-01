/** The sectors of pie charts, the rings of radial charts, and the web of radar charts. */

import {
  type ChartSeriesColorKey,
  resolveSeriesColorKey,
  resolveSeriesMarker,
} from './series-look.ts';
import { computeNiceLinearDomain, roundClean } from './value-axis.ts';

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
