/**
 * The drawn side of a `lane-chart` track. Its geometry is kept per lane data and size, so a
 * redraw computes nothing. Stretches, dots, and rings are native boxes: painting a path costs
 * time for every one of its corners in every redraw, a box costs almost none. The axis lines
 * and the diamonds, which are few, are frozen paths.
 */

import { Background, type Color, div, type NativeElement } from 'gpui-kit';
import { renderVectorSurface, type VectorShapeSpec } from '../../adapter/vector-canvas.ts';
import {
  computeLaneBands,
  groupLaneMoments,
  type LaneBand,
  type LaneMark,
  type LaneMoment,
  type LaneMomentShape,
  type LaneMomentTone,
  type LaneSpan,
  type LaneStretch,
  type LaneStretchTone,
  type LaneTrack,
  laneX,
  markRoom,
} from '../../behaviors/lane-geometry.ts';
import { type KitTokens, READOUT_FONT } from '../../skins/tokens.ts';

interface LaneChartTick {
  readonly atMs: number;
  readonly label: string;
}

/** The one stretch of time every lane of a chart shares. */
export interface LaneChartAxis extends LaneSpan {
  readonly ticks: readonly LaneChartTick[];
  /** Every local midnight inside the axis. */
  readonly midnights: readonly number[];
  /** When the reader was last here, or null when that is not known or lies outside. */
  readonly lastVisitMs: number | null;
  /** Label at the end of the axis; defaults to `Now`. */
  readonly endLabel?: string | undefined;
}

/** A lane's data at one size: what is read from it and what is painted. */
export interface LaneDrawing {
  readonly track: LaneTrack;
  /** Unseen time, filled with the native slash pattern. */
  readonly hatching: readonly VectorShapeSpec[];
  readonly litMarks: MarkDrawing;
  /** Marks outside the highlighted set; empty while nothing is highlighted. */
  readonly restMarks: MarkDrawing;
}

export interface LaneDrawingInput {
  readonly stretches: readonly LaneStretch[];
  readonly moments: readonly LaneMoment[];
  readonly span: LaneSpan;
  readonly width: number;
  readonly height: number;
  readonly highlighted: ReadonlySet<string> | null;
  /** True when the whole lane is highlighted, whichever moments are. */
  readonly wholeLane: boolean;
  readonly tokens: KitTokens;
}

export type LaneSwatch =
  | { readonly kind: 'stretch'; readonly tone: LaneStretchTone }
  | {
      readonly kind: 'moment';
      readonly shape: LaneMomentShape;
      readonly tone?: LaneMomentTone | undefined;
    }
  | { readonly kind: 'last-visit' };

interface MarkDrawing {
  readonly marks: readonly LaneMark[];
  readonly diamonds: readonly VectorShapeSpec[];
}

interface TrackSize {
  readonly width: number;
  readonly height: number;
}

interface CachedDrawing {
  readonly input: LaneDrawingInput;
  readonly drawing: LaneDrawing;
}

interface Cached<Geometry> extends LaneSpan {
  readonly width: number;
  readonly geometry: Geometry;
}

type GeometryCache<Data extends object, Geometry> = WeakMap<Data, readonly Cached<Geometry>[]>;

interface CachedLines {
  readonly width: number;
  readonly height: number;
  readonly tokens: KitTokens;
  readonly shapes: readonly VectorShapeSpec[];
}

type Point = readonly [number, number];

