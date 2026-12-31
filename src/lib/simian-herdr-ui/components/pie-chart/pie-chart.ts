/**
 * Headless `pie-chart` part-to-whole pie and donut primitive and GPUI adapter renderer.
 *
 * Paints all non-zero slice sector polygons in a single GPUI vector surface
 * (`renderVectorSurface`), overlays a centered monospace summary in donut mode
 * and grayscale-distinct marker glyphs on slices of at least 8%, pairs direct
 * clickable percentage legend rows, and composes the shared `chart-tooltip` for
 * keyboard (ArrowRight, ArrowDown, ArrowLeft, ArrowUp, Home, End, and Escape)
 * and polar-angle pointer inspection.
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
  computePieChartGeometry,
  type PieChartGeometry,
  type PieDatumInput,
  type PieSliceGeometry,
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

export type PieChartVariant = 'donut' | 'pie';

export type PieChartChangeReason =
  | 'arrow-key'
  | 'home-key'
  | 'end-key'
  | 'escape-key'
  | 'pointer-move'
  | 'pointer-press'
  | 'legend-press'
  | 'reset'
  | 'imperative';

export interface PieChartApi {
  readonly getActiveSliceIndex: () => number | null;
  readonly getSliceCount: () => number;
  readonly getTotal: () => number;
  readonly getPlotAriaLabel: () => string;
  readonly setActiveSliceIndex: (
    next: number | null,
    details?: ChangeDispatchOptions<PieChartChangeReason>,
  ) => boolean;
  readonly stepActiveSlice: (
    delta: number,
    details?: ChangeDispatchOptions<PieChartChangeReason>,
  ) => boolean;
  readonly selectFirstSlice: (details?: ChangeDispatchOptions<PieChartChangeReason>) => boolean;
  readonly selectLastSlice: (details?: ChangeDispatchOptions<PieChartChangeReason>) => boolean;
  readonly clearActiveSlice: (details?: ChangeDispatchOptions<PieChartChangeReason>) => boolean;
  readonly selectSliceFromPointer: (
    localX: number,
    localY: number,
    reason?: 'pointer-move' | 'pointer-press',
  ) => boolean;
  readonly reset: () => boolean;
}

export type PieChartController = ControllerHandle<PieChartApi>;

export interface PieChartOptions extends PrimitiveBaseOptions {
  readonly slices: readonly PieDatumInput[];
  readonly variant?: PieChartVariant | undefined;
  readonly title?: string | undefined;
  readonly subtitle?: string | undefined;
  readonly centerLabel?: string | undefined;
  readonly unit?: string | undefined;
  readonly size?: number | undefined;
  readonly showLegend?: boolean | undefined;
  readonly showTooltip?: boolean | undefined;
  readonly activeSliceIndex?: number | null | undefined;
  readonly defaultActiveSliceIndex?: number | null | undefined;
  readonly emptyLabel?: string | undefined;
  readonly formatValue?: ((value: number) => string) | undefined;
  readonly onActiveSliceChange?:
    | ((index: number | null, details: ChangeDetails<PieChartChangeReason>) => void)
    | undefined;
  readonly controller?: PieChartController | undefined;
}

export interface PieChartRenderOptions extends PieChartOptions {
  readonly id: string;
  readonly density?: KitDensity | undefined;
  readonly focused?: boolean | undefined;
  readonly instance?: PieChartPrimitiveInstance | undefined;
}

interface PieChartStoreState {
  readonly activeSliceIndex: number | null;
  readonly initialActiveSliceIndex: number | null;
  readonly sliceCount: number;
  readonly total: number;
  readonly hasData: boolean;
  readonly variant: PieChartVariant;
  readonly showLegend: boolean;
  readonly showTooltip: boolean;
  readonly title: string;
  readonly size: number;
  readonly emptyLabel: string;
}

type LegendItemSlotProps = BaseSlotProps & {
  readonly id: string;
  readonly sliceIndex: number;
  readonly colorKey?: string | undefined;
};

const DEFAULT_CHART_SIZE = 184;
const MIN_CHART_SIZE = 112;
const PLOT_OUTER_PADDING = 8;
const MIN_OUTER_RADIUS = 16;
const DONUT_INNER_RADIUS_RATIO = 0.58;
const CENTER_BOX_INNER_RATIO = 1.65;
const MIN_CENTER_BOX_SIZE = 44;
const DEFAULT_CENTER_LABEL = 'Total';
const DEFAULT_EMPTY_LABEL = 'No slice data';
const SLICE_ACTIVE_FILL_OPACITY = 0.92;
const SLICE_DIMMED_FILL_OPACITY = 0.45;
const SLICE_MARKER_MIN_PERCENT = 8;
const SLICE_MARKER_BOX_SIZE = 14;
const SLICE_MARKER_HALF_SIZE = 7;
const LEGEND_SWATCH_SIZE = 10;
const LEGEND_PERCENT_MIN_WIDTH = 40;
const PIE_CENTER_HIT_EPSILON = 0.5;
const FULL_TURN_RAD = Math.PI * 2;
const TOP_START_ANGLE_RAD = -Math.PI / 2;

export const pieChartPrimitive = definePrimitive({
  name: 'pie-chart',
  controlled: ['activeSliceIndex'],
  options: {
    slices: 'list',
    variant: 'string',
    title: 'string',
    subtitle: 'string',
    centerLabel: 'string',
    unit: 'string',
    size: 'number',
    showLegend: 'boolean',
    showTooltip: 'boolean',
    activeSliceIndex: 'value',
    defaultActiveSliceIndex: 'value',
    emptyLabel: 'string',
    formatValue: 'callback',
    onActiveSliceChange: 'callback',
    controller: 'value',
  },
  state: (options: PieChartOptions): PieChartStoreState => {
    const slice = buildPieChartSlice(options);
    const initialActive = slice.hasData
      ? normalizeSliceIndex(
          options.activeSliceIndex ?? options.defaultActiveSliceIndex ?? null,
          slice.sliceCount,
        )
      : null;
    const resetTarget = slice.hasData
      ? normalizeSliceIndex(options.defaultActiveSliceIndex ?? null, slice.sliceCount)
      : null;
    return {
      ...slice,
      activeSliceIndex: initialActive,
      initialActiveSliceIndex: resetTarget,
    };
  },
  sync: (options: PieChartOptions, current: PieChartStoreState): Partial<PieChartStoreState> => {
    const slice = buildPieChartSlice(options);
    const rawActive =
      options.activeSliceIndex !== undefined ? options.activeSliceIndex : current.activeSliceIndex;
    const nextActive = slice.hasData ? normalizeSliceIndex(rawActive, slice.sliceCount) : null;
    return {
      ...slice,
      activeSliceIndex: nextActive,
      ...(options.defaultActiveSliceIndex !== undefined
        ? {
            initialActiveSliceIndex: slice.hasData
              ? normalizeSliceIndex(options.defaultActiveSliceIndex, slice.sliceCount)
              : null,
          }
        : {}),
    };
  },
  api: (context): PieChartApi => {
    const commitActiveIndex = (
      rawNext: number | null,
      dispatchOpts?: ChangeDispatchOptions<PieChartChangeReason>,
      fallbackReason: PieChartChangeReason = 'imperative',
    ): boolean => {
      const s = context.store.get();
      const clamped = s.hasData ? normalizeSliceIndex(rawNext, s.sliceCount) : null;
      if (clamped === s.activeSliceIndex) {
        return false;
      }
      const reason = dispatchOpts?.reason ?? fallbackReason;
      const details = createChangeDetails(reason, dispatchOpts?.source);
      context.options().onActiveSliceChange?.(clamped, details);
      if (details.canceled) {
        return false;
      }
      if (!context.isControlled('activeSliceIndex')) {
        context.store.set({ activeSliceIndex: clamped });
      }
      return true;
    };

    return {
      getActiveSliceIndex: () => context.store.get().activeSliceIndex,
      getSliceCount: () => context.store.get().sliceCount,
      getTotal: () => context.store.get().total,
      getPlotAriaLabel: () => {
        const s = context.store.get();
        return buildPlotFrameAriaLabel(
          s.title,
          s.variant,
          context.options().slices,
          s.activeSliceIndex,
        );
      },
      setActiveSliceIndex: (next, details) => commitActiveIndex(next, details, 'imperative'),
      stepActiveSlice: (delta, details) => {
        const s = context.store.get();
        if (!s.hasData || s.sliceCount <= 0) return false;
        const step = Math.trunc(delta);
        if (step === 0) return false;
        let next: number;
        if (s.activeSliceIndex === null) {
          next = step > 0 ? 0 : s.sliceCount - 1;
        } else {
          next = Math.min(s.sliceCount - 1, Math.max(0, s.activeSliceIndex + step));
        }
        return commitActiveIndex(next, details, 'arrow-key');
      },
      selectFirstSlice: (details) => {
        const s = context.store.get();
        if (!s.hasData || s.sliceCount <= 0) return false;
        return commitActiveIndex(0, details, 'home-key');
      },
      selectLastSlice: (details) => {
        const s = context.store.get();
        if (!s.hasData || s.sliceCount <= 0) return false;
        return commitActiveIndex(s.sliceCount - 1, details, 'end-key');
      },
      clearActiveSlice: (details) => commitActiveIndex(null, details, 'escape-key'),
      selectSliceFromPointer: (localX, localY, reason = 'pointer-move') => {
        const s = context.store.get();
        if (
          !s.hasData ||
          s.sliceCount <= 0 ||
          !Number.isFinite(localX) ||
          !Number.isFinite(localY)
        ) {
          return false;
        }
        const { cx, cy, outerRadius, innerRadius } = computePieRadii(s.size, s.variant);
        const geom = computePieChartGeometry(context.options().slices, {
          cx,
          cy,
          outerRadius,
          innerRadius,
        });
        const hitIndex = hitTestPieSlice(
          geom.slices,
          localX,
          localY,
          cx,
          cy,
          innerRadius,
          outerRadius,
        );
        if (hitIndex < 0) return false;
        return commitActiveIndex(hitIndex, { reason, source: 'pointer' }, reason);
      },
      reset: () => {
        if (context.isControlled('activeSliceIndex')) return false;
        const s = context.store.get();
        return commitActiveIndex(
          s.initialActiveSliceIndex,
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
        'data-variant': s.variant,
        'data-slice-count': String(s.sliceCount),
        ...(s.hasData ? {} : { 'data-empty': 'true' }),
      }),
    }),
    plotFrame: slot<BaseSlotProps, { readonly active: boolean }>({
      role: 'region',
      focus: 'tab-stop',
      keys: ['ArrowRight', 'ArrowDown', 'ArrowLeft', 'ArrowUp', 'Home', 'End', 'Escape'],
      present: (s) => s.hasData,
      state: (s) => ({ active: s.activeSliceIndex !== null }),
      attrs: (s, { api }) => ({
        'aria-label': api.getPlotAriaLabel(),
        'data-variant': s.variant,
        'data-slice-count': String(s.sliceCount),
        ...(s.activeSliceIndex !== null ? { 'data-active-slice': String(s.activeSliceIndex) } : {}),
      }),
      on: {
        keyDown: (event, { state, api }) => handlePieChartKeyDown(event, state, api),
        pointerMove: (event, { api }) => {
          if (event.localX !== undefined && event.localY !== undefined) {
            api.selectSliceFromPointer(event.localX, event.localY, 'pointer-move');
          }
        },
        pointerDown: (event, { api }) => {
          if (event.localX !== undefined && event.localY !== undefined) {
            event.stopPropagation();
            api.selectSliceFromPointer(event.localX, event.localY, 'pointer-press');
          }
        },
      },
    }),
    legend: slot<BaseSlotProps, Record<string, never>>({
      role: 'list',
      present: (s) => s.hasData && s.showLegend,
    }),
    legendItem: slot<LegendItemSlotProps, { readonly active: boolean }>({
      role: 'button',
      focus: 'tab-stop',
      props: {
        id: 'string',
        sliceIndex: 'number',
        colorKey: 'string',
      },
      state: (s, { props }) => ({ active: s.activeSliceIndex === props.sliceIndex }),
      attrs: (s, { props }) => ({
        'aria-pressed': s.activeSliceIndex === props.sliceIndex ? 'true' : 'false',
        ...(props.colorKey ? { 'data-series-color': props.colorKey } : {}),
        ...(s.activeSliceIndex === props.sliceIndex ? { 'data-active': 'true' } : {}),
      }),
      press: ({ props, api }, event) => {
        event?.stopPropagation?.();
        api.setActiveSliceIndex(props.sliceIndex, {
          reason: 'legend-press',
          source: event?.source ?? 'pointer',
        });
      },
    }),
    tooltipSlot: slot<BaseSlotProps, { readonly open: boolean }>({
      present: (s) => s.hasData && s.showTooltip && s.activeSliceIndex !== null,
      state: (s) => ({ open: s.activeSliceIndex !== null }),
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
      'setActiveSliceIndex',
      'stepActiveSlice',
      'selectFirstSlice',
      'selectLastSlice',
      'clearActiveSlice',
      'reset',
    ],
  },
});

export type PieChartPrimitiveInstance = ReturnType<typeof pieChartPrimitive.create>;

/** Creates an external imperative controller handle for `pie-chart`. */
export function createPieChartController(): PieChartController {
  return createController<PieChartApi>();
}

