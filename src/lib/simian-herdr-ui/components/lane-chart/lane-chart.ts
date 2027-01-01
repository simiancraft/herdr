/**
 * Headless `lane-chart` primitive and GPUI adapter renderer.
 *
 * About a stretch of time; its children are lanes. Every lane shares one time axis (local
 * ticks, midnights, the last visit, and now) and carries a head and a tail that may be any
 * element, stretches (from, to, and one of five tones), and moments. Moments that would
 * overlap are one mark with a count.
 *
 * The pointer and the keys read a lane: Left and Right step from one stretch or mark to the
 * next, Up and Down keep the time and change the lane. A press reports the lane, the stretch,
 * or the moments under it.
 *
 * `mountLaneChart` hands out the axis row and each lane row by itself, all of a known height,
 * so a virtual list can draw only the lanes on screen; `renderLaneChart` stacks them all.
 */

import { div, type NativeElement } from 'gpui-kit';
import { formatPartAddress } from '../../adapter/host.ts';
import {
  type KitRenderContext,
  mountPrimitive,
  type RenderPartOptions,
  renderPart,
  resolveRenderEnvironment,
} from '../../adapter/render-part.ts';
import type {
  PictureBatch,
  PictureParts,
  RetainedPictures,
} from '../../adapter/retained-pictures.ts';
import {
  type LaneCursor,
  type LaneMoment,
  type LaneReading,
  type LaneStretch,
  type LaneTrack,
  laneReadingAtEdge,
  laneX,
  readLaneAt,
  stepLaneReading,
} from '../../behaviors/lane-geometry.ts';
import {
  type BaseSlotProps,
  definePrimitive,
  type KitKeyEvent,
  type PrimitiveBaseOptions,
} from '../../define-primitive.ts';
import type { KitTokens } from '../../skins/tokens.ts';
import {
  drawAxisLines,
  drawLane,
  type LaneChartAxis,
  type LaneDrawing,
  type LaneSwatch,
  MARK_ROW_BOTTOM,
  renderLaneSwatch,
  renderTrackPicture,
} from './drawing.ts';

export type { LaneChartAxis, LaneSwatch };

export interface LaneChartLane {
  readonly id: string;
  /** Accessible name; the head shows the lane. */
  readonly label: string;
  /** Sorted, oldest first, without overlap. Keep the same array while nothing changed. */
  readonly stretches: readonly LaneStretch[];
  /** Sorted, oldest first. Keep the same array while nothing changed. */
  readonly moments: readonly LaneMoment[];
  /** Marks a lane that asks for something. */
  readonly attention?: boolean | undefined;
  readonly selected?: boolean | undefined;
}

interface LaneChartZones {
  readonly headZone?: NativeElement | null | undefined;
  readonly tailZone?: NativeElement | null | undefined;
}

/** What was pressed: the lane itself, or what lies under the pointer on its track. */
export type LaneChartPress =
  | { readonly kind: 'lane'; readonly laneId: string }
  | { readonly kind: 'stretch'; readonly laneId: string; readonly stretchId: LaneStretch['id'] }
  | { readonly kind: 'moments'; readonly laneId: string; readonly momentIds: readonly string[] };

interface LaneChartOptions extends PrimitiveBaseOptions {
  readonly axis: LaneChartAxis;
  /** Every lane in order, for Up and Down; also those that are not drawn right now. */
  readonly laneIds: readonly string[];
  readonly width: number;
  readonly headWidth?: number | undefined;
  /** Width of the tail beside the track; 0 puts the tail under the head. */
  readonly tailWidth?: number | undefined;
  /** The whole lane, with a head over the track. */
  readonly laneHeight?: number | undefined;
  /**
   * Above 0, the head is a line of this height over the track, with the tail at its end, and
   * the track is as wide as the chart; `headWidth` and `tailWidth` then count for nothing.
   */
  readonly headHeight?: number | undefined;
  /** Ids of lanes and moments to bring out; everything else fades. Null brings out nothing. */
  readonly highlighted?: ReadonlySet<string> | null | undefined;
  /**
   * Keeps every track as a native view, so an unchanged lane costs little in the next drawing.
   * Its owner calls `settle` after a drawing that asks for it, and `close` at the end.
   */
  readonly pictures?: RetainedPictures | undefined;
  readonly formatReading?: ((reading: LaneReading) => string) | undefined;
  readonly onPress?: ((press: LaneChartPress) => void) | undefined;
  /** Called when a key moves to another lane, so its row can be scrolled into view. */
  readonly onLaneFocus?: ((laneId: string) => void) | undefined;
}

