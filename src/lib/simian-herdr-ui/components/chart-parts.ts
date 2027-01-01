/**
 * The frame of a chart, which is everything besides its own marks: sizes and
 * the plot box, the header, the datum a reader is at, the ways to another one
 * and the keys for them, the spoken label, rules, axis labels and
 * their thinning, vertex markers, the legend, tooltip rows, kept geometry, and plain numbers.
 *
 * What only `line-chart` and `area-chart` share is in `point-chart-parts.ts`.
 */

import { h_flex, v_flex } from 'gpui-base';
import { type Color, div, type NativeElement } from 'gpui-kit';
import { type RenderPartOptions, renderPart } from '../adapter/render-part.ts';
import type { VectorShapeSpec } from '../adapter/vector-canvas.ts';
import type { ChartSeriesColorKey } from '../behaviors/series-look.ts';
import {
  computeHatchLines,
  type TrendGapBand,
  type TrendPixel,
} from '../behaviors/trend-geometry.ts';
import type { ChartPlotBox } from '../behaviors/value-axis.ts';
import type { BaseSlotProps } from '../define-primitive.ts';
import type { HandledKey } from '../roles.ts';
import { HEADING_FONT, type KitTokens, READOUT_FONT } from '../skins/tokens.ts';
import { type ChangeDetails, type ChangeDispatchOptions, createChangeDetails } from '../store.ts';
import type { ChartTooltipSeriesRow } from './chart-tooltip/chart-tooltip.ts';

export interface ChartMargins {
  readonly left: number;
  readonly right: number;
  readonly top: number;
  readonly bottom: number;
}

/** What a caller says about the frame of a chart. */
export interface ChartFrameOptions {
  readonly title?: string | undefined;
  readonly subtitle?: string | undefined;
  readonly unit?: string | undefined;
  readonly showLegend?: boolean | undefined;
  readonly showTooltip?: boolean | undefined;
  readonly emptyLabel?: string | undefined;
  readonly formatValue?: ((value: number) => string) | undefined;
}

export interface ChartFrameState {
  readonly hasData: boolean;
  readonly showLegend: boolean;
  readonly showTooltip: boolean;
  readonly title: string;
  readonly emptyLabel: string;
}

/** The chart whose frame is drawn, and the parts of the frame it has. */
export interface ChartFrame<Slot extends string = 'root' | 'empty' | 'plotFrame' | 'tooltipSlot'>
  extends Pick<RenderPartOptions, 'context' | 'density'> {
  readonly id: string;
  readonly instance: RenderPartOptions['instance'] & {
    readonly part: (slot: Slot) => RenderPartOptions['part'];
  };
}

export type ChartLegendItemProps = BaseSlotProps & {
  readonly id: string;
  readonly colorKey?: string | undefined;
};
/** The room left and right of a plot. */
export type ChartSides = Pick<ChartMargins, 'left' | 'right'>;

/** The moves of a reader along a chart. Each returns whether anything changed. */
export interface ChartReadingMoves {
  readonly step: (delta: number) => boolean;
  readonly first: () => boolean;
  readonly last: () => boolean;
  readonly clear: () => boolean;
}

type ChartKeyDetails = ChangeDispatchOptions<'arrow-key' | 'home-key' | 'end-key' | 'escape-key'>;

/** The moves of a reader from one datum to another, each told which key caused it. */
export interface ChartDatumMoves {
  readonly step: (delta: number, details: ChartKeyDetails) => boolean;
  readonly first: (details: ChartKeyDetails) => boolean;
  readonly last: (details: ChartKeyDetails) => boolean;
  readonly clear: (details: ChartKeyDetails) => boolean;
}

/** What moved the reader of a chart from one datum to another. */
export type ChartDatumReason =
  | 'arrow-key'
  | 'home-key'
  | 'end-key'
  | 'escape-key'
  | 'pointer-move'
  | 'pointer-press'
  | 'reset'
  | 'imperative';

/**
 * Where a chart keeps its active datum. Each chart has its own name for it: a category, a slice, an
 * axis, or a ring.
 */
