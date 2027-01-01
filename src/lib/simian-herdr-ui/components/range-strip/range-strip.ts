/**
 * Headless `range-strip` primitive and GPUI adapter renderer.
 *
 * Shows a line over its whole stretch as a small strip, with a frame around the
 * part that is shown large elsewhere. The frame keeps its length and moves: a
 * press beside it puts its middle there, a drag takes it along, and the arrow
 * keys, Page Up, Page Down, Home, and End move it without a pointer.
 */

import { type Color, div, type NativeElement } from 'gpui-kit';
import {
  type KitRenderContext,
  mountPrimitive,
  renderPart,
  resolveRenderEnvironment,
} from '../../adapter/render-part.ts';
import { renderVectorSurface, type VectorShapeSpec } from '../../adapter/vector-canvas.ts';
import {
  computeGapBands,
  computeTrendLinePath,
  simplifyPolyline,
  type TrendGap,
  type TrendPoint,
  type TrendRange,
} from '../../behaviors/trend-geometry.ts';
import {
  type BaseSlotProps,
  definePrimitive,
  type PrimitiveBaseOptions,
} from '../../define-primitive.ts';
import type { HandledKey } from '../../roles.ts';
import type { KitTokens } from '../../skins/tokens.ts';
import { type ChangeDetails, createChange } from '../../store.ts';
import { chartDimension, createChartMemo, gapShapes, polylineShapes } from '../chart-parts.ts';

export type RangeStripChangeReason = 'step-key' | 'track-press' | 'drag' | 'imperative';

export interface RangeStripOptions extends PrimitiveBaseOptions {
  /** Names the strip for assistive technology. */
  readonly label: string;
  readonly domain: TrendRange;
  readonly points: readonly TrendPoint[];
  readonly yDomain: TrendRange;
  readonly gaps?: readonly TrendGap[] | undefined;
  /** The length of the frame, in the unit of the domain. */
  readonly span: number;
  /** Where the frame begins. */
  readonly value?: number | undefined;
  /** Where it begins at first; without it, it stands at the end. */
  readonly defaultValue?: number | undefined;
  readonly onValueChange?:
    | ((value: number, details: ChangeDetails<RangeStripChangeReason>) => void)
    | undefined;
  /** How far an arrow key moves the frame. Defaults to a twelfth of its length. */
  readonly step?: number | undefined;
  readonly formatRange?: ((from: number, to: number) => string) | undefined;
  readonly color?: Color | undefined;
  readonly width?: number | undefined;
  readonly height?: number | undefined;
}

export interface RangeStripRenderOptions extends RangeStripOptions {
  readonly id: string;
  readonly tooltip?: string | undefined;
  readonly instance?: RangeStripPrimitiveInstance | undefined;
}

export interface RangeStripApi {
  readonly getValue: () => number;
  readonly getFrame: () => RangeStripFrame;
  readonly getShapes: (tokens: KitTokens) => readonly VectorShapeSpec[];
  readonly describe: () => string;
  readonly setValue: (next: number) => boolean;
  readonly stepBy: (delta: number) => boolean;
  readonly grab: (px: number) => void;
  readonly dragTo: (px: number) => void;
  readonly drop: () => void;
}

/** The frame in pixels from the left end of the strip. */
export interface RangeStripFrame {
  readonly left: number;
  readonly width: number;
}

interface RangeStripStoreState {
  readonly value: number;
  readonly min: number;
  /** The last place where the frame can begin. */
  readonly max: number;
  readonly span: number;
  readonly step: number;
  readonly width: number;
  readonly height: number;
  readonly label: string;
  readonly held: RangeStripHold | null;
}

/** A drag under way, in pixels: how far into the frame the pointer holds it, and where it is now. */
interface RangeStripHold {
  readonly offset: number;
  readonly at: number;
}

type RangeStripSlice = Omit<RangeStripStoreState, 'value' | 'held'>;

const DEFAULT_WIDTH = 560;
const MIN_WIDTH = 120;
const MAX_WIDTH = 1400;
const DEFAULT_HEIGHT = 32;
const MIN_HEIGHT = 20;
const MAX_HEIGHT = 96;
const STEPS_PER_SPAN = 12;
/** Room above and below the line, so that the frame never lies on it. */
const INSET_Y = 4;
/** A frame around a very small part can still be seen. */
const MIN_FRAME = 8;
const LINE_WIDTH = 1;
const TOLERANCE = 0.25;

const KEYS: readonly HandledKey[] = [
  'ArrowRight',
  'ArrowUp',
  'ArrowLeft',
  'ArrowDown',
  'Home',
  'End',
  'PageUp',
  'PageDown',
];

