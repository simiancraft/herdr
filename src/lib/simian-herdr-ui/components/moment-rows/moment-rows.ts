/**
 * Headless `moment-rows` primitive and GPUI adapter renderer.
 *
 * Shows what happened when: a few named rows on one axis, each for one kind of
 * moment with a shape and color of its own. It stands under a line chart with the
 * same sides and the same axis. A mark stands at its place on the axis and never
 * beside it; moments at one place are one mark with a count. The pointer and the
 * keys read a place on the axis, which the caller puts in words.
 */

import { type Color, div, type NativeElement } from 'gpui-kit';
import {
  type KitRenderContext,
  mountPrimitive,
  renderPart,
  resolveRenderEnvironment,
} from '../../adapter/render-part.ts';
import { renderVectorSurface, type VectorShapeSpec } from '../../adapter/vector-canvas.ts';
import { type ChartMark, markOutlines } from '../../behaviors/mark-geometry.ts';
import {
  computeGapBands,
  findNearestSorted,
  stepSorted,
  type TrendGap,
  type TrendPixel,
  type TrendRange,
} from '../../behaviors/trend-geometry.ts';
import {
  type BaseSlotProps,
  definePrimitive,
  type PrimitiveBaseOptions,
} from '../../define-primitive.ts';
import type { KitTokens } from '../../skins/tokens.ts';
import {
  CHART_READING_KEYS,
  type ChartSides,
  chartDimension,
  createChartMemo,
  describeChart,
  gapShapes,
  handleChartReadingKey,
  pickEvenly,
  polylineShapes,
  renderChartAxisLabel,
} from '../chart-parts.ts';

export interface RowMoment {
  readonly id: string;
  /** Moments that are read together, as those of one hour, have the same place. */
  readonly x: number;
}

export interface MomentRow {
  readonly id: string;
  /** Stands above the line of the row, at its left end. */
  readonly label: string;
  /** One look for the whole row, so that two kinds never stand on one place. */
  readonly mark: ChartMark;
  readonly color: Color;
  /** Ascending in `x`. Pass the same array while the moments stay the same. */
  readonly moments: readonly RowMoment[];
}

export interface MomentRowsOptions extends PrimitiveBaseOptions {
  /** Names the rows for assistive technology. */
  readonly label: string;
  readonly domain: TrendRange;
  readonly ticks: readonly { readonly value: number; readonly label: string }[];
  readonly rows: readonly MomentRow[];
  /** The places that can be read, ascending; without them, the moments themselves. */
  readonly stops?: readonly number[] | undefined;
  readonly gaps?: readonly TrendGap[] | undefined;
  /** The room beside the axis, the same as that of the charts above. */
  readonly sides?: ChartSides | undefined;
  readonly width?: number | undefined;
  readonly rowHeight?: number | undefined;
  /** The place being read, held by the caller, so that several charts read the same place. */
  readonly activeX?: number | null | undefined;
  readonly onReadingChange?: ((x: number | null) => void) | undefined;
  /** Says what is at a place, for assistive technology. */
  readonly formatReading?: ((x: number) => string) | undefined;
}

export interface MomentRowsRenderOptions extends MomentRowsOptions {
  readonly id: string;
  readonly instance?: MomentRowsPrimitiveInstance | undefined;
}

export interface MomentRowsApi {
  readonly getPlot: () => MomentRowsPlot;
  readonly getShapes: (tokens: KitTokens) => readonly VectorShapeSpec[];
  /** The place being read, or `null`. */
  readonly getActiveX: () => number | null;
  readonly describe: () => string;
  readonly setActiveX: (x: number | null) => boolean;
  readonly stepReading: (delta: number) => boolean;
  readonly readFirst: () => boolean;
  readonly readLast: () => boolean;
  readonly clearReading: () => boolean;
  readonly pointAt: (px: number) => void;
}

/** One drawn mark: all moments of a row at one place. */
interface PlacedMark {
  readonly id: string;
  readonly px: number;
  readonly py: number;
  readonly mark: ChartMark;
  readonly color: Color;
  readonly count: number;
  /** Where the count starts; `null` when it stands in place of the mark for want of room. */
  readonly countPx: number | null;
}

export interface MomentRowsPlot {
  /** The left end of the axis and its length, in pixels. */
  readonly left: number;
  readonly length: number;
  readonly height: number;
  readonly marks: readonly PlacedMark[];
  readonly stops: readonly number[];
}

interface MomentRowsStoreState {
  readonly activeX: number | null;
  readonly label: string;
  readonly count: number;
  readonly width: number;
  readonly rowHeight: number;
}

