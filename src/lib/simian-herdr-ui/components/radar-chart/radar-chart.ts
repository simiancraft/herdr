/**
 * Headless `radar-chart` multivariate polar web primitive and GPUI adapter renderer.
 *
 * Plots one or more numeric series across three or more radial axes inside a single
 * GPUI vector surface (`renderVectorSurface`), painting concentric polar web rings,
 * radial spoke lines (highlighting the active spoke), and closed series polygons
 * with translucent fills and grayscale-distinct dash patterns. Places perimeter
 * axis labels and vertex marker glyphs as lightweight overlay elements and composes
 * the shared `chart-tooltip` for keyboard (ArrowRight, ArrowDown, ArrowLeft,
 * ArrowUp, Home, and End, plus Escape) and pointer spoke inspection.
 */

import { h_flex, v_flex } from 'gpui-base';
import { div, type NativeElement } from 'gpui-kit';
import {
  type KitRenderContext,
  mountPrimitive,
  renderPart,
  resolveRenderEnvironment,
} from '../../adapter/render-part.ts';
import { renderVectorSurface, type VectorShapeSpec } from '../../adapter/vector-canvas.ts';
import {
  computeRadarChartGeometry,
  type RadarChartGeometry,
  type RadarPolygonGeometry,
  type RadarSeriesInput,
  resolveSeriesDashPattern,
} from '../../behaviors/chart-geometry.ts';
import {
  type BaseSlotProps,
  definePrimitive,
  type PrimitiveBaseOptions,
} from '../../define-primitive.ts';
import type { KitDensity } from '../../skins/contract.ts';
import { HEADING_FONT, type KitTokens, READOUT_FONT } from '../../skins/tokens.ts';
import {
  type ChangeDetails,
  type ChangeDispatchOptions,
  type ControllerHandle,
  createChangeDetails,
  createController,
} from '../../store.ts';
import { type ChartTooltipSeriesRow, renderChartTooltip } from '../chart-tooltip/chart-tooltip.ts';

export type RadarChartChangeReason =
  | 'arrow-key'
  | 'home-key'
  | 'end-key'
  | 'escape-key'
  | 'pointer-move'
  | 'pointer-press'
  | 'reset'
  | 'imperative';

export interface RadarChartApi {
  readonly getActiveAxisIndex: () => number | null;
  readonly getAxisCount: () => number;
  readonly getPlotAriaLabel: () => string;
  readonly setActiveAxisIndex: (
    next: number | null,
    details?: ChangeDispatchOptions<RadarChartChangeReason>,
  ) => boolean;
  readonly stepActiveAxis: (
    delta: number,
    details?: ChangeDispatchOptions<RadarChartChangeReason>,
  ) => boolean;
  readonly selectFirstAxis: (details?: ChangeDispatchOptions<RadarChartChangeReason>) => boolean;
  readonly selectLastAxis: (details?: ChangeDispatchOptions<RadarChartChangeReason>) => boolean;
  readonly clearActiveAxis: (details?: ChangeDispatchOptions<RadarChartChangeReason>) => boolean;
  readonly selectAxisFromPointer: (
    localX: number,
    localY: number,
    reason?: 'pointer-move' | 'pointer-press',
  ) => boolean;
  readonly reset: () => boolean;
}

export type RadarChartController = ControllerHandle<RadarChartApi>;

export interface RadarChartOptions extends PrimitiveBaseOptions {
  readonly axes: readonly string[];
  readonly series: readonly RadarSeriesInput[];
  readonly maxValue?: number | undefined;
  readonly levels?: number | undefined;
  readonly title?: string | undefined;
  readonly subtitle?: string | undefined;
  readonly unit?: string | undefined;
  readonly size?: number | undefined;
  readonly showLegend?: boolean | undefined;
  readonly showTooltip?: boolean | undefined;
  readonly activeAxisIndex?: number | null | undefined;
  readonly defaultActiveAxisIndex?: number | null | undefined;
  readonly emptyLabel?: string | undefined;
  readonly formatValue?: ((value: number) => string) | undefined;
  readonly onActiveAxisChange?:
    | ((index: number | null, details: ChangeDetails<RadarChartChangeReason>) => void)
    | undefined;
  readonly controller?: RadarChartController | undefined;
}