export interface LaneChartRenderOptions extends Omit<LaneChartOptions, 'laneIds'> {
  readonly id: string;
  readonly lanes: readonly (LaneChartLane & LaneChartZones)[];
  readonly axisZones?: LaneChartZones | undefined;
}

export interface LaneChartRows {
  readonly axisHeight: number;
  readonly laneHeight: number;
  readonly axis: (zones?: LaneChartZones) => NativeElement;
  readonly lane: (lane: LaneChartLane, zones: LaneChartZones) => NativeElement;
  /** Stacks rows under one group, for a chart that is drawn whole. */
  readonly stack: (rows: readonly NativeElement[]) => NativeElement;
}

export interface LaneChartLegendItem {
  readonly id: string;
  readonly swatch: LaneSwatch;
  readonly label: string;
}

export interface LaneChartLegendOptions {
  readonly id: string;
  readonly items: readonly LaneChartLegendItem[];
  readonly columnWidth: number;
}

/** What a lane's track is drawn from, besides the lane. */
export type LaneTrackOptions = Pick<
  MountedOptions,
  'id' | 'axis' | 'width' | 'headWidth' | 'tailWidth' | 'laneHeight' | 'headHeight' | 'highlighted'
>;

type MountedOptions = LaneChartOptions & { readonly id: string };

interface TrackPicture {
  readonly drawing: LaneDrawing;
  readonly parts: PictureParts;
  readonly make: () => NativeElement;
}

interface MountedChart {
  readonly context: KitRenderContext | undefined;
  readonly options: MountedOptions;
  readonly instance: ReturnType<typeof laneChartPrimitive.create>;
  readonly tokens: KitTokens;
  readonly size: LaneChartSize;
}

interface LaneChartSize {
  readonly headWidth: number;
  readonly trackWidth: number;
  readonly tailWidth: number;
  readonly laneHeight: number;
  /** 0 where the head stands beside the track. */
  readonly headHeight: number;
  readonly trackHeight: number;
}

interface LaneChartStoreState {
  readonly focusedKey: string | null;
  readonly readingLane: string | null;
  readonly cursor: LaneCursor | null;
  /** True when keys chose the moment; such a reading ends when the lane loses the focus. */
  readonly isKeyReading: boolean;
  readonly firstLane: string | null;
}

interface LaneChartApi {
  readonly readAt: (lane: LaneSlotProps, x: number, y: number) => void;
  readonly notePress: (x: number | undefined, y: number | undefined) => void;
  readonly press: (lane: LaneSlotProps, isKey: boolean) => void;
  readonly handleKey: (lane: LaneSlotProps, event: KitKeyEvent) => void;
  readonly clearReading: (laneId?: string) => boolean;
}

type LaneSlotProps = BaseSlotProps & {
  readonly id: string;
  readonly lane: LaneChartLane;
  /** What this lane's track shows at its drawn size. */
  readonly track: LaneTrack;
  readonly readout: string | null;
};
type KeyedSlotProps = BaseSlotProps & { readonly id: string };

const DEFAULT_HEAD_WIDTH = 160;
const DEFAULT_TAIL_WIDTH = 112;
const DEFAULT_LANE_HEIGHT = 52;
const MIN_TRACK_WIDTH = 40;
const AXIS_HEIGHT = 26;
const TICK_LABEL_WIDTH = 44;
const TICK_LABEL_GAP = 8;
const END_LABEL_WIDTH = 30;
const END_TICK_ID = 'end';
const READOUT_LIFT = 18;
const MARK_BOX = 16;
const MIN_CURSOR_WIDTH = 3;
const EMPTY_AXIS: LaneChartAxis = {
  fromMs: 0,
  toMs: 0,
  ticks: [],
  midnights: [],
  lastVisitMs: null,
};

