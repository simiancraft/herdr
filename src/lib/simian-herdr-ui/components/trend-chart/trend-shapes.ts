/**
 * What a `trend-chart` paints: the vector shapes of rules, gaps, areas, lines,
 * marks, and flags, made from a finished `TrendPlot`.
 *
 * The shapes are kept with their paths until the plot, the ticks, or the look
 * of a line changes, so a render hands the same objects to the host again.
 */

import type { Color } from 'gpui-kit';
import type { VectorShapeSpec } from '../../adapter/vector-canvas.ts';
import { createLinearScale } from '../../behaviors/chart-geometry.ts';
import { nameLeader, spansBesideNames } from '../../behaviors/label-placement.ts';
import { type ChartMark, type MarkPoint, markOutlines } from '../../behaviors/mark-geometry.ts';
import {
  findVertexAt,
  simplifyPolyline,
  TREND_DASH_PATTERNS,
  type TrendPixel,
} from '../../behaviors/trend-geometry.ts';
import type { KitTokens } from '../../skins/tokens.ts';
import { createChartMemo, gapShapes, polylineShapes } from '../chart-parts.ts';
import { CHART_TOOLTIP_MARK_SIZE } from '../chart-tooltip/chart-tooltip.ts';
import {
  CHEVRON,
  CLOTH_HEIGHT,
  COLUMN_GAP,
  END_GLOW,
  END_RADIUS,
  endMarkAt,
  FLAG_LENGTH,
  markRoomOf,
  NAME_ROW_HEIGHT,
  readLineAt,
  type TrendChartOptions,
  type TrendEmphasis,
  type TrendLineInput,
  type TrendPlot,
  xToColumn,
} from './trend-plot.ts';

export interface TrendShapes {
  readonly shapes: readonly VectorShapeSpec[];
  /** The mark of each line in a small box, for the rows of the panel. */
  readonly rowMarks: ReadonlyMap<string, readonly VectorShapeSpec[]>;
  /** The same marks for the legend; empty while names stand at the lines. */
  readonly legendMarks: ReadonlyMap<string, readonly VectorShapeSpec[]>;
  /** Each line as it looks while pointed at, drawn over the others: strong, with a halo. */
  readonly raised: ReadonlyMap<string, readonly VectorShapeSpec[]>;
}

export type TrendShapesReader = (
  options: TrendChartOptions,
  plot: TrendPlot,
  tokens: KitTokens,
) => TrendShapes;

export type TrendReadingMarksReader = (
  options: TrendChartOptions,
  plot: TrendPlot,
  shapes: TrendShapes,
  x: number,
  tokens: KitTokens,
) => readonly VectorShapeSpec[];

/** The segments of every line without the points that make no visible difference. */
type DrawnLines = readonly (readonly (readonly TrendPixel[])[])[];

/** In pixels. */
const DRAW_TOLERANCE = 0.15;
const DRAW_ORDER: readonly TrendEmphasis[] = ['faint', 'normal', 'strong'];
const LINE_WIDTH: Readonly<Record<TrendEmphasis, number>> = { faint: 1.25, normal: 1.5, strong: 3 };
const FAINT_OPACITY = 0.6;
const POINT_RADIUS = 3;
const LONER_RADIUS: Readonly<Record<TrendEmphasis, number>> = { faint: 1.5, normal: 2, strong: 3 };
const READING_RADIUS = 5;
const ROW_RADIUS = 4;
const MARK_BORDER = 2;
const HALO_WIDTH = 9;
const AREA_TOP = 0.26;
const AREA_BOTTOM = 0.02;
const TICK_LENGTH = 4;
const RULE_DASH: readonly number[] = [2, 3];
/** A short leader that rises less than this is left out. */
const LEADER_LEVEL = 3;
const CLOTH_NOTCH = 4;

