/**
 * From the options of a `trend-chart` to places in pixels: axis ranges, line
 * paths, reading stops, names, and flags. Holds no colors and draws nothing.
 *
 * Every step is kept until something it depends on changes: ranges until the
 * points or the domain do, paths until the plot box does as well, and words
 * until a name or a value reads differently. Points count as changed when the
 * caller passes another array.
 */

import type { Color } from 'gpui-kit';
import type { ChartPlotBox, LinearDomainResult } from '../../behaviors/chart-geometry.ts';
import { createLinearScale } from '../../behaviors/chart-geometry.ts';
import {
  boxesTouch,
  type LineNamePlacement,
  type LineNameRequest,
  type PlacementBox,
  placeLineNames,
} from '../../behaviors/label-placement.ts';
import type { ChartMark } from '../../behaviors/mark-geometry.ts';
import {
  collectTrendStops,
  computeGapBands,
  computeTrendLinePath,
  computeTrendYDomain,
  findNearestSorted,
  findVertexAt,
  heightOfPathAt,
  lastTrendValue,
  type TrendDash,
  type TrendGap,
  type TrendGapBand,
  type TrendLinePath,
  type TrendPixel,
  type TrendPoint,
  type TrendRange,
  type TrendVertex,
  topOfPathBetween,
} from '../../behaviors/trend-geometry.ts';
import type { PrimitiveBaseOptions } from '../../define-primitive.ts';
import {
  type ChartSides,
  chartPlotBox,
  createChartMemo,
  formatChartNumber,
} from '../chart-parts.ts';

export type TrendEmphasis = 'strong' | 'normal' | 'faint';

export interface TrendLineInput {
  readonly id: string;
  readonly label: string;
  /** Ascending in `x`. A `null` interrupts the line. */
  readonly points: readonly TrendPoint[];
  /**
   * The value at an `x` between the points, or `null` where the line has none. A reading shows
   * lines without it only at their own points.
   */
  readonly valueAt?: ((x: number) => number | null) | undefined;
  /** `#rrggbb`. */
  readonly color: Color;
  /**
   * The color of a faint line and its marks, for a caller that knows how quiet they may be.
   * Without it a faint line is translucent.
   */
  readonly faintColor?: Color | undefined;
  readonly mark: ChartMark;
  readonly dash: TrendDash;
  readonly emphasis: TrendEmphasis;
  /** A translucent area below the line. Strong lines have one unless this is `false`. */
  readonly area?: boolean | undefined;
  /** `false` leaves the end value out beside the name. */
  readonly endValue?: boolean | undefined;
  /** Small marks on the line at these `x`, where it has a point. */
  readonly pointMarks?: { readonly mark: ChartMark; readonly at: readonly number[] } | undefined;
}

export interface TrendEvent {
  readonly x: number;
  readonly y: number;
  readonly lineId: string;
  readonly label: string;
  readonly detail: string;
}

export interface TrendTick {
  readonly value: number;
  /** An empty label leaves a small tick without a word. */
  readonly label: string;
}