type IdProps = BaseSlotProps & { readonly id: string };

const DEFAULT_WIDTH = 560;
const MIN_WIDTH = 200;
const MAX_WIDTH = 1400;
const DEFAULT_ROW = 38;
const MIN_ROW = 30;
const MAX_ROW = 80;
const AXIS_HEIGHT = 24;
const MARK_RADIUS = 5;
/** The line of a row, from its lower edge. */
const LINE_FROM_BOTTOM = 10;
const LABEL_HEIGHT = 16;
/** From the middle of a mark to its count. */
const COUNT_LEFT = 8;
const SMALL_CHAR = 6.7;
const TICK_GAP = 6;
const DEFAULT_SIDES: ChartSides = { left: 26, right: 16 };
const ID_SCHEMA = { id: 'string' } as const;

export const momentRowsPrimitive = definePrimitive({
  name: 'moment-rows',
  controlled: [],
  options: {
    label: 'string',
    domain: 'value',
    ticks: 'list',
    rows: 'list',
    stops: 'list',
    gaps: 'list',
    sides: 'value',
    width: 'number',
    rowHeight: 'number',
    activeX: 'value',
    onReadingChange: 'callback',
    formatReading: 'callback',
  },
  state: (options: MomentRowsOptions): MomentRowsStoreState => ({
    ...buildSlice(options),
    activeX: options.activeX ?? null,
  }),
  sync: (
    options: MomentRowsOptions,
    current: MomentRowsStoreState,
  ): Partial<MomentRowsStoreState> => ({
    ...buildSlice(options),
    activeX: options.activeX === undefined ? current.activeX : options.activeX,
  }),
  api: (context): MomentRowsApi => {
    const keepPlot = createChartMemo<MomentRowsPlot>();
    const keepShapes = createChartMemo<readonly VectorShapeSpec[]>();

    const getPlot = (): MomentRowsPlot => {
      const { width, rowHeight } = context.store.get();
      const { rows, domain, stops, sides } = context.options();
      return keepPlot(
        [
          width,
          rowHeight,
          domain.min,
          domain.max,
          stops,
          sides?.left,
          sides?.right,
          ...rows.flatMap((row) => [row.mark, row.color, row.moments]),
        ],
        () => buildPlot(context.options(), width, rowHeight),
      );
    };
    const getActiveX = (): number | null => {
      const { activeX } = context.store.get();
      return activeX === null ? null : findNearestSorted(getPlot().stops, activeX);
    };
    const read = (next: number | null): boolean => {
      const before = getActiveX();
      context.store.set({ activeX: next });
      if (next === before) return false;
      context.options().onReadingChange?.(next);
      return true;
    };
    const readAt = (at: number): boolean => read(getPlot().stops.at(at) ?? null);

    return {
      getPlot,
      getShapes: (tokens) => {
        const { rowHeight } = context.store.get();
        const { ticks, gaps } = context.options();
        const plot = getPlot();
        return keepShapes(
          [
            plot,
            tokens,
            ...ticks.map((tick) => tick.value),
            ...(gaps ?? []).flatMap((gap) => [gap.from, gap.to]),
          ],
          () => buildShapes(context.options(), plot, rowHeight, tokens),
        );
      },
      getActiveX,
      describe: () => {
        const { label, count } = context.store.get();
        const x = getActiveX();
        const reading = x === null ? '' : (context.options().formatReading?.(x) ?? '');
        return describeChart(label, count, ['mark', 'marks'], reading);
      },
      setActiveX: (x) => read(x === null ? null : findNearestSorted(getPlot().stops, x)),
      stepReading: (delta) => read(stepSorted(getPlot().stops, getActiveX(), delta)),
      readFirst: () => readAt(0),
      readLast: () => readAt(-1),
      clearReading: () => read(null),
      pointAt: (px) => {
        const { left, length, stops } = getPlot();
        const { min, max } = context.options().domain;
        read(findNearestSorted(stops, min + ((px - left) / length) * (max - min)));
      },
    };
  },
  slots: (slot) => ({
    root: slot<BaseSlotProps, Record<string, never>>({}),
    plot: slot<BaseSlotProps, { readonly active: boolean }>({
      role: 'region',
      focus: 'tab-stop',
      keys: CHART_READING_KEYS,
      state: (s) => ({ active: s.activeX !== null }),
      attrs: (_s, { api }) => ({ 'aria-label': api.describe() }),
      on: {
        keyDown: (event, { api }) =>
          handleChartReadingKey(event, api.getActiveX() !== null, {
            step: api.stepReading,
            first: api.readFirst,
            last: api.readLast,
            clear: api.clearReading,
          }),
        pointerMove: ({ localX }, { api }) => {
          if (localX !== undefined) api.pointAt(localX);
        },
        pointerDown: ({ localX }, { api }) => {
          if (localX !== undefined) api.pointAt(localX);
        },
        hoverChange: (hovered, { api }) => {
          if (!hovered) api.clearReading();
        },
        blur: ({ api }) => {
          api.clearReading();
        },
      },
    }),
    rowLabel: slot<IdProps, Record<string, never>>({ props: ID_SCHEMA }),
    count: slot<IdProps, Record<string, never>>({ props: ID_SCHEMA }),
    guide: slot<BaseSlotProps, Record<string, never>>({
      role: 'presentation',
      attrs: () => ({ 'aria-hidden': 'true' }),
    }),
  }),
  agent: { actions: ['setActiveX', 'stepReading', 'readFirst', 'readLast', 'clearReading'] },
});