export interface ChartDatumPlace<Reason extends string> {
  /** `count` is 0 while the chart has nothing to show. */
  readonly read: () => {
    readonly active: number | null;
    readonly initial: number | null;
    readonly count: number;
  };
  readonly isControlled: () => boolean;
  readonly report: (index: number | null, details: ChangeDetails<Reason>) => void;
  readonly keep: (index: number | null) => void;
  /** The first follows the last, as on a circle. */
  readonly around?: boolean | undefined;
}

/** The ways to another active datum. Each returns whether it changed. */
export interface ChartDatum<Reason extends string> {
  readonly set: (index: number | null, details?: ChangeDispatchOptions<Reason>) => boolean;
  readonly step: (delta: number, details?: ChangeDispatchOptions<Reason>) => boolean;
  readonly first: (details?: ChangeDispatchOptions<Reason>) => boolean;
  readonly last: (details?: ChangeDispatchOptions<Reason>) => boolean;
  readonly clear: (details?: ChangeDispatchOptions<Reason>) => boolean;
  readonly point: (index: number, reason: 'pointer-move' | 'pointer-press') => boolean;
  readonly reset: () => boolean;
}

/** How a series, a slice, or a ring is told from the others. */
export interface ChartSeriesIdentity {
  readonly id: string;
  readonly label: string;
  readonly seriesIndex: number;
  readonly colorKey: ChartSeriesColorKey;
  readonly marker: string;
}

export interface ChartSwatchSize {
  readonly width: number;
  readonly height: number;
}

export type ChartNumberFormat = (value: number) => string;

export interface ChartAxisLabel {
  readonly id: string;
  readonly text: string;
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly align: 'start' | 'center' | 'end';
  /** Muted without one. */
  readonly color?: Color | undefined;
}

/** A word at a place on an axis, such as a tick or a category. */
export interface ChartPlaceLabel {
  readonly id: string;
  readonly text: string;
  readonly at: number;
  /** Muted without one. */
  readonly color?: Color | undefined;
}

export interface ChartTick {
  readonly value: number;
  readonly label: string;
}

export interface TickLabelOptions {
  /** Where a value lies across the surface. */
  readonly placeOf: (value: number) => number;
  readonly plotWidth: number;
  readonly surfaceWidth: number;
  readonly top: number;
}

export interface LabelsBelowOptions {
  readonly plotBox: ChartPlotBox;
  readonly surfaceWidth: number;
  readonly width: number;
  /**
   * The first word starts and the last one ends at its own place, or at the edge of the plot, where
   * the places are the middles of bands.
   */
  readonly ends: 'place' | 'plot';
  readonly tokens: KitTokens;
}

export interface ChartGuideOptions {
  readonly id: string;
  readonly plotBox: ChartPlotBox;
  /** The axis the values stand on. */
  readonly valueAxis: 'x' | 'y';
  readonly ticks: readonly number[];
  /** The place on the other axis that is being read. */
  readonly readingAt: number | undefined;
  readonly readingId: string;
  readonly tokens: KitTokens;
}

export interface SeriesLegendOptions
  extends Pick<RenderPartOptions, 'instance' | 'context' | 'density'> {
  readonly instance: RenderPartOptions['instance'] & {
    readonly part: (
      slot: 'legend' | 'legendItem',
      props?: { readonly id: string; readonly colorKey: string },
    ) => RenderPartOptions['part'];
  };
  readonly id: string;
  readonly series: readonly ChartSeriesIdentity[];
  readonly swatch: ChartSwatchSize;
  readonly tokens: KitTokens;
}

export const CHART_READING_KEYS: readonly HandledKey[] = [
  'ArrowRight',
  'ArrowLeft',
  'Home',
  'End',
  'Escape',
];

export const CHART_AXIS_LABEL_HEIGHT = 14;

/** Steps for data in a row from left to right. */
export const SIDEWAYS_STEPS: ReadonlyMap<string, 1 | -1> = new Map([
  ['ArrowRight', 1],
  ['ArrowLeft', -1],
]);

/** Steps for data around a circle or from top to bottom, where down also means next. */
export const ALL_ARROW_STEPS: ReadonlyMap<string, 1 | -1> = new Map([
  ...SIDEWAYS_STEPS,
  ['ArrowDown', 1],
  ['ArrowUp', -1],
]);

export const CHART_LEGEND_SLOT = {
  role: 'list',
  present: (s: ChartFrameState) => s.hasData && s.showLegend,
} as const;

