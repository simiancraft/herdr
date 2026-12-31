/**
 * Headless `line-chart` multi-series cartesian primitive and GPUI adapter renderer.
 *
 * Plots one or more numeric series across shared category buckets inside a single
 * GPUI vector surface (`renderVectorSurface`), preserving non-color cues via
 * series dash patterns and vertex marker glyphs, splitting segments across `null`
 * gaps without bridging missing windows, and composing the shared `chart-tooltip`
 * for keyboard (ArrowRight, ArrowLeft, Home, and End, plus Escape) and pointer
 * datum inspection.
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
  type CartesianCategoryAnchor,
  type CartesianDatumVertex,
  type CartesianLineSeriesGeometry,
  type CartesianSeriesInput,
  type ChartPlotBox,
  computeCartesianLineGeometry,
  findNearestCategoryIndex,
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

export type LineChartChangeReason =
  | 'arrow-key'
  | 'home-key'
  | 'end-key'
  | 'escape-key'
  | 'pointer-move'
  | 'pointer-press'
  | 'reset'
  | 'imperative';

export interface LineChartApi {
  readonly getActiveCategoryIndex: () => number | null;
  readonly getCategoryCount: () => number;
  readonly getPlotAriaLabel: () => string;
  readonly setActiveCategoryIndex: (
    next: number | null,
    details?: ChangeDispatchOptions<LineChartChangeReason>,
  ) => boolean;
  readonly stepActiveCategory: (
    delta: number,
    details?: ChangeDispatchOptions<LineChartChangeReason>,
  ) => boolean;
  readonly selectFirstCategory: (details?: ChangeDispatchOptions<LineChartChangeReason>) => boolean;
  readonly selectLastCategory: (details?: ChangeDispatchOptions<LineChartChangeReason>) => boolean;
  readonly clearActiveCategory: (details?: ChangeDispatchOptions<LineChartChangeReason>) => boolean;
  readonly selectCategoryFromPointer: (
    localX: number,
    reason?: 'pointer-move' | 'pointer-press',
  ) => boolean;
  readonly reset: () => boolean;
}

export type LineChartController = ControllerHandle<LineChartApi>;

export interface LineChartOptions extends PrimitiveBaseOptions {
  readonly categories: readonly string[];
  readonly series: readonly CartesianSeriesInput[];
  readonly title?: string | undefined;
  readonly subtitle?: string | undefined;
  readonly unit?: string | undefined;
  readonly width?: number | undefined;
  readonly height?: number | undefined;
  readonly includeZero?: boolean | undefined;
  readonly showMarkers?: boolean | undefined;
  readonly showLegend?: boolean | undefined;
  readonly showTooltip?: boolean | undefined;
  readonly activeCategoryIndex?: number | null | undefined;
  readonly defaultActiveCategoryIndex?: number | null | undefined;
  readonly emptyLabel?: string | undefined;
  readonly formatValue?: ((value: number) => string) | undefined;
  readonly onActiveCategoryChange?:
    | ((index: number | null, details: ChangeDetails<LineChartChangeReason>) => void)
    | undefined;
  readonly controller?: LineChartController | undefined;
}

export interface LineChartRenderOptions extends LineChartOptions {
  readonly id: string;
  readonly density?: KitDensity | undefined;
  readonly focused?: boolean | undefined;
  readonly instance?: LineChartPrimitiveInstance | undefined;
}

interface LineChartStoreState {
  readonly activeCategoryIndex: number | null;
  readonly initialActiveCategoryIndex: number | null;
  readonly categoryCount: number;
  readonly seriesCount: number;
  readonly hasData: boolean;
  readonly showLegend: boolean;
  readonly showTooltip: boolean;
  readonly title: string;
  readonly width: number;
  readonly height: number;
  readonly emptyLabel: string;
}

type LegendItemSlotProps = BaseSlotProps & {
  readonly id: string;
  readonly colorKey?: string | undefined;
};

const DEFAULT_CHART_WIDTH = 500;
const DEFAULT_CHART_HEIGHT = 220;
const MIN_CHART_WIDTH = 160;
const MIN_CHART_HEIGHT = 100;
const DEFAULT_EMPTY_LABEL = 'No series data';
const PLOT_MARGIN_LEFT = 44;
const PLOT_MARGIN_RIGHT = 12;
const PLOT_MARGIN_TOP = 12;
const PLOT_MARGIN_BOTTOM = 24;
const Y_TICK_LABEL_WIDTH = 38;
const Y_TICK_LABEL_HEIGHT = 14;
const Y_TICK_OFFSET_Y = 7;
const X_LABEL_WIDTH = 56;
const X_LABEL_HEIGHT = 14;
const X_LABEL_GAP_Y = 6;
const MARKER_BOX_SIZE = 12;
const MARKER_HALF_SIZE = 6;
const LEGEND_SWATCH_WIDTH = 12;
const LEGEND_SWATCH_HEIGHT = 4;
const FULL_MARKER_CATEGORY_LIMIT = 16;
const MAX_X_AXIS_LABELS = 7;
const CROSSHAIR_DASH_PATTERN: readonly number[] = [3, 3];

export const lineChartPrimitive = definePrimitive({
  name: 'line-chart',
  controlled: ['activeCategoryIndex'],
  options: {
    categories: 'list',
    series: 'list',
    title: 'string',
    subtitle: 'string',
    unit: 'string',
    width: 'number',
    height: 'number',
    includeZero: 'boolean',
    showMarkers: 'boolean',
    showLegend: 'boolean',
    showTooltip: 'boolean',
    activeCategoryIndex: 'value',
    defaultActiveCategoryIndex: 'value',
    emptyLabel: 'string',
    formatValue: 'callback',
    onActiveCategoryChange: 'callback',
    controller: 'value',
  },
  state: (options: LineChartOptions): LineChartStoreState => {
    const slice = buildLineChartSlice(options);
    const initialActive = slice.hasData
      ? normalizeCategoryIndex(
          options.activeCategoryIndex ?? options.defaultActiveCategoryIndex ?? null,
          slice.categoryCount,
        )
      : null;
    const resetTarget = slice.hasData
      ? normalizeCategoryIndex(options.defaultActiveCategoryIndex ?? null, slice.categoryCount)
      : null;
    return {
      ...slice,
      activeCategoryIndex: initialActive,
      initialActiveCategoryIndex: resetTarget,
    };
  },
  sync: (options: LineChartOptions, current: LineChartStoreState): Partial<LineChartStoreState> => {
    const slice = buildLineChartSlice(options);
    const rawActive =
      options.activeCategoryIndex !== undefined
        ? options.activeCategoryIndex
        : current.activeCategoryIndex;
    const nextActive = slice.hasData
      ? normalizeCategoryIndex(rawActive, slice.categoryCount)
      : null;
    return {
      ...slice,
      activeCategoryIndex: nextActive,
      ...(options.defaultActiveCategoryIndex !== undefined
        ? {
            initialActiveCategoryIndex: slice.hasData
              ? normalizeCategoryIndex(options.defaultActiveCategoryIndex, slice.categoryCount)
              : null,
          }
        : {}),
    };
  },
  api: (context): LineChartApi => {
    const commitActiveIndex = (
      rawNext: number | null,
      dispatchOpts?: ChangeDispatchOptions<LineChartChangeReason>,
      fallbackReason: LineChartChangeReason = 'imperative',
    ): boolean => {
      const s = context.store.get();
      const clamped = s.hasData ? normalizeCategoryIndex(rawNext, s.categoryCount) : null;
      if (clamped === s.activeCategoryIndex) {
        return false;
      }
      const reason = dispatchOpts?.reason ?? fallbackReason;
      const details = createChangeDetails(reason, dispatchOpts?.source);
      context.options().onActiveCategoryChange?.(clamped, details);
      if (details.canceled) {
        return false;
      }
      if (!context.isControlled('activeCategoryIndex')) {
        context.store.set({ activeCategoryIndex: clamped });
      }
      return true;
    };

    return {
      getActiveCategoryIndex: () => context.store.get().activeCategoryIndex,
      getCategoryCount: () => context.store.get().categoryCount,
      getPlotAriaLabel: () => {
        const s = context.store.get();
        return buildPlotFrameAriaLabel(
          s.title,
          s.seriesCount,
          context.options().categories,
          s.activeCategoryIndex,
        );
      },
      setActiveCategoryIndex: (next, details) => commitActiveIndex(next, details, 'imperative'),
      stepActiveCategory: (delta, details) => {
        const s = context.store.get();
        if (!s.hasData || s.categoryCount <= 0) return false;
        const step = Math.trunc(delta);
        if (step === 0) return false;
        let next: number;
        if (s.activeCategoryIndex === null) {
          next = step > 0 ? 0 : s.categoryCount - 1;
        } else {
          next = Math.min(s.categoryCount - 1, Math.max(0, s.activeCategoryIndex + step));
        }
        return commitActiveIndex(next, details, 'arrow-key');
      },
      selectFirstCategory: (details) => {
        const s = context.store.get();
        if (!s.hasData || s.categoryCount <= 0) return false;
        return commitActiveIndex(0, details, 'home-key');
      },
      selectLastCategory: (details) => {
        const s = context.store.get();
        if (!s.hasData || s.categoryCount <= 0) return false;
        return commitActiveIndex(s.categoryCount - 1, details, 'end-key');
      },
      clearActiveCategory: (details) => commitActiveIndex(null, details, 'escape-key'),
      selectCategoryFromPointer: (localX, reason = 'pointer-move') => {
        const s = context.store.get();
        if (!s.hasData || s.categoryCount <= 0 || !Number.isFinite(localX)) return false;
        const plotBox = computeLineChartPlotBox(s.width, s.height);
        const geom = computeCartesianLineGeometry(context.options().categories, [], plotBox);
        const nearest = findNearestCategoryIndex(geom.xAnchors, localX);
        if (nearest < 0) return false;
        return commitActiveIndex(nearest, { reason, source: 'pointer' }, reason);
      },
      reset: () => {
        if (context.isControlled('activeCategoryIndex')) return false;
        const s = context.store.get();
        return commitActiveIndex(
          s.initialActiveCategoryIndex,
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
        'data-category-count': String(s.categoryCount),
        ...(s.hasData ? {} : { 'data-empty': 'true' }),
      }),
    }),
    plotFrame: slot<BaseSlotProps, { readonly active: boolean }>({
      role: 'region',
      focus: 'tab-stop',
      keys: ['ArrowRight', 'ArrowLeft', 'Home', 'End', 'Escape'],
      present: (s) => s.hasData,
      state: (s) => ({ active: s.activeCategoryIndex !== null }),
      attrs: (s, { api }) => ({
        'aria-label': api.getPlotAriaLabel(),
        'data-series-count': String(s.seriesCount),
        'data-category-count': String(s.categoryCount),
        ...(s.activeCategoryIndex !== null
          ? { 'data-active-category': String(s.activeCategoryIndex) }
          : {}),
      }),
      on: {
        keyDown: (event, { state, api }) => handleLineChartKeyDown(event, state, api),
        pointerMove: (event, { api }) => {
          if (event.localX !== undefined) {
            api.selectCategoryFromPointer(event.localX, 'pointer-move');
          }
        },
        pointerDown: (event, { api }) => {
          if (event.localX !== undefined) {
            event.stopPropagation();
            api.selectCategoryFromPointer(event.localX, 'pointer-press');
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
      present: (s) => s.hasData && s.showTooltip && s.activeCategoryIndex !== null,
      state: (s) => ({ open: s.activeCategoryIndex !== null }),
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
      'setActiveCategoryIndex',
      'stepActiveCategory',
      'selectFirstCategory',
      'selectLastCategory',
      'clearActiveCategory',
      'reset',
    ],
  },
});

export type LineChartPrimitiveInstance = ReturnType<typeof lineChartPrimitive.create>;

/** Creates an external imperative controller handle for `line-chart`. */
export function createLineChartController(): LineChartController {
  return createController<LineChartApi>();
}