const LANE_KEYS = [
  'ArrowUp',
  'ArrowDown',
  'ArrowLeft',
  'ArrowRight',
  'Home',
  'End',
  'Escape',
] as const;

const laneChartPrimitive = definePrimitive({
  name: 'lane-chart',
  options: {
    axis: 'value',
    laneIds: 'list',
    width: 'number',
    headWidth: 'number',
    tailWidth: 'number',
    laneHeight: 'number',
    headHeight: 'number',
    highlighted: 'value',
    pictures: 'value',
    formatReading: 'callback',
    onPress: 'callback',
    onLaneFocus: 'callback',
  },
  state: (options: LaneChartOptions): LaneChartStoreState => ({
    focusedKey: null,
    readingLane: null,
    cursor: null,
    isKeyReading: false,
    firstLane: options.laneIds[0] ?? null,
  }),
  sync: (options: LaneChartOptions, current): Partial<LaneChartStoreState> => {
    const isGone = (id: string | null) => id !== null && !options.laneIds.includes(id);
    return {
      firstLane: options.laneIds[0] ?? null,
      ...(isGone(current.focusedKey) ? { focusedKey: null } : {}),
      ...(isGone(current.readingLane) ? { readingLane: null, cursor: null } : {}),
    };
  },
  api: (context): LaneChartApi => {
    const { store } = context;
    let pressedAt: { readonly x: number; readonly y: number } | null = null;

    const read = (laneId: string, reading: LaneReading | null, isKeyReading: boolean): void => {
      if (reading === null) return;
      const state = store.get();
      const { cursor } = reading;
      if (
        state.readingLane === laneId &&
        state.isKeyReading === isKeyReading &&
        state.cursor?.x === cursor.x &&
        state.cursor.row === cursor.row
      ) {
        return;
      }
      store.set({ readingLane: laneId, cursor, isKeyReading });
    };
    const clearReading = (laneId?: string): boolean => {
      const state = store.get();
      if (state.readingLane === null) return false;
      if (laneId !== undefined && laneId !== state.readingLane) return false;
      store.set({ readingLane: null, cursor: null });
      return true;
    };
    const readingUnder = (track: LaneTrack, x: number, y: number): LaneReading | null => {
      const { headWidth, headHeight, trackWidth } = laneChartSize(context.options());
      const trackX = x - headWidth;
      const trackY = y - headHeight;
      if (trackX < 0 || trackX >= trackWidth || trackY < 0) return null;
      const row = trackY < MARK_ROW_BOTTOM ? 'moments' : 'stretches';
      return readLaneAt(track, { x: trackX, row });
    };
    // The time stays: Up and Down read the next lane at the same moment.
    const moveLane = (laneId: string, delta: 1 | -1): void => {
      const { laneIds, onLaneFocus } = context.options();
      const next = laneIds[laneIds.indexOf(laneId) + delta];
      if (next === undefined) return;
      const { cursor } = store.get();
      store.set({
        focusedKey: next,
        readingLane: cursor === null ? null : next,
        cursor: cursor === null ? null : { x: cursor.x, row: 'stretches' },
        isKeyReading: true,
      });
      onLaneFocus?.(next);
    };
    const cursorOn = (laneId: string): LaneCursor | null => {
      const state = store.get();
      return state.readingLane === laneId ? state.cursor : null;
    };
    const step = ({ id, track }: LaneSlotProps, direction: 1 | -1): void => {
      const cursor = cursorOn(id);
      read(
        id,
        cursor === null
          ? laneReadingAtEdge(track, direction === 1 ? 'first' : 'last')
          : stepLaneReading(track, cursor, direction),
        true,
      );
    };

    return {
      readAt: ({ id, track }, x, y) => {
        const reading = readingUnder(track, x, y);
        if (reading === null) clearReading(id);
        else read(id, reading, false);
      },
      notePress: (x, y) => {
        pressedAt = x === undefined || y === undefined ? null : { x, y };
      },
      press: ({ id, track }, isKey) => {
        const cursor = cursorOn(id);
        const at = pressedAt;
        pressedAt = null;
        let reading: LaneReading | null = null;
        if (isKey) reading = cursor === null ? null : readLaneAt(track, cursor);
        else if (at !== null) reading = readingUnder(track, at.x, at.y);
        context.options().onPress?.(pressOf(id, reading));
      },
      handleKey: (lane, event) => {
        switch (event.key) {
          case 'ArrowUp':
            moveLane(lane.id, -1);
            break;
          case 'ArrowDown':
            moveLane(lane.id, 1);
            break;
          case 'ArrowLeft':
            step(lane, -1);
            break;
          case 'ArrowRight':
            step(lane, 1);
            break;
          case 'Home':
            read(lane.id, laneReadingAtEdge(lane.track, 'first'), true);
            break;
          case 'End':
            read(lane.id, laneReadingAtEdge(lane.track, 'last'), true);
            break;
          case 'Escape':
            // A reading under the pointer is no step of its own; the key goes on to the view.
            if (!(store.get().isKeyReading && clearReading())) return;
            break;
          default:
            return;
        }
        event.stopPropagation();
      },
      clearReading,
    };
  },
  slots: (slot) => ({
    root: slot<BaseSlotProps, Record<string, never>>({ role: 'group' }),
    axis: slot<BaseSlotProps, Record<string, never>>({}),
    axisHead: slot<BaseSlotProps, Record<string, never>>({}),
    tick: slot<KeyedSlotProps, { readonly active: boolean }>({
      props: { id: 'string' },
      state: (_s, { props }) => ({ active: props.id === END_TICK_ID }),
    }),
    lane: slot<LaneSlotProps, { readonly selected: boolean; readonly highlighted: boolean }>({
      role: 'button',
      focus: 'roving',
      keys: LANE_KEYS,
      props: { id: 'string', lane: 'value', track: 'value', readout: 'string' },
      state: (_s, { props }) => ({
        selected: props.lane.selected === true,
        highlighted: props.lane.attention === true,
      }),
      attrs: (s, { props }) => ({
        'aria-label':
          props.readout === null ? props.lane.label : `${props.lane.label}, ${props.readout}`,
        tabindex: (s.focusedKey ?? s.firstLane) === props.id ? '0' : '-1',
        ...(props.lane.selected === true ? { 'data-selected': 'true' } : {}),
      }),
      press: ({ api, props }, event) => api.press(props, event?.source === 'keyboard'),
      on: {
        keyDown: (event, { api, props }) => api.handleKey(props, event),
        pointerMove: (event, { api, props }) => {
          if (event.localX === undefined || event.localY === undefined) return;
          api.readAt(props, event.localX, event.localY);
        },
        pointerDown: (event, { api }) => api.notePress(event.localX, event.localY),
        hoverChange: (hovered, { api, props }) => {
          if (!hovered) api.clearReading(props.id);
        },
        focus: ({ store, props }) => store.set({ focusedKey: props.id }),
        blur: ({ api, props }) => {
          api.clearReading(props.id);
        },
      },
    }),
    head: slot<KeyedSlotProps, Record<string, never>>({ props: { id: 'string' } }),
    track: slot<KeyedSlotProps, Record<string, never>>({ props: { id: 'string' } }),
    tail: slot<KeyedSlotProps, Record<string, never>>({ props: { id: 'string' } }),
    cursor: slot<KeyedSlotProps, Record<string, never>>({ props: { id: 'string' } }),
    readout: slot<KeyedSlotProps, Record<string, never>>({ props: { id: 'string' } }),
    legend: slot<BaseSlotProps, Record<string, never>>({ role: 'list' }),
    legendItem: slot<KeyedSlotProps, Record<string, never>>({
      role: 'listitem',
      props: { id: 'string' },
    }),
  }),
});