/** An item that only names a series; one that can be pressed has its own slot. */
export const CHART_LEGEND_ITEM_SLOT = {
  role: 'listitem',
  props: { id: 'string', colorKey: 'string' },
  attrs: (_s: object, { props }: { readonly props: ChartLegendItemProps }) => ({
    ...(props.colorKey ? { 'data-series-color': props.colorKey } : {}),
  }),
} as const;

/** The sentence that stands in place of a chart without data. */
export const CHART_EMPTY_SLOT = {
  role: 'status',
  present: (s: Pick<ChartFrameState, 'hasData'>) => !s.hasData,
  attrs: (s: Pick<ChartFrameState, 'emptyLabel'>) => ({
    'aria-live': 'polite' as const,
    'aria-label': s.emptyLabel,
  }),
} as const;

const VERTEX_MARKER_SIZE = 12;
const LABELS_BELOW_GAP = 6;
/** A character of a tick label, and the space to the next label. */
const TICK_CHAR = 6.7;
const TICK_LABEL_SPACE = 6;
const READING_DASH: readonly number[] = [3, 3];
const HATCH_SPACING = 6;
const GAP_EDGE_DASH: readonly number[] = [3, 3];

/** Rounds a requested size and keeps it inside its limits; an unusable one gives the fallback. */
export function chartDimension(
  raw: number | undefined,
  fallback: number,
  min: number,
  max: number = Number.POSITIVE_INFINITY,
): number {
  if (raw === undefined || !Number.isFinite(raw)) return fallback;
  return Math.min(max, Math.max(min, Math.round(raw)));
}

/** Returns the index of an item that exists, or `null` when nothing is read. */
export function chartIndex(index: number | null | undefined, count: number): number | null {
  if (index === null || index === undefined || !Number.isFinite(index) || count <= 0) return null;
  return Math.min(count - 1, Math.max(0, Math.trunc(index)));
}

/** Returns what the frame shows; a caller who says nothing gets a legend and a tooltip. */
export function chartFrameState(
  options: ChartFrameOptions,
  hasData: boolean,
  noDataLabel: string,
): ChartFrameState {
  return {
    hasData,
    showLegend: options.showLegend !== false,
    showTooltip: options.showTooltip !== false,
    title: options.title ?? '',
    emptyLabel: options.emptyLabel || noDataLabel,
  };
}

/** The slot of the tooltip, which is there while `active` finds a datum being read. */
export function chartTooltipSlot<State extends ChartFrameState>(
  active: (state: State) => number | null,
) {
  return {
    present: (s: State) => s.hasData && s.showTooltip && active(s) !== null,
    state: (s: State) => ({ open: active(s) !== null }),
  };
}

/** The box between the margins, at least one pixel in each direction. */
export function chartPlotBox(width: number, height: number, margins: ChartMargins): ChartPlotBox {
  return {
    x: margins.left,
    y: margins.top,
    width: Math.max(1, width - margins.left - margins.right),
    height: Math.max(1, height - margins.top - margins.bottom),
  };
}

/** Builds the spoken label of a chart: its name, what it holds, and what is being read. */
export function describeChart(
  name: string,
  count: number,
  [one, many]: readonly [one: string, many: string],
  reading?: string | undefined,
): string {
  const holds = `${count} ${count === 1 ? one : many}`;
  return [name, holds, reading].filter((part) => part !== undefined && part !== '').join(', ');
}

/** Says which datum is being read, or nothing when it has no name. */
export function describeActiveDatum(kind: string, label: string | undefined): string | undefined {
  return label ? `active ${kind} ${label}` : undefined;
}

/** Moves the reader with the arrow keys, Home, and End; Escape clears a reading and is left alone without one. */
export function handleChartReadingKey(
  event: { readonly key: string; readonly stopPropagation: () => void },
  reading: boolean,
  moves: ChartReadingMoves,
): void {
  if (event.key === 'ArrowRight') moves.step(1);
  else if (event.key === 'ArrowLeft') moves.step(-1);
  else if (event.key === 'Home') moves.first();
  else if (event.key === 'End') moves.last();
  else if (event.key === 'Escape' && reading) moves.clear();
  else return;
  event.stopPropagation();
}

/**
 * Moves the active datum of a chart. The change callback hears of a move
 * before it happens and may cancel it, and a controlled chart leaves the move
 * to its caller.
 */
