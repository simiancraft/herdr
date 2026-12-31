/**
 * Headless `bar-chart` grouped and stacked categorical bar chart primitive
 * and GPUI adapter renderer.
 *
 * Supports vertical and horizontal orientations, grouped and stacked layouts,
 * monochrome-safe series markers and legend keys, batched GPUI vector surface
 * rendering (`renderVectorSurface` + `PathBuilder`), optional direct value
 * labels for small category counts, and shared `chart-tooltip` inspection via
 * keyboard (ArrowRight, ArrowLeft, ArrowDown, ArrowUp, Home, and End, plus
 * Escape) and pointer interaction.
 */

import { h_flex, v_flex } from 'gpui-base';
import {
  Background,
  type Color,
  type Context,
  div,
  type MouseButtonEvent,
  type NativeElement,
  type Path,
  PathBuilder,
} from 'gpui-kit';
import { onPressClick } from '../../adapter/click-gesture.ts';
import {
  type KitRenderContext,
  mountPrimitive,
  renderPart,
  resolveRenderEnvironment,
} from '../../adapter/render-part.ts';
import {
  hasVectorCanvasSupport,
  renderVectorSurface,
  type VectorShapeSpec,
} from '../../adapter/vector-canvas.ts';
import {
  type BarChartGeometry,
  type BarRectGeometry,
  type CartesianSeriesInput,
  type ChartPlotBox,
  type ChartSeriesColorKey,
  computeBarChartGeometry,
  findNearestCategoryIndex,
  resolveSeriesColorKey,
  resolveSeriesMarker,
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

const PRESSED_BAR_BY_SURFACE = new Map<string, BarRectGeometry>();

export type BarChartMode = 'grouped' | 'stacked';

export type BarChartOrientation = 'vertical' | 'horizontal';

export type BarChartChangeReason =
  | 'arrow-key'
  | 'home-key'
  | 'end-key'
  | 'escape-key'
  | 'pointer-move'
  | 'pointer-press'
  | 'reset'
  | 'imperative';

export interface BarChartApi {
  readonly getActiveCategoryIndex: () => number | null;
  readonly getCategoryCount: () => number;
  readonly getMode: () => BarChartMode;
  readonly getOrientation: () => BarChartOrientation;
  readonly getPlotAriaLabel: () => string;
  readonly setActiveCategoryIndex: (
    next: number | null,
    details?: ChangeDispatchOptions<BarChartChangeReason>,
  ) => boolean;
  readonly stepActiveCategory: (
    delta: number,
    details?: ChangeDispatchOptions<BarChartChangeReason>,
  ) => boolean;
  readonly selectFirstCategory: (details?: ChangeDispatchOptions<BarChartChangeReason>) => boolean;
  readonly selectLastCategory: (details?: ChangeDispatchOptions<BarChartChangeReason>) => boolean;
  readonly clearActiveCategory: (details?: ChangeDispatchOptions<BarChartChangeReason>) => boolean;
  readonly selectCategoryFromPointer: (
    localCoord: number,
    reason?: 'pointer-move' | 'pointer-press',
  ) => boolean;
  readonly reset: () => boolean;
}

export type BarChartController = ControllerHandle<BarChartApi>;

export interface BarChartOptions extends PrimitiveBaseOptions {
  readonly categories: readonly string[];
  readonly series: readonly CartesianSeriesInput[];
  readonly mode?: BarChartMode | undefined;
  readonly orientation?: BarChartOrientation | undefined;
  readonly title?: string | undefined;
  readonly subtitle?: string | undefined;
  readonly unit?: string | undefined;
  readonly width?: number | undefined;
  readonly height?: number | undefined;
  readonly inspectOnHover?: boolean | undefined;
  readonly showValues?: boolean | undefined;
  readonly showLegend?: boolean | undefined;
  readonly showTooltip?: boolean | undefined;
  readonly activeCategoryIndex?: number | null | undefined;
  readonly defaultActiveCategoryIndex?: number | null | undefined;
  readonly emptyLabel?: string | undefined;
  readonly formatValue?: ((value: number) => string) | undefined;
  readonly onActiveCategoryChange?:
    | ((index: number | null, details: ChangeDetails<BarChartChangeReason>) => void)
    | undefined;
  readonly controller?: BarChartController | undefined;
}

export interface BarChartRenderOptions extends BarChartOptions {
  /** Commit a primary click on a drawn bar, including a repeat click on the same category. */
  readonly onBarClick?: ((hit: BarRectGeometry, cx: Context) => void) | undefined;
  /** Include this value when scaling sibling plots together. Larger observations still fit. */
  readonly domainMax?: number | undefined;
  /** A baseline diamond distinguishes subpixel positive values from zero on grouped vertical plots. */
  readonly markSubpixel?: boolean | undefined;
  /** Counts are whole, so value ticks stay whole too. */
  readonly integer?: boolean | undefined;
  /** Commit anywhere within a category, taking precedence over onBarClick. */
  readonly onCategoryClick?: ((index: number, cx: Context) => void) | undefined;
  /** Native tooltips require one hit region per category and no script on pointer movement. */
  readonly categoryTooltip?: ((index: number) => string) | undefined;
  readonly id: string;
  readonly density?: KitDensity | undefined;
  readonly focused?: boolean | undefined;
  readonly instance?: BarChartPrimitiveInstance | undefined;
}

interface BarChartStoreState {
  readonly activeCategoryIndex: number | null;
  readonly initialActiveCategoryIndex: number | null;
  readonly categoryCount: number;
  readonly seriesCount: number;
  readonly mode: BarChartMode;
  readonly orientation: BarChartOrientation;
  readonly hasData: boolean;
  readonly showValues: boolean;
  readonly showLegend: boolean;
  readonly showTooltip: boolean;
  readonly title: string;
  readonly width: number;
  readonly height: number;
  readonly emptyLabel: string;
}

interface BarSeriesMeta {
  readonly id: string;
  readonly label: string;
  readonly seriesIndex: number;
  readonly colorKey: ChartSeriesColorKey;
  readonly marker: string;
}

interface CategoryAnchor {
  readonly index: number;
  readonly label: string;
  readonly center: number;
}

interface AmbientVectorPaintWindow {
  paint_path?: (path: Path, background: Background | Color) => NativeElement;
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
const VERTICAL_MARGIN_LEFT = 44;
const VERTICAL_MARGIN_RIGHT = 12;
const VERTICAL_MARGIN_TOP = 18;
const VERTICAL_MARGIN_BOTTOM = 24;
const HORIZONTAL_MARGIN_LEFT = 76;
const HORIZONTAL_MARGIN_RIGHT = 36;
const HORIZONTAL_MARGIN_TOP = 12;
const HORIZONTAL_MARGIN_BOTTOM = 24;
const Y_TICK_LABEL_WIDTH = 38;
const H_TICK_LABEL_WIDTH = 44;
const TICK_LABEL_HEIGHT = 14;
const TICK_LABEL_HALF_HEIGHT = 7;
const X_CAT_LABEL_WIDTH = 56;
const H_CAT_LABEL_WIDTH = 70;
const CAT_LABEL_HEIGHT = 14;
const CAT_LABEL_HALF_HEIGHT = 7;
const AXIS_LABEL_GAP = 6;
const VALUE_LABEL_WIDTH = 42;
const VALUE_LABEL_HEIGHT = 12;
const VALUE_LABEL_HALF_HEIGHT = 6;
const VALUE_LABEL_GAP = 3;
const LEGEND_SWATCH_WIDTH = 10;
const LEGEND_SWATCH_HEIGHT = 8;
const DIRECT_VALUE_CATEGORY_LIMIT = 10;
const MAX_CATEGORY_LABELS = 8;
const INACTIVE_BAR_FILL_OPACITY = 0.84;
const HIGHLIGHT_DASH_PATTERN: readonly number[] = [3, 3];

export const barChartPrimitive = definePrimitive({
  name: 'bar-chart',
  controlled: ['activeCategoryIndex'],
  options: {
    categories: 'list',
    series: 'list',
    mode: 'string',
    orientation: 'string',
    title: 'string',
    subtitle: 'string',
    unit: 'string',
    width: 'number',
    height: 'number',
    inspectOnHover: 'boolean',
    showValues: 'boolean',
    showLegend: 'boolean',
    showTooltip: 'boolean',
    activeCategoryIndex: 'value',
    defaultActiveCategoryIndex: 'value',
    emptyLabel: 'string',
    formatValue: 'callback',
    onActiveCategoryChange: 'callback',
    controller: 'value',
  },
  state: (options: BarChartOptions): BarChartStoreState => {
    const slice = buildBarChartSlice(options);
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
  sync: (options: BarChartOptions, current: BarChartStoreState): Partial<BarChartStoreState> => {
    const slice = buildBarChartSlice(options);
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
  api: (context): BarChartApi => {
    const commitActiveIndex = (
      rawNext: number | null,
      dispatchOpts?: ChangeDispatchOptions<BarChartChangeReason>,
      fallbackReason: BarChartChangeReason = 'imperative',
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
      getMode: () => context.store.get().mode,
      getOrientation: () => context.store.get().orientation,
      getPlotAriaLabel: () => {
        const s = context.store.get();
        return buildPlotFrameAriaLabel(
          s.title,
          s.mode,
          s.orientation,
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
      selectCategoryFromPointer: (localCoord, reason = 'pointer-move') => {
        if (reason === 'pointer-move' && context.options().inspectOnHover === false) return false;
        const s = context.store.get();
        if (!s.hasData || s.categoryCount <= 0 || !Number.isFinite(localCoord)) return false;
        const plotBox = computeBarChartPlotBox(s.width, s.height, s.orientation);
        const geom = computeBarChartGeometry(context.options().categories, [], plotBox, {
          mode: s.mode,
          orientation: s.orientation,
        });
        const anchors = geom.categoryAnchors.map((a) => ({ index: a.index, x: a.center }));
        const nearest = findNearestCategoryIndex(anchors, localCoord);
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
        'data-mode': s.mode,
        'data-orientation': s.orientation,
        ...(s.hasData ? {} : { 'data-empty': 'true' }),
      }),
    }),
    plotFrame: slot<BaseSlotProps, { readonly active: boolean }>({
      role: 'region',
      focus: 'tab-stop',
      keys: ['ArrowRight', 'ArrowLeft', 'ArrowDown', 'ArrowUp', 'Home', 'End', 'Escape'],
      present: (s) => s.hasData,
      state: (s) => ({ active: s.activeCategoryIndex !== null }),
      attrs: (s, { api }) => ({
        'aria-label': api.getPlotAriaLabel(),
        'data-series-count': String(s.seriesCount),
        'data-category-count': String(s.categoryCount),
        'data-mode': s.mode,
        'data-orientation': s.orientation,
        ...(s.activeCategoryIndex !== null
          ? { 'data-active-category': String(s.activeCategoryIndex) }
          : {}),
      }),
      on: {
        keyDown: (event, { state, api }) => handleBarChartKeyDown(event, state, api),
        pointerMove: (event, { state, api }) => {
          const coord = state.orientation === 'horizontal' ? event.localY : event.localX;
          if (coord !== undefined) {
            api.selectCategoryFromPointer(coord, 'pointer-move');
          }
        },
        pointerDown: (event, { state, api }) => {
          const coord = state.orientation === 'horizontal' ? event.localY : event.localX;
          if (coord !== undefined) {
            event.stopPropagation();
            api.selectCategoryFromPointer(coord, 'pointer-press');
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

export type BarChartPrimitiveInstance = ReturnType<typeof barChartPrimitive.create>;

/** Creates an external imperative controller handle for `bar-chart`. */
export function createBarChartController(): BarChartController {
  return createController<BarChartApi>();
}

/** Renders a grouped or stacked `bar-chart` in vertical or horizontal orientation. */
export function renderBarChart(
  context: KitRenderContext | undefined,
  options: BarChartRenderOptions,
): NativeElement {
  const env = resolveRenderEnvironment(context);
  const {
    density,
    focused,
    instance: explicitInstance,
    onBarClick,
    domainMax,
    markSubpixel,
    integer,
    categoryTooltip,
    onCategoryClick,
    ...primOpts
  } = options;
  if ((onBarClick || categoryTooltip || onCategoryClick) && primOpts.inspectOnHover === undefined)
    primOpts.inspectOnHover = false;
  const instance = mountPrimitive(barChartPrimitive, primOpts, env, explicitInstance);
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

  const plotBox = computeBarChartPlotBox(state.width, state.height, state.orientation);
  const geom = computeBarChartGeometry(options.categories, options.series, plotBox, {
    mode: state.mode,
    orientation: state.orientation,
    domainMax,
    markSubpixel,
    integer,
  });
  const seriesMeta = buildSeriesMeta(options.series);
  const activeIndex = state.activeCategoryIndex;

  const guideShapes = buildGuideVectorShapes(
    options.id,
    geom,
    plotBox,
    state.orientation,
    activeIndex,
    tokens,
  );
  const barVectorLayers = buildBatchedBarLayers(
    options.id,
    seriesMeta,
    geom.bars,
    activeIndex,
    tokens,
  );
  const textOverlays = buildChartOverlayNodes(
    options.id,
    geom,
    plotBox,
    state.width,
    state.mode,
    state.orientation,
    activeIndex,
    state.showValues && options.categories.length <= DIRECT_VALUE_CATEGORY_LIMIT,
    options.formatValue,
    tokens,
  );

  const surfaceId = `${options.id}-surface`;
  const surfaceNode = renderVectorSurface({
    id: surfaceId,
    width: state.width,
    height: state.height,
    shapes: guideShapes,
    overlayNodes: [...barVectorLayers, ...textOverlays],
  });

  if (categoryTooltip || onCategoryClick) {
    const vertical = state.orientation === 'vertical';
    const step =
      (vertical ? plotBox.width : plotBox.height) / Math.max(1, geom.categoryAnchors.length);
    for (const { index } of geom.categoryAnchors) {
      const region = div()
        .id(`${options.id}-hint-${index}`)
        .absolute()
        .left(plotBox.x + (vertical ? step * index : 0))
        .top(plotBox.y + (vertical ? 0 : step * index))
        .w(vertical ? step : plotBox.width)
        .h(vertical ? plotBox.height : step);
      if (categoryTooltip) region.tooltip(categoryTooltip(index));
      if (onCategoryClick)
        onPressClick(region.cursor_pointer(), `${options.id}-hint-${index}`, (_, cx) =>
          onCategoryClick(index, cx),
        );
      surfaceNode.child(region);
    }
  }

  if (onBarClick && !onCategoryClick) {
    // Native clicks have no coordinates. Capture the hit on press in module state
    // so it survives a redraw between press and release. One surface suffices for the chart.
    onPressClick(
      surfaceNode,
      surfaceId,
      (_event, cx) => {
        const hit = PRESSED_BAR_BY_SURFACE.get(surfaceId);
        PRESSED_BAR_BY_SURFACE.delete(surfaceId);
        if (!hit) return;
        cx.stop_propagation();
        onBarClick(hit, cx);
      },
      {
        stopPropagation: false,
        onMouseDown: (event: MouseButtonEvent, cx: Context) => {
          const point = event.local_position;
          const hit =
            point &&
            geom.bars.find(
              (b) =>
                b.value > 0 &&
                point.x >= b.x &&
                point.x < b.x + b.width &&
                point.y >= b.y &&
                point.y < b.y + b.height,
            );
          if (hit) {
            PRESSED_BAR_BY_SURFACE.set(surfaceId, hit);
            cx.stop_propagation();
          } else {
            PRESSED_BAR_BY_SURFACE.delete(surfaceId);
          }
        },
      },
    );
  }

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
    ? buildLegendNode(options.id, seriesMeta, instance, context, density, tokens)
    : null;

  const tooltipSubtitle =
    state.mode === 'stacked' && activeIndex !== null
      ? buildStackedTooltipSubtitle(options.series, activeIndex, options.unit, options.formatValue)
      : undefined;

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
              subtitle: tooltipSubtitle,
              rows: buildTooltipRows(
                seriesMeta,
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

function buildBarChartSlice(options: BarChartOptions) {
  const width = normalizeDimension(options.width, DEFAULT_CHART_WIDTH, MIN_CHART_WIDTH);
  const height = normalizeDimension(options.height, DEFAULT_CHART_HEIGHT, MIN_CHART_HEIGHT);
  const mode: BarChartMode = options.mode === 'stacked' ? 'stacked' : 'grouped';
  const orientation: BarChartOrientation =
    options.orientation === 'horizontal' ? 'horizontal' : 'vertical';
  const hasData = hasBarData(options.categories, options.series);
  return {
    categoryCount: options.categories.length,
    seriesCount: options.series.length,
    mode,
    orientation,
    hasData,
    showValues: options.showValues === true,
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

function hasBarData(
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

function computeBarChartPlotBox(
  width: number,
  height: number,
  orientation: BarChartOrientation,
): ChartPlotBox {
  if (orientation === 'horizontal') {
    return {
      x: HORIZONTAL_MARGIN_LEFT,
      y: HORIZONTAL_MARGIN_TOP,
      width: Math.max(1, width - HORIZONTAL_MARGIN_LEFT - HORIZONTAL_MARGIN_RIGHT),
      height: Math.max(1, height - HORIZONTAL_MARGIN_TOP - HORIZONTAL_MARGIN_BOTTOM),
    };
  }
  return {
    x: VERTICAL_MARGIN_LEFT,
    y: VERTICAL_MARGIN_TOP,
    width: Math.max(1, width - VERTICAL_MARGIN_LEFT - VERTICAL_MARGIN_RIGHT),
    height: Math.max(1, height - VERTICAL_MARGIN_TOP - VERTICAL_MARGIN_BOTTOM),
  };
}

function buildPlotFrameAriaLabel(
  title: string,
  mode: BarChartMode,
  orientation: BarChartOrientation,
  seriesCount: number,
  categories: readonly string[],
  activeCategoryIndex: number | null,
): string {
  const chartName = title.length > 0 ? title : 'Bar chart';
  const seriesSummary = seriesCount === 1 ? '1 series' : `${seriesCount} series`;
  const activeLabel = activeCategoryIndex !== null ? categories[activeCategoryIndex] : undefined;
  const base = `${chartName}, ${mode} ${orientation}, ${seriesSummary}`;
  if (activeLabel !== undefined && activeLabel.length > 0) {
    return `${base}, active category ${activeLabel}`;
  }
  return base;
}

function handleBarChartKeyDown(
  event: { readonly key: string; readonly stopPropagation: () => void },
  state: BarChartStoreState,
  api: BarChartApi,
): void {
  if (!state.hasData) return;
  const isHorizontal = state.orientation === 'horizontal';
  if (event.key === 'ArrowRight' || (isHorizontal && event.key === 'ArrowDown')) {
    event.stopPropagation();
    api.stepActiveCategory(1, { reason: 'arrow-key', source: 'keyboard' });
  } else if (event.key === 'ArrowLeft' || (isHorizontal && event.key === 'ArrowUp')) {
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

function buildSeriesMeta(series: readonly CartesianSeriesInput[]): readonly BarSeriesMeta[] {
  return series.map((item, seriesIndex) => ({
    id: item.id,
    label: item.label,
    seriesIndex,
    colorKey: resolveSeriesColorKey(seriesIndex),
    marker: resolveSeriesMarker(seriesIndex),
  }));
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

function buildGuideVectorShapes(
  id: string,
  geom: BarChartGeometry,
  plotBox: ChartPlotBox,
  orientation: BarChartOrientation,
  activeCategoryIndex: number | null,
  tokens: KitTokens,
): VectorShapeSpec[] {
  const shapes: VectorShapeSpec[] = [];
  const plotRight = plotBox.x + plotBox.width;
  const plotBottom = plotBox.y + plotBox.height;
  const isVertical = orientation === 'vertical';

  for (let i = 0; i < geom.ticks.length; i += 1) {
    const tick = geom.ticks[i];
    if (tick === undefined) continue;
    shapes.push({
      id: `${id}-grid-${i}`,
      points: isVertical
        ? [
            [plotBox.x, tick.pos],
            [plotRight, tick.pos],
          ]
        : [
            [tick.pos, plotBox.y],
            [tick.pos, plotBottom],
          ],
      strokeColor: tokens.colors.rule,
      strokeWidth: tokens.stroke.hairline,
    });
  }

  if (activeCategoryIndex !== null) {
    const activeAnchor = geom.categoryAnchors[activeCategoryIndex];
    if (activeAnchor !== undefined) {
      shapes.push({
        id: `${id}-highlight`,
        points: isVertical
          ? [
              [activeAnchor.center, plotBox.y],
              [activeAnchor.center, plotBottom],
            ]
          : [
              [plotBox.x, activeAnchor.center],
              [plotRight, activeAnchor.center],
            ],
        strokeColor: tokens.colors.accent,
        strokeWidth: tokens.stroke.hairline,
        dashArray: HIGHLIGHT_DASH_PATTERN,
      });
    }
  }

  return shapes;
}

function buildBatchedBarLayers(
  id: string,
  seriesMeta: readonly BarSeriesMeta[],
  bars: readonly BarRectGeometry[],
  activeCategoryIndex: number | null,
  tokens: KitTokens,
): NativeElement[] {
  if (!hasVectorCanvasSupport() || bars.length === 0) {
    return [];
  }

  const inactiveBySeries = new Map<string, BarRectGeometry[]>();
  const activeBySeries = new Map<string, BarRectGeometry[]>();

  for (const bar of bars) {
    if (bar.width <= 0 || bar.height <= 0) continue;
    const bucket = bar.categoryIndex === activeCategoryIndex ? activeBySeries : inactiveBySeries;
    const existing = bucket.get(bar.seriesId);
    if (existing !== undefined) {
      existing.push(bar);
    } else {
      bucket.set(bar.seriesId, [bar]);
    }
  }

  const layers: NativeElement[] = [];

  for (const series of seriesMeta) {
    const group = inactiveBySeries.get(series.id);
    if (group === undefined || group.length === 0) continue;
    const layer = paintBarBatchLayer(
      `${id}-bars-${series.id}`,
      group,
      tokens.colors[series.colorKey],
      INACTIVE_BAR_FILL_OPACITY,
      tokens.colors.rule,
      tokens.stroke.hairline,
    );
    if (layer !== null) {
      layers.push(layer);
    }
  }

  for (const series of seriesMeta) {
    const group = activeBySeries.get(series.id);
    if (group === undefined || group.length === 0) continue;
    const layer = paintBarBatchLayer(
      `${id}-bars-active-${series.id}`,
      group,
      tokens.colors[series.colorKey],
      tokens.opacity.full,
      tokens.colors.foreground,
      tokens.stroke.hairline,
    );
    if (layer !== null) {
      layers.push(layer);
    }
  }

  return layers;
}

function paintBarBatchLayer(
  layerId: string,
  bars: readonly BarRectGeometry[],
  fillColor: Color,
  fillOpacity: number,
  strokeColor: Color,
  strokeWidth: number,
): NativeElement | null {
  const fillBuilder = PathBuilder.fill();
  const strokeBuilder = PathBuilder.stroke(strokeWidth);
  for (const bar of bars) {
    traceBarRect(fillBuilder, bar);
    traceBarRect(strokeBuilder, bar);
  }
  const fillBg = resolveFillBackground(fillColor, fillOpacity);
  const fillNode = invokeHostPaintPath(fillBuilder.build(), fillBg);
  const strokeNode = invokeHostPaintPath(strokeBuilder.build(), strokeColor);
  if (fillNode === null && strokeNode === null) {
    return null;
  }
  const layer = div().id(layerId).absolute().inset_0();
  if (fillNode !== null) layer.child(fillNode);
  if (strokeNode !== null) layer.child(strokeNode);
  return layer;
}

function traceBarRect(builder: PathBuilder, bar: BarRectGeometry): void {
  const right = bar.x + bar.width;
  const bottom = bar.y + bar.height;
  if (bar.diamond) {
    const x = bar.x + bar.width / 2;
    const y = bar.y + bar.height / 2;
    const r = Math.min(2, bar.width / 2);
    builder
      .move_to(x, bar.y)
      .line_to(x + r, y)
      .line_to(x, bottom)
      .line_to(x - r, y)
      .close();
    return;
  }
  builder
    .move_to(bar.x, bar.y)
    .line_to(right, bar.y)
    .line_to(right, bottom)
    .line_to(bar.x, bottom)
    .close();
}

function resolveFillBackground(color: Color, opacity: number): Background | Color {
  if (opacity < 1 && typeof Background?.solid === 'function') {
    const safeOpacity = Math.max(0, opacity);
    return Background.solid(color).opacity(safeOpacity);
  }
  return color;
}

function invokeHostPaintPath(path: Path, paint: Background | Color): NativeElement | null {
  const win = (globalThis as { window?: AmbientVectorPaintWindow }).window;
  if (typeof win?.paint_path !== 'function') return null;
  return win.paint_path(path, paint);
}

function buildChartOverlayNodes(
  id: string,
  geom: BarChartGeometry,
  plotBox: ChartPlotBox,
  surfaceWidth: number,
  mode: BarChartMode,
  orientation: BarChartOrientation,
  activeCategoryIndex: number | null,
  showDirectValues: boolean,
  formatValue: ((value: number) => string) | undefined,
  tokens: KitTokens,
): NativeElement[] {
  const overlays: NativeElement[] = [];
  const tickLineHeight: `${number}px` = `${tokens.lineHeight.tight}px`;
  const isVertical = orientation === 'vertical';

  if (isVertical) {
    appendVerticalTickOverlays(overlays, id, geom, formatValue, tickLineHeight, tokens);
    appendVerticalCategoryOverlays(
      overlays,
      id,
      geom.categoryAnchors,
      plotBox,
      surfaceWidth,
      activeCategoryIndex,
      tickLineHeight,
      tokens,
    );
  } else {
    appendHorizontalTickOverlays(
      overlays,
      id,
      geom,
      plotBox,
      surfaceWidth,
      formatValue,
      tickLineHeight,
      tokens,
    );
    appendHorizontalCategoryOverlays(
      overlays,
      id,
      geom.categoryAnchors,
      activeCategoryIndex,
      tickLineHeight,
      tokens,
    );
  }

  if (showDirectValues) {
    appendDirectValueOverlays(
      overlays,
      id,
      geom,
      surfaceWidth,
      mode,
      orientation,
      activeCategoryIndex,
      formatValue,
      tickLineHeight,
      tokens,
    );
  }

  return overlays;
}

function appendVerticalTickOverlays(
  overlays: NativeElement[],
  id: string,
  geom: BarChartGeometry,
  formatValue: ((value: number) => string) | undefined,
  tickLineHeight: `${number}px`,
  tokens: KitTokens,
): void {
  for (let i = 0; i < geom.ticks.length; i += 1) {
    const tick = geom.ticks[i];
    if (tick === undefined) continue;
    const labelText =
      formatValue !== undefined ? formatValue(tick.value) : formatDefaultNumber(tick.value);
    const topPos = Math.max(tokens.space.s0, Math.round(tick.pos - TICK_LABEL_HALF_HEIGHT));
    overlays.push(
      h_flex()
        .id(`${id}-tick-${i}`)
        .absolute()
        .left(tokens.space.s0)
        .top(topPos)
        .w(Y_TICK_LABEL_WIDTH)
        .h(TICK_LABEL_HEIGHT)
        .items_center()
        .justify_end()
        .font_family(READOUT_FONT)
        .text_size(tokens.fontSize.xs)
        .line_height(tickLineHeight)
        .text_color(tokens.colors.muted)
        .child(labelText),
    );
  }
}

function appendHorizontalTickOverlays(
  overlays: NativeElement[],
  id: string,
  geom: BarChartGeometry,
  plotBox: ChartPlotBox,
  surfaceWidth: number,
  formatValue: ((value: number) => string) | undefined,
  tickLineHeight: `${number}px`,
  tokens: KitTokens,
): void {
  const tickTop = Math.round(plotBox.y + plotBox.height + AXIS_LABEL_GAP);
  const maxLeft = Math.max(plotBox.x, surfaceWidth - H_TICK_LABEL_WIDTH);

  for (let i = 0; i < geom.ticks.length; i += 1) {
    const tick = geom.ticks[i];
    if (tick === undefined) continue;
    const isFirst = i === 0;
    const isLast = i === geom.ticks.length - 1;
    const labelText =
      formatValue !== undefined ? formatValue(tick.value) : formatDefaultNumber(tick.value);
    const rawLeft = isFirst
      ? tick.pos
      : isLast
        ? tick.pos - H_TICK_LABEL_WIDTH
        : tick.pos - H_TICK_LABEL_WIDTH / 2;
    const leftPos = Math.max(plotBox.x, Math.min(maxLeft, Math.round(rawLeft)));
    const tickEl = h_flex()
      .id(`${id}-tick-${i}`)
      .absolute()
      .left(leftPos)
      .top(tickTop)
      .w(H_TICK_LABEL_WIDTH)
      .h(TICK_LABEL_HEIGHT)
      .items_center()
      .font_family(READOUT_FONT)
      .text_size(tokens.fontSize.xs)
      .line_height(tickLineHeight)
      .text_color(tokens.colors.muted);

    if (isFirst) {
      tickEl.justify_start();
    } else if (isLast) {
      tickEl.justify_end();
    } else {
      tickEl.justify_center();
    }
    overlays.push(tickEl.child(labelText));
  }
}

function appendVerticalCategoryOverlays(
  overlays: NativeElement[],
  id: string,
  anchors: readonly CategoryAnchor[],
  plotBox: ChartPlotBox,
  surfaceWidth: number,
  activeCategoryIndex: number | null,
  tickLineHeight: `${number}px`,
  tokens: KitTokens,
): void {
  const capacity = Math.floor((surfaceWidth - plotBox.x) / X_CAT_LABEL_WIDTH);
  const selected = selectDecimatedCategoryAnchors(anchors, Math.min(MAX_CATEGORY_LABELS, capacity));
  const labelTop = Math.round(plotBox.y + plotBox.height + AXIS_LABEL_GAP);
  const right = plotBox.x + plotBox.width;
  const edges = anchors.length > 1;
  for (const anchor of selected) {
    const isActive = anchor.index === activeCategoryIndex;
    const first = edges && anchor.index === 0;
    const last = edges && anchor.index === anchors.length - 1;
    const left = first
      ? plotBox.x
      : last
        ? right - X_CAT_LABEL_WIDTH
        : anchor.center - X_CAT_LABEL_WIDTH / 2;
    const label = h_flex()
      .id(`${id}-catlabel-${anchor.index}`)
      .absolute()
      .left(Math.round(left))
      .top(labelTop)
      .w(X_CAT_LABEL_WIDTH)
      .h(CAT_LABEL_HEIGHT)
      .items_center()
      .font_family(READOUT_FONT)
      .text_size(tokens.fontSize.xs)
      .line_height(tickLineHeight)
      .text_color(isActive ? tokens.colors.accent : tokens.colors.muted);
    if (first) label.justify_start();
    else if (last) label.justify_end();
    else label.justify_center();
    overlays.push(label.child(anchor.label));
  }
}

function appendHorizontalCategoryOverlays(
  overlays: NativeElement[],
  id: string,
  anchors: readonly CategoryAnchor[],
  activeCategoryIndex: number | null,
  tickLineHeight: `${number}px`,
  tokens: KitTokens,
): void {
  const selected = selectDecimatedCategoryAnchors(anchors, MAX_CATEGORY_LABELS);

  for (const anchor of selected) {
    const isActive = anchor.index === activeCategoryIndex;
    const topPos = Math.max(tokens.space.s0, Math.round(anchor.center - CAT_LABEL_HALF_HEIGHT));
    overlays.push(
      h_flex()
        .id(`${id}-catlabel-${anchor.index}`)
        .absolute()
        .left(tokens.space.s0)
        .top(topPos)
        .w(H_CAT_LABEL_WIDTH)
        .h(CAT_LABEL_HEIGHT)
        .items_center()
        .justify_end()
        .font_family(READOUT_FONT)
        .text_size(tokens.fontSize.xs)
        .line_height(tickLineHeight)
        .text_color(isActive ? tokens.colors.accent : tokens.colors.muted)
        .child(anchor.label),
    );
  }
}

function appendDirectValueOverlays(
  overlays: NativeElement[],
  id: string,
  geom: BarChartGeometry,
  surfaceWidth: number,
  mode: BarChartMode,
  orientation: BarChartOrientation,
  activeCategoryIndex: number | null,
  formatValue: ((value: number) => string) | undefined,
  tickLineHeight: `${number}px`,
  tokens: KitTokens,
): void {
  const isVertical = orientation === 'vertical';
  const maxLeft = Math.max(tokens.space.s0, surfaceWidth - VALUE_LABEL_WIDTH);

  if (mode === 'stacked') {
    for (const anchor of geom.categoryAnchors) {
      let total = 0;
      let minY = Number.POSITIVE_INFINITY;
      let maxRight = 0;
      let hasBar = false;
      for (const bar of geom.bars) {
        if (bar.categoryIndex !== anchor.index) continue;
        total += bar.value;
        if (bar.y < minY) minY = bar.y;
        const barRight = bar.x + bar.width;
        if (barRight > maxRight) maxRight = barRight;
        hasBar = true;
      }
      if (!hasBar) continue;
      const labelText = formatValue !== undefined ? formatValue(total) : formatDefaultNumber(total);
      const isActive = anchor.index === activeCategoryIndex;
      const leftPos = isVertical
        ? Math.max(
            tokens.space.s0,
            Math.min(maxLeft, Math.round(anchor.center - VALUE_LABEL_WIDTH / 2)),
          )
        : Math.max(tokens.space.s0, Math.min(maxLeft, Math.round(maxRight + VALUE_LABEL_GAP)));
      const topPos = isVertical
        ? Math.max(tokens.space.s0, Math.round(minY - VALUE_LABEL_HEIGHT - VALUE_LABEL_GAP))
        : Math.max(tokens.space.s0, Math.round(anchor.center - VALUE_LABEL_HALF_HEIGHT));

      const labelEl = h_flex()
        .id(`${id}-val-total-${anchor.index}`)
        .absolute()
        .left(leftPos)
        .top(topPos)
        .w(VALUE_LABEL_WIDTH)
        .h(VALUE_LABEL_HEIGHT)
        .items_center()
        .font_family(READOUT_FONT)
        .text_size(tokens.fontSize.nano)
        .line_height(tickLineHeight)
        .text_color(isActive ? tokens.colors.foreground : tokens.colors.soft);

      if (isVertical) {
        labelEl.justify_center();
      } else {
        labelEl.justify_start();
      }
      overlays.push(labelEl.child(labelText));
    }
    return;
  }

  for (const bar of geom.bars) {
    if (bar.width <= 0 || bar.height <= 0) continue;
    const labelText =
      formatValue !== undefined ? formatValue(bar.value) : formatDefaultNumber(bar.value);
    const isActive = bar.categoryIndex === activeCategoryIndex;
    const leftPos = isVertical
      ? Math.max(
          tokens.space.s0,
          Math.min(maxLeft, Math.round(bar.x + bar.width / 2 - VALUE_LABEL_WIDTH / 2)),
        )
      : Math.max(
          tokens.space.s0,
          Math.min(maxLeft, Math.round(bar.x + bar.width + VALUE_LABEL_GAP)),
        );
    const topPos = isVertical
      ? Math.max(tokens.space.s0, Math.round(bar.y - VALUE_LABEL_HEIGHT - VALUE_LABEL_GAP))
      : Math.max(tokens.space.s0, Math.round(bar.y + bar.height / 2 - VALUE_LABEL_HALF_HEIGHT));

    const labelEl = h_flex()
      .id(`${id}-val-${bar.seriesId}-${bar.categoryIndex}`)
      .absolute()
      .left(leftPos)
      .top(topPos)
      .w(VALUE_LABEL_WIDTH)
      .h(VALUE_LABEL_HEIGHT)
      .items_center()
      .font_family(READOUT_FONT)
      .text_size(tokens.fontSize.nano)
      .line_height(tickLineHeight)
      .text_color(isActive ? tokens.colors.foreground : tokens.colors.soft);

    if (isVertical) {
      labelEl.justify_center();
    } else {
      labelEl.justify_start();
    }
    overlays.push(labelEl.child(labelText));
  }
}

function selectDecimatedCategoryAnchors(
  anchors: readonly CategoryAnchor[],
  maxCount: number,
): readonly CategoryAnchor[] {
  if (anchors.length <= maxCount) return anchors;
  const slots = Math.max(2, maxCount);
  const selected: CategoryAnchor[] = [];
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

function buildLegendNode(
  id: string,
  seriesList: readonly BarSeriesMeta[],
  instance: BarChartPrimitiveInstance,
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

function buildStackedTooltipSubtitle(
  rawSeries: readonly CartesianSeriesInput[],
  activeIndex: number,
  unit: string | undefined,
  formatValue: ((value: number) => string) | undefined,
): string {
  let total = 0;
  for (const s of rawSeries) {
    const raw = s.values[activeIndex];
    if (raw !== null && raw !== undefined && Number.isFinite(raw)) {
      total += Math.max(0, raw);
    }
  }
  const formatted = formatValue !== undefined ? formatValue(total) : formatDefaultNumber(total);
  const hasUnit = Boolean(unit && unit.length > 0);
  return hasUnit && unit !== undefined ? `Total ${formatted} ${unit}` : `Total ${formatted}`;
}

function buildTooltipRows(
  seriesMeta: readonly BarSeriesMeta[],
  rawSeries: readonly CartesianSeriesInput[],
  activeIndex: number,
  unit: string | undefined,
  formatValue: ((value: number) => string) | undefined,
): ChartTooltipSeriesRow[] {
  return seriesMeta.map((series, idx) => {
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