const MARK_ROW_Y = 13;
const STRETCH_ROW_FROM_BOTTOM = 18;
const MARK_RADIUS = 4;
const MARK_SIZE = 2 * MARK_RADIUS;
const DIAMOND_RADIUS = 5;
const HATCH_WIDTH = 1.5;
const HATCH_INTERVAL = 5;
const COUNT_OFFSET_X = 7;
const COUNT_OFFSET_Y = 7;
const STRETCH_HEIGHT: Readonly<Record<LaneStretchTone, number>> = {
  solid: 12,
  thin: 3,
  alert: 20,
  hatched: 10,
  absent: 2,
};
/** Per lane: at two sizes, the one on screen and one that is prepared to follow it. */
const KEPT_DRAWINGS = 4;
/** A chart often changes between two sizes, as a panel beside it opens and closes. */
const KEPT_SIZES = 2;
const SWATCH_WIDTH = 18;
const SWATCH_HEIGHT = 16;
const MARK_TONES: readonly LaneMomentTone[] = ['accent', 'info', 'neutral', 'danger'];
const EMPTY_MARKS: MarkDrawing = { marks: [], diamonds: [] };

const laneBands: GeometryCache<readonly LaneStretch[], readonly LaneBand[]> = new WeakMap();
const laneMarks: GeometryCache<readonly LaneMoment[], readonly LaneMark[]> = new WeakMap();
const drawings = new WeakMap<readonly LaneStretch[], readonly CachedDrawing[]>();
const axisLines = new WeakMap<LaneChartAxis, readonly CachedLines[]>();
const swatchShapes = new WeakMap<KitTokens, Map<string, readonly VectorShapeSpec[]>>();

/** Vertical line between the moments row and the stretches row of a track. */
export const MARK_ROW_BOTTOM = 22;

/** Computes a lane's drawing, or returns the kept one when nothing it depends on changed. */
export function drawLane(input: LaneDrawingInput): LaneDrawing {
  return keptOrMade(
    drawings,
    input.stretches,
    KEPT_DRAWINGS,
    (item) => isSameInput(item.input, input),
    () => ({ input, drawing: computeDrawing(input) }),
  ).drawing;
}

/** Hour or day lines, midnights, the last visit, and the end of the axis, for one track size. */
export function drawAxisLines(
  axis: LaneChartAxis,
  width: number,
  height: number,
  tokens: KitTokens,
): readonly VectorShapeSpec[] {
  return keptOrMade(
    axisLines,
    axis,
    KEPT_SIZES,
    (item) => item.width === width && item.height === height && item.tokens === tokens,
    () => ({ width, height, tokens, shapes: axisLineShapes(axis, width, height, tokens) }),
  ).shapes;
}

/** A track's layers in one element; whatever is not highlighted is drawn fainter. */
export function renderTrackPicture(
  id: string,
  drawing: LaneDrawing,
  lines: readonly VectorShapeSpec[],
  size: TrackSize,
  tokens: KitTokens,
  fade: { readonly stretches: boolean },
): NativeElement {
  const { track, hatching, litMarks, restMarks } = drawing;
  const stretches = layer(`${id}-stretches`);
  for (const band of track.bands) {
    if (band.tone === 'hatched') continue;
    stretches.child(renderBand(band, size.height - STRETCH_ROW_FROM_BOTTOM, tokens));
  }
  if (hatching.length > 0) stretches.child(renderPaths(`${id}-hatching`, hatching, size));
  const layers = [
    renderPaths(`${id}-lines`, lines, size),
    fade.stretches ? stretches.opacity(tokens.opacity.disabled) : stretches,
  ];
  if (restMarks.marks.length > 0) {
    layers.push(renderMarks(`${id}-rest`, restMarks, size, tokens).opacity(tokens.opacity.glow));
  }
  if (litMarks.marks.length > 0) {
    layers.push(renderMarks(`${id}-lit`, litMarks, size, tokens));
    if (litMarks.marks.some((mark) => mark.moments.length > 1)) {
      layers.push(renderCounts(`${id}-counts`, litMarks.marks, size.width, tokens));
    }
  }
  return div().absolute().inset_0().children(layers);
}