export function createChartDatum<Extra extends string = never>(
  place: ChartDatumPlace<ChartDatumReason | Extra>,
): ChartDatum<ChartDatumReason | Extra> {
  type Reason = ChartDatumReason | Extra;
  const commit = (
    wanted: number | null,
    usual: Reason,
    { reason = usual, source }: ChangeDispatchOptions<Reason> = {},
  ): boolean => {
    const { active, count } = place.read();
    const next = chartIndex(wanted, count);
    if (next === active) return false;
    const details = createChangeDetails(reason, source);
    place.report(next, details);
    if (details.canceled) return false;
    if (!place.isControlled()) place.keep(next);
    return true;
  };
  return {
    set: (index, details) => commit(index, 'imperative', details),
    step: (delta, details) => {
      const { active, count } = place.read();
      const step = Math.trunc(delta);
      if (count <= 0 || step === 0) return false;
      let next = step > 0 ? 0 : count - 1;
      if (active !== null) {
        next = active + step;
        next = place.around
          ? ((next % count) + count) % count
          : Math.min(count - 1, Math.max(0, next));
      }
      return commit(next, 'arrow-key', details);
    },
    first: (details) => commit(0, 'home-key', details),
    last: (details) => commit(place.read().count - 1, 'end-key', details),
    clear: (details) => commit(null, 'escape-key', details),
    point: (index, reason) => commit(index, reason, { source: 'pointer' }),
    reset: () =>
      !place.isControlled() && commit(place.read().initial, 'reset', { source: 'programmatic' }),
  };
}

/**
 * Moves the active datum with the arrows in `steps`, Home, and End; Escape
 * clears one and is left alone without one. Unlike `handleChartReadingKey`, it
 * stops the event before the move, so a change callback that throws still
 * keeps the key from the elements around the chart.
 */
export function handleChartDatumKey(
  event: { readonly key: string; readonly stopPropagation: () => void },
  active: boolean,
  steps: ReadonlyMap<string, 1 | -1>,
  moves: ChartDatumMoves,
): void {
  const step = steps.get(event.key);
  if (step !== undefined) {
    event.stopPropagation();
    moves.step(step, { reason: 'arrow-key', source: 'keyboard' });
  } else if (event.key === 'Home') {
    event.stopPropagation();
    moves.first({ reason: 'home-key', source: 'keyboard' });
  } else if (event.key === 'End') {
    event.stopPropagation();
    moves.last({ reason: 'end-key', source: 'keyboard' });
  } else if (event.key === 'Escape' && active) {
    event.stopPropagation();
    moves.clear({ reason: 'escape-key', source: 'keyboard' });
  }
}

/**
 * Keeps at most `maxCount` items with both ends: every second, every third, and
 * so on where that comes out even, otherwise as evenly as whole places allow.
 */
export function pickEvenly<Item>(items: readonly Item[], maxCount: number): readonly Item[] {
  const slots = Math.max(2, Math.floor(maxCount));
  if (items.length <= slots) return items;
  const last = items.length - 1;
  for (let step = 2; last / step + 1 >= slots / 2; step += 1) {
    if (last % step === 0 && last / step + 1 <= slots) {
      return items.filter((_item, index) => index % step === 0);
    }
  }
  return pickSpread(items, slots);
}

/**
 * Keeps `maxCount` items, both ends among them, as far apart as whole places
 * allow. It fills every place, where `pickEvenly` rather keeps fewer items at
 * one regular distance.
 */
export function pickSpread<Item>(items: readonly Item[], maxCount: number): readonly Item[] {
  if (items.length <= maxCount) return items;
  const slots = Math.max(2, maxCount);
  const last = items.length - 1;
  const picked = new Set<number>();
  for (let i = 0; i < slots; i += 1) picked.add(Math.round((i * last) / (slots - 1)));
  return items.filter((_item, index) => picked.has(index));
}

/**
 * Keeps the last value built for a key, so geometry and vector paths are made
 * again only when something in the key changed. Keys compare item by item.
 */
export function createChartMemo<Value extends object>(): (
  key: readonly unknown[],
  build: () => Value,
) => Value {
  let lastKey: readonly unknown[] = [];
  let value: Value | null = null;
  return (key, build) => {
    if (
      value === null ||
      key.length !== lastKey.length ||
      key.some((item, index) => item !== lastKey[index])
    ) {
      value = build();
      lastKey = key;
    }
    return value;
  };
}

