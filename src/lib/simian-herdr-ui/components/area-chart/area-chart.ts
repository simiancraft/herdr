/**
 * Headless `area-chart` stacked and layered cartesian primitive and GPUI adapter renderer.
 *
 * Plots one or more numeric series as translucent closed area polygons with crisp
 * top stroke polylines inside a single GPUI vector surface (`renderVectorSurface`),
 * preserving non-color cues via series dash patterns and vertex marker glyphs, and
 * composing the shared `chart-tooltip` (including a stacked total subtitle in
 * `stacked` mode) for keyboard (ArrowRight, ArrowLeft, Home, and End, plus Escape)
 * and pointer datum inspection.
 */

import { h_flex } from 'gpui-base';
import { div, type NativeElement } from 'gpui-kit';
import {
  type KitRenderContext,
  mountPrimitive,
  renderPart,
  resolveRenderEnvironment,
} from '../../adapter/render-part.ts';
import { renderVectorSurface, type VectorShapeSpec } from '../../adapter/vector-canvas.ts';
import {
  type CartesianAreaSeriesGeometry,
  type CartesianSeriesInput,
  type ChartPlotBox,
  computeCartesianAreaGeometry,
  computeCategoryTotal,
  findNearestCategoryIndex,
  hasCartesianData,
  resolveSeriesDashPattern,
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
  createChangeDetails,
  createController,
} from '../../store.ts';
import {
  buildSeriesRows,
  CHART_READING_KEYS,
  type ChartNumberFormat,
  chartDimension,
  chartIndex,
  describeActiveDatum,
  describeChart,
  formatChartNumber,
  handleChartDatumKey,
  renderChartHeader,
  renderChartLegend,
  renderLegendKey,
  SIDEWAYS_STEPS,
} from '../chart-parts.ts';
import { renderChartTooltip } from '../chart-tooltip/chart-tooltip.ts';
import {
  pointChartGuides,
  pointChartPlotBox,
  renderPointChartOverlay,
} from '../point-chart-parts.ts';

export type AreaChartMode = 'layered' | 'stacked';

export type AreaChartChangeReason =
  | 'arrow-key'
  | 'home-key'
  | 'end-key'
  | 'escape-key'
  | 'pointer-move'
  | 'pointer-press'
  | 'reset'
  | 'imperative';

export interface AreaChartApi {
  readonly getActiveCategoryIndex: () => number | null;
  readonly getCategoryCount: () => number;
  readonly getMode: () => AreaChartMode;
  readonly getPlotAriaLabel: () => string;
  readonly setActiveCategoryIndex: (
    next: number | null,
    details?: ChangeDispatchOptions<AreaChartChangeReason>,
  ) => boolean;
  readonly stepActiveCategory: (
    delta: number,
    details?: ChangeDispatchOptions<AreaChartChangeReason>,
  ) => boolean;
  readonly selectFirstCategory: (details?: ChangeDispatchOptions<AreaChartChangeReason>) => boolean;
  readonly selectLastCategory: (details?: ChangeDispatchOptions<AreaChartChangeReason>) => boolean;
  readonly clearActiveCategory: (details?: ChangeDispatchOptions<AreaChartChangeReason>) => boolean;
  readonly selectCategoryFromPointer: (
    localX: number,
    reason?: 'pointer-move' | 'pointer-press',
  ) => boolean;
  readonly reset: () => boolean;
}

export type AreaChartController = ControllerHandle<AreaChartApi>;

export interface AreaChartOptions extends PrimitiveBaseOptions {
  readonly categories: readonly string[];
  readonly series: readonly CartesianSeriesInput[];
  readonly mode?: AreaChartMode | undefined;
  readonly title?: string | undefined;
  readonly subtitle?: string | undefined;
  readonly unit?: string | undefined;
  readonly width?: number | undefined;
  readonly height?: number | undefined;
  readonly showMarkers?: boolean | undefined;
  readonly showLegend?: boolean | undefined;
  readonly showTooltip?: boolean | undefined;
  readonly activeCategoryIndex?: number | null | undefined;
  readonly defaultActiveCategoryIndex?: number | null | undefined;
  readonly emptyLabel?: string | undefined;
  readonly formatValue?: ((value: number) => string) | undefined;
  readonly onActiveCategoryChange?:
    | ((index: number | null, details: ChangeDetails<AreaChartChangeReason>) => void)
    | undefined;
  readonly controller?: AreaChartController | undefined;
}

