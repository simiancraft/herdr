/**
 * Headless `radial-chart` concentric ring and 270-degree gauge primitive and
 * GPUI adapter renderer.
 *
 * Paints concentric background tracks and active value arcs inside a single
 * GPUI vector surface (`renderVectorSurface`), overlays a centered summary
 * readout, provides clickable direct ring legend rows with grayscale-distinct
 * marker glyphs, and composes the shared `chart-tooltip` for keyboard
 * (ArrowDown, ArrowRight, ArrowUp, ArrowLeft, Home, and End, plus Escape) and
 * pointer radial-distance inspection.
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
  computeRadialChartGeometry,
  type RadialRingGeometry,
  type RadialRingInput,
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

export type RadialChartSweep = 'full' | 'gauge';

export type RadialChartChangeReason =
  | 'arrow-key'
  | 'home-key'
  | 'end-key'
  | 'escape-key'
  | 'pointer-move'
  | 'pointer-press'
  | 'legend-click'
  | 'reset'
  | 'imperative';

export interface RadialChartApi {
  readonly getActiveRingIndex: () => number | null;
  readonly getRingCount: () => number;
  readonly getPlotAriaLabel: () => string;
  readonly setActiveRingIndex: (
    next: number | null,
    details?: ChangeDispatchOptions<RadialChartChangeReason>,
  ) => boolean;
  readonly stepActiveRing: (
    delta: number,
    details?: ChangeDispatchOptions<RadialChartChangeReason>,
  ) => boolean;
  readonly selectFirstRing: (details?: ChangeDispatchOptions<RadialChartChangeReason>) => boolean;
  readonly selectLastRing: (details?: ChangeDispatchOptions<RadialChartChangeReason>) => boolean;
  readonly clearActiveRing: (details?: ChangeDispatchOptions<RadialChartChangeReason>) => boolean;
  readonly selectRingFromPointer: (
    localX: number,
    localY: number,
    reason?: 'pointer-move' | 'pointer-press',
  ) => boolean;
  readonly reset: () => boolean;
}

export type RadialChartController = ControllerHandle<RadialChartApi>;

export interface RadialChartOptions extends PrimitiveBaseOptions {
  readonly rings: readonly RadialRingInput[];
  readonly sweep?: RadialChartSweep | undefined;
  readonly title?: string | undefined;
  readonly subtitle?: string | undefined;
  readonly centerLabel?: string | undefined;
  readonly unit?: string | undefined;
  readonly size?: number | undefined;
  readonly ringThickness?: number | undefined;
  readonly ringGap?: number | undefined;
  readonly showLegend?: boolean | undefined;
  readonly showTooltip?: boolean | undefined;
  readonly activeRingIndex?: number | null | undefined;
  readonly defaultActiveRingIndex?: number | null | undefined;
  readonly emptyLabel?: string | undefined;
  readonly formatValue?: ((value: number) => string) | undefined;
  readonly onActiveRingChange?:
    | ((index: number | null, details: ChangeDetails<RadialChartChangeReason>) => void)
    | undefined;
  readonly controller?: RadialChartController | undefined;
}

export interface RadialChartRenderOptions extends RadialChartOptions {
  readonly id: string;
  readonly density?: KitDensity | undefined;
  readonly focused?: boolean | undefined;
  readonly instance?: RadialChartPrimitiveInstance | undefined;
}

interface RadialChartStoreState {
  readonly activeRingIndex: number | null;
  readonly initialActiveRingIndex: number | null;
  readonly ringCount: number;
  readonly hasData: boolean;
  readonly sweep: RadialChartSweep;
  readonly showLegend: boolean;
  readonly showTooltip: boolean;
  readonly title: string;
  readonly size: number;
  readonly ringThickness: number;
  readonly ringGap: number;
  readonly emptyLabel: string;
}

type LegendItemSlotProps = BaseSlotProps & {
  readonly id: string;
  readonly ringIndex: number;
  readonly colorKey?: string | undefined;
};

const DEFAULT_CHART_SIZE = 188;
const MIN_CHART_SIZE = 100;
const DEFAULT_RING_THICKNESS = 12;
const MIN_RING_THICKNESS = 3;
const DEFAULT_RING_GAP = 5;
const RING_OUTER_INSET = 6;
const FULL_START_ANGLE = -Math.PI / 2;
const FULL_SWEEP_ANGLE = Math.PI * 2;
const GAUGE_START_ANGLE = -Math.PI * 1.25;
const GAUGE_SWEEP_ANGLE = Math.PI * 1.5;
const TRACK_FILL_OPACITY = 0.35;
const ACTIVE_FILL_OPACITY = 0.94;
const MUTED_FILL_OPACITY = 0.45;
const LEGEND_SWATCH_SIZE = 10;
const DEFAULT_EMPTY_LABEL = 'No radial rings';

export const radialChartPrimitive = definePrimitive({
  name: 'radial-chart',
  controlled: ['activeRingIndex'],
  options: {
    rings: 'list',
    sweep: 'string',
    title: 'string',
    subtitle: 'string',
    centerLabel: 'string',
    unit: 'string',
    size: 'number',
    ringThickness: 'number',
    ringGap: 'number',
    showLegend: 'boolean',
    showTooltip: 'boolean',
    activeRingIndex: 'value',
    defaultActiveRingIndex: 'value',
    emptyLabel: 'string',
    formatValue: 'callback',
    onActiveRingChange: 'callback',
    controller: 'value',
  },
  state: (options: RadialChartOptions): RadialChartStoreState => {
    const slice = buildRadialChartSlice(options);
    const initialActive = slice.hasData
      ? normalizeRingIndex(
          options.activeRingIndex ?? options.defaultActiveRingIndex ?? null,
          slice.ringCount,
        )
      : null;
    const resetTarget = slice.hasData
      ? normalizeRingIndex(options.defaultActiveRingIndex ?? null, slice.ringCount)
      : null;
    return {
      ...slice,
      activeRingIndex: initialActive,
      initialActiveRingIndex: resetTarget,
    };
  },
  sync: (
    options: RadialChartOptions,
    current: RadialChartStoreState,
  ): Partial<RadialChartStoreState> => {
    const slice = buildRadialChartSlice(options);
    const rawActive =
      options.activeRingIndex !== undefined ? options.activeRingIndex : current.activeRingIndex;
    const nextActive = slice.hasData ? normalizeRingIndex(rawActive, slice.ringCount) : null;
    return {
      ...slice,
      activeRingIndex: nextActive,
      ...(options.defaultActiveRingIndex !== undefined
        ? {
            initialActiveRingIndex: slice.hasData
              ? normalizeRingIndex(options.defaultActiveRingIndex, slice.ringCount)
              : null,
          }
        : {}),
    };
  },
  api: (context): RadialChartApi => {
    const commitActiveIndex = (
      rawNext: number | null,
      dispatchOpts?: ChangeDispatchOptions<RadialChartChangeReason>,
      fallbackReason: RadialChartChangeReason = 'imperative',
    ): boolean => {
      const s = context.store.get();
      const clamped = s.hasData ? normalizeRingIndex(rawNext, s.ringCount) : null;
      if (clamped === s.activeRingIndex) {
        return false;
      }
      const reason = dispatchOpts?.reason ?? fallbackReason;
      const details = createChangeDetails(reason, dispatchOpts?.source);
      context.options().onActiveRingChange?.(clamped, details);
      if (details.canceled) {
        return false;
      }
      if (!context.isControlled('activeRingIndex')) {
        context.store.set({ activeRingIndex: clamped });
      }
      return true;
    };

    return {
      getActiveRingIndex: () => context.store.get().activeRingIndex,
      getRingCount: () => context.store.get().ringCount,
      getPlotAriaLabel: () => {
        const s = context.store.get();
        return buildPlotFrameAriaLabel(
          s.title,
          s.sweep,
          context.options().rings,
          s.activeRingIndex,
        );
      },
      setActiveRingIndex: (next, details) => commitActiveIndex(next, details, 'imperative'),
      stepActiveRing: (delta, details) => {
        const s = context.store.get();
        if (!s.hasData || s.ringCount <= 0) return false;
        const step = Math.trunc(delta);
        if (step === 0) return false;
        let next: number;
        if (s.activeRingIndex === null) {
          next = step > 0 ? 0 : s.ringCount - 1;
        } else {
          next = Math.min(s.ringCount - 1, Math.max(0, s.activeRingIndex + step));
        }
        return commitActiveIndex(next, details, 'arrow-key');
      },
      selectFirstRing: (details) => {
        const s = context.store.get();
        if (!s.hasData || s.ringCount <= 0) return false;
        return commitActiveIndex(0, details, 'home-key');
      },
      selectLastRing: (details) => {
        const s = context.store.get();
        if (!s.hasData || s.ringCount <= 0) return false;
        return commitActiveIndex(s.ringCount - 1, details, 'end-key');
      },
      clearActiveRing: (details) => commitActiveIndex(null, details, 'escape-key'),
      selectRingFromPointer: (localX, localY, reason = 'pointer-move') => {
        const s = context.store.get();
        if (!s.hasData || s.ringCount <= 0) return false;
        const geom = computeRadialRings(context.options().rings, s);
        const cx = s.size / 2;
        const cy = s.size / 2;
        const hitIndex = findRingIndexAtPoint(geom, cx, cy, localX, localY);
        if (hitIndex < 0) return false;
        return commitActiveIndex(hitIndex, { reason, source: 'pointer' }, reason);
      },
      reset: () => {
        if (context.isControlled('activeRingIndex')) return false;
        const s = context.store.get();
        return commitActiveIndex(
          s.initialActiveRingIndex,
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
        'data-ring-count': String(s.ringCount),
        'data-sweep': s.sweep,
        ...(s.hasData ? {} : { 'data-empty': 'true' }),
      }),
    }),
    plotFrame: slot<BaseSlotProps, { readonly active: boolean }>({
      role: 'region',
      focus: 'tab-stop',
      keys: ['ArrowDown', 'ArrowRight', 'ArrowUp', 'ArrowLeft', 'Home', 'End', 'Escape'],
      present: (s) => s.hasData,
      state: (s) => ({ active: s.activeRingIndex !== null }),
      attrs: (s, { api }) => ({
        'aria-label': api.getPlotAriaLabel(),
        'data-ring-count': String(s.ringCount),
        'data-sweep': s.sweep,
        ...(s.activeRingIndex !== null ? { 'data-active-ring': String(s.activeRingIndex) } : {}),
      }),
      on: {
        keyDown: (event, { state, api }) => handleRadialChartKeyDown(event, state, api),
        pointerMove: (event, { api }) => {
          if (event.localX !== undefined && event.localY !== undefined) {
            api.selectRingFromPointer(event.localX, event.localY, 'pointer-move');
          }
        },
        pointerDown: (event, { api }) => {
          if (event.localX !== undefined && event.localY !== undefined) {
            event.stopPropagation();
            api.selectRingFromPointer(event.localX, event.localY, 'pointer-press');
          }
        },
      },
    }),
    legend: slot<BaseSlotProps, Record<string, never>>({
      role: 'list',
      present: (s) => s.hasData && s.showLegend,
    }),
    legendItem: slot<LegendItemSlotProps, { readonly active: boolean }>({
      role: 'listitem',
      props: {
        id: 'string',
        ringIndex: 'number',
        colorKey: 'string',
      },
      state: (s, { props }) => ({
        active: s.activeRingIndex === props.ringIndex,
      }),
      attrs: (s, { props }) => ({
        'data-ring-index': String(props.ringIndex),
        ...(props.colorKey ? { 'data-series-color': props.colorKey } : {}),
        ...(s.activeRingIndex === props.ringIndex ? { 'data-active': 'true' } : {}),
      }),
      press: ({ props, api }, event) => {
        api.setActiveRingIndex(props.ringIndex, {
          reason: 'legend-click',
          source: event?.source ?? 'pointer',
        });
      },
    }),
    tooltipSlot: slot<BaseSlotProps, { readonly open: boolean }>({
      present: (s) => s.hasData && s.showTooltip && s.activeRingIndex !== null,
      state: (s) => ({ open: s.activeRingIndex !== null }),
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
      'setActiveRingIndex',
      'stepActiveRing',
      'selectFirstRing',
      'selectLastRing',
      'clearActiveRing',
      'reset',
    ],
  },
});

export type RadialChartPrimitiveInstance = ReturnType<typeof radialChartPrimitive.create>;

/** Creates an external imperative controller handle for `radial-chart`. */
export function createRadialChartController(): RadialChartController {
  return createController<RadialChartApi>();
}

