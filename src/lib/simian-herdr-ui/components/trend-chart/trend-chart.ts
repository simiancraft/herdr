/**
 * Headless `trend-chart` primitive and GPUI adapter renderer.
 *
 * Compares lines over a real-valued horizontal axis (time in milliseconds,
 * days of age) whose range and labelled ticks the caller gives. A strong line
 * is thick with an area below it, and every line keeps its own mark and dash,
 * so the chart reads without color. A `null` or a stated gap interrupts lines,
 * a line longer than the axis ends at the edge with a small arrow, and flags
 * mark events. Names stand at the line ends without covering each other; below
 * 520 px, or when there are more names than room, they move to a legend.
 *
 * The pointer, the arrow keys, Home, and End move a guide to the nearest place
 * where a line has a point, and a panel lists the lines there, highest first.
 * With `onLinePress`, a press on a line, its name, or its row in the panel
 * reports the line. Rows follow the pointer, so a press on a flag or beside all
 * lines first holds the panel in place; the next one, Escape, or leaving lets it go.
 *
 * There is no plate behind the chart; the caller puts one there if it needs
 * one. Line colors come from the caller, who answers for their contrast.
 */

import { div, type NativeElement } from 'gpui-kit';
import {
  type KitRenderContext,
  mountPrimitive,
  renderPart,
  resolveRenderEnvironment,
} from '../../adapter/render-part.ts';
import { renderVectorSurface, type VectorShapeSpec } from '../../adapter/vector-canvas.ts';
import type { LineNamePlacement } from '../../behaviors/label-placement.ts';
import { createRovingFocus, type RovingFocusBehavior } from '../../behaviors/roving-focus.ts';
import {
  findNearestLine,
  findNearestSorted,
  hasTrendData,
  stepSorted,
} from '../../behaviors/trend-geometry.ts';
import { type BaseSlotProps, definePrimitive } from '../../define-primitive.ts';
import type { KitDensity } from '../../skins/contract.ts';
import type { KitTokens } from '../../skins/tokens.ts';
import {
  CHART_AXIS_LABEL_HEIGHT,
  CHART_READING_KEYS,
  chartDimension,
  describeChart,
  handleChartReadingKey,
  pickEvenly,
  renderChartAxisLabel,
  renderChartLegend,
} from '../chart-parts.ts';
import { CHART_TOOLTIP_MARK_SIZE } from '../chart-tooltip/chart-tooltip.ts';
import {
  columnToX,
  createTrendPlotReader,
  FLAG_LENGTH,
  findFlagAt,
  markRoomOf,
  NAME_ROW_HEIGHT,
  SMALL_CHAR,
  type TrendChartOptions,
  type TrendLineInput,
  type TrendPlot,
  xToColumn,
} from './trend-plot.ts';
import { describeTrendReading, renderTrendReading } from './trend-reading.ts';
import {
  createTrendReadingMarksReader,
  createTrendShapesReader,
  type TrendShapes,
} from './trend-shapes.ts';

export interface TrendChartRenderOptions extends TrendChartOptions {
  readonly id: string;
  readonly density?: KitDensity | undefined;
  readonly instance?: TrendChartPrimitiveInstance | undefined;
}

export interface TrendChartApi {
  readonly roving: RovingFocusBehavior<TrendChartStoreState, LineNameSlotProps>;
  readonly getPlot: () => TrendPlot;
  readonly getShapes: (tokens: KitTokens) => TrendShapes;
  readonly getReadingMarks: (x: number, tokens: KitTokens) => readonly VectorShapeSpec[];
  /** The place being read, or `null`. */
  readonly getActiveX: () => number | null;
  readonly getStops: () => readonly number[];
  readonly describe: () => string;
  readonly setActiveX: (x: number | null) => boolean;
  readonly stepReading: (delta: number) => boolean;
  readonly readFirst: () => boolean;
  readonly readLast: () => boolean;
  readonly clearReading: () => boolean;
  readonly pointAt: (px: number, py: number) => void;
  readonly pressPlot: (context?: unknown) => void;
  readonly pressLine: (id: string, context?: unknown) => void;
}

