/**
 * Headless `sparkline` primitive and GPUI vector adapter renderer.
 *
 * Renders a compact inline vector trendline with optional closed area fill,
 * min/max/end extreme point overlays, monospace value and unit readout, and a
 * non-color trend glyph (`▲`, `▼`, or `•`) comparing the latest sample against
 * the first sample. Keeps both element count and rendered skin parts O(1)
 * regardless of sample count.
 */

import { type Color, div, type NativeElement } from 'gpui-kit';
import {
  type KitRenderContext,
  mountPrimitive,
  renderPart,
  resolveRenderEnvironment,
} from '../../adapter/render-part.ts';
import { renderVectorSurface, type VectorShapeSpec } from '../../adapter/vector-canvas.ts';
import { type ChartSeriesColorKey, resolveSeriesColorKey } from '../../behaviors/series-look.ts';
import {
  computeSparklineGeometry,
  type SparklineGeometry,
} from '../../behaviors/sparkline-geometry.ts';
import {
  type BaseSlotProps,
  definePrimitive,
  type PrimitiveBaseOptions,
} from '../../define-primitive.ts';
import type { KitDensity } from '../../skins/contract.ts';
import type { KitTokens } from '../../skins/tokens.ts';
import { type ControllerHandle, createController } from '../../store.ts';

export type SparklineTrend = 'up' | 'down' | 'flat';
export type SparklineTrendGlyph = '▲' | '▼' | '•';

export interface SparklineSummary {
  readonly count: number;
  readonly first: number | null;
  readonly last: number | null;
  readonly min: number | null;
  readonly max: number | null;
  readonly trend: SparklineTrend;
  readonly trendGlyph: SparklineTrendGlyph;
}

export interface SparklineApi {
  readonly getValues: () => readonly number[];
  readonly setValues: (next: readonly number[]) => void;
  readonly getSummary: () => SparklineSummary;
  readonly getTrend: () => SparklineTrend;
  readonly getTrendGlyph: () => SparklineTrendGlyph;
  readonly isEmpty: () => boolean;
}

export type SparklineController = ControllerHandle<SparklineApi>;

export interface SparklineOptions extends PrimitiveBaseOptions {
  readonly values: readonly number[];
  readonly label: string;
  readonly unit?: string | undefined;
  readonly seriesIndex?: number | undefined;
  readonly colorKey?: ChartSeriesColorKey | undefined;
  readonly width?: number | undefined;
  readonly height?: number | undefined;
  readonly showArea?: boolean | undefined;
  readonly showExtremes?: boolean | undefined;
  readonly showValue?: boolean | undefined;
  readonly emptyLabel?: string | undefined;
  readonly formatValue?: ((value: number) => string) | undefined;
  readonly density?: KitDensity | undefined;
  readonly controller?: SparklineController | undefined;
}

export interface SparklineRenderOptions extends SparklineOptions {
  readonly id: string;
  readonly instance?: SparklinePrimitiveInstance | undefined;
}

interface SparklineStoreState {
  readonly sourceValues: readonly number[];
  readonly values: readonly number[];
  readonly label: string;
  readonly unit: string;
  readonly hasUnit: boolean;
  readonly colorKey: ChartSeriesColorKey;
  readonly showValue: boolean;
  readonly emptyLabel: string;
  readonly empty: boolean;
  readonly count: number;
  readonly firstValue: number | null;
  readonly lastValue: number | null;
  readonly minValue: number | null;
  readonly maxValue: number | null;
  readonly formattedLast: string;
  readonly trend: SparklineTrend;
  readonly trendGlyph: SparklineTrendGlyph;
  readonly ariaLabel: string;
}

interface ExtremeMarkerSpec {
  readonly kind: 'min' | 'max' | 'end';
  readonly point: readonly [number, number];
  readonly color: Color;
}

const SPARKLINE_WIDTH_COMPACT = 104;
const SPARKLINE_WIDTH_REGULAR = 128;
const SPARKLINE_HEIGHT_COMPACT = 24;
const SPARKLINE_HEIGHT_REGULAR = 30;
const SPARKLINE_PLOT_PAD = 3;
const SPARKLINE_AREA_OPACITY = 0.18;
const SPARKLINE_EXTREME_DOT_SIZE = 4;
const SPARKLINE_EXTREME_HALF = SPARKLINE_EXTREME_DOT_SIZE / 2;
const SPARKLINE_MIN_DIMENSION = 8;
const DEFAULT_EMPTY_LABEL = 'No samples';