export const rangeStripPrimitive = definePrimitive({
  name: 'range-strip',
  controlled: ['value'],
  options: {
    label: 'string',
    domain: 'value',
    points: 'list',
    yDomain: 'value',
    gaps: 'list',
    span: 'number',
    value: 'number',
    defaultValue: 'number',
    onValueChange: 'callback',
    step: 'number',
    formatRange: 'callback',
    color: 'string',
    width: 'number',
    height: 'number',
  },
  state: (options: RangeStripOptions): RangeStripStoreState => {
    const slice = buildSlice(options);
    const start = options.value ?? options.defaultValue ?? slice.max;
    return { ...slice, value: within(start, slice), held: null };
  },
  sync: (
    options: RangeStripOptions,
    current: RangeStripStoreState,
  ): Partial<RangeStripStoreState> => {
    const slice = buildSlice(options);
    return { ...slice, value: within(options.value ?? current.value, slice) };
  },
  api: (context): RangeStripApi => {
    const change = createChange(context);
    const keepShapes = createChartMemo<readonly VectorShapeSpec[]>();

    const commit = (
      next: number,
      reason: RangeStripChangeReason,
      source: 'keyboard' | 'pointer' | 'programmatic',
    ): boolean => change('value', within(next, context.store.get()), { reason, source });
    const getFrame = (): RangeStripFrame => frameOf(context.store.get());

    return {
      getValue: () => context.store.get().value,
      getFrame,
      getShapes: (tokens) => {
        const { width, height } = context.store.get();
        const { id, points, domain, yDomain, gaps, color } = context.options();
        return keepShapes(
          [
            id,
            points,
            domain.min,
            domain.max,
            yDomain.min,
            yDomain.max,
            width,
            height,
            color,
            tokens,
            ...(gaps ?? []).flatMap((gap) => [gap.from, gap.to]),
          ],
          () => buildShapes(context.options(), width, height, tokens),
        );
      },
      describe: () => {
        const { value, span } = context.store.get();
        const { formatRange } = context.options();
        return formatRange?.(value, value + span) ?? `${value} to ${value + span}`;
      },
      setValue: (next) => commit(next, 'imperative', 'programmatic'),
      stepBy: (delta) => commit(change.latest('value') + delta, 'step-key', 'keyboard'),
      grab: (px) => {
        const state = context.store.get();
        const { left, width } = getFrame();
        const inside = px >= left && px <= left + width;
        context.store.set({ held: { offset: inside ? px - left : width / 2, at: px } });
        if (!inside) commit(valueAt(px - width / 2, state), 'track-press', 'pointer');
      },
      dragTo: (px) => {
        const state = context.store.get();
        const { held } = state;
        if (held === null || held.at === px) return;
        // A change of the store draws the strip again, also where its owner holds the value.
        context.store.set({ held: { ...held, at: px } });
        commit(valueAt(px - held.offset, state), 'drag', 'pointer');
      },
      drop: () => {
        if (context.store.get().held !== null) context.store.set({ held: null });
      },
    };
  },
  slots: (slot) => ({
    root: slot<BaseSlotProps, { readonly dragging: boolean }>({
      state: (s) => ({ dragging: s.held !== null }),
    }),
    strip: slot<BaseSlotProps, { readonly dragging: boolean }>({
      role: 'slider',
      focus: 'tab-stop',
      keys: KEYS,
      state: (s) => ({ dragging: s.held !== null }),
      attrs: (s, { api }) => ({
        'aria-label': s.label,
        'aria-valuemin': String(s.min),
        'aria-valuemax': String(s.max),
        'aria-valuenow': String(s.value),
        'aria-valuetext': api.describe(),
        'aria-orientation': 'horizontal',
      }),
      on: {
        keyDown: (event, { api, state }) => {
          const { step, span, min, max } = state;
          const deltas: Readonly<Record<string, number>> = {
            ArrowRight: step,
            ArrowUp: step,
            ArrowLeft: -step,
            ArrowDown: -step,
            PageUp: span,
            PageDown: -span,
            Home: min - max,
            End: max - min,
          };
          const delta = deltas[event.key];
          if (delta === undefined) return;
          event.stopPropagation();
          api.stepBy(delta);
        },
        pointerDown: (event, { api }) => {
          if (event.localX === undefined) return;
          event.stopPropagation();
          api.grab(event.localX);
        },
        pointerMove: (event, { api, state }) => {
          if (state.held === null) return;
          if (event.button !== 'left') api.drop();
          else if (event.localX !== undefined) api.dragTo(event.localX);
        },
        pointerUp: (_event, { api }) => {
          api.drop();
        },
      },
    }),
    frame: slot<BaseSlotProps, { readonly dragging: boolean }>({
      role: 'presentation',
      state: (s) => ({ dragging: s.held !== null }),
      attrs: () => ({ 'aria-hidden': 'true' }),
    }),
  }),
  agent: { actions: ['setValue', 'stepBy'] },
});