interface TrendChartStoreState {
  readonly activeX: number | null;
  /** The panel stays where it is while the pointer goes to one of its rows. */
  readonly held: boolean;
  /** The line a press would report. */
  readonly nearLine: string | null;
  readonly focusedKey: string | null;
  readonly hasData: boolean;
  readonly lineCount: number;
  readonly width: number;
  readonly height: number;
  readonly label: string;
  readonly emptyLabel: string;
}

type TrendChartSlice = Omit<TrendChartStoreState, 'activeX' | 'held' | 'nearLine' | 'focusedKey'>;

type LineNameSlotProps = BaseSlotProps & {
  readonly value: string;
  readonly name: string;
};

type LineIdProps = BaseSlotProps & { readonly id: string };

type EventSlotProps = LineIdProps & { readonly name: string };

interface TrendRenderShared {
  readonly instance: TrendChartPrimitiveInstance;
  readonly context: KitRenderContext | undefined;
  readonly density: KitDensity | undefined;
}

const DEFAULT_WIDTH = 640;
const MIN_WIDTH = 280;
const MAX_WIDTH = 1400;
const DEFAULT_HEIGHT = 280;
const MIN_HEIGHT = 160;
const MAX_HEIGHT = 960;
const PRESS_DISTANCE = 10;
const LABEL_SPACE = 6;
const LINE_ID_SCHEMA = { id: 'string' } as const;