export interface TrendChartOptions extends PrimitiveBaseOptions {
  /** Names the chart for assistive technology. */
  readonly label: string;
  readonly domain: TrendRange;
  readonly ticks: readonly TrendTick[];
  readonly lines: readonly TrendLineInput[];
  /** The sentence shown when no line has a point inside the domain. */
  readonly emptyLabel: string;
  readonly gaps?: readonly TrendGap[] | undefined;
  readonly events?: readonly TrendEvent[] | undefined;
  /** The range the vertical axis covers at least. Values outside it widen the axis. */
  readonly yDomain?: TrendRange | undefined;
  /** Starts the vertical axis at zero. Defaults to `true`; `yDomain` comes first. */
  readonly includeZero?: boolean | undefined;
  readonly width?: number | undefined;
  readonly height?: number | undefined;
  /**
   * The room beside the plot, for charts that stand under each other and share one axis. Without
   * it, the numbers and the names take what they need.
   */
  readonly sides?: ChartSides | undefined;
  /** Where a name goes that does not fit after its line: a column at the right, or above the line. */
  readonly names?: 'column' | 'inside' | undefined;
  /** `false` draws no legend where names do not fit; the caller names the lines beside the chart. */
  readonly legend?: boolean | undefined;
  /** Rules at the values, or at the values and the labelled ticks. */
  readonly grid?: 'rows' | 'both' | undefined;
  readonly formatX?: ((x: number) => string) | undefined;
  readonly formatValue?: ((value: number) => string) | undefined;
  /**
   * Writes one value of one line where its place matters, such as a lower bound: in the
   * reading (`'reading'`) and at the line's end (`'name'`). Without it, `formatValue` writes.
   */
  readonly formatReading?:
    | ((value: number, x: number, lineId: string, place: 'reading' | 'name') => string)
    | undefined;
  /** `'none'` shows no panel; the caller shows the reading it gets from `onReadingChange`. */
  readonly reading?: 'panel' | 'none' | undefined;
  /** Writes the numbers beside the vertical axis. Defaults to `formatValue`. */
  readonly formatAxis?: ((value: number) => string) | undefined;
  /** A word beside the heading of the reading panel, such as the unit or the day. */
  readonly readingNote?: ((x: number) => string) | undefined;
  /** Numbers the lines of the panel by their place. Always on when not all of them fit. */
  readonly readingRanks?: boolean | undefined;
  /** A sentence below the lines of the panel that holds wherever it stands. */
  readonly footnote?: string | undefined;
  readonly defaultActiveX?: number | null | undefined;
  /**
   * The place being read, held by the caller, so that several charts read the same place. The
   * nearest place of this chart is shown, and `onReadingChange` asks for another one.
   */
  readonly activeX?: number | null | undefined;
  /** The line to draw strong for now, such as the one pointed at in a list beside the chart. */
  readonly raisedLine?: string | null | undefined;
  /** Tells which line the pointer is on, where lines can be pressed. */
  readonly onLinePoint?: ((id: string | null) => void) | undefined;
  readonly onLinePress?: ((id: string, context?: unknown) => void) | undefined;
  readonly onReadingChange?: ((x: number | null) => void) | undefined;
  /** More places to read than the points: a place without a value can be read as well. */
  readonly stops?: readonly number[] | undefined;
}

interface TrendPlotLine {
  readonly id: string;
  readonly path: TrendLinePath;
  /** Empty when no value stands beside the name. */
  readonly valueText: string;
}

export interface TrendFlag {
  readonly event: TrendEvent;
  readonly x: number;
  readonly y: number;
  readonly tip: number;
  /** `-1` when the cloth hangs to the left, near the right edge. */
  readonly direction: 1 | -1;
  /** The reading stop nearest to the event. */
  readonly stop: number | null;
}

export interface TrendPlot {
  readonly width: number;
  readonly height: number;
  readonly plot: ChartPlotBox;
  readonly domain: TrendRange;
  readonly yDomain: LinearDomainResult;
  readonly yLabels: readonly string[];
  readonly lines: readonly TrendPlotLine[];
  readonly stops: readonly number[];
  readonly gapBands: readonly TrendGapBand[];
  /** Names stand in a row below the plot instead of at the lines. */
  readonly legend: boolean;
  /** From top to bottom, the order in which the arrow keys walk through them. */
  readonly names: readonly LineNamePlacement[];
  readonly flags: readonly TrendFlag[];
}

export type TrendPlotReader = (
  options: TrendChartOptions,
  width: number,
  height: number,
) => TrendPlot;

export const NAME_ROW_HEIGHT = 16;
export const FLAG_LENGTH = 14;
export const CLOTH_HEIGHT = 9;
export const END_RADIUS: Readonly<Record<TrendEmphasis, number>> = {
  faint: 3.5,
  normal: 5,
  strong: 6,
};
export const END_GLOW = 5;
export const CHEVRON = 5;
export const COLUMN_GAP = 14;
/** Upper bounds of a monospace character at the sizes the names and values use. */
export const SMALL_CHAR = 6.7;
const NAME_CHAR = 7.3;
const STRONG_VALUE_CHAR = 9.1;
/** Distance between the end of a line and its name; the end mark stands in it. */
const MARK_ROOM: Readonly<Record<TrendEmphasis, number>> = { strong: 16, normal: 10, faint: 10 };
const WORD_GAP = 8;
const NARROW_BELOW = 520;
const MARGIN_TOP = 20;
const MARGIN_BOTTOM = 24;
const MARGIN_RIGHT = 16;

