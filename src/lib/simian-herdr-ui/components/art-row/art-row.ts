/**
 * Headless `art-row` primitive and GPUI adapter renderer.
 *
 * One thing that happened, or stands, with its picture: who or what it is about, one or two
 * lines, small facts, and when. With a second end the row tells what went from one to the other,
 * and a lane between them shows the way. Each end, the lines, and the toggle are targets of their
 * own, in this order for Tab. Whatever is not given takes no room.
 */

import { h_flex } from 'gpui-base';
import { type Color, div, type NativeElement } from 'gpui-kit';
import {
  type KitRenderContext,
  mountPrimitive,
  type RenderPartOptions,
  renderPart,
  resolveRenderEnvironment,
} from '../../adapter/render-part.ts';
import { renderSign } from '../../adapter/sign.ts';
import {
  type BaseSlotProps,
  definePrimitive,
  type PrimitiveBaseOptions,
} from '../../define-primitive.ts';
import type { SkinPartStyle } from '../../skins/contract.ts';
import { type KitTokens, READOUT_FONT } from '../../skins/tokens.ts';
import { chartDimension } from '../chart-parts.ts';

/**
 * Something one may press; without `onPress` the tooltip says why not. Words that do not fit are
 * cut at their end, so where that can happen the tooltip has to say them in full.
 */
interface ArtRowTarget {
  readonly onPress?: (() => void) | undefined;
  readonly tooltip?: string | undefined;
}

export interface ArtRowEnd extends ArtRowTarget {
  readonly title: string;
  /** The picture, in the size that the caller gives it. */
  readonly art?: NativeElement | null | undefined;
  /** Small signs beside the title. */
  readonly marks?: readonly NativeElement[] | undefined;
  /** One or two short lines under the title. */
  readonly lines?: readonly string[] | undefined;
  /** The color of this end: its side of the row, and its half of the lane. */
  readonly edge?: Color | undefined;
  /** `dimmed` shows the last that is known; `missing` has a dashed ring in place of a picture. */
  readonly state?: 'dimmed' | 'missing' | undefined;
}

interface ArtRowLines extends ArtRowTarget {
  readonly texts: readonly string[];
}

interface ArtRowFact {
  readonly id: string;
  readonly text: string;
  readonly sign?: NativeElement | undefined;
  readonly tooltip?: string | undefined;
}

interface ArtRowToggle {
  /** What opens, in a word or two, as "3 messages". */
  readonly label: string;
  readonly isOpen: boolean;
  readonly onToggle: (isOpen: boolean) => void;
}

/** `inset` leaves room around a small picture; `fill` runs from edge to edge, cut off by the row. */
type ArtRowArtForm = 'inset' | 'fill';

export interface ArtRowOptions extends PrimitiveBaseOptions {
  readonly start: ArtRowEnd;
  readonly end?: ArtRowEnd | undefined;
  readonly lines?: ArtRowLines | undefined;
  readonly facts?: readonly ArtRowFact[] | undefined;
  readonly time?: string | undefined;
  readonly timeTooltip?: string | undefined;
  /** A word under the time. */
  readonly note?: string | undefined;
  readonly toggle?: ArtRowToggle | undefined;
  /** What the toggle opens, below the row. */
  readonly detail?: NativeElement | undefined;
  /** Something is under way from start to end. An arrow shows the direction in any case. */
  readonly isMoving?: boolean | undefined;
  readonly artForm?: ArtRowArtForm | undefined;
  readonly artWidth?: number | undefined;
  /** The room there is. Below a certain width the ends stand under each other. */
  readonly width?: number | undefined;
  readonly onHoverChange?: ((isHovered: boolean) => void) | undefined;
}

export interface ArtRowRenderOptions extends ArtRowOptions {
  readonly id: string;
  readonly instance?: ArtRowPrimitiveInstance | undefined;
}

interface ArtRowStoreState {
  readonly isOpen: boolean;
  readonly hasDetail: boolean;
  /** What each target says to assistive technology. */
  readonly startLabel: string;
  readonly endLabel: string;
  readonly linesLabel: string;
  readonly toggleLabel: string;
}