export const trendChartPrimitive = definePrimitive({
  name: 'trend-chart',
  controlled: [],
  options: {
    label: 'string',
    domain: 'value',
    ticks: 'list',
    lines: 'list',
    emptyLabel: 'string',
    gaps: 'list',
    events: 'list',
    yDomain: 'value',
    includeZero: 'boolean',
    width: 'number',
    height: 'number',
    names: 'string',
    legend: 'boolean',
    grid: 'string',
    formatX: 'callback',
    formatReading: 'callback',
    reading: 'string',
    formatValue: 'callback',
    formatAxis: 'callback',
    readingNote: 'callback',
    readingRanks: 'boolean',
    footnote: 'string',
    defaultActiveX: 'value',
    raisedLine: 'value',
    onLinePoint: 'callback',
    onLinePress: 'callback',
    onReadingChange: 'callback',
  },
  state: (options: TrendChartOptions): TrendChartStoreState => {
    const slice = buildTrendSlice(options);
    const start = options.defaultActiveX;
    return {
      ...slice,
      activeX: slice.hasData && typeof start === 'number' && Number.isFinite(start) ? start : null,
      held: false,
      nearLine: null,
      focusedKey: null,
    };
  },
  sync: (
    options: TrendChartOptions,
    current: TrendChartStoreState,
  ): Partial<TrendChartStoreState> => {
    const slice = buildTrendSlice(options);
    const known = options.lines.some((line) => line.id === current.nearLine);
    return {
      ...slice,
      activeX: slice.hasData ? current.activeX : null,
      held: slice.hasData && current.held,
      nearLine: known ? current.nearLine : null,
    };
  },
  api: (context): TrendChartApi => {
    const readPlot = createTrendPlotReader();
    const readShapes = createTrendShapesReader();
    const readMarks = createTrendReadingMarksReader();

    const getPlot = (): TrendPlot => {
      const { width, height } = context.store.get();
      return readPlot(context.options(), width, height);
    };
    const getActiveX = (): number | null => {
      const { activeX, hasData } = context.store.get();
      return activeX === null || !hasData ? null : findNearestSorted(getPlot().stops, activeX);
    };
    const read = (next: number | null, nearLine: string | null = null): boolean => {
      const before = getActiveX();
      const { hasData, nearLine: nearBefore } = context.store.get();
      const value = hasData ? next : null;
      context.store.set({ activeX: value, held: false, nearLine });
      if (nearLine !== nearBefore) context.options().onLinePoint?.(nearLine);
      if (value === before) return false;
      context.options().onReadingChange?.(value);
      return true;
    };

    return {
      roving: createRovingFocus<TrendChartOptions, TrendChartStoreState, LineNameSlotProps>(
        context,
        { slot: 'lineName', stateKey: 'focusedKey', orientation: () => 'both' },
      ),
      getPlot,
      getShapes: (tokens) => readShapes(context.options(), getPlot(), tokens),
      getReadingMarks: (x, tokens) => {
        const plot = getPlot();
        const shapes = readShapes(context.options(), plot, tokens);
        return readMarks(context.options(), plot, shapes, x, tokens);
      },
      getActiveX,
      getStops: () => getPlot().stops,
      describe: () => {
        const { label, lineCount } = context.store.get();
        const x = getActiveX();
        const reading = x === null ? '' : describeTrendReading(context.options(), getPlot(), x);
        return describeChart(label, lineCount, ['line', 'lines'], reading);
      },
      setActiveX: (x) => read(x === null ? null : findNearestSorted(getPlot().stops, x)),
      stepReading: (delta) => read(stepSorted(getPlot().stops, getActiveX(), delta)),
      readFirst: () => read(getPlot().stops[0] ?? null),
      readLast: () => {
        const { stops } = getPlot();
        return read(stops[stops.length - 1] ?? null);
      },
      clearReading: () => read(null),
      pointAt: (px, py) => {
        if (context.store.get().held) return;
        const plot = getPlot();
        const pressable = context.options().onLinePress !== undefined;
        const name = pressable ? findNameAt(plot.names, px, py) : null;
        if (name !== null) {
          // A panel here would cover the very name the pointer is on.
          read(null, name);
          return;
        }
        const flag = findFlagAt(plot.flags, px, py);
        const stop = flag?.stop ?? findNearestSorted(plot.stops, columnToX(plot, px));
        // A flag stands on its line; pressing it holds its words instead of the line.
        const nearLine =
          pressable && flag === null ? findNearestLine(plot.lines, px, py, PRESS_DISTANCE) : null;
        read(stop, nearLine);
      },
      pressPlot: (press) => {
        const { held, nearLine } = context.store.get();
        const { onLinePress } = context.options();
        if (onLinePress === undefined) return;
        if (held) context.store.set({ held: false });
        else if (nearLine !== null) onLinePress(nearLine, press);
        else if (getActiveX() !== null) context.store.set({ held: true });
      },
      pressLine: (id, press) => {
        context.store.set({ held: false });
        context.options().onLinePress?.(id, press);
      },
    };
  },
  slots: (slot) => ({
    root: slot<BaseSlotProps, { readonly empty: boolean }>({
      state: (s) => ({ empty: !s.hasData }),
      attrs: (s) => ({
        'data-line-count': String(s.lineCount),
        ...(s.hasData ? {} : { 'data-empty': 'true' }),
      }),
    }),
    plotFrame: slot<BaseSlotProps, { readonly active: boolean }>({
      role: 'region',
      focus: 'tab-stop',
      keys: CHART_READING_KEYS,
      present: (s) => s.hasData,
      state: (s) => ({ active: s.activeX !== null }),
      attrs: (s, { api }) => ({
        'aria-label': api.describe(),
        ...(s.activeX !== null ? { 'data-active-x': String(s.activeX) } : {}),
        ...(s.held ? { 'data-held': 'true' } : {}),
      }),
      on: {
        keyDown: (event, { api }) =>
          handleChartReadingKey(event, api.getActiveX() !== null, {
            step: api.stepReading,
            first: api.readFirst,
            last: api.readLast,
            clear: api.clearReading,
          }),
        pointerMove: ({ localX, localY }, { api }) => {
          if (localX !== undefined && localY !== undefined) api.pointAt(localX, localY);
        },
        pointerDown: ({ localX, localY }, { api }) => {
          if (localX !== undefined && localY !== undefined) api.pointAt(localX, localY);
        },
        hoverChange: (hovered, { api }) => {
          if (!hovered) api.clearReading();
        },
        blur: ({ api }) => {
          api.clearReading();
        },
      },
      press: ({ api }, event) => {
        if (event?.source !== 'keyboard') api.pressPlot(event?.context);
      },
    }),
    lineName: slot<LineNameSlotProps, Record<string, never>>({
      role: 'button',
      focus: 'roving',
      props: { value: 'string', name: 'string' },
      keys: ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Home', 'End'],
      on: {
        keyDown: (event, { key, api }) => {
          api.roving.handleKeyDown(key, event);
        },
        focus: ({ key, api }) => {
          api.roving.handleItemFocus(key);
        },
      },
      attrs: (s, { key, props, api }) => ({
        tabindex: String(api.roving.tabIndexFor(s, key)),
        'aria-label': props.name,
      }),
      press: ({ key, api }, event) => {
        api.roving.handleItemFocus(key);
        api.pressLine(key, event?.context);
      },
    }),
    lineText: slot<LineIdProps, Record<string, never>>({ props: LINE_ID_SCHEMA }),
    nameLabel: slot<LineIdProps, Record<string, never>>({ props: LINE_ID_SCHEMA }),
    endValue: slot<LineIdProps, Record<string, never>>({ props: LINE_ID_SCHEMA }),
    legend: slot<BaseSlotProps, Record<string, never>>({
      role: 'group',
      present: (s) => s.hasData,
      attrs: (s) => ({ 'aria-label': s.label }),
    }),
    gapLabel: slot<LineIdProps, Record<string, never>>({ props: LINE_ID_SCHEMA }),
    guide: slot<BaseSlotProps, Record<string, never>>({
      role: 'presentation',
      attrs: () => ({ 'aria-hidden': 'true' }),
    }),
    event: slot<EventSlotProps, Record<string, never>>({
      role: 'img',
      props: { id: 'string', name: 'string' },
      attrs: (_s, { props }) => ({ 'aria-label': props.name }),
    }),
    empty: slot<BaseSlotProps, Record<string, never>>({
      role: 'status',
      present: (s) => !s.hasData,
      attrs: (s) => ({ 'aria-live': 'polite', 'aria-label': s.emptyLabel }),
    }),
  }),
  agent: {
    actions: ['setActiveX', 'stepReading', 'readFirst', 'readLast', 'clearReading', 'pressLine'],
  },
});