/**
 * Mounts a chart and hands out its rows. Call `axis` and `lane` while drawing the same frame;
 * a row that is never asked for costs nothing.
 */
export function mountLaneChart(
  context: KitRenderContext | undefined,
  options: MountedOptions,
): LaneChartRows {
  const env = resolveRenderEnvironment(context);
  options.pictures?.keepOnly(new Set(options.laneIds));
  const mounted: MountedChart = {
    context,
    options,
    instance: mountPrimitive(laneChartPrimitive, options, env),
    tokens: env.tokens,
    size: laneChartSize(options),
  };
  return {
    axisHeight: mounted.size.headHeight + AXIS_HEIGHT,
    laneHeight: mounted.size.laneHeight,
    axis: (zones = {}) => renderAxisRow(mounted, zones),
    lane: (lane, zones) => renderLaneRow(mounted, lane, zones),
    stack: (rows) =>
      renderChartPart(mounted, mounted.instance.part('root'), {
        style: { width: options.width },
        children: rows,
      }),
  };
}

/**
 * Does a lane's work ahead of its first drawing: its geometry, and its picture too when there is
 * a batch to put it in. A lane of a thousand stretches takes about a millisecond; with many such
 * lanes, do this between two drawings and not in one.
 */
export function prepareLane(
  context: KitRenderContext | undefined,
  lane: LaneChartLane,
  options: LaneTrackOptions,
  batch?: PictureBatch | undefined,
): void {
  const { tokens } = resolveRenderEnvironment(context);
  const { parts, make } = trackPicture(lane, options, laneChartSize(options), tokens);
  batch?.add(lane.id, parts, make);
}