/** Creates a reader that keeps the shapes of one chart between renders. */
export function createTrendShapesReader(): TrendShapesReader {
  const keep = createChartMemo<TrendShapes>();
  const keepRender = createChartMemo<TrendShapes>();
  // One render asks several times; comparing the look of every line once is enough.
  return (options, plot, tokens) =>
    keepRender([options, plot, tokens], () =>
      keep(
        [
          plot,
          tokens,
          options.id,
          options.grid,
          ...options.ticks.flatMap((tick) => [tick.value, tick.label === '']),
          ...options.lines.flatMap((line) => [
            line.color,
            line.faintColor,
            line.mark,
            line.dash,
            line.area,
            line.pointMarks?.mark,
            ...(line.pointMarks?.at ?? []),
          ]),
        ],
        () => buildTrendShapes(options, plot, tokens),
      ),
    );
}

/** Creates a reader that keeps the marks of every place that was read, while the lines stay the same. */
export function createTrendReadingMarksReader(): TrendReadingMarksReader {
  const keep = createChartMemo<Map<number, readonly VectorShapeSpec[]>>();
  return (options, plot, shapes, x, tokens) => {
    const places = keep([shapes], () => new Map());
    const marks = places.get(x) ?? buildReadingMarks(options, plot, x, tokens);
    places.set(x, marks);
    return marks;
  };
}

function buildTrendShapes(
  options: TrendChartOptions,
  plot: TrendPlot,
  tokens: KitTokens,
): TrendShapes {
  const { lines } = options;
  const id = options.id ?? '';
  const shapes: VectorShapeSpec[] = [];
  pushRules(shapes, id, options, plot, tokens);
  const { y: top, height } = plot.plot;
  shapes.push(...gapShapes(`${id}-gaps`, plot.gapBands, top, top + height, tokens));
  const drawn: DrawnLines = plot.lines.map(({ path }) =>
    path.segments.map((segment) => simplifyPolyline(segment, DRAW_TOLERANCE)),
  );
  for (const emphasis of DRAW_ORDER) pushAreas(shapes, id, emphasis, lines, plot, drawn);
  for (const emphasis of DRAW_ORDER) pushLines(shapes, id, emphasis, lines, plot, drawn, tokens);
  pushLeaders(shapes, id, lines, plot, tokens);
  pushFlags(shapes, id, lines, plot, tokens);
  for (const emphasis of DRAW_ORDER) pushEnds(shapes, id, emphasis, lines, plot, tokens);

  const raised = new Map<string, readonly VectorShapeSpec[]>();
  lines.forEach((line, index) => {
    const segments = drawn[index] ?? [];
    const [first, ...rest] = segments;
    if (first === undefined) return;
    const path = plot.lines[index]?.path;
    const end = path === undefined ? null : endMarkAt(path);
    raised.set(line.id, [
      {
        id: `${id}-halo-${line.id}`,
        points: first,
        moreLines: rest,
        strokeColor: line.color,
        strokeOpacity: tokens.opacity.glow,
        strokeWidth: HALO_WIDTH,
      },
      ...polylineShapes(`${id}-raised-${line.id}`, segments, {
        strokeColor: line.color,
        strokeWidth: LINE_WIDTH.strong,
        dashArray: TREND_DASH_PATTERNS[line.dash],
      }),
      ...markShapes(
        `${id}-raised-end-${line.id}`,
        line.mark,
        end === null ? [] : [end],
        END_RADIUS.strong,
        line.color,
        tokens,
        true,
      ),
    ]);
  });
  return {
    shapes,
    raised,
    rowMarks: smallMarks(`${id}-row-mark`, lines, tokens),
    legendMarks: plot.legend ? smallMarks(`${id}-legend-mark`, lines, tokens) : new Map(),
  };
}