type Side = 'start' | 'end';
type TargetId = Side | 'lines';
type SideProps = BaseSlotProps & { readonly id: string };
type NoState = Record<string, never>;
interface Layout {
  readonly width: number;
  readonly isStacked: boolean;
  readonly endWidth: number;
  readonly timeWidth: number;
  readonly laneWidth: number;
  readonly artWidth: number;
  readonly form: ArtRowArtForm;
}

const DEFAULT_WIDTH = 720;
const MIN_WIDTH = 200;
const MAX_WIDTH = 2000;
/** Below this the two ends stand under each other. */
const BESIDE_MIN_WIDTH = 640;
const MIN_ART = 24;
const MAX_ART = 320;
const DEFAULT_ART = { inset: 36, fill: 96 } as const;
const RING_SIZE = 28;
const TIME_WIDTH = 104;
const SMALL_TIME_WIDTH = 92;
const SMALL_ROW = 460;
const END_SHARE = 0.25;
const MIN_END = 150;
const MAX_END = 240;
const LANE_HEIGHT = 20;
const LANE_DOWN_HEIGHT = 24;
const ARROW = 14;
/** The shuttle is a text that changes, so the host moves it without drawing the row again. */
const SHUTTLE = '·•●';
const SHUTTLE_CHAR = 7.2;
const SHUTTLE_STEP_MS = 60;
const DROP_STEP_MS = 280;
const DROP_PLACES = [0, 1, 2] as const;
const NARROW_SPACE = '\u00a0';
const SIDE_SCHEMA = { id: 'string' } as const;

const shuttleFrames = new Map<number, string[]>();

export const artRowPrimitive = definePrimitive({
  name: 'art-row',
  controlled: [],
  options: {
    start: 'value',
    end: 'value',
    lines: 'value',
    facts: 'list',
    time: 'string',
    timeTooltip: 'string',
    note: 'string',
    toggle: 'value',
    detail: 'value',
    isMoving: 'boolean',
    artForm: 'string',
    artWidth: 'number',
    width: 'number',
    onHoverChange: 'callback',
  },
  state: (options: ArtRowOptions): ArtRowStoreState => describeRow(options),
  sync: (options: ArtRowOptions): Partial<ArtRowStoreState> => describeRow(options),
  api: (context) => ({
    /** False where that place is absent or cannot be pressed. */
    press: (id: TargetId): boolean => {
      const onPress = context.options()[id]?.onPress;
      onPress?.();
      return onPress !== undefined;
    },
    toggle: (): boolean => {
      const { toggle } = context.options();
      toggle?.onToggle(!toggle.isOpen);
      return toggle !== undefined;
    },
    setHovered: (isHovered: boolean): void => {
      context.options().onHoverChange?.(isHovered);
    },
  }),
  slots: (slot) => {
    const target = (id: TargetId) =>
      slot<BaseSlotProps, NoState>({
        role: 'button',
        focus: 'tab-stop',
        attrs: (s) => ({ 'aria-label': s[`${id}Label`] }),
        press: ({ api }) => {
          api.press(id);
        },
      });
    const plain = () => slot<BaseSlotProps, NoState>({});
    const keyed = () => slot<SideProps, NoState>({ props: SIDE_SCHEMA });
    return {
      root: slot<BaseSlotProps, NoState>({
        role: 'listitem',
        on: {
          hoverChange: (isHovered, { api }) => {
            api.setHovered(isHovered);
          },
        },
      }),
      row: plain(),
      edge: keyed(),
      start: target('start'),
      lines: target('lines'),
      end: target('end'),
      /** An end, or the lines, that cannot be pressed. */
      place: keyed(),
      art: keyed(),
      /** The picture of a row with one end: it belongs to `start`, but stands beside all lines. */
      artTarget: slot<BaseSlotProps, NoState>({
        press: ({ api }) => {
          api.press('start');
        },
      }),
      ring: keyed(),
      title: keyed(),
      line: keyed(),
      lane: slot<BaseSlotProps, NoState>({
        role: 'presentation',
        attrs: () => ({ 'aria-hidden': 'true' }),
      }),
      facts: plain(),
      fact: keyed(),
      when: plain(),
      time: plain(),
      note: plain(),
      toggle: slot<BaseSlotProps, { readonly open: boolean }>({
        role: 'button',
        focus: 'tab-stop',
        state: (s) => ({ open: s.isOpen }),
        attrs: (s) => ({
          'aria-label': s.toggleLabel,
          'aria-expanded': s.isOpen ? 'true' : 'false',
        }),
        press: ({ api }) => {
          api.toggle();
        },
      }),
      detail: slot<BaseSlotProps, NoState>({ present: (s) => s.isOpen && s.hasDetail }),
    };
  },
  agent: { actions: ['press', 'toggle'] },
});