/** Writes a number with at most two decimals. */
export function formatChartNumber(value: number): string {
  return String(Number.isInteger(value) ? value : Math.round(value * 100) / 100);
}

/** Writes a value the way the caller asked for, or as a plain number. */
export function formatChartValue(
  value: number,
  formatValue: ChartNumberFormat | undefined,
): string {
  return formatValue !== undefined ? formatValue(value) : formatChartNumber(value);
}

/** Makes a tooltip row for every series; a value that is not known stays `null`. */
export function buildSeriesRows(
  series: readonly ChartSeriesIdentity[],
  readValue: (index: number) => number | null | undefined,
  unit: string | undefined,
  format: ChartNumberFormat,
): ChartTooltipSeriesRow[] {
  return series.map(({ id, label, seriesIndex, colorKey, marker }, index) => {
    const value = readValue(index) ?? null;
    return {
      id,
      label,
      value: value !== null && Number.isFinite(value) ? format(value) : null,
      unit,
      seriesIndex,
      colorKey,
      marker,
    };
  });
}

/** Makes one shape of all polylines with the same look, and none without a polyline. */
export function polylineShapes(
  id: string,
  polylines: readonly (readonly TrendPixel[])[],
  look: Pick<VectorShapeSpec, 'strokeColor' | 'strokeOpacity' | 'strokeWidth' | 'dashArray'>,
): VectorShapeSpec[] {
  const [points, ...moreLines] = polylines;
  return points === undefined ? [] : [{ id, points, moreLines, ...look }];
}

/** Makes a rule at every tick, and a dashed line across them at the place being read. */
export function chartGuides(options: ChartGuideOptions): VectorShapeSpec[] {
  const { id, plotBox, valueAxis, ticks, readingAt, readingId, tokens } = options;
  const { x, y } = plotBox;
  const right = x + plotBox.width;
  const bottom = y + plotBox.height;
  const level = (at: number): readonly TrendPixel[] => [
    [x, at],
    [right, at],
  ];
  const upright = (at: number): readonly TrendPixel[] => [
    [at, y],
    [at, bottom],
  ];
  const [rule, reading] = valueAxis === 'y' ? [level, upright] : [upright, level];
  const strokeWidth = tokens.stroke.hairline;
  const shapes: VectorShapeSpec[] = ticks.map((at, index) => ({
    id: `${id}-grid-${index}`,
    points: rule(at),
    strokeColor: tokens.colors.rule,
    strokeWidth,
  }));
  if (readingAt !== undefined) {
    shapes.push({
      id: `${id}-${readingId}`,
      points: reading(readingAt),
      strokeColor: tokens.colors.accent,
      strokeWidth,
      dashArray: READING_DASH,
    });
  }
  return shapes;
}

/** Hatches the stretches of an axis about which nothing is known. */
export function gapShapes(
  id: string,
  bands: readonly TrendGapBand[],
  top: number,
  bottom: number,
  tokens: KitTokens,
): VectorShapeSpec[] {
  const strokeWidth = tokens.stroke.hairline;
  return [
    ...polylineShapes(
      `${id}-hatch`,
      bands.flatMap(({ left, right }) =>
        computeHatchLines(left, right, top, bottom, HATCH_SPACING),
      ),
      { strokeColor: tokens.colors.rule, strokeWidth },
    ),
    ...polylineShapes(
      `${id}-edges`,
      bands.flatMap(({ left, right }) =>
        [left, right].map((x): readonly TrendPixel[] => [
          [x, top],
          [x, bottom],
        ]),
      ),
      { strokeColor: tokens.colors.muted, strokeWidth, dashArray: GAP_EDGE_DASH },
    ),
  ];
}

/** Stacks what a chart consists of, from its header to its tooltip. */
export function renderChartRoot(
  frame: ChartFrame<'root'>,
  children: readonly (NativeElement | null)[],
  styleOverride?: RenderPartOptions['styleOverride'],
): NativeElement {
  const part = frame.instance.part('root');
  return (
    renderPart({ ...frame, part, container: 'column', styleOverride, children }) ??
    div().id(frame.id)
  );
}