const MIN_COLUMN = 56;
const MAX_COLUMN_SHARE = 0.3;
const MIN_AXIS = 26;
const MAX_AXIS = 84;
const EDGE = 2;
/** Keeps the end values off the frame that shows the focus. */
const FRAME_ROOM = 6;
/** Lengths of a flag's pole, the usual one first. */
const POLES = [32, 24, 14, 46] as const;
const FOOT = 6;
/** A cut line shows its mark this far before the edge, and the chevron at the edge. */
const CLIP_BACK = 14;
const NO_GAPS: readonly TrendGap[] = [];
const NO_EVENTS: readonly TrendEvent[] = [];
const IMPORTANCE: readonly TrendEmphasis[] = ['strong', 'normal', 'faint'];

/** Creates a reader that keeps the plot of one chart between renders. */
export function createTrendPlotReader(): TrendPlotReader {
  const keepRanges = createChartMemo<TrendRanges>();
  const keepPaths = createChartMemo<TrendPaths>();
  const keepPlot = createChartMemo<TrendPlot>();

  let known: { readonly options: TrendChartOptions; readonly plot: TrendPlot } | null = null;

  return (options, width, height) => {
    // One render asks several times; comparing all words and ranges once is enough.
    if (known?.options === options && known.plot.width === width && known.plot.height === height) {
      return known.plot;
    }
    const { lines, domain, yDomain } = options;
    const gaps = options.gaps ?? NO_GAPS;
    const events = options.events ?? NO_EVENTS;
    const format = options.formatValue ?? formatChartNumber;

    const ranges = keepRanges(
      [
        domain.min,
        domain.max,
        yDomain?.min,
        yDomain?.max,
        options.includeZero !== false,
        ...gaps.flatMap((gap) => [gap.from, gap.to, gap.label]),
        ...lines.map((line) => line.points),
      ],
      () => readRanges(options, gaps),
    );

    const yLabels = ranges.yDomain.ticks.map(options.formatAxis ?? format);
    const values = lines.map((line, index) => {
      const last = ranges.lastValues[index];
      if (line.endValue === false || last === undefined || last === null) return '';
      const at = options.formatReading && lastPlaceOf(line, domain);
      return at === undefined
        ? format(last)
        : (options.formatReading?.(last, at, line.id, 'name') ?? format(last));
    });
    const crowded = width < NARROW_BELOW || lines.length * NAME_ROW_HEIGHT > height;
    const legend = crowded && options.legend !== false;
    const { sides } = options;
    const column =
      crowded || options.names === 'inside'
        ? 0
        : sides === undefined
          ? columnWidth(lines, values, width)
          : Math.max(0, sides.right - COLUMN_GAP - FRAME_ROOM);
    const box = chartPlotBox(width, height, {
      left: sides?.left ?? axisWidth(yLabels),
      right: sides?.right ?? (column > 0 ? COLUMN_GAP + column + FRAME_ROOM : MARGIN_RIGHT),
      top: MARGIN_TOP,
      bottom: MARGIN_BOTTOM,
    });
    const paths = keepPaths([ranges, options.stops, box.x, box.width, box.height], () =>
      readPaths(options, gaps, ranges, box),
    );

    const plot = keepPlot(
      [
        paths,
        width,
        height,
        legend,
        crowded,
        options.names,
        ...yLabels,
        ...values,
        ...lines.flatMap((line) => [line.id, line.label, line.emphasis]),
        ...events.flatMap((event) => [event.x, event.y, event.lineId, event.label, event.detail]),
      ],
      () => {
        const marks = endMarkBoxes(lines, paths.paths);
        const flags = placeFlags(events, lines, paths, ranges.yDomain, domain, width, marks);
        return {
          ...paths,
          width,
          height,
          domain: { min: domain.min, max: domain.max },
          yDomain: ranges.yDomain,
          yLabels,
          legend,
          lines: lines.map((line, index) => ({
            id: line.id,
            path: paths.paths[index] ?? NO_PATH,
            valueText: values[index] ?? '',
          })),
          names: crowded
            ? []
            : placeNames(lines, values, paths, { width, height, column, names: options.names }, [
                ...marks,
                ...flags.flatMap(flagBoxes),
              ]),
          flags,
        };
      },
    );
    known = { options, plot };
    return plot;
  };
}