type ArtRowPrimitiveInstance = ReturnType<typeof artRowPrimitive.create>;
type Part = ReturnType<ArtRowPrimitiveInstance['part']>;

/** What the parts of one row share while it is drawn. */
interface Drawing {
  readonly instance: ArtRowPrimitiveInstance;
  readonly options: ArtRowRenderOptions;
  readonly layout: Layout;
  readonly tokens: KitTokens;
  readonly isMoving: boolean;
  readonly draw: (
    part: Part,
    more?: Omit<RenderPartOptions, 'instance' | 'part' | 'context'>,
  ) => NativeElement | null;
}

/** Renders one row; see `ArtRowOptions` for what may be left out. */
export function renderArtRow(
  context: KitRenderContext | undefined,
  options: ArtRowRenderOptions,
): NativeElement {
  const env = resolveRenderEnvironment(context);
  const { instance: explicitInstance, ...primitiveOptions } = options;
  const instance = mountPrimitive(artRowPrimitive, primitiveOptions, env, explicitInstance);
  const drawing: Drawing = {
    instance,
    options,
    layout: layoutOf(options, env.tokens),
    tokens: env.tokens,
    isMoving: options.isMoving === true && !env.reducedMotion,
    draw: (part, more) => renderPart({ ...more, instance, part, context }),
  };
  const { draw } = drawing;
  const body =
    options.end === undefined
      ? aloneZones(drawing, options.start)
      : drawing.layout.isStacked
        ? stackedZones(drawing, options.start, options.end)
        : besideZones(drawing, options.start, options.end);
  const row = draw(instance.part('row'), {
    container: 'row',
    children: [
      ...body,
      whenZone(drawing),
      edgeZone(drawing, 'start', options.start.edge),
      edgeZone(drawing, 'end', options.end?.edge),
    ],
  });
  return (
    draw(instance.part('root'), {
      container: 'column',
      styleOverride: { maxWidth: drawing.layout.width },
      children: [
        row,
        draw(instance.part('detail'), {
          styleOverride: { padding: { left: textInset(drawing) } },
          children: [options.detail],
        }),
      ],
    }) ?? div().id(options.id)
  );
}

function describeRow(options: ArtRowOptions): ArtRowStoreState {
  const { start, end, lines, toggle, detail } = options;
  const wordsOf = (one: ArtRowEnd | undefined) => [one?.title, ...(one?.lines ?? [])];
  return {
    isOpen: toggle?.isOpen === true,
    hasDetail: detail !== undefined,
    startLabel: wordsOf(start).join(', '),
    endLabel: wordsOf(end).join(', '),
    linesLabel: (lines?.texts ?? []).join(' '),
    toggleLabel: toggle?.label ?? '',
  };
}