export type TrendChartPrimitiveInstance = ReturnType<typeof trendChartPrimitive.create>;

/** Renders lines compared over a stretch of time, with their names, gaps, flags, and a reading. */
export function renderTrendChart(
  context: KitRenderContext | undefined,
  options: TrendChartRenderOptions,
): NativeElement {
  const env = resolveRenderEnvironment(context);
  const { density, instance: explicitInstance, ...primitiveOptions } = options;
  const instance = mountPrimitive(trendChartPrimitive, primitiveOptions, env, explicitInstance);
  const { hasData, width, height, emptyLabel, nearLine } = instance.getState();
  const { tokens } = env;
  const shared: TrendRenderShared = { instance, context, density };
  const wrap = (children: readonly (NativeElement | null)[]): NativeElement =>
    renderPart({
      ...shared,
      part: instance.part('root'),
      container: 'column',
      styleOverride: { width },
      children,
    }) ?? div().id(options.id);

  if (!hasData) {
    return wrap([
      renderPart({
        ...shared,
        part: instance.part('empty'),
        container: 'column',
        styleOverride: { minHeight: height },
        children: [emptyLabel],
      }),
    ]);
  }

  const plot = instance.api.getPlot();
  const shapes = instance.api.getShapes(tokens);
  const activeX = instance.api.getActiveX();
  const raisedLine = nearLine ?? options.raisedLine ?? null;
  const raised = raisedLine === null ? undefined : shapes.raised.get(raisedLine);
  const surface = renderVectorSurface({
    id: `${options.id}-surface`,
    width,
    height,
    shapes: raised === undefined ? shapes.shapes : [...shapes.shapes, ...raised],
    reusePaths: true,
    overlayNodes: [
      ...renderAxisLabels(options, plot, tokens),
      ...renderGapLabels(shared, plot, tokens),
      ...renderFlagTargets(shared, plot),
      ...renderNames(shared, options, plot, raisedLine),
      ...(activeX === null ? [] : renderReading(shared, options, plot, shapes, activeX, tokens)),
    ],
  });
  const plotFrame = renderPart({
    ...shared,
    part: instance.part('plotFrame'),
    container: 'div',
    notifyOnActivation: true,
    styleOverride: { width, height, cursor: nearLine === null ? 'default' : 'pointer' },
    children: [surface],
  });
  return wrap([plotFrame, plot.legend ? renderLegend(shared, options, plot, shapes) : null]);
}

function buildTrendSlice(options: TrendChartOptions): TrendChartSlice {
  return {
    width: chartDimension(options.width, DEFAULT_WIDTH, MIN_WIDTH, MAX_WIDTH),
    height: chartDimension(options.height, DEFAULT_HEIGHT, MIN_HEIGHT, MAX_HEIGHT),
    hasData: hasTrendData(
      options.lines.map((line) => line.points),
      options.domain,
      options.gaps ?? [],
    ),
    lineCount: options.lines.length,
    label: options.label,
    emptyLabel: options.emptyLabel,
  };
}

