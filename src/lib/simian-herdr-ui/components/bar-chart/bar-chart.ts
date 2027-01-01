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

import { h_flex } from 'gpui-base';
import { type Context, div, type MouseButtonEvent, type NativeElement } from 'gpui-kit';
import { onPressClick } from '../../adapter/click-gesture.ts';
import {
  type KitRenderContext,
  mountPrimitive,
  renderPart,
  resolveRenderEnvironment,
} from '../../adapter/render-part.ts';
import { renderVectorSurface, type VectorShapeSpec } from '../../adapter/vector-canvas.ts';
import {
  type BarChartGeometry,
  type BarRectGeometry,
  type CartesianSeriesInput,
  type ChartPlotBox,
  computeBarChartGeometry,
  computeCategoryTotal,
  findNearestCategoryIndex,
  hasCartesianData,
  resolveSeriesColorKey,
  resolveSeriesMarker,
} from '../../behaviors/chart-geometry.ts';
import {
  type BaseSlotProps,
  definePrimitive,
  type PrimitiveBaseOptions,
} from '../../define-primitive.ts';
import type { KitDensity } from '../../skins/contract.ts';
import { type KitTokens, READOUT_FONT } from '../../skins/tokens.ts';
import {
  type ChangeDetails,
  type ChangeDispatchOptions,
  type ControllerHandle,
  createController,
} from '../../store.ts';
import {
  ALL_ARROW_STEPS,
  buildSeriesRows,
  type ChartDatumReason,
  type ChartMargins,
  type ChartNumberFormat,
  type ChartSeriesIdentity,
  chartDimension,
  chartGuides,
  chartIndex,
  chartPlotBox,
  createChartDatum,
  describeActiveDatum,
  describeChart,
  formatChartNumber,
  handleChartDatumKey,
  pickSpread,
  renderChartHeader,
  renderLabelsBelow,
  renderSeriesLegend,
  renderSideLabels,
  SIDEWAYS_STEPS,
} from '../chart-parts.ts';
import { renderChartTooltip } from '../chart-tooltip/chart-tooltip.ts';

const PRESSED_BAR_BY_SURFACE = new Map<string, BarRectGeometry>();

export type BarChartMode = 'grouped' | 'stacked';

export type BarChartOrientation = 'vertical' | 'horizontal';

export type BarChartChangeReason = ChartDatumReason;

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

interface BarLabelOptions {
  readonly id: string;
  readonly geom: BarChartGeometry;
  readonly plotBox: ChartPlotBox;
  readonly surfaceWidth: number;
  readonly mode: BarChartMode;
  readonly orientation: BarChartOrientation;
  readonly activeCategoryIndex: number | null;
  readonly format: ChartNumberFormat;
  readonly tokens: KitTokens;
}