/** Draws the sentence in place of a chart without data. */
export function renderChartEmpty(
  frame: ChartFrame<'empty'>,
  label: string,
  styleOverride?: RenderPartOptions['styleOverride'],
): NativeElement | null {
  const part = frame.instance.part('empty');
  return renderPart({ ...frame, part, container: 'column', styleOverride, children: [label] });
}

/** Draws the part that takes the pointer and the keys, around the surface with the marks. */
export function renderChartPlot(
  frame: ChartFrame<'plotFrame'>,
  surface: NativeElement,
  focused: boolean | undefined,
  size: { readonly width: number; readonly height: number },
): NativeElement | null {
  const part = frame.instance.part('plotFrame');
  return renderPart({
    ...frame,
    part,
    container: 'div',
    focused,
    styleOverride: size,
    children: [surface],
  });
}

/** Draws the tooltip of the datum being read below the chart. */
export function renderChartReading(
  frame: ChartFrame<'tooltipSlot'>,
  tooltip: NativeElement,
): NativeElement | null {
  const part = frame.instance.part('tooltipSlot');
  return renderPart({ ...frame, part, container: 'column', children: [tooltip] });
}

/** Puts a legend beside a round plot, or below it where the room is narrow. */
export function renderPlotBesideLegend(
  id: string,
  plot: NativeElement | null,
  legend: NativeElement | null,
  tokens: KitTokens,
): NativeElement {
  return h_flex()
    .id(`${id}-body`)
    .gap(tokens.space.s12)
    .items_center()
    .flex_wrap()
    .children([plot, legend].filter((node) => node !== null));
}