export interface RadarChartRenderOptions extends RadarChartOptions {
  readonly id: string;
  readonly density?: KitDensity | undefined;
  readonly focused?: boolean | undefined;
  readonly instance?: RadarChartPrimitiveInstance | undefined;
}

interface RadarChartStoreState {
  readonly activeAxisIndex: number | null;
  readonly initialActiveAxisIndex: number | null;
  readonly axisCount: number;
  readonly seriesCount: number;
  readonly hasData: boolean;
  readonly showLegend: boolean;
  readonly showTooltip: boolean;
  readonly title: string;
  readonly size: number;
  readonly levels: number;
  readonly emptyLabel: string;
}

type LegendItemSlotProps = BaseSlotProps & {
  readonly id: string;
  readonly colorKey?: string | undefined;
};

const MIN_RADAR_AXES = 3;
const DEFAULT_RADAR_SIZE = 240;
const MIN_RADAR_SIZE = 160;
const DEFAULT_RADAR_LEVELS = 4;
const MIN_RADAR_LEVELS = 2;
const DEFAULT_EMPTY_LABEL = 'At least 3 axes and 1 series required';
const RADAR_RADIUS_RATIO = 0.29;
const MIN_RADAR_RADIUS = 24;
const LABEL_OFFSET_RATIO = 0.065;
const MIN_LABEL_OFFSET = 12;
const AXIS_LABEL_WIDTH = 64;
const AXIS_LABEL_HEIGHT = 14;
const AXIS_LABEL_HALF_HEIGHT = 7;
const AXIS_LABEL_SIDE_NUDGE = 10;
const AXIS_HORIZONTAL_DEADZONE_RATIO = 0.25;
const SERIES_FILL_OPACITY = 0.2;
const MARKER_BOX_SIZE = 12;
const MARKER_HALF_SIZE = 6;
const LEGEND_SWATCH_WIDTH = 12;
const LEGEND_SWATCH_HEIGHT = 4;