/** Renders a multi-series cartesian `line-chart` with vector paths and shared tooltip inspection. */
export function renderLineChart(
  context: KitRenderContext | undefined,
  options: LineChartRenderOptions,
): NativeElement {
  const env = resolveRenderEnvironment(context);
  const { density, focused, instance: explicitInstance, ...primOpts } = options;
  const instance = mountPrimitive(lineChartPrimitive, primOpts, env, explicitInstance);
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

  const plotBox = computeLineChartPlotBox(state.width, state.height);
  const geom = computeCartesianLineGeometry(options.categories, options.series, plotBox, {
    includeZero: options.includeZero ?? true,
  });

  const activeIndex = state.activeCategoryIndex;
  const shapes = buildChartVectorShapes(options.id, geom, plotBox, activeIndex, tokens);
  const overlayNodes = buildChartOverlayNodes(
    options.id,
    geom,
    plotBox,
    state.width,
    activeIndex,
    options.showMarkers !== false,
    options.formatValue,
    tokens,
  );

  const surfaceNode = renderVectorSurface({
    id: `${options.id}-surface`,
    width: state.width,
    height: state.height,
    shapes,
    overlayNodes,
  });

  const plotFrameNode = renderPart({
    ...shared,
    part: instance.part('plotFrame'),
    container: 'div',
    focused,
    styleOverride: {
      width: state.width,
      height: state.height,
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
              title: options.categories[activeIndex] ?? '',
              rows: buildTooltipRows(
                geom.series,
                options.series,
                activeIndex,
                options.unit,
                options.formatValue,
              ),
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

function buildLineChartSlice(options: LineChartOptions) {
  const width = normalizeDimension(options.width, DEFAULT_CHART_WIDTH, MIN_CHART_WIDTH);
  const height = normalizeDimension(options.height, DEFAULT_CHART_HEIGHT, MIN_CHART_HEIGHT);
  const hasData = hasCartesianData(options.categories, options.series);
  return {
    categoryCount: options.categories.length,
    seriesCount: options.series.length,
    hasData,
    showLegend: options.showLegend !== false,
    showTooltip: options.showTooltip !== false,
    title: options.title ?? '',
    width,
    height,
    emptyLabel:
      options.emptyLabel !== undefined && options.emptyLabel.length > 0
        ? options.emptyLabel
        : DEFAULT_EMPTY_LABEL,
  };
}

function hasCartesianData(
  categories: readonly string[],
  series: readonly CartesianSeriesInput[],
): boolean {
  if (categories.length === 0 || series.length === 0) return false;
  for (const s of series) {
    for (let i = 0; i < categories.length; i += 1) {
      const value = s.values[i];
      if (value !== null && value !== undefined && Number.isFinite(value)) {
        return true;
      }
    }
  }
  return false;
}

function normalizeDimension(raw: number | undefined, fallback: number, min: number): number {
  if (raw === undefined || !Number.isFinite(raw)) return fallback;
  return Math.max(min, Math.round(raw));
}

function normalizeCategoryIndex(index: number | null | undefined, count: number): number | null {
  if (index === null || index === undefined || !Number.isFinite(index) || count <= 0) {
    return null;
  }
  const truncated = Math.trunc(index);
  return Math.min(count - 1, Math.max(0, truncated));
}

function computeLineChartPlotBox(width: number, height: number): ChartPlotBox {
  return {
    x: PLOT_MARGIN_LEFT,
    y: PLOT_MARGIN_TOP,
    width: Math.max(1, width - PLOT_MARGIN_LEFT - PLOT_MARGIN_RIGHT),
    height: Math.max(1, height - PLOT_MARGIN_TOP - PLOT_MARGIN_BOTTOM),
  };
}

function buildPlotFrameAriaLabel(
  title: string,
  seriesCount: number,
  categories: readonly string[],
  activeCategoryIndex: number | null,
): string {
  const chartName = title.length > 0 ? title : 'Line chart';
  const seriesSummary = seriesCount === 1 ? '1 series' : `${seriesCount} series`;
  const activeLabel = activeCategoryIndex !== null ? categories[activeCategoryIndex] : undefined;
  if (activeLabel !== undefined && activeLabel.length > 0) {
    return `${chartName}, ${seriesSummary}, active category ${activeLabel}`;
  }
  return `${chartName}, ${seriesSummary}`;
}

function handleLineChartKeyDown(
  event: { readonly key: string; readonly stopPropagation: () => void },
  state: LineChartStoreState,
  api: LineChartApi,
): void {
  if (!state.hasData) return;
  if (event.key === 'ArrowRight') {
    event.stopPropagation();
    api.stepActiveCategory(1, { reason: 'arrow-key', source: 'keyboard' });
  } else if (event.key === 'ArrowLeft') {
    event.stopPropagation();
    api.stepActiveCategory(-1, { reason: 'arrow-key', source: 'keyboard' });
  } else if (event.key === 'Home') {
    event.stopPropagation();
    api.selectFirstCategory({ reason: 'home-key', source: 'keyboard' });
  } else if (event.key === 'End') {
    event.stopPropagation();
    api.selectLastCategory({ reason: 'end-key', source: 'keyboard' });
  } else if (event.key === 'Escape' && state.activeCategoryIndex !== null) {
    event.stopPropagation();
    api.clearActiveCategory({ reason: 'escape-key', source: 'keyboard' });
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

function buildChartVectorShapes(
  id: string,
  geom: ReturnType<typeof computeCartesianLineGeometry>,
  plotBox: ChartPlotBox,
  activeCategoryIndex: number | null,
  tokens: KitTokens,
): VectorShapeSpec[] {
  const shapes: VectorShapeSpec[] = [];
  const plotRight = plotBox.x + plotBox.width;
  const plotBottom = plotBox.y + plotBox.height;

  for (let i = 0; i < geom.yTicks.length; i += 1) {
    const tick = geom.yTicks[i];
    if (tick === undefined) continue;
    shapes.push({
      id: `${id}-grid-${i}`,
      points: [
        [plotBox.x, tick.y],
        [plotRight, tick.y],
      ],
      strokeColor: tokens.colors.rule,
      strokeWidth: tokens.stroke.hairline,
    });
  }

  if (activeCategoryIndex !== null) {
    const activeAnchor = geom.xAnchors[activeCategoryIndex];
    if (activeAnchor !== undefined) {
      shapes.push({
        id: `${id}-crosshair`,
        points: [
          [activeAnchor.x, plotBox.y],
          [activeAnchor.x, plotBottom],
        ],
        strokeColor: tokens.colors.accent,
        strokeWidth: tokens.stroke.hairline,
        dashArray: CROSSHAIR_DASH_PATTERN,
      });
    }
  }

  for (const series of geom.series) {
    const seriesColor = tokens.colors[series.colorKey];
    for (let segIdx = 0; segIdx < series.segments.length; segIdx += 1) {
      const seg = series.segments[segIdx];
      if (seg === undefined || seg.length < 2) continue;
      shapes.push({
        id: `${id}-series-${series.id}-seg-${segIdx}`,
        points: seg,
        strokeColor: seriesColor,
        strokeWidth: tokens.stroke.strong,
        dashArray: series.dashPattern,
      });
    }
  }

  return shapes;
}

function buildChartOverlayNodes(
  id: string,
  geom: ReturnType<typeof computeCartesianLineGeometry>,
  plotBox: ChartPlotBox,
  surfaceWidth: number,
  activeCategoryIndex: number | null,
  showMarkers: boolean,
  formatValue: ((value: number) => string) | undefined,
  tokens: KitTokens,
): NativeElement[] {
  const overlays: NativeElement[] = [];
  const tickLineHeight: `${number}px` = `${tokens.lineHeight.tight}px`;

  for (let i = 0; i < geom.yTicks.length; i += 1) {
    const tick = geom.yTicks[i];
    if (tick === undefined) continue;
    const labelText =
      formatValue !== undefined ? formatValue(tick.value) : formatDefaultNumber(tick.value);
    const topPos = Math.max(tokens.space.s0, Math.round(tick.y - Y_TICK_OFFSET_Y));
    overlays.push(
      h_flex()
        .id(`${id}-ytick-${i}`)
        .absolute()
        .left(tokens.space.s0)
        .top(topPos)
        .w(Y_TICK_LABEL_WIDTH)
        .h(Y_TICK_LABEL_HEIGHT)
        .items_center()
        .justify_end()
        .font_family(READOUT_FONT)
        .text_size(tokens.fontSize.xs)
        .line_height(tickLineHeight)
        .text_color(tokens.colors.muted)
        .child(labelText),
    );
  }

  const xLabels = selectDecimatedAnchors(geom.xAnchors, MAX_X_AXIS_LABELS);
  const labelTop = Math.round(plotBox.y + plotBox.height + X_LABEL_GAP_Y);
  const maxLabelLeft = Math.max(plotBox.x, surfaceWidth - X_LABEL_WIDTH);

  for (let i = 0; i < xLabels.length; i += 1) {
    const anchor = xLabels[i];
    if (anchor === undefined) continue;
    const isFirst = i === 0;
    const isLast = i === xLabels.length - 1;
    const isActive = anchor.index === activeCategoryIndex;
    const rawLeft = isFirst
      ? anchor.x
      : isLast
        ? anchor.x - X_LABEL_WIDTH
        : anchor.x - X_LABEL_WIDTH / 2;
    const leftPos = Math.max(plotBox.x, Math.min(maxLabelLeft, Math.round(rawLeft)));

    const labelEl = h_flex()
      .id(`${id}-xlabel-${anchor.index}`)
      .absolute()
      .left(leftPos)
      .top(labelTop)
      .w(X_LABEL_WIDTH)
      .h(X_LABEL_HEIGHT)
      .items_center()
      .font_family(READOUT_FONT)
      .text_size(tokens.fontSize.xs)
      .line_height(tickLineHeight)
      .text_color(isActive ? tokens.colors.accent : tokens.colors.muted);

    if (isFirst) {
      labelEl.justify_start();
    } else if (isLast) {
      labelEl.justify_end();
    } else {
      labelEl.justify_center();
    }

    overlays.push(labelEl.child(anchor.label));
  }

  if (showMarkers) {
    const showAllVertices = geom.xAnchors.length <= FULL_MARKER_CATEGORY_LIMIT;
    for (const series of geom.series) {
      const seriesColor = tokens.colors[series.colorKey];
      const vertices = selectVisibleMarkers(series.points, showAllVertices, activeCategoryIndex);
      for (const vertex of vertices) {
        const isActive = vertex.categoryIndex === activeCategoryIndex;
        const leftPos = Math.round(vertex.x - MARKER_HALF_SIZE);
        const topPos = Math.round(vertex.y - MARKER_HALF_SIZE);
        overlays.push(
          h_flex()
            .id(`${id}-marker-${series.id}-${vertex.categoryIndex}`)
            .absolute()
            .left(leftPos)
            .top(topPos)
            .w(MARKER_BOX_SIZE)
            .h(MARKER_BOX_SIZE)
            .items_center()
            .justify_center()
            .font_family(READOUT_FONT)
            .text_size(isActive ? tokens.fontSize.sm : tokens.fontSize.nano)
            .line_height(tickLineHeight)
            .text_color(seriesColor)
            .child(series.marker),
        );
      }
    }
  }

  return overlays;
}

function selectDecimatedAnchors(
  anchors: readonly CartesianCategoryAnchor[],
  maxCount: number,
): readonly CartesianCategoryAnchor[] {
  if (anchors.length <= maxCount) return anchors;
  const slots = Math.max(2, maxCount);
  const selected: CartesianCategoryAnchor[] = [];
  const seen = new Set<number>();
  for (let i = 0; i < slots; i += 1) {
    const idx = Math.round((i * (anchors.length - 1)) / (slots - 1));
    if (!seen.has(idx)) {
      seen.add(idx);
      const anchor = anchors[idx];
      if (anchor !== undefined) selected.push(anchor);
    }
  }
  return selected;
}

function selectVisibleMarkers(
  points: readonly CartesianDatumVertex[],
  showAll: boolean,
  activeCategoryIndex: number | null,
): readonly CartesianDatumVertex[] {
  if (showAll || points.length <= 2) return points;
  const picked: CartesianDatumVertex[] = [];
  const seen = new Set<number>();
  const add = (pt: CartesianDatumVertex | undefined): void => {
    if (pt === undefined || seen.has(pt.categoryIndex)) return;
    seen.add(pt.categoryIndex);
    picked.push(pt);
  };
  add(points[0]);
  if (activeCategoryIndex !== null) {
    for (const pt of points) {
      if (pt.categoryIndex === activeCategoryIndex) {
        add(pt);
        break;
      }
    }
  }
  add(points[points.length - 1]);
  return picked;
}

function buildLegendNode(
  id: string,
  seriesList: readonly CartesianLineSeriesGeometry[],
  instance: LineChartPrimitiveInstance,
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
  geomSeries: readonly CartesianLineSeriesGeometry[],
  rawSeries: readonly CartesianSeriesInput[],
  activeIndex: number,
  unit: string | undefined,
  formatValue: ((value: number) => string) | undefined,
): ChartTooltipSeriesRow[] {
  return geomSeries.map((series, idx) => {
    const raw = rawSeries[idx]?.values[activeIndex] ?? null;
    const isMissing = raw === null || !Number.isFinite(raw);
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