/** A small sample of one tone, shape, or line for a legend. */
export function renderLaneSwatch(id: string, swatch: LaneSwatch, tokens: KitTokens): NativeElement {
  const middle = SWATCH_HEIGHT / 2;
  const center = SWATCH_WIDTH / 2;
  const box = div().id(id).relative().flex_none().w(SWATCH_WIDTH).h(SWATCH_HEIGHT);
  const size = { width: SWATCH_WIDTH, height: SWATCH_HEIGHT };
  if (swatch.kind === 'stretch') {
    const band = { tone: swatch.tone, x0: 1, x1: SWATCH_WIDTH - 1 };
    if (swatch.tone !== 'hatched') return box.child(renderBand(band, middle, tokens));
    const hatching = keptSwatch('hatched', tokens, () => hatchShapes([band], middle, tokens));
    return box.child(renderPaths(`${id}-hatching`, hatching, size));
  }
  if (swatch.kind === 'last-visit') {
    return box.child(
      div()
        .absolute()
        .left(center)
        .top(tokens.space.s0)
        .w(tokens.stroke.hairline)
        .h(SWATCH_HEIGHT)
        .bg(tokens.colors.foreground),
    );
  }
  const { shape } = swatch;
  const tone = swatch.tone ?? (shape === 'diamond' ? 'info' : 'accent');
  if (shape !== 'diamond') return box.child(renderRoundMark(shape, tone, center, middle, tokens));
  const diamond = keptSwatch(tone, tokens, () =>
    diamondShapes([{ x: center, shape, tone }], middle, tokens),
  );
  return box.child(renderPaths(`${id}-diamond`, diamond, size));
}

/** The item of `key` that fits, or a new one; only the `limit` items used last are kept. */
function keptOrMade<Key extends object, Item>(
  cache: WeakMap<Key, readonly Item[]>,
  key: Key,
  limit: number,
  fits: (item: Item) => boolean,
  make: () => Item,
): Item {
  const kept = cache.get(key) ?? [];
  const [first] = kept;
  if (first !== undefined && fits(first)) return first;
  const item = kept.find(fits) ?? make();
  cache.set(key, [item, ...kept.filter((other) => other !== item).slice(0, limit - 1)]);
  return item;
}

function axisLineShapes(
  axis: LaneChartAxis,
  width: number,
  height: number,
  tokens: KitTokens,
): readonly VectorShapeSpec[] {
  const line = (atMs: number): readonly Point[] => {
    const x = Math.min(width - 1, Math.max(0, Math.round(laneX(atMs, axis, width)))) + 0.5;
    return [
      [x, 0],
      [x, height],
    ];
  };
  const { colors, stroke } = tokens;
  return [
    strokeShape(
      'ticks',
      axis.ticks.map((tick) => line(tick.atMs)),
      colors.rule,
      stroke.hairline,
    ),
    strokeShape('midnights', axis.midnights.map(line), colors.edge, stroke.hairline),
    strokeShape(
      'last-visit',
      axis.lastVisitMs === null ? [] : [line(axis.lastVisitMs)],
      colors.foreground,
      stroke.hairline,
    ),
    strokeShape('end', [line(axis.toMs)], colors.accent, stroke.hairline),
  ].filter((shape) => shape !== null);
}

function isSameInput(a: LaneDrawingInput, b: LaneDrawingInput): boolean {
  return (
    a.moments === b.moments &&
    a.span.fromMs === b.span.fromMs &&
    a.span.toMs === b.span.toMs &&
    a.width === b.width &&
    a.height === b.height &&
    a.highlighted === b.highlighted &&
    a.wholeLane === b.wholeLane &&
    a.tokens === b.tokens
  );
}

function bandsOf(
  stretches: readonly LaneStretch[],
  span: LaneSpan,
  width: number,
): readonly LaneBand[] {
  return geometryOf(laneBands, stretches, span, width, computeLaneBands);
}

function marksOf(
  moments: readonly LaneMoment[],
  span: LaneSpan,
  width: number,
): readonly LaneMark[] {
  return geometryOf(laneMarks, moments, span, width, groupLaneMoments);
}