function findNameAt(names: readonly LineNamePlacement[], px: number, py: number): string | null {
  const name = names.find(
    ({ left, width, centre }) =>
      px >= left && px <= left + width && Math.abs(py - centre) <= NAME_ROW_HEIGHT / 2,
  );
  return name?.id ?? null;
}

function renderAxisLabels(
  options: TrendChartRenderOptions,
  plot: TrendPlot,
  tokens: KitTokens,
): NativeElement[] {
  const { plot: box, yDomain, yLabels, domain } = plot;
  const bottom = box.y + box.height;
  const perUnit = box.height / (yDomain.max - yDomain.min);
  const rows = yDomain.ticks.map((value, index) =>
    renderChartAxisLabel(
      {
        id: `${options.id}-row-label-${index}`,
        text: yLabels[index] ?? '',
        left: 0,
        top: bottom - (value - yDomain.min) * perUnit - CHART_AXIS_LABEL_HEIGHT / 2,
        width: box.x - LABEL_SPACE,
        align: 'end',
      },
      tokens,
    ),
  );

  const named = options.ticks.filter(
    ({ value, label }) => label !== '' && value >= domain.min && value <= domain.max,
  );
  const width =
    Math.ceil(named.reduce((most, { label }) => Math.max(most, label.length), 1) * SMALL_CHAR) +
    LABEL_SPACE;
  const columns = pickEvenly(named, Math.floor(box.width / width)).map((tick) => {
    const wanted = xToColumn(plot, tick.value) - width / 2;
    return renderChartAxisLabel(
      {
        id: `${options.id}-tick-label-${tick.value}`,
        text: tick.label,
        left: Math.max(0, Math.min(plot.width - width, wanted)),
        top: bottom + LABEL_SPACE,
        width,
        align: 'center',
      },
      tokens,
    );
  });
  return [...rows, ...columns];
}

function renderGapLabels(
  shared: TrendRenderShared,
  { plot: box, width, gapBands }: TrendPlot,
  tokens: KitTokens,
): NativeElement[] {
  return gapBands.flatMap((band, index) => {
    if (band.label === undefined || band.label === '') return [];
    const labelWidth = Math.ceil(band.label.length * SMALL_CHAR) + tokens.space.s10;
    const left = (band.left + band.right - labelWidth) / 2;
    const node = renderPart({
      ...shared,
      part: shared.instance.part('gapLabel', { id: String(index) }),
      container: 'row',
      styleOverride: { width: labelWidth },
      children: [band.label],
    });
    return node === null
      ? []
      : [
          node
            .absolute()
            .left(Math.round(Math.max(0, Math.min(width - labelWidth, left))))
            .top(Math.round(box.y + tokens.space.s8)),
        ];
  });
}

/** Gives each flag a name for assistive technology; its text appears in the panel. */
function renderFlagTargets(shared: TrendRenderShared, plot: TrendPlot): NativeElement[] {
  return plot.flags.flatMap(({ event, x, y, tip, direction }, index) => {
    const node = renderPart({
      ...shared,
      part: shared.instance.part('event', {
        id: String(index),
        name: `${event.label}: ${event.detail}`,
      }),
      styleOverride: { width: FLAG_LENGTH, height: Math.round(y - tip) },
    });
    if (node === null) return [];
    const left = direction === 1 ? x : x - FLAG_LENGTH;
    return [node.absolute().left(Math.round(left)).top(Math.round(tip))];
  });
}

function renderNames(
  shared: TrendRenderShared,
  options: TrendChartRenderOptions,
  plot: TrendPlot,
  raisedLine: string | null,
): NativeElement[] {
  const indexOf = new Map(options.lines.map((line, index) => [line.id, index]));
  return plot.names.flatMap((at) => {
    const index = indexOf.get(at.id) ?? -1;
    const line = options.lines[index];
    if (line === undefined) return [];
    const value = plot.lines[index]?.valueText ?? '';
    // In the same letters, so that the name keeps its place.
    const lifted = line.id === raisedLine && line.emphasis === 'faint';
    const variant = lifted ? 'normal' : line.emphasis;
    const label = renderNameLabel(shared, line, variant);
    const aroundMark = 2 * markRoomOf(line);
    const node = renderName(shared, options, line, value, at.side, at.width, [
      label,
      at.side === 'around'
        ? div().id(`${options.id}-mark-room-${line.id}`).w(aroundMark).flex_none()
        : null,
      renderEndValue(shared, line, value, variant),
    ]);
    return node === null
      ? []
      : [
          node
            .absolute()
            .left(Math.round(at.left))
            .top(Math.round(at.centre - NAME_ROW_HEIGHT / 2)),
        ];
  });
}