const TREND_GLYPHS: Readonly<Record<SparklineTrend, SparklineTrendGlyph>> = {
  up: '▲',
  down: '▼',
  flat: '•',
};

/** Creates an external imperative controller handle for `sparkline`. */
export function createSparklineController(): SparklineController {
  return createController<SparklineApi>();
}

export const sparklinePrimitive = definePrimitive({
  name: 'sparkline',
  options: {
    values: 'list',
    label: 'string',
    unit: 'string',
    seriesIndex: 'number',
    colorKey: 'string',
    width: 'number',
    height: 'number',
    showArea: 'boolean',
    showExtremes: 'boolean',
    showValue: 'boolean',
    emptyLabel: 'string',
    formatValue: 'callback',
    density: 'string',
    controller: 'value',
  },
  state: buildSparklineState,
  sync: syncSparklineState,
  api: (context): SparklineApi => ({
    getValues: () => context.store.get().values,
    setValues: (next) => {
      const prev = context.store.get();
      context.store.set(computeSparklineState(context.options(), prev.sourceValues, next));
    },
    getSummary: () => {
      const s = context.store.get();
      return {
        count: s.count,
        first: s.firstValue,
        last: s.lastValue,
        min: s.minValue,
        max: s.maxValue,
        trend: s.trend,
        trendGlyph: s.trendGlyph,
      };
    },
    getTrend: () => context.store.get().trend,
    getTrendGlyph: () => context.store.get().trendGlyph,
    isEmpty: () => context.store.get().empty,
  }),
  slots: (slot) => ({
    root: slot<BaseSlotProps, Record<string, never>>({
      role: 'img',
      attrs: (s) => ({
        'aria-label': s.ariaLabel,
        'data-empty': s.empty ? 'true' : 'false',
        'data-trend': s.trend,
        'data-series-color': s.colorKey,
      }),
    }),
    label: slot<BaseSlotProps, Record<string, never>>({
      present: (s) => s.label.length > 0,
    }),
    plotFrame: slot<BaseSlotProps, Record<string, never>>({
      role: 'presentation',
      present: (s) => !s.empty,
      attrs: (s) => ({
        'aria-hidden': 'true',
        'data-sample-count': String(s.count),
      }),
    }),
    readoutGroup: slot<BaseSlotProps, Record<string, never>>({
      present: (s) => !s.empty && s.showValue,
    }),
    trendGlyph: slot<BaseSlotProps, Record<string, never>>({
      role: 'presentation',
      present: (s) => !s.empty && s.showValue,
      attrs: (s) => ({
        'aria-hidden': 'true',
        'data-trend': s.trend,
      }),
    }),
    value: slot<BaseSlotProps, Record<string, never>>({
      present: (s) => !s.empty && s.showValue,
    }),
    unit: slot<BaseSlotProps, Record<string, never>>({
      present: (s) => !s.empty && s.showValue && s.hasUnit,
    }),
    empty: slot<BaseSlotProps, Record<string, never>>({
      present: (s) => s.empty,
    }),
  }),
});

export type SparklinePrimitiveInstance = ReturnType<typeof sparklinePrimitive.create>;