function layoutOf(options: ArtRowOptions, { space }: KitTokens): Layout {
  const width = chartDimension(options.width, DEFAULT_WIDTH, MIN_WIDTH, MAX_WIDTH);
  const form = options.artForm ?? 'inset';
  const hasWhen = [options.time, options.note, options.toggle].some((one) => one !== undefined);
  const timeWidth = hasWhen ? (width < SMALL_ROW ? SMALL_TIME_WIDTH : TIME_WIDTH) : 0;
  const endWidth = Math.round(Math.min(MAX_END, Math.max(MIN_END, width * END_SHARE)));
  return {
    width,
    isStacked: width < BESIDE_MIN_WIDTH,
    endWidth,
    timeWidth,
    laneWidth: width - 2 * endWidth - timeWidth - 2 * space.s12,
    artWidth: chartDimension(options.artWidth, DEFAULT_ART[form], MIN_ART, MAX_ART),
    form,
  };
}

/** Where the words begin: behind the picture, in every row of the same list. */
function textInset({ layout, tokens }: Drawing): number {
  return layout.artWidth + (layout.form === 'fill' ? tokens.space.s12 : tokens.space.s20);
}

function besideZones(drawing: Drawing, start: ArtRowEnd, end: ArtRowEnd): (NativeElement | null)[] {
  const { draw, instance, layout, tokens, options } = drawing;
  const width = layout.endWidth;
  return [
    endZone(drawing, 'start', start, { width, flexShrink: 0 }),
    draw(instance.part('place', { id: 'middle' }), {
      variant: 'middle',
      container: 'column',
      styleOverride: { width: layout.laneWidth, margin: { x: tokens.space.s12 } },
      children: [laneAcross(drawing, start, end), linesZone(drawing), factsZone(drawing, options)],
    }),
    endZone(drawing, 'end', end, { width, flexShrink: 0 }),
  ];
}

function stackedZones(
  drawing: Drawing,
  start: ArtRowEnd,
  end: ArtRowEnd,
): (NativeElement | null)[] {
  const { draw, instance, options } = drawing;
  const under = { padding: { left: textInset(drawing) } };
  const below = [linesZone(drawing), factsZone(drawing, options)].filter((zone) => zone !== null);
  return [
    draw(instance.part('place', { id: 'middle' }), {
      variant: 'middle',
      container: 'column',
      styleOverride: { flexGrow: 1 },
      children: [
        endZone(drawing, 'start', start, { width: 'full' }),
        laneDown(drawing, start, end),
        endZone(drawing, 'end', end, { width: 'full' }),
        below.length === 0
          ? null
          : draw(instance.part('place', { id: 'below' }), {
              container: 'column',
              styleOverride: under,
              children: below,
            }),
      ],
    }),
  ];
}

/** With one end the picture stands beside the title, the lines, and the facts. */
function aloneZones(drawing: Drawing, start: ArtRowEnd): (NativeElement | null)[] {
  const { draw, instance, options } = drawing;
  const isPressable = start.onPress !== undefined;
  return [
    artZone(drawing, 'start', start, isPressable ? instance.part('artTarget') : undefined),
    draw(instance.part('place', { id: 'middle' }), {
      variant: 'middle',
      container: 'column',
      styleOverride: { flexGrow: 1, padding: { left: textInset(drawing) } },
      children: [
        targetZone(drawing, 'start', start, {
          variant: 'words',
          container: 'column',
          children: wordZones(drawing, 'start', start),
        }),
        linesZone(drawing),
        factsZone(drawing, options),
      ],
    }),
  ];
}

function endZone(
  drawing: Drawing,
  side: Side,
  end: ArtRowEnd,
  size: SkinPartStyle,
): NativeElement | null {
  // A picture that fills its end stands at the outer side of the row.
  const isMirrored = side === 'end' && drawing.layout.form === 'fill' && !drawing.layout.isStacked;
  const inset = textInset(drawing);
  return targetZone(drawing, side, end, {
    container: 'column',
    styleOverride: {
      ...size,
      padding: isMirrored ? { right: inset, left: 0 } : { left: inset, right: 0 },
    },
    children: [artZone(drawing, side, end), ...wordZones(drawing, side, end)],
  });
}

/** A button where it can be pressed; else the same place with the reason as its tooltip. */
function targetZone(
  { draw, instance }: Drawing,
  id: TargetId,
  target: ArtRowTarget,
  more: Omit<RenderPartOptions, 'instance' | 'part' | 'context'>,
): NativeElement | null {
  const part = target.onPress === undefined ? instance.part('place', { id }) : instance.part(id);
  return draw(part, { ...more, tooltip: target.tooltip });
}