export const radarChartPrimitive = definePrimitive({
  name: 'radar-chart',
  controlled: ['activeAxisIndex'],
  options: {
    axes: 'list',
    series: 'list',
    maxValue: 'number',
    levels: 'number',
    title: 'string',
    subtitle: 'string',
    unit: 'string',
    size: 'number',
    showLegend: 'boolean',
    showTooltip: 'boolean',
    activeAxisIndex: 'value',
    defaultActiveAxisIndex: 'value',
    emptyLabel: 'string',
    formatValue: 'callback',
    onActiveAxisChange: 'callback',
    controller: 'value',
  },
  state: (options: RadarChartOptions): RadarChartStoreState => {
    const slice = buildRadarChartSlice(options);
    const initialActive = slice.hasData
      ? normalizeAxisIndex(
          options.activeAxisIndex ?? options.defaultActiveAxisIndex ?? null,
          slice.axisCount,
        )
      : null;
    const resetTarget = slice.hasData
      ? normalizeAxisIndex(options.defaultActiveAxisIndex ?? null, slice.axisCount)
      : null;
    return {
      ...slice,
      activeAxisIndex: initialActive,
      initialActiveAxisIndex: resetTarget,
    };
  },
  sync: (
    options: RadarChartOptions,
    current: RadarChartStoreState,
  ): Partial<RadarChartStoreState> => {
    const slice = buildRadarChartSlice(options);
    const rawActive =
      options.activeAxisIndex !== undefined ? options.activeAxisIndex : current.activeAxisIndex;
    const nextActive = slice.hasData ? normalizeAxisIndex(rawActive, slice.axisCount) : null;
    return {
      ...slice,
      activeAxisIndex: nextActive,
      ...(options.defaultActiveAxisIndex !== undefined
        ? {
            initialActiveAxisIndex: slice.hasData
              ? normalizeAxisIndex(options.defaultActiveAxisIndex, slice.axisCount)
              : null,
          }
        : {}),
    };
  },
  api: (context): RadarChartApi => {
    const commitActiveIndex = (
      rawNext: number | null,
      dispatchOpts?: ChangeDispatchOptions<RadarChartChangeReason>,
      fallbackReason: RadarChartChangeReason = 'imperative',
    ): boolean => {
      const s = context.store.get();
      const clamped = s.hasData ? normalizeAxisIndex(rawNext, s.axisCount) : null;
      if (clamped === s.activeAxisIndex) {
        return false;
      }
      const reason = dispatchOpts?.reason ?? fallbackReason;
      const details = createChangeDetails(reason, dispatchOpts?.source);
      context.options().onActiveAxisChange?.(clamped, details);
      if (details.canceled) {
        return false;
      }
      if (!context.isControlled('activeAxisIndex')) {
        context.store.set({ activeAxisIndex: clamped });
      }
      return true;
    };

    return {
      getActiveAxisIndex: () => context.store.get().activeAxisIndex,
      getAxisCount: () => context.store.get().axisCount,
      getPlotAriaLabel: () => {
        const s = context.store.get();
        return buildPlotFrameAriaLabel(
          s.title,
          s.seriesCount,
          context.options().axes,
          s.activeAxisIndex,
        );
      },
      setActiveAxisIndex: (next, details) => commitActiveIndex(next, details, 'imperative'),
      stepActiveAxis: (delta, details) => {
        const s = context.store.get();
        if (!s.hasData || s.axisCount <= 0) return false;
        const step = Math.trunc(delta);
        if (step === 0) return false;
        let next: number;
        if (s.activeAxisIndex === null) {
          next = step > 0 ? 0 : s.axisCount - 1;
        } else {
          next = (((s.activeAxisIndex + step) % s.axisCount) + s.axisCount) % s.axisCount;
        }
        return commitActiveIndex(next, details, 'arrow-key');
      },
      selectFirstAxis: (details) => {
        const s = context.store.get();
        if (!s.hasData || s.axisCount <= 0) return false;
        return commitActiveIndex(0, details, 'home-key');
      },
      selectLastAxis: (details) => {
        const s = context.store.get();
        if (!s.hasData || s.axisCount <= 0) return false;
        return commitActiveIndex(s.axisCount - 1, details, 'end-key');
      },
      clearActiveAxis: (details) => commitActiveIndex(null, details, 'escape-key'),
      selectAxisFromPointer: (localX, localY, reason = 'pointer-move') => {
        const s = context.store.get();
        if (
          !s.hasData ||
          s.axisCount < MIN_RADAR_AXES ||
          !Number.isFinite(localX) ||
          !Number.isFinite(localY)
        ) {
          return false;
        }
        const half = s.size / 2;
        const nearest = findNearestSpokeIndex(localX - half, localY - half, s.axisCount);
        if (nearest < 0) return false;
        return commitActiveIndex(nearest, { reason, source: 'pointer' }, reason);
      },
      reset: () => {
        if (context.isControlled('activeAxisIndex')) return false;
        const s = context.store.get();
        return commitActiveIndex(
          s.initialActiveAxisIndex,
          { reason: 'reset', source: 'programmatic' },
          'reset',
        );
      },
    };
  },
  slots: (slot) => ({
    root: slot<BaseSlotProps, { readonly empty: boolean }>({
      state: (s) => ({ empty: !s.hasData }),
      attrs: (s) => ({
        'data-series-count': String(s.seriesCount),
        'data-axis-count': String(s.axisCount),
        ...(s.hasData ? {} : { 'data-empty': 'true' }),
      }),
    }),
    plotFrame: slot<BaseSlotProps, { readonly active: boolean }>({
      role: 'region',
      focus: 'tab-stop',
      keys: ['ArrowRight', 'ArrowDown', 'ArrowLeft', 'ArrowUp', 'Home', 'End', 'Escape'],
      present: (s) => s.hasData,
      state: (s) => ({ active: s.activeAxisIndex !== null }),
      attrs: (s, { api }) => ({
        'aria-label': api.getPlotAriaLabel(),
        'data-series-count': String(s.seriesCount),
        'data-axis-count': String(s.axisCount),
        ...(s.activeAxisIndex !== null ? { 'data-active-axis': String(s.activeAxisIndex) } : {}),
      }),
      on: {
        keyDown: (event, { state, api }) => handleRadarChartKeyDown(event, state, api),
        pointerMove: (event, { api }) => {
          if (event.localX !== undefined && event.localY !== undefined) {
            api.selectAxisFromPointer(event.localX, event.localY, 'pointer-move');
          }
        },
        pointerDown: (event, { api }) => {
          if (event.localX !== undefined && event.localY !== undefined) {
            event.stopPropagation();
            api.selectAxisFromPointer(event.localX, event.localY, 'pointer-press');
          }
        },
      },
    }),
    legend: slot<BaseSlotProps, Record<string, never>>({
      role: 'list',
      present: (s) => s.hasData && s.showLegend,
    }),
    legendItem: slot<LegendItemSlotProps, Record<string, never>>({
      role: 'listitem',
      props: {
        id: 'string',
        colorKey: 'string',
      },
      attrs: (_s, { props }) => ({
        ...(props.colorKey ? { 'data-series-color': props.colorKey } : {}),
      }),
    }),
    tooltipSlot: slot<BaseSlotProps, { readonly open: boolean }>({
      present: (s) => s.hasData && s.showTooltip && s.activeAxisIndex !== null,
      state: (s) => ({ open: s.activeAxisIndex !== null }),
    }),
    empty: slot<BaseSlotProps, Record<string, never>>({
      role: 'status',
      present: (s) => !s.hasData,
      attrs: (s) => ({
        'aria-live': 'polite',
        'aria-label': s.emptyLabel,
      }),
    }),
  }),
  agent: {
    actions: [
      'setActiveAxisIndex',
      'stepActiveAxis',
      'selectFirstAxis',
      'selectLastAxis',
      'clearActiveAxis',
      'reset',
    ],
  },
});