function renderLegend(
  shared: TrendRenderShared,
  options: TrendChartRenderOptions,
  plot: TrendPlot,
  shapes: TrendShapes,
): NativeElement | null {
  return renderChartLegend({
    ...shared,
    part: shared.instance.part('legend'),
    children: options.lines.map((line, index) => {
      const value = plot.lines[index]?.valueText ?? '';
      return renderName(shared, options, line, value, 'legend', undefined, [
        renderVectorSurface({
          id: `${options.id}-legend-box-${line.id}`,
          width: CHART_TOOLTIP_MARK_SIZE,
          height: CHART_TOOLTIP_MARK_SIZE,
          shapes: shapes.legendMarks.get(line.id) ?? [],
          reusePaths: true,
        }).flex_none(),
        renderNameLabel(shared, line, line.emphasis),
        renderEndValue(shared, line, value, 'normal'),
      ]);
    }),
  });
}

function renderName(
  shared: TrendRenderShared,
  options: TrendChartRenderOptions,
  line: TrendLineInput,
  value: string,
  variant: LineNamePlacement['side'] | 'legend',
  width: number | undefined,
  children: readonly (NativeElement | null)[],
): NativeElement | null {
  const { instance } = shared;
  return renderPart({
    ...shared,
    part:
      options.onLinePress === undefined
        ? instance.part('lineText', { id: line.id })
        : instance.part('lineName', {
            value: line.id,
            name: value === '' ? line.label : `${line.label}, ${value}`,
          }),
    container: 'row',
    variant,
    notifyOnActivation: true,
    styleOverride: { width },
    children,
  });
}

function renderNameLabel(
  shared: TrendRenderShared,
  line: TrendLineInput,
  variant: TrendLineInput['emphasis'],
): NativeElement | null {
  return renderPart({
    ...shared,
    part: shared.instance.part('nameLabel', { id: line.id }),
    variant,
    styleOverride: variant === 'faint' ? undefined : { textColor: line.color },
    children: [line.label],
  });
}

function renderEndValue(
  shared: TrendRenderShared,
  line: TrendLineInput,
  value: string,
  variant: TrendLineInput['emphasis'],
): NativeElement | null {
  if (value === '') return null;
  return renderPart({
    ...shared,
    part: shared.instance.part('endValue', { id: line.id }),
    variant,
    styleOverride: line.emphasis === 'strong' ? { textColor: line.color } : undefined,
    children: [value],
  });
}

function renderReading(
  shared: TrendRenderShared,
  options: TrendChartRenderOptions,
  plot: TrendPlot,
  shapes: TrendShapes,
  x: number,
  tokens: KitTokens,
): NativeElement[] {
  const { instance, context } = shared;
  const { plot: box } = plot;
  const guide = renderPart({
    ...shared,
    part: instance.part('guide'),
    variant: instance.getState().held ? 'held' : 'moving',
    styleOverride: { height: Math.round(box.y + box.height) },
  });
  const marks = renderVectorSurface({
    id: `${options.id}-reading-marks`,
    width: plot.width,
    height: plot.height,
    shapes: instance.api.getReadingMarks(x, tokens),
    reusePaths: true,
  });
  const onRowPress = options.onLinePress === undefined ? undefined : instance.api.pressLine;
  const panel =
    options.reading === 'none'
      ? null
      : renderTrendReading(context, options, plot, shapes, x, onRowPress);
  const origin = tokens.space.s0;
  return [
    ...(guide === null
      ? []
      : [
          guide
            .absolute()
            .left(Math.round(xToColumn(plot, x)))
            .top(origin),
        ]),
    marks.absolute().left(origin).top(origin),
    ...(panel === null
      ? []
      : [
          panel.node
            .absolute()
            .left(Math.round(panel.placement.left))
            .top(Math.round(panel.placement.top)),
        ]),
  ];
}