type MomentRowsPrimitiveInstance = ReturnType<typeof momentRowsPrimitive.create>;

/** The height of so many rows with the axis under them. */
export function momentRowsHeight(rows: number, rowHeight = DEFAULT_ROW): number {
  return rows * chartDimension(rowHeight, DEFAULT_ROW, MIN_ROW, MAX_ROW) + AXIS_HEIGHT;
}

/** Renders named rows of marks on one axis, with the place being read. */
export function renderMomentRows(
  context: KitRenderContext | undefined,
  options: MomentRowsRenderOptions,
): NativeElement {
  const env = resolveRenderEnvironment(context);
  const { instance: explicitInstance, ...primitiveOptions } = options;
  const instance = mountPrimitive(momentRowsPrimitive, primitiveOptions, env, explicitInstance);
  const { tokens } = env;
  const { width, rowHeight } = instance.getState();
  const plot = instance.api.getPlot();
  const shared = { instance, context };
  const labels = options.rows.map(({ id, label }, index) =>
    renderPart({
      ...shared,
      part: instance.part('rowLabel', { id }),
      styleOverride: { width: plot.length, height: LABEL_HEIGHT },
      children: [label],
    })
      ?.absolute()
      .left(plot.left)
      .top(index * rowHeight),
  );
  const counts = plot.marks.flatMap(({ id, px, py, count, countPx }) =>
    count < 2
      ? []
      : [
          renderPart({
            ...shared,
            part: instance.part('count', { id }),
            children: [String(count)],
          })
            ?.absolute()
            .left(Math.round(countPx ?? px - digitsWidth(count) / 2))
            .top(Math.round(py - LABEL_HEIGHT / 2)),
        ],
  );
  const activeX = instance.api.getActiveX();
  const guide =
    activeX === null
      ? null
      : renderPart({
          ...shared,
          part: instance.part('guide'),
          styleOverride: { height: plot.height - AXIS_HEIGHT },
        })
          ?.absolute()
          .left(Math.round(pixelOf(activeX, options.domain, plot)))
          .top(tokens.space.s0);
  const area = renderPart({
    ...shared,
    part: instance.part('plot'),
    container: 'div',
    notifyOnActivation: true,
    styleOverride: { width, height: plot.height },
    children: [
      renderVectorSurface({
        id: `${options.id}-surface`,
        width,
        height: plot.height,
        shapes: instance.api.getShapes(tokens),
        reusePaths: true,
      }),
      ...labels,
      ...counts,
      ...renderTicks(options, plot, width, tokens),
      guide,
    ],
  });
  return (
    renderPart({
      ...shared,
      part: instance.part('root'),
      container: 'column',
      styleOverride: { width },
      children: [area],
    }) ?? div().id(options.id)
  );
}

function buildSlice(options: MomentRowsOptions): Omit<MomentRowsStoreState, 'activeX'> {
  const { min, max } = options.domain;
  return {
    label: options.label,
    count: options.rows.reduce(
      (sum, { moments }) => sum + moments.filter(({ x }) => x >= min && x <= max).length,
      0,
    ),
    width: chartDimension(options.width, DEFAULT_WIDTH, MIN_WIDTH, MAX_WIDTH),
    rowHeight: chartDimension(options.rowHeight, DEFAULT_ROW, MIN_ROW, MAX_ROW),
  };
}