/** Renders the axis and every lane, stacked. */
export function renderLaneChart(
  context: KitRenderContext | undefined,
  options: LaneChartRenderOptions,
): NativeElement {
  const { lanes, axisZones, ...rest } = options;
  const rows = mountLaneChart(context, { ...rest, laneIds: lanes.map((lane) => lane.id) });
  return rows.stack([rows.axis(axisZones), ...lanes.map((lane) => rows.lane(lane, lane))]);
}

/** Renders the key to a chart's tones, shapes, and lines, in columns of one width. */
export function renderLaneChartLegend(
  context: KitRenderContext | undefined,
  options: LaneChartLegendOptions,
): NativeElement {
  const { tokens, ...env } = resolveRenderEnvironment(context);
  const primitiveOptions = { id: options.id, axis: EMPTY_AXIS, laneIds: [], width: 0 };
  const instance = mountPrimitive(laneChartPrimitive, primitiveOptions, env);
  const shared = { context, options: primitiveOptions, instance };
  return renderChartPart(shared, instance.part('legend'), {
    container: 'row',
    children: options.items.map(({ id, swatch, label }) =>
      renderChartPart(shared, instance.part('legendItem', { id }), {
        container: 'row',
        style: { width: options.columnWidth },
        children: [renderLaneSwatch(`${options.id}-${id}-swatch`, swatch, tokens), label],
      }),
    ),
  }).flex_wrap();
}

/** One sample from the key by itself, to say beside a text which mark it belongs to. */
export function renderLaneChartSwatch(
  context: KitRenderContext | undefined,
  id: string,
  swatch: LaneSwatch,
): NativeElement {
  return renderLaneSwatch(id, swatch, resolveRenderEnvironment(context).tokens);
}

function renderChartPart(
  chart: Pick<MountedChart, 'instance' | 'context'>,
  part: RenderPartOptions['part'],
  layout: {
    readonly container?: RenderPartOptions['container'];
    readonly style?: RenderPartOptions['styleOverride'];
    readonly children?: RenderPartOptions['children'];
  },
): NativeElement {
  const { instance, context } = chart;
  return (
    renderPart({
      instance,
      context,
      part,
      container: layout.container ?? 'column',
      styleOverride: layout.style,
      notifyOnActivation: true,
      children: layout.children ?? [],
    }) ?? div()
  );
}

function renderAxisRow(chart: MountedChart, zones: LaneChartZones): NativeElement {
  const { instance, options, size, tokens } = chart;
  const labels = axisLabels(options.axis, size.trackWidth).map(({ id, text, left }) => {
    const label = renderChartPart(chart, instance.part('tick', { id }), {
      container: 'row',
      children: [text],
    });
    return left === null ? label.right(tokens.space.s0) : label.left(left).w(TICK_LABEL_WIDTH);
  });
  const isHeadAbove = size.headHeight > 0;
  return renderChartPart(chart, instance.part('axis'), {
    container: isHeadAbove ? 'column' : 'row',
    style: { width: options.width, height: size.headHeight + AXIS_HEIGHT },
    children: [
      renderChartPart(chart, instance.part('axisHead'), {
        style: isHeadAbove
          ? { width: options.width, height: size.headHeight }
          : { width: size.headWidth, height: AXIS_HEIGHT },
        children: [zones.headZone],
      }),
      div().relative().flex_none().w(size.trackWidth).h(AXIS_HEIGHT).children(labels),
      zones.tailZone,
    ],
  });
}