/**
 * Renders a concentric `radial-chart` (full 360-degree rings or 270-degree
 * open-bottom gauge) with vector arc polygons, centered summary readout,
 * clickable ring legend rows, and shared tooltip inspection.
 */
export function renderRadialChart(
  context: KitRenderContext | undefined,
  options: RadialChartRenderOptions,
): NativeElement {
  const env = resolveRenderEnvironment(context);
  const { density, focused, instance: explicitInstance, ...primOpts } = options;
  const instance = mountPrimitive(radialChartPrimitive, primOpts, env, explicitInstance);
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

  const activeIndex = state.activeRingIndex;
  const { ringGeometries, shapes } = resolveCachedRadialVectorData(
    instance,
    options.id,
    options.rings,
    state,
    activeIndex,
    tokens,
  );
  const activeRing = activeIndex !== null ? ringGeometries[activeIndex] : undefined;
  const overlayNodes = buildCenterOverlayNodes(
    options.id,
    ringGeometries,
    activeRing,
    options.centerLabel,
    options.unit,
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
        ringGeometries,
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
  const bodyNode = h_flex()
    .id(`${options.id}-body`)
    .gap(tokens.space.s12)
    .items_center()
    .flex_wrap()
    .children(bodyChildren);

  const tooltipNode =
    state.showTooltip && activeRing !== undefined
      ? renderPart({
          ...shared,
          part: instance.part('tooltipSlot'),
          container: 'column',
          children: [
            renderChartTooltip(context, {
              id: `${options.id}-tooltip`,
              density,
              title: activeRing.label,
              subtitle: buildTooltipSubtitle(activeRing, options.unit, options.formatValue),
              rows: buildTooltipRows(activeRing, options.unit, options.formatValue),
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

function buildRadialChartSlice(options: RadialChartOptions) {
  const size = normalizeDimension(options.size, DEFAULT_CHART_SIZE, MIN_CHART_SIZE);
  const ringThickness = normalizeDimension(
    options.ringThickness,
    DEFAULT_RING_THICKNESS,
    MIN_RING_THICKNESS,
  );
  const ringGap = normalizeNonNegative(options.ringGap, DEFAULT_RING_GAP);
  const sweep: RadialChartSweep = options.sweep === 'gauge' ? 'gauge' : 'full';
  const hasData = hasRadialRingData(options.rings);

  return {
    ringCount: options.rings.length,
    hasData,
    sweep,
    showLegend: options.showLegend !== false,
    showTooltip: options.showTooltip !== false,
    title: options.title ?? '',
    size,
    ringThickness,
    ringGap,
    emptyLabel:
      options.emptyLabel !== undefined && options.emptyLabel.length > 0
        ? options.emptyLabel
        : DEFAULT_EMPTY_LABEL,
  };
}

function hasRadialRingData(rings: readonly RadialRingInput[]): boolean {
  if (rings.length === 0) return false;
  for (const ring of rings) {
    if (Number.isFinite(ring.value)) {
      return true;
    }
  }
  return false;
}

function normalizeDimension(raw: number | undefined, fallback: number, min: number): number {
  if (raw === undefined || !Number.isFinite(raw)) return fallback;
  return Math.max(min, Math.round(raw));
}

function normalizeNonNegative(raw: number | undefined, fallback: number): number {
  if (raw === undefined || !Number.isFinite(raw)) return fallback;
  return Math.max(0, Math.round(raw));
}

function normalizeRingIndex(index: number | null | undefined, count: number): number | null {
  if (index === null || index === undefined || !Number.isFinite(index) || count <= 0) {
    return null;
  }
  const truncated = Math.trunc(index);
  return Math.min(count - 1, Math.max(0, truncated));
}

function resolveSweepAngles(sweep: RadialChartSweep): {
  readonly startAngleRad: number;
  readonly sweepAngleRad: number;
} {
  if (sweep === 'gauge') {
    return {
      startAngleRad: GAUGE_START_ANGLE,
      sweepAngleRad: GAUGE_SWEEP_ANGLE,
    };
  }
  return {
    startAngleRad: FULL_START_ANGLE,
    sweepAngleRad: FULL_SWEEP_ANGLE,
  };
}

function computeRadialRings(
  rings: readonly RadialRingInput[],
  state: Pick<RadialChartStoreState, 'size' | 'ringThickness' | 'ringGap' | 'sweep'>,
): readonly RadialRingGeometry[] {
  const cx = state.size / 2;
  const cy = state.size / 2;
  const outerRadius = Math.max(state.ringThickness + 1, state.size / 2 - RING_OUTER_INSET);
  const { startAngleRad, sweepAngleRad } = resolveSweepAngles(state.sweep);
  return computeRadialChartGeometry(rings, {
    cx,
    cy,
    outerRadius,
    ringThickness: state.ringThickness,
    ringGap: state.ringGap,
    startAngleRad,
    sweepAngleRad,
  });
}

function findRingIndexAtPoint(
  rings: readonly RadialRingGeometry[],
  cx: number,
  cy: number,
  localX: number,
  localY: number,
): number {
  if (!(Number.isFinite(localX) && Number.isFinite(localY))) return -1;
  const dist = Math.hypot(localX - cx, localY - cy);
  for (let i = 0; i < rings.length; i += 1) {
    const ring = rings[i];
    if (ring === undefined) continue;
    if (dist >= ring.innerRadius && dist <= ring.outerRadius) {
      return i;
    }
  }
  return -1;
}

function buildPlotFrameAriaLabel(
  title: string,
  sweep: RadialChartSweep,
  rings: readonly RadialRingInput[],
  activeRingIndex: number | null,
): string {
  const fallbackName = sweep === 'gauge' ? 'Radial gauge chart' : 'Radial chart';
  const chartName = title.length > 0 ? title : fallbackName;
  const ringSummary = rings.length === 1 ? '1 ring' : `${rings.length} rings`;
  const activeRing = activeRingIndex !== null ? rings[activeRingIndex] : undefined;
  if (activeRing !== undefined && activeRing.label.length > 0) {
    return `${chartName}, ${ringSummary}, active ring ${activeRing.label}`;
  }
  return `${chartName}, ${ringSummary}`;
}

function handleRadialChartKeyDown(
  event: { readonly key: string; readonly stopPropagation: () => void },
  state: RadialChartStoreState,
  api: RadialChartApi,
): void {
  if (!state.hasData) return;
  if (event.key === 'ArrowDown' || event.key === 'ArrowRight') {
    event.stopPropagation();
    api.stepActiveRing(1, { reason: 'arrow-key', source: 'keyboard' });
  } else if (event.key === 'ArrowUp' || event.key === 'ArrowLeft') {
    event.stopPropagation();
    api.stepActiveRing(-1, { reason: 'arrow-key', source: 'keyboard' });
  } else if (event.key === 'Home') {
    event.stopPropagation();
    api.selectFirstRing({ reason: 'home-key', source: 'keyboard' });
  } else if (event.key === 'End') {
    event.stopPropagation();
    api.selectLastRing({ reason: 'end-key', source: 'keyboard' });
  } else if (event.key === 'Escape' && state.activeRingIndex !== null) {
    event.stopPropagation();
    api.clearActiveRing({ reason: 'escape-key', source: 'keyboard' });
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

interface CachedRadialVectorData {
  readonly id: string;
  readonly rings: readonly RadialRingInput[];
  readonly size: number;
  readonly ringThickness: number;
  readonly ringGap: number;
  readonly sweep: RadialChartSweep;
  readonly activeRingIndex: number | null;
  readonly tokens: KitTokens;
  readonly ringGeometries: readonly RadialRingGeometry[];
  readonly shapes: readonly VectorShapeSpec[];
}

const RADIAL_VECTOR_CACHE = new WeakMap<object, CachedRadialVectorData>();

function resolveCachedRadialVectorData(
  owner: object,
  id: string,
  rings: readonly RadialRingInput[],
  state: Pick<RadialChartStoreState, 'size' | 'ringThickness' | 'ringGap' | 'sweep'>,
  activeRingIndex: number | null,
  tokens: KitTokens,
): {
  readonly ringGeometries: readonly RadialRingGeometry[];
  readonly shapes: readonly VectorShapeSpec[];
} {
  const cached = RADIAL_VECTOR_CACHE.get(owner);
  if (
    cached !== undefined &&
    cached.id === id &&
    cached.rings === rings &&
    cached.size === state.size &&
    cached.ringThickness === state.ringThickness &&
    cached.ringGap === state.ringGap &&
    cached.sweep === state.sweep &&
    cached.activeRingIndex === activeRingIndex &&
    cached.tokens === tokens
  ) {
    return { ringGeometries: cached.ringGeometries, shapes: cached.shapes };
  }
  const ringGeometries = computeRadialRings(rings, state);
  const shapes = buildRadialVectorShapes(id, ringGeometries, activeRingIndex, tokens);
  RADIAL_VECTOR_CACHE.set(owner, {
    id,
    rings,
    size: state.size,
    ringThickness: state.ringThickness,
    ringGap: state.ringGap,
    sweep: state.sweep,
    activeRingIndex,
    tokens,
    ringGeometries,
    shapes,
  });
  return { ringGeometries, shapes };
}

function buildRadialVectorShapes(
  id: string,
  rings: readonly RadialRingGeometry[],
  activeRingIndex: number | null,
  tokens: KitTokens,
): VectorShapeSpec[] {
  const shapes: VectorShapeSpec[] = [];

  for (const ring of rings) {
    if (ring.trackPolygon.length >= 3) {
      shapes.push({
        id: `${id}-track-${ring.id}`,
        points: ring.trackPolygon,
        closed: true,
        fill: tokens.colors.rule,
        fillOpacity: TRACK_FILL_OPACITY,
      });
    }
    if (ring.fillPolygon.length >= 3) {
      const isSelected = activeRingIndex === ring.seriesIndex;
      const isHighlighted = activeRingIndex === null || isSelected;
      shapes.push({
        id: `${id}-fill-${ring.id}`,
        points: ring.fillPolygon,
        closed: true,
        fill: tokens.colors[ring.colorKey],
        fillOpacity: isHighlighted ? ACTIVE_FILL_OPACITY : MUTED_FILL_OPACITY,
        strokeColor: isSelected ? tokens.colors.foreground : undefined,
        strokeWidth: isSelected ? tokens.stroke.hairline : undefined,
      });
    }
  }

  return shapes;
}

function buildCenterOverlayNodes(
  id: string,
  rings: readonly RadialRingGeometry[],
  activeRing: RadialRingGeometry | undefined,
  centerLabel: string | undefined,
  unit: string | undefined,
  formatValue: ((value: number) => string) | undefined,
  tokens: KitTokens,
): NativeElement[] {
  const tightHeight: `${number}px` = `${tokens.lineHeight.tight}px`;
  const headingHeight: `${number}px` = `${tokens.lineHeight.title}px`;

  let primaryText: string;
  let secondaryText: string;

  if (activeRing !== undefined) {
    primaryText = formatPercent(activeRing.percent);
    const valText = formatRingValue(activeRing.value, formatValue);
    const unitSuffix = unit !== undefined && unit.length > 0 ? ` ${unit}` : '';
    secondaryText = `${activeRing.label} · ${valText}${unitSuffix}`;
  } else {
    const meanPercent =
      rings.length > 0 ? rings.reduce((sum, r) => sum + r.percent, 0) / rings.length : 0;
    primaryText = formatPercent(meanPercent);
    secondaryText = centerLabel !== undefined && centerLabel.length > 0 ? centerLabel : 'Average';
  }

  const centerNode = v_flex()
    .id(`${id}-center`)
    .absolute()
    .inset_0()
    .items_center()
    .justify_center()
    .gap(tokens.space.s1)
    .children([
      div()
        .id(`${id}-center-value`)
        .font_family(READOUT_FONT)
        .text_size(tokens.fontSize.lg)
        .line_height(headingHeight)
        .font_weight(tokens.fontWeight.semibold)
        .text_color(tokens.colors.foreground)
        .child(primaryText),
      div()
        .id(`${id}-center-label`)
        .font_family(READOUT_FONT)
        .text_size(tokens.fontSize.nano)
        .line_height(tightHeight)
        .text_color(tokens.colors.soft)
        .child(secondaryText),
    ]);

  return [centerNode];
}

function buildLegendNode(
  id: string,
  rings: readonly RadialRingGeometry[],
  activeRingIndex: number | null,
  unit: string | undefined,
  formatValue: ((value: number) => string) | undefined,
  instance: RadialChartPrimitiveInstance,
  context: KitRenderContext | undefined,
  density: KitDensity | undefined,
  tokens: KitTokens,
): NativeElement | null {
  const tightHeight: `${number}px` = `${tokens.lineHeight.tight}px`;
  const smHeight: `${number}px` = `${tokens.lineHeight.sm}px`;
  const unitSuffix = unit !== undefined && unit.length > 0 ? ` ${unit}` : '';

  const items = rings.map((ring) => {
    const ringColor = tokens.colors[ring.colorKey];
    const isActive = activeRingIndex === ring.seriesIndex;
    const valueText = formatRingValue(ring.value, formatValue);
    const maxText = formatRingValue(ring.max, formatValue);
    const percentText = formatPercent(ring.percent);
    const readoutText = `${valueText} / ${maxText}${unitSuffix} (${percentText})`;

    const markerNode = div()
      .id(`${id}-legend-marker-${ring.id}`)
      .font_family(READOUT_FONT)
      .text_size(tokens.fontSize.xs)
      .line_height(tightHeight)
      .text_color(ringColor)
      .child(ring.marker);

    const swatchNode = div()
      .id(`${id}-legend-swatch-${ring.id}`)
      .w(LEGEND_SWATCH_SIZE)
      .h(LEGEND_SWATCH_SIZE)
      .rounded(tokens.radius.xs)
      .bg(ringColor);

    const labelNode = div()
      .id(`${id}-legend-label-${ring.id}`)
      .flex_1()
      .text_size(tokens.fontSize.xs)
      .line_height(smHeight)
      .font_weight(isActive ? tokens.fontWeight.semibold : tokens.fontWeight.regular)
      .text_color(isActive ? tokens.colors.foreground : tokens.colors.soft)
      .child(ring.label);

    const readoutNode = div()
      .id(`${id}-legend-value-${ring.id}`)
      .font_family(READOUT_FONT)
      .text_size(tokens.fontSize.xs)
      .line_height(smHeight)
      .text_color(isActive ? tokens.colors.foreground : tokens.colors.muted)
      .child(readoutText);

    return renderPart({
      instance,
      context,
      density,
      container: 'row',
      part: instance.part('legendItem', {
        id: ring.id,
        ringIndex: ring.seriesIndex,
        colorKey: ring.colorKey,
      }),
      children: [markerNode, swatchNode, labelNode, readoutNode],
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

function buildTooltipSubtitle(
  ring: RadialRingGeometry,
  unit: string | undefined,
  formatValue: ((value: number) => string) | undefined,
): string {
  const maxText = formatRingValue(ring.max, formatValue);
  const unitSuffix = unit !== undefined && unit.length > 0 ? ` ${unit}` : '';
  return `${formatPercent(ring.percent)} of ${maxText}${unitSuffix}`;
}

function buildTooltipRows(
  ring: RadialRingGeometry,
  unit: string | undefined,
  formatValue: ((value: number) => string) | undefined,
): ChartTooltipSeriesRow[] {
  return [
    {
      id: ring.id,
      label: ring.label,
      value: formatRingValue(ring.value, formatValue),
      unit,
      seriesIndex: ring.seriesIndex,
      colorKey: ring.colorKey,
      marker: ring.marker,
      highlighted: true,
    },
  ];
}

function formatRingValue(
  value: number,
  formatValue: ((value: number) => string) | undefined,
): string {
  if (formatValue !== undefined) return formatValue(value);
  return formatDefaultNumber(value);
}

function formatPercent(percent: number): string {
  const rounded = Math.round(percent * 10) / 10;
  return `${formatDefaultNumber(rounded)}%`;
}

function formatDefaultNumber(value: number): string {
  if (Number.isInteger(value)) return String(value);
  return String(Math.round(value * 100) / 100);
}
