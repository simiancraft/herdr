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

import { div, type NativeElement } from 'gpui-kit';
import {
  type KitRenderContext,
  mountPrimitive,
  renderPart,
  resolveRenderEnvironment,
} from '../../adapter/render-part.ts';
import { renderVectorSurface, type VectorShapeSpec } from '../../adapter/vector-canvas.ts';
import {
  type CartesianSeriesInput,
  type ChartPlotBox,
  computeCartesianLineGeometry,
  findNearestCategoryIndex,
  hasCartesianData,
} from '../../behaviors/chart-geometry.ts';
import {
  type BaseSlotProps,
  definePrimitive,
  type PrimitiveBaseOptions,
} from '../../define-primitive.ts';
import type { KitDensity } from '../../skins/contract.ts';
import type { KitTokens } from '../../skins/tokens.ts';
import {
  type ChangeDetails,
  type ChangeDispatchOptions,
  type ControllerHandle,
  createController,
} from '../../store.ts';
import {
  buildSeriesRows,
  CHART_READING_KEYS,
  type ChartDatumReason,
  chartDimension,
  chartIndex,
  createChartDatum,
  describeActiveDatum,
  describeChart,
  formatChartNumber,
  handleChartDatumKey,
  renderChartHeader,
  renderSeriesLegend,
  SIDEWAYS_STEPS,
} from '../chart-parts.ts';
import { renderChartTooltip } from '../chart-tooltip/chart-tooltip.ts';
import {
  pointChartGuides,
  pointChartPlotBox,
  renderPointChartOverlay,
} from '../point-chart-parts.ts';

export type LineChartChangeReason = ChartDatumReason;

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
const LEGEND_SWATCH = { width: 12, height: 4 } as const;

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
    const count = slice.hasData ? slice.categoryCount : 0;
    const { activeCategoryIndex: active, defaultActiveCategoryIndex: initial } = options;
    return {
      ...slice,
      activeCategoryIndex: chartIndex(active ?? initial, count),
      initialActiveCategoryIndex: chartIndex(initial, count),
    };
  },
  sync: (options: LineChartOptions, current: LineChartStoreState): Partial<LineChartStoreState> => {
    const slice = buildLineChartSlice(options);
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
  api: (context): LineChartApi => {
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
      getPlotAriaLabel: () => {
        const s = context.store.get();
        return buildPlotFrameAriaLabel(
          s.title,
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
      selectCategoryFromPointer: (localX, reason = 'pointer-move') => {
        const s = context.store.get();
        if (!s.hasData || s.categoryCount <= 0 || !Number.isFinite(localX)) return false;
        const plotBox = pointChartPlotBox(s.width, s.height);
        const geom = computeCartesianLineGeometry(context.options().categories, [], plotBox);
        const nearest = findNearestCategoryIndex(geom.xAnchors, localX);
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
        ...(s.hasData ? {} : { 'data-empty': 'true' }),
      }),
    }),
    plotFrame: slot<BaseSlotProps, { readonly active: boolean }>({
      role: 'region',
      focus: 'tab-stop',
      keys: CHART_READING_KEYS,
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
        keyDown: (event, { state, api }) => {
          if (!state.hasData) return;
          handleChartDatumKey(event, state.activeCategoryIndex !== null, SIDEWAYS_STEPS, {
            step: api.stepActiveCategory,
            first: api.selectFirstCategory,
            last: api.selectLastCategory,
            clear: api.clearActiveCategory,
          });
        },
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

  const plotBox = pointChartPlotBox(state.width, state.height);
  const geom = computeCartesianLineGeometry(options.categories, options.series, plotBox, {
    includeZero: options.includeZero ?? true,
  });

  const activeIndex = state.activeCategoryIndex;
  const { formatValue: format = formatChartNumber } = options;
  const shapes = buildChartVectorShapes(options.id, geom, plotBox, activeIndex, tokens);
  const overlayNodes = renderPointChartOverlay({
    id: options.id,
    geometry: geom,
    plotBox,
    surfaceWidth: state.width,
    activeCategoryIndex: activeIndex,
    showMarkers: options.showMarkers !== false,
    format,
    tokens,
  });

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
    ? renderSeriesLegend({
        ...shared,
        id: options.id,
        series: geom.series,
        swatch: LEGEND_SWATCH,
        tokens,
      })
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
              rows: buildSeriesRows(
                geom.series,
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

function buildLineChartSlice(options: LineChartOptions) {
  const width = chartDimension(options.width, DEFAULT_CHART_WIDTH, MIN_CHART_WIDTH);
  const height = chartDimension(options.height, DEFAULT_CHART_HEIGHT, MIN_CHART_HEIGHT);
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

function buildPlotFrameAriaLabel(
  title: string,
  seriesCount: number,
  categories: readonly string[],
  activeCategoryIndex: number | null,
): string {
  const name = title || 'Line chart';
  const active = activeCategoryIndex === null ? undefined : categories[activeCategoryIndex];
  return describeChart(
    name,
    seriesCount,
    ['series', 'series'],
    describeActiveDatum('category', active),
  );
}

function buildChartVectorShapes(
  id: string,
  geom: ReturnType<typeof computeCartesianLineGeometry>,
  plotBox: ChartPlotBox,
  activeCategoryIndex: number | null,
  tokens: KitTokens,
): VectorShapeSpec[] {
  const shapes = pointChartGuides(id, geom, plotBox, activeCategoryIndex, tokens);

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