/** Renders a part-to-whole `pie-chart` (donut or solid pie) with vector polygons and shared tooltip inspection. */
export function renderPieChart(
  context: KitRenderContext | undefined,
  options: PieChartRenderOptions,
): NativeElement {
  const env = resolveRenderEnvironment(context);
  const { density, focused, instance: explicitInstance, ...primOpts } = options;
  const instance = mountPrimitive(pieChartPrimitive, primOpts, env, explicitInstance);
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

  const { cx, cy, outerRadius, innerRadius } = computePieRadii(state.size, state.variant);
  const activeIndex = state.activeSliceIndex;
  const { geom, shapes } = resolveCachedPieVectorData(
    instance,
    options.id,
    options.slices,
    state.size,
    state.variant,
    cx,
    cy,
    outerRadius,
    innerRadius,
    activeIndex,
    tokens,
  );
  const overlayNodes = buildPieOverlayNodes(
    options.id,
    geom,
    state.variant,
    cx,
    cy,
    innerRadius,
    options.centerLabel,
    options.unit,
    activeIndex,
    options.formatValue,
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
    ? buildLegendNode(
        options.id,
        geom.slices,
        activeIndex,
        options.unit,
        options.formatValue,
        instance,
        context,
        density,
        tokens,
      )
    : null;

  const bodyChildren: NativeElement[] = [];
  if (plotFrameNode !== null) bodyChildren.push(plotFrameNode);
  if (legendNode !== null) bodyChildren.push(legendNode);

  const bodyNode =
    legendNode !== null
      ? h_flex()
          .id(`${options.id}-body`)
          .gap(tokens.space.s12)
          .items_center()
          .flex_wrap()
          .children(bodyChildren)
      : plotFrameNode;

  const activeSlice = activeIndex !== null ? geom.slices[activeIndex] : undefined;
  const tooltipNode =
    state.showTooltip && activeSlice !== undefined
      ? renderPart({
          ...shared,
          part: instance.part('tooltipSlot'),
          container: 'column',
          children: [
            renderChartTooltip(context, {
              id: `${options.id}-tooltip`,
              density,
              title: activeSlice.label,
              subtitle: buildShareSubtitle(
                activeSlice.percent,
                geom.total,
                options.unit,
                options.formatValue,
              ),
              rows: [buildActiveSliceTooltipRow(activeSlice, options.unit, options.formatValue)],
            }),
          ],
        })
      : null;

  return (
    renderPart({
      ...shared,
      part: instance.part('root'),
      container: 'column',
      children: [headerNode, bodyNode, tooltipNode],
    }) ?? div().id(options.id)
  );
}

function buildPieChartSlice(options: PieChartOptions) {
  const size = normalizeSize(options.size);
  const variant = normalizeVariant(options.variant);
  const total = computePositiveTotal(options.slices);
  const hasData = options.slices.length > 0 && total > 0;
  return {
    sliceCount: options.slices.length,
    total,
    hasData,
    variant,
    showLegend: options.showLegend !== false,
    showTooltip: options.showTooltip !== false,
    title: options.title ?? '',
    size,
    emptyLabel:
      options.emptyLabel !== undefined && options.emptyLabel.length > 0
        ? options.emptyLabel
        : DEFAULT_EMPTY_LABEL,
  };
}

function computePositiveTotal(slices: readonly PieDatumInput[]): number {
  let sum = 0;
  for (const slice of slices) {
    if (Number.isFinite(slice.value) && slice.value > 0) {
      sum += slice.value;
    }
  }
  return sum;
}

function normalizeVariant(variant: PieChartVariant | undefined): PieChartVariant {
  return variant === 'pie' ? 'pie' : 'donut';
}

function normalizeSize(raw: number | undefined): number {
  if (raw === undefined || !Number.isFinite(raw)) return DEFAULT_CHART_SIZE;
  return Math.max(MIN_CHART_SIZE, Math.round(raw));
}

function normalizeSliceIndex(index: number | null | undefined, count: number): number | null {
  if (index === null || index === undefined || !Number.isFinite(index) || count <= 0) {
    return null;
  }
  const truncated = Math.trunc(index);
  return Math.min(count - 1, Math.max(0, truncated));
}

function computePieRadii(
  size: number,
  variant: PieChartVariant,
): {
  readonly cx: number;
  readonly cy: number;
  readonly outerRadius: number;
  readonly innerRadius: number;
} {
  const cx = size / 2;
  const cy = size / 2;
  const outerRadius = Math.max(MIN_OUTER_RADIUS, size / 2 - PLOT_OUTER_PADDING);
  const innerRadius = variant === 'donut' ? outerRadius * DONUT_INNER_RADIUS_RATIO : 0;
  return { cx, cy, outerRadius, innerRadius };
}

function hitTestPieSlice(
  slices: readonly PieSliceGeometry[],
  localX: number,
  localY: number,
  cx: number,
  cy: number,
  innerRadius: number,
  outerRadius: number,
): number {
  const dx = localX - cx;
  const dy = localY - cy;
  const dist = Math.hypot(dx, dy);
  const minHitRadius = innerRadius > 0 ? innerRadius : PIE_CENTER_HIT_EPSILON;
  if (dist < minHitRadius || dist > outerRadius) {
    return -1;
  }

  let angle = Math.atan2(dy, dx);
  if (angle < TOP_START_ANGLE_RAD) {
    angle += FULL_TURN_RAD;
  }

  for (const slice of slices) {
    if (slice.value <= 0 || slice.polygon.length < 3) continue;
    if (angle >= slice.startAngleRad && angle <= slice.endAngleRad) {
      return slice.seriesIndex;
    }
  }

  let bestIndex = -1;
  let bestDist = Number.POSITIVE_INFINITY;
  for (const slice of slices) {
    if (slice.value <= 0 || slice.polygon.length < 3) continue;
    const angularDist = circularIntervalDistance(angle, slice.startAngleRad, slice.endAngleRad);
    if (angularDist < bestDist) {
      bestDist = angularDist;
      bestIndex = slice.seriesIndex;
    }
  }
  return bestIndex;
}

function circularIntervalDistance(angle: number, start: number, end: number): number {
  const offsets = [0, -FULL_TURN_RAD, FULL_TURN_RAD];
  let best = Number.POSITIVE_INFINITY;
  for (const offset of offsets) {
    const candidate = angle + offset;
    if (candidate >= start && candidate <= end) return 0;
    const dist = Math.min(Math.abs(candidate - start), Math.abs(candidate - end));
    if (dist < best) best = dist;
  }
  return best;
}

function buildPlotFrameAriaLabel(
  title: string,
  variant: PieChartVariant,
  slices: readonly PieDatumInput[],
  activeSliceIndex: number | null,
): string {
  const fallbackName = variant === 'donut' ? 'Donut chart' : 'Pie chart';
  const chartName = title.length > 0 ? title : fallbackName;
  const sliceSummary = slices.length === 1 ? '1 slice' : `${slices.length} slices`;
  const activeSlice = activeSliceIndex !== null ? slices[activeSliceIndex] : undefined;
  if (activeSlice !== undefined && activeSlice.label.length > 0) {
    return `${chartName}, ${sliceSummary}, active slice ${activeSlice.label}`;
  }
  return `${chartName}, ${sliceSummary}`;
}

function handlePieChartKeyDown(
  event: { readonly key: string; readonly stopPropagation: () => void },
  state: PieChartStoreState,
  api: PieChartApi,
): void {
  if (!state.hasData) return;
  if (event.key === 'ArrowRight' || event.key === 'ArrowDown') {
    event.stopPropagation();
    api.stepActiveSlice(1, { reason: 'arrow-key', source: 'keyboard' });
  } else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') {
    event.stopPropagation();
    api.stepActiveSlice(-1, { reason: 'arrow-key', source: 'keyboard' });
  } else if (event.key === 'Home') {
    event.stopPropagation();
    api.selectFirstSlice({ reason: 'home-key', source: 'keyboard' });
  } else if (event.key === 'End') {
    event.stopPropagation();
    api.selectLastSlice({ reason: 'end-key', source: 'keyboard' });
  } else if (event.key === 'Escape' && state.activeSliceIndex !== null) {
    event.stopPropagation();
    api.clearActiveSlice({ reason: 'escape-key', source: 'keyboard' });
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

interface CachedPieVectorData {
  readonly id: string;
  readonly slices: readonly PieDatumInput[];
  readonly size: number;
  readonly variant: PieChartVariant;
  readonly activeSliceIndex: number | null;
  readonly tokens: KitTokens;
  readonly geom: PieChartGeometry;
  readonly shapes: readonly VectorShapeSpec[];
}

const PIE_VECTOR_CACHE = new WeakMap<object, CachedPieVectorData>();

function resolveCachedPieVectorData(
  owner: object,
  id: string,
  slices: readonly PieDatumInput[],
  size: number,
  variant: PieChartVariant,
  cx: number,
  cy: number,
  outerRadius: number,
  innerRadius: number,
  activeSliceIndex: number | null,
  tokens: KitTokens,
): { readonly geom: PieChartGeometry; readonly shapes: readonly VectorShapeSpec[] } {
  const cached = PIE_VECTOR_CACHE.get(owner);
  if (
    cached !== undefined &&
    cached.id === id &&
    cached.slices === slices &&
    cached.size === size &&
    cached.variant === variant &&
    cached.activeSliceIndex === activeSliceIndex &&
    cached.tokens === tokens
  ) {
    return { geom: cached.geom, shapes: cached.shapes };
  }
  const geom = computePieChartGeometry(slices, { cx, cy, outerRadius, innerRadius });
  const shapes = buildPieVectorShapes(id, geom.slices, activeSliceIndex, tokens);
  PIE_VECTOR_CACHE.set(owner, {
    id,
    slices,
    size,
    variant,
    activeSliceIndex,
    tokens,
    geom,
    shapes,
  });
  return { geom, shapes };
}

function buildPieVectorShapes(
  id: string,
  slices: readonly PieSliceGeometry[],
  activeSliceIndex: number | null,
  tokens: KitTokens,
): VectorShapeSpec[] {
  const shapes: VectorShapeSpec[] = [];
  for (const slice of slices) {
    if (slice.value <= 0 || slice.polygon.length < 3) continue;
    const isSelected = activeSliceIndex === slice.seriesIndex;
    const fillOpacity =
      activeSliceIndex === null || isSelected
        ? SLICE_ACTIVE_FILL_OPACITY
        : SLICE_DIMMED_FILL_OPACITY;
    shapes.push({
      id: `${id}-slice-${slice.id}`,
      points: slice.polygon,
      closed: true,
      fill: tokens.colors[slice.colorKey],
      fillOpacity,
      strokeColor: isSelected ? tokens.colors.foreground : tokens.colors.surface,
      strokeWidth: isSelected ? tokens.stroke.strong : tokens.stroke.hairline,
    });
  }
  return shapes;
}

function buildPieOverlayNodes(
  id: string,
  geom: PieChartGeometry,
  variant: PieChartVariant,
  cx: number,
  cy: number,
  innerRadius: number,
  centerLabel: string | undefined,
  unit: string | undefined,
  activeSliceIndex: number | null,
  formatValue: ((value: number) => string) | undefined,
  tokens: KitTokens,
): NativeElement[] {
  const overlays: NativeElement[] = [];
  const tightLineHeight: `${number}px` = `${tokens.lineHeight.tight}px`;
  const smLineHeight: `${number}px` = `${tokens.lineHeight.sm}px`;

  if (variant === 'donut' && innerRadius > 0) {
    const centerBoxSize = Math.max(
      MIN_CENTER_BOX_SIZE,
      Math.round(innerRadius * CENTER_BOX_INNER_RATIO),
    );
    const centerLeft = Math.round(cx - centerBoxSize / 2);
    const centerTop = Math.round(cy - centerBoxSize / 2);
    const centerTotalText = formatTotalWithUnit(geom.total, unit, formatValue);
    const resolvedCenterLabel = centerLabel === undefined ? DEFAULT_CENTER_LABEL : centerLabel;

    const centerChildren: NativeElement[] = [
      div()
        .id(`${id}-center-total`)
        .font_family(READOUT_FONT)
        .text_size(tokens.fontSize.title)
        .line_height(smLineHeight)
        .font_weight(tokens.fontWeight.semibold)
        .text_color(tokens.colors.foreground)
        .child(centerTotalText),
    ];
    if (resolvedCenterLabel.length > 0) {
      centerChildren.push(
        div()
          .id(`${id}-center-label`)
          .font_family(READOUT_FONT)
          .text_size(tokens.fontSize.nano)
          .line_height(tightLineHeight)
          .text_color(tokens.colors.muted)
          .child(resolvedCenterLabel),
      );
    }

    overlays.push(
      v_flex()
        .id(`${id}-center`)
        .absolute()
        .left(centerLeft)
        .top(centerTop)
        .w(centerBoxSize)
        .h(centerBoxSize)
        .items_center()
        .justify_center()
        .gap(tokens.space.s1)
        .children(centerChildren),
    );
  }

  for (const slice of geom.slices) {
    if (slice.value <= 0 || slice.polygon.length < 3 || slice.percent < SLICE_MARKER_MIN_PERCENT) {
      continue;
    }
    const isActive = activeSliceIndex === slice.seriesIndex;
    const leftPos = Math.round(slice.labelAnchor.x - SLICE_MARKER_HALF_SIZE);
    const topPos = Math.round(slice.labelAnchor.y - SLICE_MARKER_HALF_SIZE);
    overlays.push(
      h_flex()
        .id(`${id}-marker-${slice.id}`)
        .absolute()
        .left(leftPos)
        .top(topPos)
        .w(SLICE_MARKER_BOX_SIZE)
        .h(SLICE_MARKER_BOX_SIZE)
        .items_center()
        .justify_center()
        .font_family(READOUT_FONT)
        .text_size(isActive ? tokens.fontSize.sm : tokens.fontSize.xs)
        .line_height(tightLineHeight)
        .text_color(tokens.colors.accentForeground)
        .child(slice.marker),
    );
  }

  return overlays;
}

function buildLegendNode(
  id: string,
  slices: readonly PieSliceGeometry[],
  activeSliceIndex: number | null,
  unit: string | undefined,
  formatValue: ((value: number) => string) | undefined,
  instance: PieChartPrimitiveInstance,
  context: KitRenderContext | undefined,
  density: KitDensity | undefined,
  tokens: KitTokens,
): NativeElement | null {
  const tightHeight: `${number}px` = `${tokens.lineHeight.tight}px`;

  const items = slices.map((slice) => {
    const sliceColor = tokens.colors[slice.colorKey];
    const isActive = activeSliceIndex === slice.seriesIndex;
    const markerNode = div()
      .id(`${id}-legend-marker-${slice.id}`)
      .font_family(READOUT_FONT)
      .text_size(tokens.fontSize.xs)
      .line_height(tightHeight)
      .text_color(sliceColor)
      .child(slice.marker);
    const swatchNode = div()
      .id(`${id}-legend-swatch-${slice.id}`)
      .w(LEGEND_SWATCH_SIZE)
      .h(LEGEND_SWATCH_SIZE)
      .rounded(tokens.radius.xs)
      .bg(sliceColor);
    const labelNode = div()
      .id(`${id}-legend-label-${slice.id}`)
      .flex_grow(tokens.space.s1)
      .min_w(tokens.space.s0)
      .truncate()
      .child(slice.label);
    const valueNode = div()
      .id(`${id}-legend-value-${slice.id}`)
      .font_family(READOUT_FONT)
      .text_size(tokens.fontSize.xs)
      .line_height(tightHeight)
      .text_color(isActive ? tokens.colors.foreground : tokens.colors.soft)
      .child(formatTotalWithUnit(slice.value, unit, formatValue));
    const percentNode = div()
      .id(`${id}-legend-percent-${slice.id}`)
      .font_family(READOUT_FONT)
      .text_size(tokens.fontSize.xs)
      .line_height(tightHeight)
      .min_w(LEGEND_PERCENT_MIN_WIDTH)
      .text_color(isActive ? tokens.colors.accent : tokens.colors.muted)
      .child(formatPercent(slice.percent));

    return renderPart({
      instance,
      context,
      density,
      container: 'row',
      part: instance.part('legendItem', {
        id: slice.id,
        sliceIndex: slice.seriesIndex,
        colorKey: slice.colorKey,
      }),
      children: [markerNode, swatchNode, labelNode, valueNode, percentNode],
    });
  });

  return renderPart({
    instance,
    context,
    density,
    container: 'column',
    part: instance.part('legend'),
    children: items,
  });
}

function buildActiveSliceTooltipRow(
  slice: PieSliceGeometry,
  unit: string | undefined,
  formatValue: ((value: number) => string) | undefined,
): ChartTooltipSeriesRow {
  return {
    id: slice.id,
    label: slice.label,
    value: formatDisplayValue(slice.value, formatValue),
    unit,
    seriesIndex: slice.seriesIndex,
    colorKey: slice.colorKey,
    marker: slice.marker,
    highlighted: true,
  };
}

function buildShareSubtitle(
  percent: number,
  total: number,
  unit: string | undefined,
  formatValue: ((value: number) => string) | undefined,
): string {
  return `${formatPercent(percent)} of ${formatTotalWithUnit(total, unit, formatValue)}`;
}

function formatDisplayValue(
  value: number,
  formatValue: ((value: number) => string) | undefined,
): string {
  return formatValue !== undefined ? formatValue(value) : formatDefaultNumber(value);
}

function formatTotalWithUnit(
  value: number,
  unit: string | undefined,
  formatValue: ((value: number) => string) | undefined,
): string {
  const formatted = formatDisplayValue(value, formatValue);
  if (unit === undefined || unit.length === 0) return formatted;
  return unit === '%' ? `${formatted}%` : `${formatted} ${unit}`;
}

function formatPercent(percent: number): string {
  return `${percent.toFixed(1)}%`;
}

function formatDefaultNumber(value: number): string {
  if (Number.isInteger(value)) return String(value);
  return String(Math.round(value * 100) / 100);
}