export type RadarChartPrimitiveInstance = ReturnType<typeof radarChartPrimitive.create>;

/** Creates an external imperative controller handle for `radar-chart`. */
export function createRadarChartController(): RadarChartController {
  return createController<RadarChartApi>();
}

/** Renders a multivariate polar web `radar-chart` with vector polygons and shared tooltip inspection. */
export function renderRadarChart(
  context: KitRenderContext | undefined,
  options: RadarChartRenderOptions,
): NativeElement {
  const env = resolveRenderEnvironment(context);
  const { density, focused, instance: explicitInstance, ...primOpts } = options;
  const instance = mountPrimitive(radarChartPrimitive, primOpts, env, explicitInstance);
  const state = instance.getState();
  const tokens = env.tokens;

  const shared = {
    instance,
    context,
    density,
  };

  const headerNode = buildChartHeaderNode(options.id, options.title, options.subtitle, tokens);

  if (!state.hasData) {
    const emptyNode = renderPart({
      ...shared,
      part: instance.part('empty'),
      container: 'column',
      children: [state.emptyLabel],
    });
    return (
      renderPart({
        ...shared,
        part: instance.part('root'),
        container: 'column',
        children: [headerNode, emptyNode],
      }) ?? div().id(options.id)
    );
  }

  const cx = state.size / 2;
  const cy = state.size / 2;
  const radius = Math.max(MIN_RADAR_RADIUS, Math.round(state.size * RADAR_RADIUS_RATIO));
  const labelOffset = Math.max(MIN_LABEL_OFFSET, Math.round(state.size * LABEL_OFFSET_RATIO));
  const activeIndex = state.activeAxisIndex;
  const { geom, shapes } = resolveCachedRadarVectorData(
    instance,
    options.id,
    options.axes,
    options.series,
    state.size,
    options.maxValue,
    state.levels,
    cx,
    cy,
    radius,
    labelOffset,
    activeIndex,
    tokens,
  );
  const overlayNodes = buildRadarOverlayNodes(
    options.id,
    geom,
    cx,
    radius,
    state.size,
    activeIndex,
    tokens,
  );

  const surfaceNode = renderVectorSurface({
    id: `${options.id}-surface`,
    width: state.size,
    height: state.size,
    shapes,
    reusePaths: true,
    overlayNodes,
  });

  const plotFrameNode = renderPart({
    ...shared,
    part: instance.part('plotFrame'),
    container: 'div',
    focused,
    styleOverride: {
      width: state.size,
      height: state.size,
    },
    children: [surfaceNode],
  });

  const legendNode = state.showLegend
    ? buildLegendNode(options.id, geom.series, instance, context, density, tokens)
    : null;

  const tooltipNode =
    state.showTooltip && activeIndex !== null
      ? renderPart({
          ...shared,
          part: instance.part('tooltipSlot'),
          container: 'column',
          children: [
            renderChartTooltip(context, {
              id: `${options.id}-tooltip`,
              density,
              title: options.axes[activeIndex] ?? '',
              rows: buildTooltipRows(geom.series, activeIndex, options.unit, options.formatValue),
            }),
          ],
        })
      : null;

  return (
    renderPart({
      ...shared,
      part: instance.part('root'),
      container: 'column',
      children: [headerNode, legendNode, plotFrameNode, tooltipNode],
    }) ?? div().id(options.id)
  );
}

