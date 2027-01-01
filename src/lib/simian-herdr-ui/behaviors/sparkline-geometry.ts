/** The small line of a sparkline, and the area below it. */

import { createLinearScale } from './value-axis.ts';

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