/** The geometry of `data`, computed again only for another stretch of time or a new width. */
function geometryOf<Data extends object, Geometry>(
  cache: GeometryCache<Data, Geometry>,
  data: Data,
  { fromMs, toMs }: LaneSpan,
  width: number,
  compute: (data: Data, span: LaneSpan, width: number) => Geometry,
): Geometry {
  return keptOrMade(
    cache,
    data,
    KEPT_SIZES,
    (item) => item.fromMs === fromMs && item.toMs === toMs && item.width === width,
    () => ({ fromMs, toMs, width, geometry: compute(data, { fromMs, toMs }, width) }),
  ).geometry;
}

function computeDrawing(input: LaneDrawingInput): LaneDrawing {
  const { stretches, moments, span, width, height, highlighted, wholeLane, tokens } = input;
  const bands = bandsOf(stretches, span, width);
  let lit = EMPTY_MARKS.marks;
  let rest = EMPTY_MARKS.marks;
  if (highlighted === null || wholeLane) {
    lit = marksOf(moments, span, width);
  } else {
    const chosen: LaneMoment[] = [];
    const others: LaneMoment[] = [];
    for (const moment of moments) (highlighted.has(moment.id) ? chosen : others).push(moment);
    lit = groupLaneMoments(chosen, span, width);
    rest = groupLaneMoments(others, span, width);
  }
  return {
    track: {
      span,
      width,
      stretches,
      bands,
      marks: rest.length === 0 ? lit : [...lit, ...rest].sort((a, b) => a.x - b.x),
    },
    hatching: hatchShapes(bands, height - STRETCH_ROW_FROM_BOTTOM, tokens),
    litMarks: markDrawing(lit, tokens),
    restMarks: rest.length === 0 ? EMPTY_MARKS : markDrawing(rest, tokens),
  };
}

function markDrawing(marks: readonly LaneMark[], tokens: KitTokens): MarkDrawing {
  return { marks, diamonds: diamondShapes(marks, MARK_ROW_Y, tokens) };
}

function diamondShapes(
  marks: readonly Pick<LaneMark, 'x' | 'shape' | 'tone'>[],
  y: number,
  tokens: KitTokens,
): readonly VectorShapeSpec[] {
  return MARK_TONES.map((tone) => {
    const outlines = marks
      .filter((mark) => mark.shape === 'diamond' && mark.tone === tone)
      .map((mark) => diamondOutline(mark.x, y));
    return fillShape(`diamonds-${tone}`, outlines, markColor(tone, tokens));
  }).filter((shape) => shape !== null);
}

function hatchShapes(
  bands: readonly LaneBand[],
  y: number,
  tokens: KitTokens,
): readonly VectorShapeSpec[] {
  const half = STRETCH_HEIGHT.hatched / 2;
  const outlines = bands
    .filter((band) => band.tone === 'hatched')
    .map(({ x0, x1 }): readonly Point[] => [
      [x0, y - half],
      [x1, y - half],
      [x1, y + half],
      [x0, y + half],
    ]);
  const slashes = Background.pattern_slash(tokens.colors.muted, HATCH_WIDTH, HATCH_INTERVAL);
  const shape = fillShape('hatching', outlines, slashes);
  return shape === null ? [] : [shape];
}

// A path swatch keeps its shapes, so the legend paints the same native path every time.
function keptSwatch(
  key: string,
  tokens: KitTokens,
  make: () => readonly VectorShapeSpec[],
): readonly VectorShapeSpec[] {
  let kept = swatchShapes.get(tokens);
  if (kept === undefined) {
    kept = new Map();
    swatchShapes.set(tokens, kept);
  }
  const shapes = kept.get(key) ?? make();
  kept.set(key, shapes);
  return shapes;
}

function markColor(tone: LaneMomentTone, tokens: KitTokens): Color {
  return tone === 'neutral' ? tokens.colors.foreground : tokens.colors[tone];
}

function diamondOutline(x: number, y: number): readonly Point[] {
  return [
    [x, y - DIAMOND_RADIUS],
    [x + DIAMOND_RADIUS, y],
    [x, y + DIAMOND_RADIUS],
    [x - DIAMOND_RADIUS, y],
  ];
}