function buildRadarChartSlice(options: RadarChartOptions) {
  const size = normalizeInteger(options.size, DEFAULT_RADAR_SIZE, MIN_RADAR_SIZE);
  const levels = normalizeInteger(options.levels, DEFAULT_RADAR_LEVELS, MIN_RADAR_LEVELS);
  const hasData = options.axes.length >= MIN_RADAR_AXES && options.series.length > 0;
  return {
    axisCount: options.axes.length,
    seriesCount: options.series.length,
    hasData,
    showLegend: options.showLegend !== false,
    showTooltip: options.showTooltip !== false,
    title: options.title ?? '',
    size,
    levels,
    emptyLabel:
      options.emptyLabel !== undefined && options.emptyLabel.length > 0
        ? options.emptyLabel
        : DEFAULT_EMPTY_LABEL,
  };
}

function normalizeInteger(raw: number | undefined, fallback: number, min: number): number {
  if (raw === undefined || !Number.isFinite(raw)) return fallback;
  return Math.max(min, Math.round(raw));
}

function normalizeAxisIndex(index: number | null | undefined, count: number): number | null {
  if (index === null || index === undefined || !Number.isFinite(index) || count <= 0) {
    return null;
  }
  const truncated = Math.trunc(index);
  return Math.min(count - 1, Math.max(0, truncated));
}

function findNearestSpokeIndex(dx: number, dy: number, axisCount: number): number {
  if (axisCount < MIN_RADAR_AXES) return -1;
  if (dx === 0 && dy === 0) return 0;
  const twoPi = Math.PI * 2;
  const rawAngle = Math.atan2(dy, dx);
  const clockwiseFromTop = (((rawAngle + Math.PI / 2) % twoPi) + twoPi) % twoPi;
  const step = twoPi / axisCount;
  return Math.round(clockwiseFromTop / step) % axisCount;
}

function buildPlotFrameAriaLabel(
  title: string,
  seriesCount: number,
  axes: readonly string[],
  activeAxisIndex: number | null,
): string {
  const chartName = title.length > 0 ? title : 'Radar chart';
  const axisSummary = `${axes.length} axes`;
  const seriesSummary = seriesCount === 1 ? '1 series' : `${seriesCount} series`;
  const activeLabel = activeAxisIndex !== null ? axes[activeAxisIndex] : undefined;
  if (activeLabel !== undefined && activeLabel.length > 0) {
    return `${chartName}, ${axisSummary}, ${seriesSummary}, active axis ${activeLabel}`;
  }
  return `${chartName}, ${axisSummary}, ${seriesSummary}`;
}