/** Renders an inline `sparkline` component into a GPUI `NativeElement`. */
export function renderSparkline(
  context: KitRenderContext | undefined,
  options: SparklineRenderOptions,
): NativeElement {
  const env = resolveRenderEnvironment(context);
  const instance = mountPrimitive(sparklinePrimitive, options, env, options.instance);
  const s = instance.getState();

  const effectiveDensity: KitDensity = options.density ?? env.density ?? 'regular';
  const plotWidth = resolveDimension(
    options.width,
    effectiveDensity === 'compact' ? SPARKLINE_WIDTH_COMPACT : SPARKLINE_WIDTH_REGULAR,
  );
  const plotHeight = resolveDimension(
    options.height,
    effectiveDensity === 'compact' ? SPARKLINE_HEIGHT_COMPACT : SPARKLINE_HEIGHT_REGULAR,
  );

  const seriesColor = resolveSeriesColor(env.tokens, s.colorKey);
  const strokeWidth =
    effectiveDensity === 'compact' ? env.tokens.stroke.medium : env.tokens.stroke.strong;

  const shared = {
    instance,
    context,
    density: effectiveDensity,
  };

  const labelNode = renderPart({
    ...shared,
    part: instance.part('label'),
    children: s.label.length > 0 ? [s.label] : [],
  });

  let plotFrameNode: NativeElement | null = null;
  if (!s.empty) {
    const geometry = computeSparklineGeometry(s.values, {
      width: plotWidth,
      height: plotHeight,
      pad: SPARKLINE_PLOT_PAD,
    });
    const shapes: VectorShapeSpec[] = [];
    if (options.showArea === true && geometry.areaPolygon.length >= 3) {
      shapes.push({
        id: `${options.id}-area`,
        points: geometry.areaPolygon,
        closed: true,
        fill: seriesColor,
        fillOpacity: SPARKLINE_AREA_OPACITY,
      });
    }
    if (geometry.points.length >= 2) {
      shapes.push({
        id: `${options.id}-line`,
        points: geometry.points,
        closed: false,
        strokeColor: seriesColor,
        strokeWidth,
      });
    }

    const overlayNodes = buildPlotOverlays({
      id: options.id,
      geometry,
      plotWidth,
      plotHeight,
      showExtremes: options.showExtremes === true,
      seriesColor,
      tokens: env.tokens,
    });

    const surface = renderVectorSurface({
      id: `${options.id}-surface`,
      width: plotWidth,
      height: plotHeight,
      shapes,
      overlayNodes,
    });

    plotFrameNode = renderPart({
      ...shared,
      part: instance.part('plotFrame'),
      children: [surface],
    });
  }

  const readoutNode =
    !s.empty && s.showValue
      ? renderPart({
          ...shared,
          container: 'row',
          part: instance.part('readoutGroup'),
          children: [
            renderPart({
              ...shared,
              part: instance.part('trendGlyph'),
              variant: s.trend,
              children: [s.trendGlyph],
            }),
            renderPart({
              ...shared,
              part: instance.part('value'),
              children: [s.formattedLast],
            }),
            renderPart({
              ...shared,
              part: instance.part('unit'),
              children: s.hasUnit ? [s.unit] : [],
            }),
          ],
        })
      : null;

  const emptyNode = s.empty
    ? renderPart({
        ...shared,
        part: instance.part('empty'),
        children: [s.emptyLabel],
      })
    : null;

  return (
    renderPart({
      ...shared,
      container: 'row',
      part: instance.part('root'),
      children: [labelNode, plotFrameNode, readoutNode, emptyNode],
    }) ?? div().id(options.id)
  );
}

function buildSparklineState(options: SparklineOptions): SparklineStoreState {
  return computeSparklineState(options, options.values, options.values);
}

function syncSparklineState(
  options: SparklineOptions,
  prev: SparklineStoreState,
): SparklineStoreState {
  const sourceChanged = !sameNumberList(options.values, prev.sourceValues);
  const activeValues = sourceChanged ? options.values : prev.values;
  return computeSparklineState(options, options.values, activeValues);
}

function computeSparklineState(
  options: SparklineOptions,
  sourceValues: readonly number[],
  activeValues: readonly number[],
): SparklineStoreState {
  const finite = activeValues.filter((v) => Number.isFinite(v));
  const seriesIndex = options.seriesIndex ?? 0;
  const colorKey = options.colorKey ?? resolveSeriesColorKey(seriesIndex);
  const unit = options.unit ?? '';
  const hasUnit = unit.length > 0;
  const emptyLabel = options.emptyLabel ?? DEFAULT_EMPTY_LABEL;
  const showValue = options.showValue !== false;
  const formatter = options.formatValue ?? formatDefaultValue;

  if (finite.length === 0) {
    return {
      sourceValues,
      values: activeValues,
      label: options.label,
      unit,
      hasUnit,
      colorKey,
      showValue,
      emptyLabel,
      empty: true,
      count: 0,
      firstValue: null,
      lastValue: null,
      minValue: null,
      maxValue: null,
      formattedLast: '',
      trend: 'flat',
      trendGlyph: TREND_GLYPHS.flat,
      ariaLabel: `${options.label}: ${emptyLabel}`,
    };
  }

  const firstValue = finite[0] ?? 0;
  const lastValue = finite[finite.length - 1] ?? 0;
  let minValue = firstValue;
  let maxValue = firstValue;
  for (let i = 1; i < finite.length; i += 1) {
    const sample = finite[i] ?? firstValue;
    if (sample < minValue) minValue = sample;
    if (sample > maxValue) maxValue = sample;
  }

  const trend: SparklineTrend =
    lastValue > firstValue ? 'up' : lastValue < firstValue ? 'down' : 'flat';
  const trendGlyph = TREND_GLYPHS[trend];
  const formattedLast = formatter(lastValue);
  const formattedMin = formatter(minValue);
  const formattedMax = formatter(maxValue);

  return {
    sourceValues,
    values: activeValues,
    label: options.label,
    unit,
    hasUnit,
    colorKey,
    showValue,
    emptyLabel,
    empty: false,
    count: finite.length,
    firstValue,
    lastValue,
    minValue,
    maxValue,
    formattedLast,
    trend,
    trendGlyph,
    ariaLabel: buildAriaLabel(
      options.label,
      formattedLast,
      formattedMin,
      formattedMax,
      unit,
      trend,
    ),
  };
}