export interface AreaChartRenderOptions extends AreaChartOptions {
  readonly id: string;
  readonly density?: KitDensity | undefined;
  readonly focused?: boolean | undefined;
  readonly instance?: AreaChartPrimitiveInstance | undefined;
}

interface AreaChartStoreState {
  readonly activeCategoryIndex: number | null;
  readonly initialActiveCategoryIndex: number | null;
  readonly categoryCount: number;
  readonly seriesCount: number;
  readonly hasData: boolean;
  readonly mode: AreaChartMode;
  readonly showLegend: boolean;
  readonly showTooltip: boolean;
  readonly title: string;
  readonly width: number;
  readonly height: number;
  readonly emptyLabel: string;
}

const DEFAULT_CHART_WIDTH = 500;
const DEFAULT_CHART_HEIGHT = 220;
const MIN_CHART_WIDTH = 160;
const MIN_CHART_HEIGHT = 100;
const DEFAULT_EMPTY_LABEL = 'No series data';
const LEGEND_SWATCH = { width: 12, height: 6 } as const;
const STACKED_AREA_FILL_OPACITY = 0.28;
const LAYERED_AREA_FILL_OPACITY = 0.18;

export const areaChartPrimitive = definePrimitive({
  name: 'area-chart',
  controlled: ['activeCategoryIndex'],
  options: {
    categories: 'list',
    series: 'list',
    mode: 'string',
    title: 'string',
    subtitle: 'string',
    unit: 'string',
    width: 'number',
    height: 'number',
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
  state: (options: AreaChartOptions): AreaChartStoreState => {
    const slice = buildAreaChartSlice(options);
    const initialActive = slice.hasData
      ? chartIndex(
          options.activeCategoryIndex ?? options.defaultActiveCategoryIndex ?? null,
          slice.categoryCount,
        )
      : null;
    const resetTarget = slice.hasData
      ? chartIndex(options.defaultActiveCategoryIndex ?? null, slice.categoryCount)
      : null;
    return {
      ...slice,
      activeCategoryIndex: initialActive,
      initialActiveCategoryIndex: resetTarget,
    };
  },
  sync: (options: AreaChartOptions, current: AreaChartStoreState): Partial<AreaChartStoreState> => {
    const slice = buildAreaChartSlice(options);
    const rawActive =
      options.activeCategoryIndex !== undefined
        ? options.activeCategoryIndex
        : current.activeCategoryIndex;
    const nextActive = slice.hasData ? chartIndex(rawActive, slice.categoryCount) : null;
    return {
      ...slice,
      activeCategoryIndex: nextActive,
      ...(options.defaultActiveCategoryIndex !== undefined
        ? {
            initialActiveCategoryIndex: slice.hasData
              ? chartIndex(options.defaultActiveCategoryIndex, slice.categoryCount)
              : null,
          }
        : {}),
    };
  },
  api: (context): AreaChartApi => {
    const commitActiveIndex = (
      rawNext: number | null,
      dispatchOpts?: ChangeDispatchOptions<AreaChartChangeReason>,
      fallbackReason: AreaChartChangeReason = 'imperative',
    ): boolean => {
      const s = context.store.get();
      const clamped = s.hasData ? chartIndex(rawNext, s.categoryCount) : null;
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
      getPlotAriaLabel: () => {
        const s = context.store.get();
        return buildPlotFrameAriaLabel(
          s.title,
          s.mode,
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
        const plotBox = pointChartPlotBox(s.width, s.height);
        const geom = computeCartesianAreaGeometry(context.options().categories, [], plotBox, {
          stacked: s.mode !== 'layered',
        });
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
        'data-mode': s.mode,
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
        'data-mode': s.mode,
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

export type AreaChartPrimitiveInstance = ReturnType<typeof areaChartPrimitive.create>;

/** Creates an external imperative controller handle for `area-chart`. */
export function createAreaChartController(): AreaChartController {
  return createController<AreaChartApi>();
}

/** Renders a stacked or layered cartesian `area-chart` with vector bands and shared tooltip inspection. */
export function renderAreaChart(
  context: KitRenderContext | undefined,
  options: AreaChartRenderOptions,
): NativeElement {
  const env = resolveRenderEnvironment(context);
  const { density, focused, instance: explicitInstance, ...primOpts } = options;
  const instance = mountPrimitive(areaChartPrimitive, primOpts, env, explicitInstance);
  const state = instance.getState();
  const tokens = env.tokens;
  const effectiveDensity = density ?? env.density;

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
  const geom = computeCartesianAreaGeometry(options.categories, options.series, plotBox, {
    stacked: state.mode !== 'layered',
  });

  const activeIndex = state.activeCategoryIndex;
  const { formatValue: format = formatChartNumber } = options;
  const shapes = buildChartVectorShapes(options.id, geom, plotBox, state.mode, activeIndex, tokens);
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
    ? buildLegendNode(options.id, geom.series, instance, context, effectiveDensity, tokens)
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
              subtitle:
                state.mode === 'stacked'
                  ? buildStackedTotalSubtitle(options.series, activeIndex, options.unit, format)
                  : undefined,
              rows: buildSeriesRows(
                geom.series,
                (index) => options.series[index]?.values[activeIndex],
                options.unit,
                (value) => format(Math.max(0, value)),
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

function buildAreaChartSlice(options: AreaChartOptions) {
  const width = chartDimension(options.width, DEFAULT_CHART_WIDTH, MIN_CHART_WIDTH);
  const height = chartDimension(options.height, DEFAULT_CHART_HEIGHT, MIN_CHART_HEIGHT);
  const hasData = hasCartesianData(options.categories, options.series);
  const mode: AreaChartMode = options.mode === 'layered' ? 'layered' : 'stacked';
  return {
    categoryCount: options.categories.length,
    seriesCount: options.series.length,
    hasData,
    mode,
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
  mode: AreaChartMode,
  seriesCount: number,
  categories: readonly string[],
  activeCategoryIndex: number | null,
): string {
  const name = title || 'Area chart';
  const active = activeCategoryIndex === null ? undefined : categories[activeCategoryIndex];
  return describeChart(
    `${name}, ${mode}`,
    seriesCount,
    ['series', 'series'],
    describeActiveDatum('category', active),
  );
}

function buildChartVectorShapes(
  id: string,
  geom: ReturnType<typeof computeCartesianAreaGeometry>,
  plotBox: ChartPlotBox,
  mode: AreaChartMode,
  activeCategoryIndex: number | null,
  tokens: KitTokens,
): VectorShapeSpec[] {
  const shapes = pointChartGuides(id, geom, plotBox, activeCategoryIndex, tokens);

  const fillOpacity = mode === 'stacked' ? STACKED_AREA_FILL_OPACITY : LAYERED_AREA_FILL_OPACITY;

  for (const series of geom.series) {
    if (series.polygon.length < 3) continue;
    shapes.push({
      id: `${id}-area-${series.id}`,
      points: series.polygon,
      closed: true,
      fill: tokens.colors[series.colorKey],
      fillOpacity,
    });
  }

  for (const series of geom.series) {
    if (series.strokePoints.length < 2) continue;
    shapes.push({
      id: `${id}-stroke-${series.id}`,
      points: series.strokePoints,
      closed: false,
      strokeColor: tokens.colors[series.colorKey],
      strokeWidth: tokens.stroke.strong,
      dashArray: resolveSeriesDashPattern(series.seriesIndex),
    });
  }

  return shapes;
}

function buildLegendNode(
  id: string,
  seriesList: readonly CartesianAreaSeriesGeometry[],
  instance: AreaChartPrimitiveInstance,
  context: KitRenderContext | undefined,
  density: KitDensity | undefined,
  tokens: KitTokens,
): NativeElement | null {
  const labelHeight: `${number}px` = `${tokens.lineHeight.sm}px`;
  const itemGap = density === 'compact' ? tokens.space.s3 : tokens.space.s4;
  const items = seriesList.map((series) => {
    return h_flex()
      .id(`${id}-legend-item-${series.id}`)
      .role('list_item')
      .gap(itemGap)
      .items_center()
      .text_color(tokens.colors.soft)
      .text_size(tokens.fontSize.xs)
      .line_height(labelHeight)
      .children([...renderLegendKey(id, series, LEGEND_SWATCH, tokens), series.label]);
  });

  return renderChartLegend({
    instance,
    context,
    density,
    part: instance.part('legend'),
    children: items,
  });
}

function buildStackedTotalSubtitle(
  rawSeries: readonly CartesianSeriesInput[],
  activeIndex: number,
  unit: string | undefined,
  format: ChartNumberFormat,
): string {
  const total = format(computeCategoryTotal(rawSeries, activeIndex));
  return unit ? `Total: ${total} ${unit}` : `Total: ${total}`;
}