function handleRadarChartKeyDown(
  event: { readonly key: string; readonly stopPropagation: () => void },
  state: RadarChartStoreState,
  api: RadarChartApi,
): void {
  if (!state.hasData) return;
  if (event.key === 'ArrowRight' || event.key === 'ArrowDown') {
    event.stopPropagation();
    api.stepActiveAxis(1, { reason: 'arrow-key', source: 'keyboard' });
  } else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') {
    event.stopPropagation();
    api.stepActiveAxis(-1, { reason: 'arrow-key', source: 'keyboard' });
  } else if (event.key === 'Home') {
    event.stopPropagation();
    api.selectFirstAxis({ reason: 'home-key', source: 'keyboard' });
  } else if (event.key === 'End') {
    event.stopPropagation();
    api.selectLastAxis({ reason: 'end-key', source: 'keyboard' });
  } else if (event.key === 'Escape' && state.activeAxisIndex !== null) {
    event.stopPropagation();
    api.clearActiveAxis({ reason: 'escape-key', source: 'keyboard' });
  }
}

function buildChartHeaderNode(
  id: string,
  title: string | undefined,
  subtitle: string | undefined,
  tokens: KitTokens,
): NativeElement | null {
  const hasTitle = Boolean(title && title.length > 0);
  const hasSubtitle = Boolean(subtitle && subtitle.length > 0);
  if (!(hasTitle || hasSubtitle)) return null;

  const header = v_flex().id(`${id}-header`).gap(tokens.space.s2);
  if (hasTitle && title !== undefined) {
    header.child(
      div()
        .id(`${id}-title`)
        .font_family(HEADING_FONT)
        .text_size(tokens.fontSize.sm)
        .line_height(`${tokens.lineHeight.sm}px`)
        .font_weight(tokens.fontWeight.semibold)
        .text_color(tokens.colors.foreground)
        .child(title),
    );
  }
  if (hasSubtitle && subtitle !== undefined) {
    header.child(
      div()
        .id(`${id}-subtitle`)
        .font_family(READOUT_FONT)
        .text_size(tokens.fontSize.xs)
        .line_height(`${tokens.lineHeight.tight}px`)
        .text_color(tokens.colors.soft)
        .child(subtitle),
    );
  }
  return header;
}

interface CachedRadarVectorData {
  readonly id: string;
  readonly axes: RadarChartOptions['axes'];
  readonly series: RadarChartOptions['series'];
  readonly size: number;
  readonly maxValue: number | undefined;
  readonly levels: number;
  readonly activeAxisIndex: number | null;
  readonly tokens: KitTokens;
  readonly geom: RadarChartGeometry;
  readonly shapes: readonly VectorShapeSpec[];
}

const RADAR_VECTOR_CACHE = new WeakMap<object, CachedRadarVectorData>();

function resolveCachedRadarVectorData(
  owner: object,
  id: string,
  axes: RadarChartOptions['axes'],
  series: RadarChartOptions['series'],
  size: number,
  maxValue: number | undefined,
  levels: number,
  cx: number,
  cy: number,
  radius: number,
  labelOffset: number,
  activeAxisIndex: number | null,
  tokens: KitTokens,
): { readonly geom: RadarChartGeometry; readonly shapes: readonly VectorShapeSpec[] } {
  const cached = RADAR_VECTOR_CACHE.get(owner);
  if (
    cached !== undefined &&
    cached.id === id &&
    cached.axes === axes &&
    cached.series === series &&
    cached.size === size &&
    cached.maxValue === maxValue &&
    cached.levels === levels &&
    cached.activeAxisIndex === activeAxisIndex &&
    cached.tokens === tokens
  ) {
    return { geom: cached.geom, shapes: cached.shapes };
  }
  const geom = computeRadarChartGeometry(axes, series, {
    cx,
    cy,
    radius,
    ...(maxValue !== undefined ? { maxValue } : {}),
    levels,
    labelOffset,
  });
  const shapes = buildRadarVectorShapes(id, geom, activeAxisIndex, tokens);
  RADAR_VECTOR_CACHE.set(owner, {
    id,
    axes,
    series,
    size,
    maxValue,
    levels,
    activeAxisIndex,
    tokens,
    geom,
    shapes,
  });
  return { geom, shapes };
}