/** A value written at the end of a bar or of a whole stack. */
interface BarValue {
  readonly id: string;
  readonly value: number;
  readonly categoryIndex: number;
  /** The middle of the bar across its length. */
  readonly middle: number;
  /** Where the bar ends, on the axis of values. */
  readonly end: number;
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
const PLOT_MARGINS: Readonly<Record<BarChartOrientation, ChartMargins>> = {
  vertical: { left: 44, right: 12, top: 18, bottom: 24 },
  horizontal: { left: 76, right: 36, top: 12, bottom: 24 },
};
const LEGEND_SWATCH = { width: 10, height: 8 } as const;
const Y_TICK_LABEL_WIDTH = 38;
const H_TICK_LABEL_WIDTH = 44;
const X_CAT_LABEL_WIDTH = 56;
const H_CAT_LABEL_WIDTH = 70;
const VALUE_LABEL_WIDTH = 42;
const VALUE_LABEL_HEIGHT = 12;
const VALUE_LABEL_GAP = 3;
const DIRECT_VALUE_CATEGORY_LIMIT = 10;
const MAX_CATEGORY_LABELS = 8;
const INACTIVE_BAR_FILL_OPACITY = 0.84;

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
    const count = slice.hasData ? slice.categoryCount : 0;
    const { activeCategoryIndex: active, defaultActiveCategoryIndex: initial } = options;
    return {
      ...slice,
      activeCategoryIndex: chartIndex(active ?? initial, count),
      initialActiveCategoryIndex: chartIndex(initial, count),
    };
  },
  sync: (options: BarChartOptions, current: BarChartStoreState): Partial<BarChartStoreState> => {
    const slice = buildBarChartSlice(options);
    const count = slice.hasData ? slice.categoryCount : 0;
    const {
      activeCategoryIndex: active = current.activeCategoryIndex,
      defaultActiveCategoryIndex: initial,
    } = options;
    return {
      ...slice,
      activeCategoryIndex: chartIndex(active, count),
      ...(initial === undefined ? {} : { initialActiveCategoryIndex: chartIndex(initial, count) }),
    };
  },
  api: (context): BarChartApi => {
    const datum = createChartDatum({
      read: () => {
        const s = context.store.get();
        return {
          active: s.activeCategoryIndex,
          initial: s.initialActiveCategoryIndex,
          count: s.hasData ? s.categoryCount : 0,
        };
      },
      isControlled: () => context.isControlled('activeCategoryIndex'),
      report: (index, details) => context.options().onActiveCategoryChange?.(index, details),
      keep: (index) => context.store.set({ activeCategoryIndex: index }),
    });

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
      setActiveCategoryIndex: datum.set,
      stepActiveCategory: datum.step,
      selectFirstCategory: datum.first,
      selectLastCategory: datum.last,
      clearActiveCategory: datum.clear,
      selectCategoryFromPointer: (localCoord, reason = 'pointer-move') => {
        if (reason === 'pointer-move' && context.options().inspectOnHover === false) return false;
        const s = context.store.get();
        if (!s.hasData || s.categoryCount <= 0 || !Number.isFinite(localCoord)) return false;
        const plotBox = chartPlotBox(s.width, s.height, PLOT_MARGINS[s.orientation]);
        const geom = computeBarChartGeometry(context.options().categories, [], plotBox, {
          mode: s.mode,
          orientation: s.orientation,
        });
        const anchors = geom.categoryAnchors.map((a) => ({ index: a.index, x: a.center }));
        const nearest = findNearestCategoryIndex(anchors, localCoord);
        if (nearest < 0) return false;
        return datum.point(nearest, reason);
      },
      reset: datum.reset,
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
        keyDown: (event, { state, api }) => {
          if (!state.hasData) return;
          handleChartDatumKey(
            event,
            state.activeCategoryIndex !== null,
            state.orientation === 'horizontal' ? ALL_ARROW_STEPS : SIDEWAYS_STEPS,
            {
              step: api.stepActiveCategory,
              first: api.selectFirstCategory,
              last: api.selectLastCategory,
              clear: api.clearActiveCategory,
            },
          );
        },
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

  const headerNode = renderChartHeader(options.id, options.title, options.subtitle, tokens);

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

  const plotBox = chartPlotBox(state.width, state.height, PLOT_MARGINS[state.orientation]);
  const geom = computeBarChartGeometry(options.categories, options.series, plotBox, {
    mode: state.mode,
    orientation: state.orientation,
    domainMax,
    markSubpixel,
    integer,
  });
  const seriesMeta = buildSeriesMeta(options.series);
  const activeIndex = state.activeCategoryIndex;
  const { formatValue: format = formatChartNumber } = options;

  const guideShapes = chartGuides({
    id: options.id,
    plotBox,
    ticks: geom.ticks.map(({ pos }) => pos),
    valueAxis: state.orientation === 'vertical' ? 'y' : 'x',
    readingId: 'highlight',
    readingAt: activeIndex === null ? undefined : geom.categoryAnchors[activeIndex]?.center,
    tokens,
  });
  const barShapes = buildBarShapes(options.id, seriesMeta, geom.bars, activeIndex, tokens);
  const labels: BarLabelOptions = {
    id: options.id,
    geom,
    plotBox,
    surfaceWidth: state.width,
    mode: state.mode,
    orientation: state.orientation,
    activeCategoryIndex: activeIndex,
    format,
    tokens,
  };
  const showValues = state.showValues && options.categories.length <= DIRECT_VALUE_CATEGORY_LIMIT;

  const surfaceId = `${options.id}-surface`;
  const surfaceNode = renderVectorSurface({
    id: surfaceId,
    width: state.width,
    height: state.height,
    shapes: [...guideShapes, ...barShapes],
    overlayNodes: [...renderAxisLabels(labels), ...(showValues ? renderValueLabels(labels) : [])],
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
    ? renderSeriesLegend({
        ...shared,
        id: options.id,
        series: seriesMeta,
        swatch: LEGEND_SWATCH,
        tokens,
      })
    : null;

  const tooltipSubtitle =
    state.mode === 'stacked' && activeIndex !== null
      ? buildStackedTooltipSubtitle(options.series, activeIndex, options.unit, format)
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
              rows: buildSeriesRows(
                seriesMeta,
                (index) => options.series[index]?.values[activeIndex],
                options.unit,
                format,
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
  const width = chartDimension(options.width, DEFAULT_CHART_WIDTH, MIN_CHART_WIDTH);
  const height = chartDimension(options.height, DEFAULT_CHART_HEIGHT, MIN_CHART_HEIGHT);
  const mode: BarChartMode = options.mode === 'stacked' ? 'stacked' : 'grouped';
  const orientation: BarChartOrientation =
    options.orientation === 'horizontal' ? 'horizontal' : 'vertical';
  const hasData = hasCartesianData(options.categories, options.series);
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

function buildPlotFrameAriaLabel(
  title: string,
  mode: BarChartMode,
  orientation: BarChartOrientation,
  seriesCount: number,
  categories: readonly string[],
  activeCategoryIndex: number | null,
): string {
  const active = activeCategoryIndex === null ? undefined : categories[activeCategoryIndex];
  return describeChart(
    `${title || 'Bar chart'}, ${mode} ${orientation}`,
    seriesCount,
    ['series', 'series'],
    describeActiveDatum('category', active),
  );
}

function buildSeriesMeta(series: readonly CartesianSeriesInput[]): readonly ChartSeriesIdentity[] {
  return series.map((item, seriesIndex) => ({
    id: item.id,
    label: item.label,
    seriesIndex,
    colorKey: resolveSeriesColorKey(seriesIndex),
    marker: resolveSeriesMarker(seriesIndex),
  }));
}

/** Makes one path of each series, and one over them for its bar in the active category. */
function buildBarShapes(
  id: string,
  series: readonly ChartSeriesIdentity[],
  bars: readonly BarRectGeometry[],
  activeCategoryIndex: number | null,
  tokens: KitTokens,
): VectorShapeSpec[] {
  const drawn = bars.filter(hasBody);
  return [false, true].flatMap((active) =>
    series.flatMap((item): VectorShapeSpec[] => {
      const [points, ...moreLines] = drawn
        .filter(
          (bar) =>
            bar.seriesId === item.id && (bar.categoryIndex === activeCategoryIndex) === active,
        )
        .map(outlineOfBar);
      if (points === undefined) return [];
      return [
        {
          id: `${id}-bars-${active ? 'active-' : ''}${item.id}`,
          points,
          moreLines,
          closed: true,
          fill: tokens.colors[item.colorKey],
          fillOpacity: active ? tokens.opacity.full : INACTIVE_BAR_FILL_OPACITY,
          strokeColor: active ? tokens.colors.foreground : tokens.colors.rule,
          strokeWidth: tokens.stroke.hairline,
        },
      ];
    }),
  );
}

function outlineOfBar(bar: BarRectGeometry): ReadonlyArray<readonly [number, number]> {
  const right = bar.x + bar.width;
  const bottom = bar.y + bar.height;
  if (bar.diamond) {
    const x = bar.x + bar.width / 2;
    const y = bar.y + bar.height / 2;
    const r = Math.min(2, bar.width / 2);
    return [
      [x, bar.y],
      [x + r, y],
      [x, bottom],
      [x - r, y],
    ];
  }
  return [
    [bar.x, bar.y],
    [right, bar.y],
    [right, bottom],
    [bar.x, bottom],
  ];
}

/** Writes the ticks beside or below the plot, and the categories on the other side. */
function renderAxisLabels(options: BarLabelOptions): NativeElement[] {
  const { id, geom, plotBox, surfaceWidth, activeCategoryIndex, format, tokens } = options;
  const ticks = geom.ticks.map(({ value, pos }, index) => ({
    id: `${id}-tick-${index}`,
    text: format(value),
    at: pos,
  }));
  const vertical = options.orientation === 'vertical';
  const capacity = vertical
    ? Math.floor((surfaceWidth - plotBox.x) / X_CAT_LABEL_WIDTH)
    : MAX_CATEGORY_LABELS;
  const categories = pickSpread(geom.categoryAnchors, Math.min(MAX_CATEGORY_LABELS, capacity)).map(
    ({ index, label, center }) => ({
      id: `${id}-catlabel-${index}`,
      text: label,
      at: center,
      color: index === activeCategoryIndex ? tokens.colors.accent : undefined,
    }),
  );
  const below = { plotBox, surfaceWidth, tokens };
  return vertical
    ? [
        ...renderSideLabels(ticks, Y_TICK_LABEL_WIDTH, tokens),
        ...renderLabelsBelow(categories, { ...below, width: X_CAT_LABEL_WIDTH, ends: 'plot' }),
      ]
    : [
        ...renderLabelsBelow(ticks, { ...below, width: H_TICK_LABEL_WIDTH, ends: 'place' }),
        ...renderSideLabels(categories, H_CAT_LABEL_WIDTH, tokens),
      ];
}

/** Writes each value at the end of its bar, or the total at the end of a stack. */
function renderValueLabels(options: BarLabelOptions): NativeElement[] {
  const { id, orientation, surfaceWidth, activeCategoryIndex, format, tokens } = options;
  const vertical = orientation === 'vertical';
  const maxLeft = Math.max(tokens.space.s0, surfaceWidth - VALUE_LABEL_WIDTH);
  return valuesAtBars(options).map(({ id: valueId, value, categoryIndex, middle, end }) => {
    const left = vertical ? middle - VALUE_LABEL_WIDTH / 2 : end + VALUE_LABEL_GAP;
    const top = vertical
      ? end - VALUE_LABEL_HEIGHT - VALUE_LABEL_GAP
      : middle - VALUE_LABEL_HEIGHT / 2;
    const label = h_flex()
      .id(`${id}-val-${valueId}`)
      .absolute()
      .left(Math.max(tokens.space.s0, Math.min(maxLeft, Math.round(left))))
      .top(Math.max(tokens.space.s0, Math.round(top)))
      .w(VALUE_LABEL_WIDTH)
      .h(VALUE_LABEL_HEIGHT)
      .items_center()
      .font_family(READOUT_FONT)
      .text_size(tokens.fontSize.nano)
      .line_height(`${tokens.lineHeight.tight}px`)
      .text_color(
        categoryIndex === activeCategoryIndex ? tokens.colors.foreground : tokens.colors.soft,
      );
    if (vertical) label.justify_center();
    else label.justify_start();
    return label.child(format(value));
  });
}

function valuesAtBars({ geom, mode, orientation }: BarLabelOptions): BarValue[] {
  const vertical = orientation === 'vertical';
  const valueAt = (bar: BarRectGeometry): BarValue => ({
    id: `${bar.seriesId}-${bar.categoryIndex}`,
    value: bar.value,
    categoryIndex: bar.categoryIndex,
    middle: vertical ? bar.x + bar.width / 2 : bar.y + bar.height / 2,
    end: vertical ? bar.y : bar.x + bar.width,
  });
  if (mode === 'grouped') return geom.bars.filter(hasBody).map(valueAt);
  return geom.categoryAnchors.flatMap(({ index, center }) => {
    const stack = geom.bars.filter((bar) => bar.categoryIndex === index).map(valueAt);
    if (stack.length === 0) return [];
    const ends = stack.map(({ end }) => end);
    return [
      {
        id: `total-${index}`,
        value: stack.reduce((total, { value }) => total + value, 0),
        categoryIndex: index,
        middle: center,
        end: vertical ? Math.min(...ends) : Math.max(...ends),
      },
    ];
  });
}

/** A bar of zero has no body: there is nothing to draw and no place for its value. */
function hasBody({ width, height }: BarRectGeometry): boolean {
  return width > 0 && height > 0;
}

function buildStackedTooltipSubtitle(
  rawSeries: readonly CartesianSeriesInput[],
  activeIndex: number,
  unit: string | undefined,
  format: ChartNumberFormat,
): string {
  const total = format(computeCategoryTotal(rawSeries, activeIndex));
  return unit ? `Total ${total} ${unit}` : `Total ${total}`;
}