function renderLaneRow(
  chart: MountedChart,
  lane: LaneChartLane,
  zones: LaneChartZones,
): NativeElement {
  const { instance, options, size, tokens } = chart;
  const { id } = lane;
  const { laneHeight, headHeight, trackHeight: height } = size;
  const { drawing, parts, make } = trackPicture(lane, options, size, tokens);
  const cursor = shownCursor(chart, id);
  const reading = cursor === null ? null : readLaneAt(drawing.track, cursor);
  const readout = reading === null ? null : (options.formatReading ?? defaultReadout)(reading);
  const tail =
    size.tailWidth > 0
      ? renderChartPart(chart, instance.part('tail', { id }), {
          style: { width: size.tailWidth, height },
          children: [zones.tailZone],
        })
      : null;
  const track = renderChartPart(chart, instance.part('track', { id }), {
    container: 'div',
    style: { width: size.trackWidth, height },
    children: [
      options.pictures?.draw(id, parts, make) ?? make(),
      reading === null ? null : renderCursorBox(chart, id, reading),
    ],
  });
  const isHeadAbove = headHeight > 0;
  return renderChartPart(
    chart,
    instance.part('lane', { id, lane, track: drawing.track, readout }),
    {
      container: isHeadAbove ? 'column' : 'row',
      style: { width: options.width, height: laneHeight },
      children: [
        isHeadAbove
          ? renderHeadLine(chart, id, zones)
          : renderChartPart(chart, instance.part('head', { id }), {
              style: { width: size.headWidth, height },
              children: [zones.headZone, tail === null ? zones.tailZone : null],
            }),
        track,
        tail,
        reading === null || readout === null ? null : renderReadout(chart, id, reading, readout),
      ],
    },
  );
}

/** The head takes what the tail leaves of the line. */
function renderHeadLine(
  chart: MountedChart,
  id: string,
  { headZone, tailZone }: LaneChartZones,
): NativeElement {
  const { headHeight } = chart.size;
  const line = div().flex().flex_none().w_full().h(headHeight);
  line.child(
    renderChartPart(chart, chart.instance.part('head', { id }), {
      style: { flexGrow: 1, flexShrink: 1, height: headHeight },
      children: [headZone],
    }),
  );
  if (tailZone === null || tailZone === undefined) return line;
  return line.child(
    renderChartPart(chart, chart.instance.part('tail', { id }), {
      style: { height: headHeight },
      children: [tailZone],
    }),
  );
}

function shownCursor({ instance, context }: MountedChart, laneId: string): LaneCursor | null {
  const { readingLane, cursor, isKeyReading } = instance.getState();
  if (readingLane !== laneId) return null;
  const { host } = context ?? {};
  const address = formatPartAddress(instance.id, 'lane', laneId);
  return isKeyReading && host?.isPartFocused(address) === false ? null : cursor;
}

function trackPicture(
  { id, stretches, moments }: LaneChartLane,
  options: LaneTrackOptions,
  { trackWidth: width, trackHeight: height }: LaneChartSize,
  tokens: KitTokens,
): TrackPicture {
  const { axis } = options;
  const highlighted = options.highlighted ?? null;
  const wholeLane = highlighted?.has(id) === true;
  const drawing = drawLane({
    stretches,
    moments,
    span: axis,
    width,
    height,
    highlighted,
    wholeLane,
    tokens,
  });
  const lines = drawAxisLines(axis, width, height, tokens);
  return {
    drawing,
    parts: [drawing, lines],
    make: () =>
      renderTrackPicture(`${options.id}-${id}`, drawing, lines, { width, height }, tokens, {
        stretches: highlighted !== null && !wholeLane,
      }),
  };
}