/** Draws the title and the subtitle above a chart, or nothing without either. */
export function renderChartHeader(
  id: string,
  title: string | undefined,
  subtitle: string | undefined,
  tokens: KitTokens,
): NativeElement | null {
  if (!(title || subtitle)) return null;
  const header = v_flex().id(`${id}-header`).gap(tokens.space.s2);
  if (title) {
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
  if (subtitle) {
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

/** Draws one word beside an axis. */
export function renderChartAxisLabel(label: ChartAxisLabel, tokens: KitTokens): NativeElement {
  const el = h_flex()
    .id(label.id)
    .absolute()
    .left(Math.round(label.left))
    .top(Math.round(label.top))
    .w(Math.round(label.width))
    .h(CHART_AXIS_LABEL_HEIGHT)
    .items_center()
    .font_family(READOUT_FONT)
    .text_size(tokens.fontSize.xs)
    .line_height(`${tokens.lineHeight.tight}px`)
    .text_color(label.color ?? tokens.colors.muted);
  if (label.align === 'start') el.justify_start();
  else if (label.align === 'end') el.justify_end();
  else el.justify_center();
  return el.child(label.text);
}

/**
 * Writes a label below each tick, as many as fit. The last one names the end and always stays; a
 * label before it that would run into it is left out.
 */
export function renderTickLabels(
  id: string,
  ticks: readonly ChartTick[],
  { placeOf, plotWidth, surfaceWidth, top }: TickLabelOptions,
  tokens: KitTokens,
): NativeElement[] {
  const longest = ticks.reduce((most, { label }) => Math.max(most, label.length), 1);
  const width = Math.ceil(longest * TICK_CHAR) + TICK_LABEL_SPACE;
  const placed = pickEvenly(ticks, Math.floor(plotWidth / width)).map((tick) => ({
    ...tick,
    left: Math.max(0, Math.min(surfaceWidth - width, placeOf(tick.value) - width / 2)),
  }));
  const end = placed.at(-1);
  return placed
    .filter(
      (tick) =>
        end === undefined ||
        tick === end ||
        end.left - tick.left >=
          ((tick.label.length + end.label.length) / 2) * TICK_CHAR + TICK_LABEL_SPACE,
    )
    .map(({ value, label, left }) =>
      renderChartAxisLabel(
        { id: `${id}-tick-label-${value}`, text: label, left, top, width, align: 'center' },
        tokens,
      ),
    );
}

/** Writes words in a row below the plot; the first and the last stay inside the surface. */
export function renderLabelsBelow(
  labels: readonly ChartPlaceLabel[],
  { plotBox, surfaceWidth, width, ends, tokens }: LabelsBelowOptions,
): NativeElement[] {
  const top = plotBox.y + plotBox.height + LABELS_BELOW_GAP;
  const maxLeft = Math.max(plotBox.x, surfaceWidth - width);
  const byPlot = ends === 'plot';
  const last = labels.length - 1;
  return labels.map(({ id, text, at, color }, index) => {
    let align: ChartAxisLabel['align'] = 'center';
    let left = at - width / 2;
    if (!(byPlot && last === 0)) {
      if (index === 0) {
        align = 'start';
        left = byPlot ? plotBox.x : at;
      } else if (index === last) {
        align = 'end';
        left = (byPlot ? plotBox.x + plotBox.width : at) - width;
      }
    }
    const inside = Math.max(plotBox.x, Math.min(maxLeft, Math.round(left)));
    return renderChartAxisLabel({ id, text, left: inside, top, width, align, color }, tokens);
  });
}

/** Writes words at the left of the plot, set against its edge. */
export function renderSideLabels(
  labels: readonly ChartPlaceLabel[],
  width: number,
  tokens: KitTokens,
): NativeElement[] {
  return labels.map(({ id, text, at, color }) =>
    h_flex()
      .id(id)
      .absolute()
      .left(tokens.space.s0)
      .top(Math.max(tokens.space.s0, Math.round(at - CHART_AXIS_LABEL_HEIGHT / 2)))
      .w(width)
      .h(CHART_AXIS_LABEL_HEIGHT)
      .items_center()
      .justify_end()
      .font_family(READOUT_FONT)
      .text_size(tokens.fontSize.xs)
      .line_height(`${tokens.lineHeight.tight}px`)
      .text_color(color ?? tokens.colors.muted)
      .child(text),
  );
}

/** Draws the glyph of a series on one of its vertices, larger where the reader is. */
export function renderVertexMarker(
  id: string,
  vertex: { readonly x: number; readonly y: number },
  series: Pick<ChartSeriesIdentity, 'colorKey' | 'marker'>,
  active: boolean,
  tokens: KitTokens,
): NativeElement {
  return h_flex()
    .id(id)
    .absolute()
    .left(Math.round(vertex.x - VERTEX_MARKER_SIZE / 2))
    .top(Math.round(vertex.y - VERTEX_MARKER_SIZE / 2))
    .w(VERTEX_MARKER_SIZE)
    .h(VERTEX_MARKER_SIZE)
    .items_center()
    .justify_center()
    .font_family(READOUT_FONT)
    .text_size(active ? tokens.fontSize.sm : tokens.fontSize.nano)
    .line_height(`${tokens.lineHeight.tight}px`)
    .text_color(tokens.colors[series.colorKey])
    .child(series.marker);
}

/** Draws the glyph and the color swatch that stand before a name in a legend. */
export function renderLegendKey(
  id: string,
  series: Pick<ChartSeriesIdentity, 'id' | 'colorKey' | 'marker'>,
  swatch: ChartSwatchSize,
  tokens: KitTokens,
): readonly [marker: NativeElement, swatch: NativeElement] {
  const color = tokens.colors[series.colorKey];
  return [
    div()
      .id(`${id}-legend-marker-${series.id}`)
      .font_family(READOUT_FONT)
      .text_size(tokens.fontSize.xs)
      .line_height(`${tokens.lineHeight.tight}px`)
      .text_color(color)
      .child(series.marker),
    div()
      .id(`${id}-legend-swatch-${series.id}`)
      .w(swatch.width)
      .h(swatch.height)
      .rounded(tokens.radius.xs)
      .bg(color),
  ];
}

/** Lays the legend's items in a row that wraps. */
export function renderChartLegend(options: Omit<RenderPartOptions, 'container'>) {
  return renderPart({ ...options, container: 'row' })?.flex_wrap() ?? null;
}

/** Draws a legend that names every series behind its key. */
export function renderSeriesLegend(options: SeriesLegendOptions): NativeElement | null {
  const { instance, context, density, id, series, swatch, tokens } = options;
  const shared = { instance, context, density };
  const children = series.map((item) =>
    renderPart({
      ...shared,
      container: 'row',
      part: instance.part('legendItem', { id: item.id, colorKey: item.colorKey }),
      children: [...renderLegendKey(id, item, swatch, tokens), item.label],
    }),
  );
  return renderChartLegend({ ...shared, part: instance.part('legend'), children });
}