function pushRules(
  shapes: VectorShapeSpec[],
  id: string,
  options: TrendChartOptions,
  plot: TrendPlot,
  tokens: KitTokens,
): void {
  const { plot: box, yDomain, domain } = plot;
  const right = box.x + box.width;
  const bottom = box.y + box.height;
  const yScale = createLinearScale(yDomain.min, yDomain.max, bottom, box.y);
  const rule = { strokeColor: tokens.colors.rule, strokeWidth: tokens.stroke.hairline };
  const both = options.grid === 'both';

  shapes.push(
    ...polylineShapes(
      `${id}-rows`,
      yDomain.ticks
        .map(yScale)
        .filter((y) => y < bottom - tokens.stroke.hairline)
        .flatMap((y) =>
          spansBesideNames(box.x, right, y, plot.names, NAME_ROW_HEIGHT).map(([from, to]) => [
            [from, y] as const,
            [to, y] as const,
          ]),
        ),
      { ...rule, dashArray: both ? RULE_DASH : undefined },
    ),
  );
  const visible = options.ticks.filter(({ value }) => value >= domain.min && value <= domain.max);
  if (both) {
    shapes.push(
      ...polylineShapes(
        `${id}-columns`,
        visible
          .filter((tick) => tick.label !== '')
          .map((tick) => {
            const x = xToColumn(plot, tick.value);
            return [
              [x, box.y],
              [x, bottom],
            ];
          }),
        rule,
      ),
    );
  }
  shapes.push(
    ...polylineShapes(
      `${id}-axis`,
      [
        [
          [box.x, bottom],
          [right, bottom],
        ],
        ...visible.map((tick): readonly TrendPixel[] => {
          const x = xToColumn(plot, tick.value);
          return [
            [x, bottom],
            [x, bottom + TICK_LENGTH],
          ];
        }),
      ],
      { strokeColor: tokens.colors.dim, strokeWidth: tokens.stroke.hairline },
    ),
  );
}

function pushAreas(
  shapes: VectorShapeSpec[],
  id: string,
  emphasis: TrendEmphasis,
  lines: readonly TrendLineInput[],
  { plot: box, yDomain }: TrendPlot,
  drawn: DrawnLines,
): void {
  const yScale = createLinearScale(yDomain.min, yDomain.max, box.y + box.height, box.y);
  const ground = yScale(Math.min(yDomain.max, Math.max(yDomain.min, 0)));
  lines.forEach((line, index) => {
    if (line.emphasis !== emphasis || !(line.area ?? emphasis === 'strong')) return;
    const [first, ...rest] = (drawn[index] ?? []).map((segment) => closeToGround(segment, ground));
    if (first === undefined) return;
    shapes.push({
      id: `${id}-area-${line.id}`,
      points: first,
      moreLines: rest,
      closed: true,
      fill: line.color,
      fillOpacity: AREA_TOP,
      fillOpacityBelow: AREA_BOTTOM,
    });
  });
}

function closeToGround(segment: readonly TrendPixel[], ground: number): readonly TrendPixel[] {
  const first = segment[0];
  const last = segment[segment.length - 1];
  if (first === undefined || last === undefined) return segment;
  return [...segment, [last[0], ground], [first[0], ground]];
}

function pushLines(
  shapes: VectorShapeSpec[],
  id: string,
  emphasis: TrendEmphasis,
  lines: readonly TrendLineInput[],
  plot: TrendPlot,
  drawn: DrawnLines,
  tokens: KitTokens,
): void {
  lines.forEach((line, index) => {
    const path = plot.lines[index]?.path;
    if (line.emphasis !== emphasis || path === undefined) return;
    shapes.push(
      ...polylineShapes(`${id}-line-${line.id}`, drawn[index] ?? [], {
        ...restingStroke(line),
        strokeWidth: LINE_WIDTH[emphasis],
        dashArray: TREND_DASH_PATTERNS[line.dash],
      }),
    );
    shapes.push(
      ...markShapes(
        `${id}-loners-${line.id}`,
        'circle',
        path.loners,
        LONER_RADIUS[emphasis],
        restingColor(line),
        tokens,
      ),
    );
    if (line.pointMarks === undefined) return;
    const { mark, at } = line.pointMarks;
    const centres = at.flatMap((x): TrendPixel[] => {
      const vertex = findVertexAt(path.vertices, x);
      return vertex === null ? [] : [[vertex.px, vertex.py]];
    });
    shapes.push(
      ...markShapes(`${id}-points-${line.id}`, mark, centres, POINT_RADIUS, line.color, tokens),
    );
  });
}