function buildRadarVectorShapes(
  id: string,
  geom: RadarChartGeometry,
  activeAxisIndex: number | null,
  tokens: KitTokens,
): VectorShapeSpec[] {
  const shapes: VectorShapeSpec[] = [];

  for (let i = 0; i < geom.gridRings.length; i += 1) {
    const ring = geom.gridRings[i];
    if (ring === undefined || ring.length < MIN_RADAR_AXES) continue;
    shapes.push({
      id: `${id}-ring-${i}`,
      points: ring,
      closed: true,
      strokeColor: tokens.colors.rule,
      strokeWidth: tokens.stroke.hairline,
    });
  }

  for (const spoke of geom.spokes) {
    const isActive = spoke.index === activeAxisIndex;
    shapes.push({
      id: `${id}-spoke-${spoke.index}`,
      points: [
        [spoke.x1, spoke.y1],
        [spoke.x2, spoke.y2],
      ],
      strokeColor: isActive ? tokens.colors.accent : tokens.colors.rule,
      strokeWidth: isActive ? tokens.stroke.strong : tokens.stroke.hairline,
    });
  }

  for (const series of geom.series) {
    if (series.polygon.length < MIN_RADAR_AXES) continue;
    const seriesColor = tokens.colors[series.colorKey];
    shapes.push({
      id: `${id}-series-${series.id}`,
      points: series.polygon,
      closed: true,
      fill: seriesColor,
      fillOpacity: SERIES_FILL_OPACITY,
      strokeColor: seriesColor,
      strokeWidth: tokens.stroke.strong,
      dashArray: resolveSeriesDashPattern(series.seriesIndex),
    });
  }

  return shapes;
}

function buildRadarOverlayNodes(
  id: string,
  geom: RadarChartGeometry,
  cx: number,
  radius: number,
  surfaceSize: number,
  activeAxisIndex: number | null,
  tokens: KitTokens,
): NativeElement[] {
  const overlays: NativeElement[] = [];
  const tightLineHeight: `${number}px` = `${tokens.lineHeight.tight}px`;
  const maxLabelLeft = Math.max(tokens.space.s0, surfaceSize - AXIS_LABEL_WIDTH);
  const maxLabelTop = Math.max(tokens.space.s0, surfaceSize - AXIS_LABEL_HEIGHT);
  const sideThreshold = radius * AXIS_HORIZONTAL_DEADZONE_RATIO;

  for (const spoke of geom.spokes) {
    const isActive = spoke.index === activeAxisIndex;
    const dx = spoke.labelX - cx;
    let rawLeft: number;
    let align: 'start' | 'center' | 'end';
    if (dx > sideThreshold) {
      rawLeft = spoke.labelX - AXIS_LABEL_SIDE_NUDGE;
      align = 'start';
    } else if (dx < -sideThreshold) {
      rawLeft = spoke.labelX - AXIS_LABEL_WIDTH + AXIS_LABEL_SIDE_NUDGE;
      align = 'end';
    } else {
      rawLeft = spoke.labelX - AXIS_LABEL_WIDTH / 2;
      align = 'center';
    }

    const leftPos = Math.max(tokens.space.s0, Math.min(maxLabelLeft, Math.round(rawLeft)));
    const topPos = Math.max(
      tokens.space.s0,
      Math.min(maxLabelTop, Math.round(spoke.labelY - AXIS_LABEL_HALF_HEIGHT)),
    );

    const labelEl = h_flex()
      .id(`${id}-axis-${spoke.index}`)
      .absolute()
      .left(leftPos)
      .top(topPos)
      .w(AXIS_LABEL_WIDTH)
      .h(AXIS_LABEL_HEIGHT)
      .items_center()
      .font_family(READOUT_FONT)
      .text_size(tokens.fontSize.xs)
      .line_height(tightLineHeight)
      .text_color(isActive ? tokens.colors.accent : tokens.colors.muted);

    if (align === 'start') {
      labelEl.justify_start();
    } else if (align === 'end') {
      labelEl.justify_end();
    } else {
      labelEl.justify_center();
    }

    overlays.push(labelEl.child(spoke.label));
  }

  for (const series of geom.series) {
    const seriesColor = tokens.colors[series.colorKey];
    for (const vertex of series.vertices) {
      const isActive = vertex.axisIndex === activeAxisIndex;
      const leftPos = Math.round(vertex.x - MARKER_HALF_SIZE);
      const topPos = Math.round(vertex.y - MARKER_HALF_SIZE);
      overlays.push(
        h_flex()
          .id(`${id}-marker-${series.id}-${vertex.axisIndex}`)
          .absolute()
          .left(leftPos)
          .top(topPos)
          .w(MARKER_BOX_SIZE)
          .h(MARKER_BOX_SIZE)
          .items_center()
          .justify_center()
          .font_family(READOUT_FONT)
          .text_size(isActive ? tokens.fontSize.sm : tokens.fontSize.nano)
          .line_height(tightLineHeight)
          .text_color(seriesColor)
          .child(series.marker),
      );
    }
  }

  return overlays;
}