function buildPlotOverlays(input: {
  readonly id: string;
  readonly geometry: SparklineGeometry;
  readonly plotWidth: number;
  readonly plotHeight: number;
  readonly showExtremes: boolean;
  readonly seriesColor: Color;
  readonly tokens: KitTokens;
}): NativeElement[] {
  const { id, geometry, plotWidth, plotHeight, showExtremes, seriesColor, tokens } = input;
  if (geometry.points.length === 0) {
    return [];
  }

  const maxLeft = Math.max(0, plotWidth - SPARKLINE_EXTREME_DOT_SIZE);
  const maxTop = Math.max(0, plotHeight - SPARKLINE_EXTREME_DOT_SIZE);

  if (!showExtremes) {
    if (geometry.points.length === 1) {
      const only = geometry.points[0];
      if (only !== undefined) {
        return [
          buildDotNode(
            `${id}-point`,
            clampCoord(only[0] - SPARKLINE_EXTREME_HALF, maxLeft),
            clampCoord(only[1] - SPARKLINE_EXTREME_HALF, maxTop),
            seriesColor,
            tokens.radius.pill,
          ),
        ];
      }
    }
    return [];
  }

  const markers: ExtremeMarkerSpec[] = [];
  const hasDistinctRange = geometry.points.length >= 2 && geometry.minValue !== geometry.maxValue;
  if (hasDistinctRange) {
    const minPt = geometry.points[geometry.minIndex];
    const maxPt = geometry.points[geometry.maxIndex];
    if (minPt !== undefined) {
      markers.push({ kind: 'min', point: minPt, color: tokens.colors.danger });
    }
    if (maxPt !== undefined) {
      markers.push({ kind: 'max', point: maxPt, color: tokens.colors.success });
    }
  }
  const endPt = geometry.points[geometry.points.length - 1];
  if (endPt !== undefined) {
    markers.push({ kind: 'end', point: endPt, color: seriesColor });
  }

  return markers.map((marker) =>
    buildDotNode(
      `${id}-extreme-${marker.kind}`,
      clampCoord(marker.point[0] - SPARKLINE_EXTREME_HALF, maxLeft),
      clampCoord(marker.point[1] - SPARKLINE_EXTREME_HALF, maxTop),
      marker.color,
      tokens.radius.pill,
    ),
  );
}

function buildDotNode(
  id: string,
  left: number,
  top: number,
  color: Color,
  radius: number,
): NativeElement {
  return div()
    .id(id)
    .absolute()
    .left(left)
    .top(top)
    .w(SPARKLINE_EXTREME_DOT_SIZE)
    .h(SPARKLINE_EXTREME_DOT_SIZE)
    .rounded(radius)
    .bg(color);
}

function buildAriaLabel(
  label: string,
  latest: string,
  min: string,
  max: string,
  unit: string,
  trend: SparklineTrend,
): string {
  const latestText = formatWithUnit(latest, unit);
  const minText = formatWithUnit(min, unit);
  const maxText = formatWithUnit(max, unit);
  return `${label}: latest ${latestText}, min ${minText}, max ${maxText}, trend ${trend}`;
}

function formatDefaultValue(value: number): string {
  return String(Math.round(value * 100) / 100);
}

function formatWithUnit(formatted: string, unit: string): string {
  if (unit.length === 0) return formatted;
  return unit === '%' ? `${formatted}%` : `${formatted} ${unit}`;
}

function resolveDimension(value: number | undefined, fallback: number): number {
  if (typeof value === 'number' && Number.isFinite(value) && value >= SPARKLINE_MIN_DIMENSION) {
    return Math.round(value);
  }
  return fallback;
}

function clampCoord(value: number, max: number): number {
  const clamped = Math.max(0, Math.min(max, value));
  return Math.round(clamped * 10) / 10;
}

function resolveSeriesColor(tokens: KitTokens, key: ChartSeriesColorKey): Color {
  return tokens.colors[key];
}

function sameNumberList(left: readonly number[], right: readonly number[]): boolean {
  if (left === right) return true;
  if (left.length !== right.length) return false;
  for (let i = 0; i < left.length; i += 1) {
    if (!Object.is(left[i], right[i])) return false;
  }
  return true;
}