function restingColor(line: TrendLineInput): Color {
  return line.emphasis === 'faint' ? (line.faintColor ?? line.color) : line.color;
}

function restingStroke(
  line: TrendLineInput,
): Pick<VectorShapeSpec, 'strokeColor' | 'strokeOpacity'> {
  const translucent = line.emphasis === 'faint' && line.faintColor === undefined;
  return { strokeColor: restingColor(line), strokeOpacity: translucent ? FAINT_OPACITY : 1 };
}

/** Thin guides from line ends to names that stand apart from them. */
function pushLeaders(
  shapes: VectorShapeSpec[],
  id: string,
  lines: readonly TrendLineInput[],
  plot: TrendPlot,
  tokens: KitTokens,
): void {
  const names = new Map(plot.names.map((name) => [name.id, name]));
  const leaders = lines.flatMap((line, index): (readonly TrendPixel[])[] => {
    const name = names.get(line.id);
    const end = plot.lines[index]?.path.end;
    if (name?.side !== 'column' || end === undefined || end === null) return [];
    const [endX, endY] = end;
    const leader = nameLeader({ endX, endY, markRoom: markRoomOf(line) }, name);
    const [[from], [to]] = leader;
    if (Math.abs(name.centre - endY) <= LEADER_LEVEL && to - from <= COLUMN_GAP) return [];
    return [leader];
  });
  shapes.push(
    ...polylineShapes(`${id}-leaders`, leaders, {
      strokeColor: tokens.colors.muted,
      strokeOpacity: tokens.opacity.muted,
      strokeWidth: tokens.stroke.hairline,
    }),
  );
}

function pushFlags(
  shapes: VectorShapeSpec[],
  id: string,
  lines: readonly TrendLineInput[],
  plot: TrendPlot,
  tokens: KitTokens,
): void {
  for (const line of lines) {
    const flags = plot.flags.filter((flag) => flag.event.lineId === line.id);
    if (flags.length === 0) continue;
    const half = tokens.stroke.hairline;
    const outlines = flags.map(({ x, y, tip, direction }): readonly TrendPixel[] => [
      [x - half * direction, y],
      [x - half * direction, tip],
      [x + FLAG_LENGTH * direction, tip],
      [x + (FLAG_LENGTH - CLOTH_NOTCH) * direction, tip + CLOTH_HEIGHT / 2],
      [x + FLAG_LENGTH * direction, tip + CLOTH_HEIGHT],
      [x + half * direction, tip + CLOTH_HEIGHT],
      [x + half * direction, y],
    ]);
    const [first, ...rest] = outlines;
    if (first === undefined) continue;
    shapes.push(
      {
        id: `${id}-flags-${line.id}`,
        points: first,
        moreLines: rest,
        closed: true,
        fill: line.color,
      },
      ...markShapes(
        `${id}-flag-feet-${line.id}`,
        'circle',
        flags.map(({ x, y }): TrendPixel => [x, y]),
        POINT_RADIUS + tokens.stroke.hairline,
        line.color,
        tokens,
        true,
      ),
    );
  }
}

function pushEnds(
  shapes: VectorShapeSpec[],
  id: string,
  emphasis: TrendEmphasis,
  lines: readonly TrendLineInput[],
  plot: TrendPlot,
  tokens: KitTokens,
): void {
  lines.forEach((line, index) => {
    const placed = plot.lines[index];
    if (line.emphasis !== emphasis || placed === undefined) return;
    const { end, clipped } = placed.path;
    if (clipped && end !== null) {
      const [x, y] = end;
      shapes.push({
        id: `${id}-arrow-${line.id}`,
        points: [
          [x - CHEVRON, y - CHEVRON],
          [x, y],
          [x - CHEVRON, y + CHEVRON],
        ],
        ...restingStroke(line),
        strokeWidth: tokens.stroke.strong,
      });
    }
    const centre = endMarkAt(placed.path);
    if (centre === null) return;
    const radius = END_RADIUS[emphasis];
    if (emphasis === 'strong') {
      shapes.push({
        id: `${id}-end-glow-${line.id}`,
        points: circleAround(centre, radius + END_GLOW),
        closed: true,
        fill: line.color,
        fillOpacity: tokens.opacity.glow,
      });
    }
    shapes.push(
      ...markShapes(
        `${id}-end-${line.id}`,
        line.mark,
        [centre],
        radius,
        restingColor(line),
        tokens,
        emphasis === 'strong',
      ),
    );
  });
}