/** Converts a pixel column to a place on the horizontal axis. */
export function columnToX(plot: TrendPlot, column: number): number {
  const { domain, plot: box } = plot;
  return domain.min + ((column - box.x) / box.width) * (domain.max - domain.min);
}

/** Converts a place on the horizontal axis to a pixel column. */
export function xToColumn(plot: TrendPlot, x: number): number {
  const { domain, plot: box } = plot;
  return createLinearScale(domain.min, domain.max, box.x, box.x + box.width)(x);
}

/** The room an end mark needs on either side. */
export function markRoomOf(line: TrendLineInput): number {
  return MARK_ROOM[line.emphasis];
}

/** Returns where the end mark of a line stands, or `null` without a point inside the domain. */
export function endMarkAt(path: TrendLinePath): TrendPixel | null {
  const { end, clipped } = path;
  if (end === null || !clipped) return end;
  const y = heightOfPathAt(path, end[0] - CLIP_BACK);
  return y === null ? null : [end[0] - CLIP_BACK, y];
}

/** Finds the flag whose pole or cloth is at a pixel. */
export function findFlagAt(flags: readonly TrendFlag[], px: number, py: number): TrendFlag | null {
  const reach = FLAG_LENGTH + EDGE;
  return (
    flags.find((flag) => {
      const along = (px - flag.x) * flag.direction;
      return along >= -2 * EDGE && along <= reach && py >= flag.tip - EDGE && py <= flag.y + EDGE;
    }) ?? null
  );
}

/** Finds what line `index` says at `x`: its own point there, or what the caller knows between. */
export function readLineAt(
  line: TrendLineInput,
  { lines, plot, domain, yDomain }: TrendPlot,
  index: number,
  x: number,
): TrendVertex | null {
  const vertex = findVertexAt(lines[index]?.path.vertices ?? [], x);
  if (vertex !== null || line.valueAt === undefined || x < domain.min || x > domain.max) {
    return vertex;
  }
  const value = line.valueAt(x);
  if (value === null) return null;
  const xScale = createLinearScale(domain.min, domain.max, plot.x, plot.x + plot.width);
  const yScale = createLinearScale(yDomain.min, yDomain.max, plot.y + plot.height, plot.y);
  return { x, value, px: xScale(x), py: yScale(value) };
}

interface TrendRanges {
  readonly yDomain: LinearDomainResult;
  readonly lastValues: readonly (number | null)[];
}

interface TrendPaths {
  readonly plot: ChartPlotBox;
  readonly paths: readonly TrendLinePath[];
  readonly stops: readonly number[];
  readonly gapBands: readonly TrendGapBand[];
}

const NO_PATH: TrendLinePath = {
  segments: [],
  loners: [],
  vertices: [],
  end: null,
  clipped: false,
};

function readRanges(options: TrendChartOptions, gaps: readonly TrendGap[]): TrendRanges {
  const { domain, lines } = options;
  return {
    yDomain: computeTrendYDomain(
      lines.map((line) => line.points),
      domain,
      gaps,
      { includeZero: options.includeZero !== false, atLeast: options.yDomain },
    ),
    lastValues: lines.map((line) => lastTrendValue(line.points, domain, gaps)),
  };
}