function buildPlot(options: MomentRowsOptions, width: number, rowHeight: number): MomentRowsPlot {
  const { rows, domain } = options;
  const { left, right } = options.sides ?? DEFAULT_SIDES;
  const axis = { left, length: Math.max(1, width - left - right) };
  const inside = ({ x }: RowMoment): boolean => x >= domain.min && x <= domain.max;
  const shown = rows.map(({ moments }) => moments.filter(inside));
  return {
    ...axis,
    height: rows.length * rowHeight + AXIS_HEIGHT,
    marks: rows.flatMap((row, index) =>
      placeMarks(
        { ...row, moments: shown[index] ?? [] },
        (index + 1) * rowHeight - LINE_FROM_BOTTOM,
        width,
        (x) => pixelOf(x, domain, axis),
      ),
    ),
    stops:
      options.stops?.filter((x) => x >= domain.min && x <= domain.max) ??
      [...new Set(shown.flat().map(({ x }) => x))].sort((a, b) => a - b),
  };
}

// The place tells when it happened, so a mark is never moved to find room, only counted.
function placeMarks(
  { moments, mark, color }: MomentRow,
  py: number,
  width: number,
  toPixel: (x: number) => number,
): PlacedMark[] {
  const places = new Map<number, { readonly id: string; count: number }>();
  for (const { id, x } of moments) {
    const px = toPixel(x);
    const place = places.get(px);
    if (place === undefined) places.set(px, { id, count: 1 });
    else place.count += 1;
  }
  const at = [...places.keys()];
  return [...places].map(([px, { id, count }], index) => {
    const next = at[index + 1];
    const room = next === undefined ? width : next - MARK_RADIUS;
    const countPx = px + COUNT_LEFT;
    const hasRoom = count < 2 || countPx + digitsWidth(count) <= room;
    return { id, px, py, mark, color, count, countPx: hasRoom ? countPx : null };
  });
}

function digitsWidth(count: number): number {
  return String(count).length * SMALL_CHAR;
}

function pixelOf(
  x: number,
  { min, max }: TrendRange,
  { left, length }: Pick<MomentRowsPlot, 'left' | 'length'>,
): number {
  return left + (max > min ? ((x - min) / (max - min)) * length : 0);
}

function buildShapes(
  options: MomentRowsOptions,
  plot: MomentRowsPlot,
  rowHeight: number,
  tokens: KitTokens,
): readonly VectorShapeSpec[] {
  const id = options.id ?? '';
  const { left, length } = plot;
  const bottom = plot.height - AXIS_HEIGHT;
  const rule = { strokeColor: tokens.colors.rule, strokeWidth: tokens.stroke.hairline };
  const box = { x: left, width: length };
  return [
    ...gapShapes(
      `${id}-gaps`,
      computeGapBands(options.gaps ?? [], options.domain, box),
      0,
      bottom,
      tokens,
    ),
    ...polylineShapes(
      `${id}-ticks`,
      visibleTicks(options).map(({ value }): readonly TrendPixel[] => {
        const px = pixelOf(value, options.domain, plot);
        return [
          [px, 0],
          [px, bottom],
        ];
      }),
      rule,
    ),
    ...polylineShapes(
      `${id}-lines`,
      options.rows.map((_row, index): readonly TrendPixel[] => {
        const y = (index + 1) * rowHeight - LINE_FROM_BOTTOM;
        return [
          [left, y],
          [left + length, y],
        ];
      }),
      rule,
    ),
    ...plot.marks.flatMap(({ id: markId, px, py, mark, color, countPx }) =>
      (countPx === null ? [] : markOutlines(mark, px, py, MARK_RADIUS)).map((outline, at) => ({
        id: `${id}-mark-${markId}-${at}`,
        points: outline.points,
        closed: true,
        fill: outline.solid ? color : tokens.colors.well,
        ...(outline.solid ? {} : { strokeColor: color, strokeWidth: outline.border * MARK_RADIUS }),
      })),
    ),
  ];
}

function visibleTicks({ ticks, domain }: MomentRowsOptions) {
  return ticks.filter(({ value }) => value >= domain.min && value <= domain.max);
}

function renderTicks(
  options: MomentRowsRenderOptions,
  plot: MomentRowsPlot,
  width: number,
  tokens: KitTokens,
): NativeElement[] {
  const named = visibleTicks(options).filter(({ label }) => label !== '');
  const longest = named.reduce((most, { label }) => Math.max(most, label.length), 1);
  const room = Math.ceil(longest * SMALL_CHAR) + TICK_GAP;
  return pickEvenly(named, Math.floor(plot.length / room)).map(({ value, label }) =>
    renderChartAxisLabel(
      {
        id: `${options.id}-tick-label-${value}`,
        text: label,
        left: Math.max(0, Math.min(width - room, pixelOf(value, options.domain, plot) - room / 2)),
        top: plot.height - AXIS_HEIGHT + TICK_GAP,
        width: room,
        align: 'center',
      },
      tokens,
    ),
  );
}