// The picture has no say in the height of the row: it hangs in a frame from edge to edge.
function artZone(
  { draw, instance, layout, tokens }: Drawing,
  side: Side,
  { art, state }: ArtRowEnd,
  target?: Part,
): NativeElement | null {
  const isMirrored = side === 'end' && layout.form === 'fill' && !layout.isStacked;
  const place = { top: 0, bottom: 0, ...(isMirrored ? { right: 0 } : { left: 0 }) };
  const inset = layout.form === 'fill' ? place : { ...place, left: tokens.space.s10 };
  return draw(target ?? instance.part('art', { id: side }), {
    variant: layout.form,
    container: 'row',
    styleOverride: {
      width: layout.artWidth,
      inset,
      ...(state === 'dimmed' ? { opacity: tokens.opacity.disabled } : {}),
    },
    children: [
      state === 'missing'
        ? draw(instance.part('ring', { id: side }), {
            styleOverride: { width: RING_SIZE, height: RING_SIZE },
          })
        : art,
    ],
  });
}

function wordZones(
  { draw, instance }: Drawing,
  side: Side,
  { title, marks = [], lines = [], state }: ArtRowEnd,
): (NativeElement | null)[] {
  const isQuiet = state !== undefined;
  return [
    h_flex()
      .w_full()
      .children([
        ...[
          draw(instance.part('title', { id: side }), {
            variant: isQuiet ? 'quiet' : undefined,
            children: [title],
          }),
        ].filter((zone) => zone !== null),
        ...marks,
      ]),
    ...lines.map((text, at) =>
      draw(instance.part('line', { id: `${side}-${at}` }), { children: [text] }),
    ),
  ];
}

function linesZone(drawing: Drawing): NativeElement | null {
  const { draw, instance, options } = drawing;
  const { lines } = options;
  if (lines === undefined || lines.texts.length === 0) return null;
  return targetZone(drawing, 'lines', lines, {
    variant: 'words',
    container: 'column',
    children: lines.texts.map((text, at) =>
      draw(instance.part('line', { id: `lines-${at}` }), { variant: 'body', children: [text] }),
    ),
  });
}

function factsZone(
  { draw, instance }: Drawing,
  { facts = [] }: ArtRowOptions,
): NativeElement | null {
  if (facts.length === 0) return null;
  return draw(instance.part('facts'), {
    container: 'row',
    children: facts.map(({ id, text, sign, tooltip }) =>
      draw(instance.part('fact', { id }), {
        container: 'row',
        tooltip,
        children: [sign, text],
      }),
    ),
  });
}

function whenZone({ draw, instance, layout, options }: Drawing): NativeElement | null {
  if (layout.timeWidth === 0) return null;
  const { time, timeTooltip, note, toggle } = options;
  return draw(instance.part('when'), {
    container: 'column',
    styleOverride: { width: layout.timeWidth },
    children: [
      time === undefined
        ? null
        : draw(instance.part('time'), { tooltip: timeTooltip, children: [time] }),
      note === undefined ? null : draw(instance.part('note'), { children: [note] }),
      toggle === undefined
        ? null
        : draw(instance.part('toggle'), {
            container: 'row',
            sign: toggle.isOpen ? 'chevronUp' : 'chevronDown',
            children: [toggle.label],
          }),
    ],
  });
}

function edgeZone(
  { draw, instance, tokens }: Drawing,
  side: Side,
  color: Color | undefined,
): NativeElement | null {
  if (color === undefined) return null;
  const inset = { top: 0, bottom: 0, ...(side === 'start' ? { left: 0 } : { right: 0 }) };
  return draw(instance.part('edge', { id: side }), {
    styleOverride: { bg: color, inset, width: tokens.space.s3 },
  });
}