function buildLegendNode(
  id: string,
  seriesList: readonly RadarPolygonGeometry[],
  instance: RadarChartPrimitiveInstance,
  context: KitRenderContext | undefined,
  density: KitDensity | undefined,
  tokens: KitTokens,
): NativeElement | null {
  const tightHeight: `${number}px` = `${tokens.lineHeight.tight}px`;
  const items = seriesList.map((series) => {
    const seriesColor = tokens.colors[series.colorKey];
    const markerNode = div()
      .id(`${id}-legend-marker-${series.id}`)
      .font_family(READOUT_FONT)
      .text_size(tokens.fontSize.xs)
      .line_height(tightHeight)
      .text_color(seriesColor)
      .child(series.marker);
    const swatchNode = div()
      .id(`${id}-legend-swatch-${series.id}`)
      .w(LEGEND_SWATCH_WIDTH)
      .h(LEGEND_SWATCH_HEIGHT)
      .rounded(tokens.radius.xs)
      .bg(seriesColor);

    return renderPart({
      instance,
      context,
      density,
      container: 'row',
      part: instance.part('legendItem', {
        id: series.id,
        colorKey: series.colorKey,
      }),
      children: [markerNode, swatchNode, series.label],
    });
  });

  const legend = renderPart({
    instance,
    context,
    density,
    container: 'row',
    part: instance.part('legend'),
    children: items,
  });
  return legend !== null ? legend.flex_wrap() : null;
}

function buildTooltipRows(
  geomSeries: readonly RadarPolygonGeometry[],
  activeIndex: number,
  unit: string | undefined,
  formatValue: ((value: number) => string) | undefined,
): ChartTooltipSeriesRow[] {
  return geomSeries.map((series) => {
    const vertex = series.vertices[activeIndex];
    const raw = vertex?.value;
    const isMissing = raw === undefined || !Number.isFinite(raw);
    const formatted = isMissing
      ? null
      : formatValue !== undefined
        ? formatValue(raw)
        : formatDefaultNumber(raw);
    return {
      id: series.id,
      label: series.label,
      value: formatted,
      unit,
      seriesIndex: series.seriesIndex,
      colorKey: series.colorKey,
      marker: series.marker,
    };
  });
}

function formatDefaultNumber(value: number): string {
  if (Number.isInteger(value)) return String(value);
  return String(Math.round(value * 100) / 100);
}