function layer(id: string): NativeElement {
  return div().id(id).absolute().inset_0();
}

function renderPaths(
  id: string,
  shapes: readonly VectorShapeSpec[],
  size: TrackSize,
): NativeElement {
  return layer(`${id}-layer`).child(
    renderVectorSurface({ id, ...size, shapes, reusePaths: true, shapeIdPrefix: `${id}-` }),
  );
}

/** One run of a tone around the height `y`. */
function renderBand({ tone, x0, x1 }: LaneBand, y: number, tokens: KitTokens): NativeElement {
  const { colors } = tokens;
  const height = STRETCH_HEIGHT[tone];
  const box = div()
    .absolute()
    .left(x0)
    .top(y - Math.floor(height / 2))
    .w(x1 - x0)
    .h(height);
  switch (tone) {
    case 'solid':
      return box.bg(colors.accent);
    case 'thin':
      return box.bg(colors.soft);
    case 'alert':
      return box.bg(colors.danger);
    case 'hatched':
    case 'absent':
      return box.border_t(height).border_dashed().border_color(colors.muted);
  }
}

function renderMarks(
  id: string,
  { marks, diamonds }: MarkDrawing,
  size: TrackSize,
  tokens: KitTokens,
): NativeElement {
  const marksLayer = layer(id);
  for (const { shape, tone, x } of marks) {
    if (shape === 'diamond') continue;
    marksLayer.child(renderRoundMark(shape, tone, Math.round(x), MARK_ROW_Y, tokens));
  }
  return diamonds.length === 0
    ? marksLayer
    : marksLayer.child(renderPaths(`${id}-paths`, diamonds, size));
}

function renderRoundMark(
  shape: 'dot' | 'ring',
  tone: LaneMomentTone,
  x: number,
  y: number,
  tokens: KitTokens,
): NativeElement {
  const color = markColor(tone, tokens);
  const box = div()
    .absolute()
    .left(x - MARK_RADIUS)
    .top(y - MARK_RADIUS)
    .size(MARK_SIZE)
    .rounded(MARK_RADIUS);
  return shape === 'dot' ? box.bg(color) : box.border(tokens.stroke.medium).border_color(color);
}

function fillShape(
  id: string,
  outlines: readonly (readonly Point[])[],
  fill: Color | Background,
): VectorShapeSpec | null {
  const [points, ...moreLines] = outlines;
  return points === undefined ? null : { id, points, moreLines, closed: true, fill };
}

function strokeShape(
  id: string,
  outlines: readonly (readonly Point[])[],
  strokeColor: Color,
  strokeWidth: number,
): VectorShapeSpec | null {
  const [points, ...moreLines] = outlines;
  return points === undefined ? null : { id, points, moreLines, strokeColor, strokeWidth };
}

/**
 * A count stands right of its mark, or left of it where the track ends before the count does. The
 * text style stands on the layer, so a count is little more than its place.
 */
function renderCounts(
  id: string,
  marks: readonly LaneMark[],
  width: number,
  tokens: KitTokens,
): NativeElement {
  const counts = layer(id)
    .font_family(READOUT_FONT)
    .text_size(tokens.fontSize.nano)
    .line_height(`${tokens.lineHeight.tight}px`)
    .text_color(tokens.colors.foreground)
    .whitespace_nowrap();
  let free = 0;
  for (const { moments, x } of marks) {
    const room = markRoom(moments.length);
    const isLeft = x + room > width && x - room >= free;
    free = x + room;
    if (moments.length < 2) continue;
    const count = div()
      .absolute()
      .top(MARK_ROW_Y - COUNT_OFFSET_Y)
      .child(String(moments.length));
    const near = Math.round(x);
    counts.child(
      isLeft ? count.right(width - near + COUNT_OFFSET_X) : count.left(near + COUNT_OFFSET_X),
    );
  }
  return counts;
}