/** A line in the colors of both ends. An arrow says the direction, also while nothing moves. */
function laneAcross(
  { draw, instance, layout, tokens, isMoving }: Drawing,
  start: ArtRowEnd,
  end: ArtRowEnd,
): NativeElement | null {
  const { space, stroke, colors } = tokens;
  const length = layout.laneWidth;
  const arrowLeft = isMoving ? length - ARROW : (length - ARROW) / 2;
  const line = (left: number, right: number, color: Color | undefined) =>
    div()
      .absolute()
      .left(left)
      .top((LANE_HEIGHT - stroke.strong) / 2)
      .w(Math.max(0, right - left))
      .h(stroke.strong)
      .bg(color ?? colors.borderStrong);
  const middle = length / 2;
  const gap = isMoving ? 0 : ARROW / 2;
  return draw(instance.part('lane'), {
    styleOverride: { width: length, height: LANE_HEIGHT },
    children: [
      line(0, middle - gap, start.edge),
      line(middle + gap, isMoving ? length - ARROW + space.s4 : length, end.edge),
      arrowZone('chevronRight', tokens)
        .left(arrowLeft)
        .top((LANE_HEIGHT - ARROW) / 2),
      isMoving
        ? div()
            .absolute()
            .left(0)
            .top((LANE_HEIGHT - tokens.lineHeight.md) / 2)
            .font_family(READOUT_FONT)
            .text_size(tokens.fontSize.md)
            .line_height(`${tokens.lineHeight.md}px`)
            .text_color(colors.foreground)
            .whitespace_nowrap()
            .frames(framesFor(length - ARROW), SHUTTLE_STEP_MS)
        : null,
    ],
  });
}

// The arrow stands beside the line here, so that it is seen at every moment of the way.
function laneDown(
  { draw, instance, layout, tokens, isMoving }: Drawing,
  start: ArtRowEnd,
  end: ArtRowEnd,
): NativeElement | null {
  const { space, stroke, colors, fontSize } = tokens;
  const center = (layout.form === 'fill' ? 0 : space.s10) + layout.artWidth / 2;
  const half = LANE_DOWN_HEIGHT / 2;
  const line = (top: number, color: Color | undefined) =>
    div()
      .absolute()
      .left(center - stroke.strong / 2)
      .top(top)
      .w(stroke.strong)
      .h(half)
      .bg(color ?? colors.borderStrong);
  const step = LANE_DOWN_HEIGHT / DROP_PLACES.length;
  const drop = (at: number) =>
    div()
      .absolute()
      .left(center - SHUTTLE_CHAR / 2)
      .top(at * step - stroke.hairline)
      .font_family(READOUT_FONT)
      .text_size(fontSize.xs)
      .line_height(`${step}px`)
      .text_color(colors.foreground)
      .frames(
        DROP_PLACES.map((place) => (place === at ? '●' : NARROW_SPACE)),
        DROP_STEP_MS,
      );
  return draw(instance.part('lane'), {
    styleOverride: { width: 'full', height: LANE_DOWN_HEIGHT },
    children: [
      line(0, start.edge),
      line(half, end.edge),
      ...(isMoving ? DROP_PLACES.map(drop) : []),
      arrowZone('chevronDown', tokens)
        .left(center + space.s5)
        .top((LANE_DOWN_HEIGHT - ARROW) / 2),
    ],
  });
}

function arrowZone(sign: 'chevronRight' | 'chevronDown', { colors }: KitTokens): NativeElement {
  return div()
    .absolute()
    .size(ARROW)
    .child(renderSign(sign, ARROW, colors.soft));
}

/** Lanes of one list have one length, so their texts are made once. */
function framesFor(length: number): string[] {
  const steps = Math.max(1, Math.floor(length / SHUTTLE_CHAR) - SHUTTLE.length);
  let frames = shuttleFrames.get(steps);
  if (frames === undefined) {
    frames = Array.from({ length: steps }, (_unused, at) => `${NARROW_SPACE.repeat(at)}${SHUTTLE}`);
    shuttleFrames.set(steps, frames);
  }
  return frames;
}