type RangeStripPrimitiveInstance = ReturnType<typeof rangeStripPrimitive.create>;

/** Renders a whole stretch in small, with a frame that can be moved along it. */
export function renderRangeStrip(
  context: KitRenderContext | undefined,
  options: RangeStripRenderOptions,
): NativeElement {
  const env = resolveRenderEnvironment(context);
  const { instance: explicitInstance, tooltip, ...primitiveOptions } = options;
  const instance = mountPrimitive(rangeStripPrimitive, primitiveOptions, env, explicitInstance);
  const { width, height, held } = instance.getState();
  const frame = instance.api.getFrame();
  // The frame stays under the pointer while it is dragged.
  const shared = { instance, context, reducedMotion: held !== null || env.reducedMotion };
  const strip = renderPart({
    ...shared,
    part: instance.part('strip'),
    container: 'div',
    windowDrag: held !== null,
    // An owner that holds the value is drawn again after each key.
    notifyOnActivation: true,
    tooltip,
    styleOverride: { width, height },
    children: [
      renderVectorSurface({
        id: `${options.id}-surface`,
        width,
        height,
        shapes: instance.api.getShapes(env.tokens),
        reusePaths: true,
      }),
      renderPart({
        ...shared,
        part: instance.part('frame'),
        styleOverride: {
          position: 'absolute',
          inset: { left: Math.round(frame.left), top: env.tokens.space.s0 },
          width: Math.round(frame.width),
          height,
        },
      }),
    ],
  });
  return (
    renderPart({
      ...shared,
      part: instance.part('root'),
      container: 'row',
      styleOverride: { width },
      children: [strip],
    }) ?? div().id(options.id)
  );
}

function buildSlice(options: RangeStripOptions): RangeStripSlice {
  const { min } = options.domain;
  const length = Math.max(0, options.domain.max - min);
  const span = Number.isFinite(options.span) ? Math.min(length, Math.max(0, options.span)) : length;
  const { step } = options;
  return {
    min,
    max: min + length - span,
    span,
    step:
      step !== undefined && Number.isFinite(step) && step > 0 ? step : span / STEPS_PER_SPAN || 1,
    width: chartDimension(options.width, DEFAULT_WIDTH, MIN_WIDTH, MAX_WIDTH),
    height: chartDimension(options.height, DEFAULT_HEIGHT, MIN_HEIGHT, MAX_HEIGHT),
    label: options.label,
  };
}

function within(value: number, { min, max }: Pick<RangeStripSlice, 'min' | 'max'>): number {
  return Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : max;
}

/** The frame moves over the part of the strip it does not fill, so that it always reaches both ends. */
function frameOf(state: Omit<RangeStripStoreState, 'held'>): RangeStripFrame {
  const { min, max, span, value } = state;
  const whole = max - min + span;
  const width =
    whole <= 0
      ? state.width
      : Math.min(state.width, Math.max(MIN_FRAME, (span / whole) * state.width));
  const share = max <= min ? 0 : (value - min) / (max - min);
  return { left: share * (state.width - width), width };
}

function valueAt(left: number, state: RangeStripStoreState): number {
  const room = state.width - frameOf(state).width;
  return room <= 0 ? state.min : state.min + (left / room) * (state.max - state.min);
}

function buildShapes(
  options: RangeStripOptions,
  width: number,
  height: number,
  tokens: KitTokens,
): readonly VectorShapeSpec[] {
  const id = options.id ?? '';
  const box = { x: 0, y: INSET_Y, width, height: height - 2 * INSET_Y };
  const { segments } = computeTrendLinePath(
    options.points,
    options.domain,
    options.yDomain,
    box,
    options.gaps ?? [],
  );
  return [
    ...gapShapes(
      `${id}-gaps`,
      computeGapBands(options.gaps ?? [], options.domain, box),
      0,
      height,
      tokens,
    ),
    ...polylineShapes(
      `${id}-line`,
      segments.map((segment) => simplifyPolyline(segment, TOLERANCE)),
      { strokeColor: options.color ?? tokens.colors.soft, strokeWidth: LINE_WIDTH },
    ),
  ];
}