function renderCursorBox(chart: MountedChart, id: string, reading: LaneReading): NativeElement {
  const { trackWidth, trackHeight } = chart.size;
  const { x } = reading.cursor;
  const from = reading.kind === 'moments' ? x - MARK_BOX / 2 : x;
  const to =
    reading.kind === 'moments'
      ? x + MARK_BOX / 2
      : laneX(reading.stretch.toMs, chart.options.axis, trackWidth);
  const left = Math.max(0, from);
  const width = Math.max(MIN_CURSOR_WIDTH, Math.round(Math.min(trackWidth, to) - left));
  return renderChartPart(chart, chart.instance.part('cursor', { id }), {
    container: 'div',
    style: { width, height: trackHeight },
  }).left(left);
}

// Above the lane, on the side of the read moment with more room.
function renderReadout(
  chart: MountedChart,
  id: string,
  reading: LaneReading,
  text: string,
): NativeElement {
  const { options, size } = chart;
  const x = size.headWidth + reading.cursor.x;
  const readout = renderChartPart(chart, chart.instance.part('readout', { id }), {
    container: 'row',
    children: [text],
  })
    .top(-READOUT_LIFT)
    .whitespace_nowrap();
  return x < options.width / 2 ? readout.left(x) : readout.right(options.width - x);
}

function laneChartSize(
  options: Pick<
    LaneChartOptions,
    'width' | 'headWidth' | 'tailWidth' | 'laneHeight' | 'headHeight'
  >,
): LaneChartSize {
  const headHeight = Math.max(0, Math.floor(options.headHeight ?? 0));
  const beside = (width: number) => (headHeight > 0 ? 0 : Math.max(0, Math.floor(width)));
  const headWidth = beside(options.headWidth ?? DEFAULT_HEAD_WIDTH);
  const tailWidth = beside(options.tailWidth ?? DEFAULT_TAIL_WIDTH);
  const laneHeight = options.laneHeight ?? DEFAULT_LANE_HEIGHT;
  return {
    headWidth,
    tailWidth,
    trackWidth: Math.max(MIN_TRACK_WIDTH, Math.floor(options.width) - headWidth - tailWidth),
    laneHeight,
    headHeight,
    trackHeight: laneHeight - headHeight,
  };
}

function pressOf(laneId: string, reading: LaneReading | null): LaneChartPress {
  if (reading === null) return { kind: 'lane', laneId };
  if (reading.kind === 'stretch') {
    return { kind: 'stretch', laneId, stretchId: reading.stretch.id };
  }
  return { kind: 'moments', laneId, momentIds: reading.mark.moments.map((moment) => moment.id) };
}

// Labels that would touch the one before, or the one at the end, are left out.
function axisLabels(
  axis: LaneChartAxis,
  width: number,
): readonly { readonly id: string; readonly text: string; readonly left: number | null }[] {
  const labels: { id: string; text: string; left: number | null }[] = [];
  let free = 0;
  for (const tick of axis.ticks) {
    const left = Math.max(0, Math.round(laneX(tick.atMs, axis, width) - TICK_LABEL_WIDTH / 2));
    if (left < free || left + TICK_LABEL_WIDTH > width - END_LABEL_WIDTH) continue;
    labels.push({ id: String(tick.atMs), text: tick.label, left });
    free = left + TICK_LABEL_WIDTH + TICK_LABEL_GAP;
  }
  return [...labels, { id: END_TICK_ID, text: axis.endLabel ?? 'Now', left: null }];
}

function defaultReadout(reading: LaneReading): string {
  if (reading.kind === 'stretch') {
    const { label, fromMs, toMs } = reading.stretch;
    return `${label} · ${localClock(fromMs)} to ${localClock(toMs)}`;
  }
  const { moments, fromMs, toMs } = reading.mark;
  const label = moments.length === 1 ? (moments[0]?.label ?? '') : `${moments.length} moments`;
  const times =
    fromMs === toMs ? localClock(fromMs) : `${localClock(fromMs)} to ${localClock(toMs)}`;
  return `${label} · ${times}`;
}

function localClock(atMs: number): string {
  const date = new Date(atMs);
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${pad(date.getHours())}:${pad(date.getMinutes())}`;
}