function readPaths(
  options: TrendChartOptions,
  gaps: readonly TrendGap[],
  ranges: TrendRanges,
  plot: ChartPlotBox,
): TrendPaths {
  const paths = options.lines.map((line) =>
    computeTrendLinePath(line.points, options.domain, ranges.yDomain, plot, gaps),
  );
  return {
    plot,
    paths,
    stops: withMoreStops(options, collectTrendStops(paths.map((path) => path.vertices))),
    gapBands: computeGapBands(gaps, options.domain, plot),
  };
}

/** Adds the caller's places, and that of each event whose line can be read there. */
function withMoreStops(options: TrendChartOptions, stops: number[]): readonly number[] {
  const { domain, events = NO_EVENTS, lines } = options;
  const readable = new Set(lines.filter((line) => line.valueAt).map((line) => line.id));
  const places = [
    ...(options.stops ?? []),
    ...events.filter(({ lineId }) => readable.has(lineId)).map(({ x }) => x),
  ].filter((x) => x >= domain.min && x <= domain.max);
  return places.length === 0 ? stops : [...new Set([...stops, ...places])].sort((a, b) => a - b);
}

function axisWidth(labels: readonly string[]): number {
  const longest = labels.reduce((most, label) => Math.max(most, label.length), 0);
  return Math.min(MAX_AXIS, Math.max(MIN_AXIS, Math.ceil(longest * SMALL_CHAR) + WORD_GAP));
}

/** The place of the last value of a line inside the domain. */
function lastPlaceOf(line: TrendLineInput, domain: TrendRange): number | undefined {
  for (let at = line.points.length - 1; at >= 0; at -= 1) {
    const point = line.points[at];
    if (point !== undefined && point.y !== null && point.x >= domain.min && point.x <= domain.max) {
      return point.x;
    }
  }
  return undefined;
}

function nameWidth(line: TrendLineInput): number {
  return Math.ceil(line.label.length * NAME_CHAR);
}

function valueWidth(value: string, strong: boolean): number {
  return value === ''
    ? 0
    : Math.ceil(value.length * (strong ? STRONG_VALUE_CHAR : NAME_CHAR)) + WORD_GAP;
}

function columnWidth(
  lines: readonly TrendLineInput[],
  values: readonly string[],
  width: number,
): number {
  // As if every line were strong, so that the plot keeps its width when another line becomes it.
  const widest = lines.reduce(
    (most, line, index) => Math.max(most, nameWidth(line) + valueWidth(values[index] ?? '', true)),
    MIN_COLUMN,
  );
  return Math.min(Math.round(width * MAX_COLUMN_SHARE), widest);
}

function placeNames(
  lines: readonly TrendLineInput[],
  values: readonly string[],
  { plot, paths }: TrendPaths,
  room: {
    readonly width: number;
    readonly height: number;
    readonly column: number;
    readonly names: TrendChartOptions['names'];
  },
  taken: readonly PlacementBox[],
): LineNamePlacement[] {
  const requests: LineNameRequest[] = [];
  for (const emphasis of IMPORTANCE) {
    lines.forEach((line, index) => {
      const path = paths[index];
      if (line.emphasis !== emphasis || path === undefined || path.end === null) return;
      const [endX, endY] = path.end;
      requests.push({
        id: line.id,
        endX,
        endY,
        nameWidth: nameWidth(line),
        valueWidth: valueWidth(values[index] ?? '', emphasis === 'strong'),
        markRoom: markRoomOf(line),
        clipped: path.clipped,
        topBetween: (left, right) => topOfPathBetween(path, left, right) ?? Number.MAX_SAFE_INTEGER,
      });
    });
  }
  const plotRight = plot.x + plot.width;
  const inside = room.names === 'inside';
  const floor = plot.y + plot.height;
  return placeLineNames(
    requests,
    {
      overflow: inside ? 'inside' : 'column',
      right: inside ? room.width - EDGE : plotRight,
      columnLeft: plotRight + COLUMN_GAP,
      columnWidth: room.column,
      top: 0,
      bottom: inside ? floor : room.height,
      rowHeight: NAME_ROW_HEIGHT,
    },
    {
      boxes: [
        ...taken,
        // The numbers of both axes.
        { left: 0, right: plot.x, top: 0, bottom: room.height },
        { left: 0, right: room.width, top: floor, bottom: room.height },
      ],
      lines: paths.flatMap((path) => path.segments),
    },
  ).sort((a, b) => a.centre - b.centre);
}