function buildReadingMarks(
  options: TrendChartOptions,
  plot: TrendPlot,
  x: number,
  tokens: KitTokens,
): readonly VectorShapeSpec[] {
  const id = `${options.id}-reading`;
  const faint: TrendPixel[] = [];
  const marks: VectorShapeSpec[] = [];
  for (const emphasis of DRAW_ORDER) {
    options.lines.forEach((line, index) => {
      if (line.emphasis !== emphasis) return;
      const vertex = readLineAt(line, plot, index, x);
      if (vertex === null) return;
      const centre: TrendPixel = [vertex.px, vertex.py];
      const isFaint = emphasis === 'faint';
      if (isFaint) faint.push(centre);
      const radius = isFaint ? ROW_RADIUS : READING_RADIUS;
      marks.push(
        ...markShapes(
          `${id}-${line.id}`,
          line.mark,
          [centre],
          radius,
          restingColor(line),
          tokens,
          !isFaint,
        ),
      );
    });
  }
  // The many faint marks share one ground: one path instead of one for each of them.
  return [...groundShapes(`${id}-faint`, faint, ROW_RADIUS, tokens), ...marks];
}

function smallMarks(
  id: string,
  lines: readonly TrendLineInput[],
  tokens: KitTokens,
): ReadonlyMap<string, readonly VectorShapeSpec[]> {
  const middle = CHART_TOOLTIP_MARK_SIZE / 2;
  return new Map(
    lines.map((line) => [
      line.id,
      markShapes(`${id}-${line.id}`, line.mark, [[middle, middle]], ROW_RADIUS, line.color, tokens),
    ]),
  );
}

/**
 * Draws the same mark at every centre with one path per outline. A hollow mark
 * hides the line it stands on; a set-off one also has a dark border, which
 * keeps it apart from lines of its own color.
 */
function markShapes(
  id: string,
  mark: ChartMark,
  centres: readonly TrendPixel[],
  radius: number,
  color: Color,
  tokens: KitTokens,
  setOff = false,
): VectorShapeSpec[] {
  const [first, ...rest] = centres;
  if (first === undefined) return [];
  const shapes: VectorShapeSpec[] = [];
  if (setOff) shapes.push(...groundShapes(id, centres, radius, tokens));
  const others = rest.map(([x, y]) => markOutlines(mark, x, y, radius));
  markOutlines(mark, first[0], first[1], radius).forEach((outline, index) => {
    shapes.push({
      id: `${id}-${index}`,
      points: outline.points,
      moreLines: others.flatMap((outlines) => {
        const same = outlines[index];
        return same === undefined ? [] : [same.points];
      }),
      closed: true,
      fill: outline.solid ? color : tokens.colors.well,
      ...(outline.solid ? {} : { strokeColor: color, strokeWidth: outline.border * radius }),
    });
  });
  return shapes;
}

/** Dark circles that keep marks apart from the lines behind them. */
function groundShapes(
  id: string,
  centres: readonly TrendPixel[],
  radius: number,
  tokens: KitTokens,
): VectorShapeSpec[] {
  const [first, ...rest] = centres;
  if (first === undefined) return [];
  return [
    {
      id: `${id}-ground`,
      points: circleAround(first, radius + MARK_BORDER),
      moreLines: rest.map((centre) => circleAround(centre, radius + MARK_BORDER)),
      closed: true,
      fill: tokens.colors.well,
    },
  ];
}

function circleAround([x, y]: TrendPixel, radius: number): readonly MarkPoint[] {
  return markOutlines('circle', x, y, radius)[0]?.points ?? [];
}