/** The room each end mark takes, with the chevron of a line that goes on. */
function endMarkBoxes(
  lines: readonly TrendLineInput[],
  paths: readonly TrendLinePath[],
): PlacementBox[] {
  return lines.flatMap(({ emphasis }, index) => {
    const path = paths[index];
    const centre = path === undefined ? null : endMarkAt(path);
    if (path === undefined || centre === null) return [];
    const radius = END_RADIUS[emphasis] + (emphasis === 'strong' ? END_GLOW : 0);
    const mark = boxAround(centre, radius);
    return path.clipped && path.end !== null ? [mark, boxAround(path.end, CHEVRON)] : [mark];
  });
}

function boxAround([x, y]: TrendPixel, reach: number): PlacementBox {
  return { left: x - reach, right: x + reach, top: y - reach, bottom: y + reach };
}

/** The room a flag takes: its cloth, its pole, and its foot. */
function flagBoxes(flag: Pick<TrendFlag, 'x' | 'y' | 'tip' | 'direction'>): PlacementBox[] {
  const { x, y, tip } = flag;
  const cloth = x + FLAG_LENGTH * flag.direction;
  return [
    { left: Math.min(x, cloth), right: Math.max(x, cloth), top: tip, bottom: tip + CLOTH_HEIGHT },
    { left: x - 1, right: x + 1, top: tip, bottom: y },
    boxAround([x, y], FOOT),
  ];
}

function placeFlags(
  events: readonly TrendEvent[],
  lines: readonly TrendLineInput[],
  { plot, stops }: TrendPaths,
  yDomain: LinearDomainResult,
  domain: TrendRange,
  width: number,
  marks: readonly PlacementBox[],
): TrendFlag[] {
  const xScale = createLinearScale(domain.min, domain.max, plot.x, plot.x + plot.width);
  const yScale = createLinearScale(yDomain.min, yDomain.max, plot.y + plot.height, plot.y);
  const known = new Set(lines.map((line) => line.id));
  const taken = [...marks];
  return events
    .filter(
      ({ x, y, lineId }) =>
        known.has(lineId) &&
        x >= domain.min &&
        x <= domain.max &&
        y >= yDomain.min &&
        y <= yDomain.max,
    )
    .map((event) => {
      const x = xScale(event.x);
      const y = yScale(event.y);
      const shape = placeFlag(x, y, { left: plot.x, right: width }, taken);
      taken.push(...flagBoxes(shape));
      return { event, ...shape, stop: findNearestSorted(stops, event.x) };
    });
}

/**
 * Hangs a flag where neither its cloth nor its pole covers an end mark or an earlier flag: to
 * the other side while it stays in the plot, or on a shorter or longer pole. Where nothing is free, only the cloth keeps
 * clear.
 */
function placeFlag(
  x: number,
  y: number,
  room: Pick<PlacementBox, 'left' | 'right'>,
  taken: readonly PlacementBox[],
) {
  const right = x + FLAG_LENGTH + EDGE <= room.right;
  const left = x - FLAG_LENGTH >= room.left;
  const directions = right ? (left ? ([1, -1] as const) : ([1] as const)) : ([-1] as const);
  const shapes = POLES.flatMap((pole) =>
    directions.map((direction) => ({ x, y, tip: Math.max(EDGE, y - pole), direction })),
  );
  const isFree = (box: PlacementBox | undefined): boolean =>
    box === undefined || !taken.some((other) => boxesTouch(box, other));
  return (
    shapes.find((shape) => flagBoxes(shape).slice(0, 2).every(isFree)) ??
    shapes.find((shape) => isFree(flagBoxes(shape)[0])) ?? {
      x,
      y,
      tip: Math.max(EDGE, y - POLES[0]),
      direction: directions[0],
    }
  );
}
