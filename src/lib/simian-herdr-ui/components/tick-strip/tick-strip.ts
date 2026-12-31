/**
 * Headless `tick-strip` primitive and GPUI adapter renderer.
 *
 * Shows a stretch of time as a thin line with one small tick per moment, its
 * height taken from an optional weight. Moments too close to tell apart share
 * one tick with a count, and hatched gaps say that nothing is known there. The
 * pointer, the arrow keys, Home, and End pick a tick; a small plate above it
 * names the moment or the count, and a press reports the moments behind it.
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
  clusterTickMoments,
  findNearestCluster,
  type TickCluster,
  type TickMoment,
} from '../../behaviors/tick-geometry.ts';
import {
  computeGapBands,
  type TrendGap,
  type TrendGapBand,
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
  chartDimension,
  chartIndex,
  createChartMemo,
  describeChart,
  gapShapes,
  handleChartReadingKey,
  polylineShapes,
} from '../chart-parts.ts';

export interface TickStripOptions extends PrimitiveBaseOptions {
  /** The name at the left; it also names the strip for assistive technology. */
  readonly label: string;
  /** A few quiet words after the name, such as the stretch of time. */
  readonly note?: string | undefined;
  readonly domain: TrendRange;
  readonly moments: readonly TickMoment[];
  /** The sentence shown when there is no moment inside the domain. */
  readonly emptyLabel: string;
  readonly gaps?: readonly TrendGap[] | undefined;
  /** The whole width, the name included. */
  readonly width?: number | undefined;
  readonly height?: number | undefined;
  /** The width of the name, for strips that stand under each other. Fits the words by default. */
  readonly labelWidth?: number | undefined;
  /** How many heights the weights are sorted into. Defaults to three. */
  readonly steps?: 2 | 3 | undefined;
  readonly color?: Color | undefined;
  /** Names several moments behind one tick, such as `3 merges`. */
  readonly formatCount?: ((count: number) => string) | undefined;
  readonly onPress?: ((ids: readonly string[]) => void) | undefined;
}

export interface TickStripRenderOptions extends TickStripOptions {
  readonly id: string;
  readonly instance?: TickStripPrimitiveInstance | undefined;
}

export interface TickStripApi {
  readonly getPlot: () => TickStripPlot;
  readonly getShapes: (tokens: KitTokens) => readonly VectorShapeSpec[];
  /** The index of the tick being read, or `null`. */
  readonly getActive: () => number | null;
  readonly describe: () => string;
  readonly step: (delta: number) => boolean;
  readonly readFirst: () => boolean;
  readonly readLast: () => boolean;
  readonly clearReading: () => boolean;
  readonly pointAt: (px: number) => boolean;
  readonly leave: () => void;
  /** Starts reading when the keyboard, not the pointer, brought the focus. */
  readonly focusStrip: () => void;
  readonly pressActive: () => void;
}

interface TickStripPlot {
  readonly labelWidth: number;
  readonly width: number;
  readonly height: number;
  readonly ticks: readonly TickCluster[];
  readonly gapBands: readonly TrendGapBand[];
}

interface TickStripStoreState {
  readonly activeKey: string | null;
  readonly hasMoments: boolean;
  readonly count: number;
  readonly label: string;
  readonly width: number;
  readonly height: number;
}

type CountSlotProps = BaseSlotProps & { readonly id: string };

const DEFAULT_WIDTH = 560;
const MIN_WIDTH = 160;
const MAX_WIDTH = 1400;
const DEFAULT_HEIGHT = 24;
const MIN_HEIGHT = 16;
const MAX_HEIGHT = 64;
const DEFAULT_STEPS = 3;
const MIN_TICK_GAP = 2;
/** The shortest tick relative to the height; the steps share what is left evenly. */
const SHORTEST = 0.4;
const TICK_WIDTH = 1.5;
/** Lets every tick fill the same pixels, so that none looks fainter than its neighbour. */
const PIXEL_SHIFT = 0.25;
const MERGED_WIDTH = 3;
const REACH = 8;
const INSET = 2;
const LABEL_GAP = 16;
const WORD_GAP = 12;
const LABEL_CHAR = 7.3;
const SMALL_CHAR = 6.7;
const MAX_LABEL_SHARE = 0.5;
const PLATE_PADDING = 14;
const PLATE_HEIGHT = 20;

export const tickStripPrimitive = definePrimitive({
  name: 'tick-strip',
  controlled: [],
  options: {
    label: 'string',
    note: 'string',
    domain: 'value',
    moments: 'list',
    emptyLabel: 'string',
    gaps: 'list',
    width: 'number',
    height: 'number',
    labelWidth: 'number',
    steps: 'number',
    color: 'string',
    formatCount: 'callback',
    onPress: 'callback',
  },
  state: (options: TickStripOptions): TickStripStoreState => ({
    activeKey: null,
    ...buildTickStripSlice(options),
  }),
  sync: (options: TickStripOptions): Partial<TickStripStoreState> => buildTickStripSlice(options),
  api: (context): TickStripApi => {
    const keepPlot = createChartMemo<TickStripPlot>();
    const keepShapes = createChartMemo<readonly VectorShapeSpec[]>();
    let pointed = false;

    const getPlot = (): TickStripPlot => {
      const options = context.options();
      const { width, height } = context.store.get();
      return keepPlot(
        [
          options.moments,
          options.domain.min,
          options.domain.max,
          width,
          height,
          options.steps,
          options.label,
          options.note,
          options.labelWidth,
          ...(options.gaps ?? []).flatMap((gap) => [gap.from, gap.to]),
        ],
        () => buildTickStripPlot(options, width, height),
      );
    };
    const getActive = (): number | null => {
      const { activeKey } = context.store.get();
      const index = getPlot().ticks.findIndex((tick) => tick.key === activeKey);
      return index === -1 ? null : index;
    };
    const read = (index: number | null): boolean => {
      const { ticks } = getPlot();
      const at = chartIndex(index, ticks.length);
      return context.store.set({ activeKey: at === null ? null : (ticks[at]?.key ?? null) });
    };

    return {
      getPlot,
      getShapes: (tokens) => {
        const { id, color } = context.options();
        const plot = getPlot();
        return keepShapes([plot, tokens, id, color], () =>
          buildTickShapes(id ?? '', plot, color ?? tokens.colors.accent, tokens),
        );
      },
      getActive,
      describe: () => {
        const { label, count } = context.store.get();
        const at = getActive();
        const tick = at === null ? undefined : getPlot().ticks[at];
        const reading = tick === undefined ? '' : nameTick(tick, context.options());
        return describeChart(label, count, ['moment', 'moments'], reading);
      },
      step: (delta) => {
        const at = getActive();
        if (at === null) return read(delta > 0 ? 0 : getPlot().ticks.length - 1);
        return read(at + delta);
      },
      readFirst: () => read(0),
      readLast: () => read(getPlot().ticks.length - 1),
      clearReading: () => read(null),
      pointAt: (px) => {
        pointed = true;
        const index = findNearestCluster(getPlot().ticks, px, REACH);
        return read(index === -1 ? null : index);
      },
      leave: () => {
        pointed = false;
        read(null);
      },
      focusStrip: () => {
        if (!pointed && getActive() === null) read(0);
      },
      pressActive: () => {
        const at = getActive();
        const tick = at === null ? undefined : getPlot().ticks[at];
        if (tick !== undefined) context.options().onPress?.(tick.ids);
      },
    };
  },
  slots: (slot) => ({
    root: slot<BaseSlotProps, { readonly empty: boolean }>({
      state: (s) => ({ empty: !s.hasMoments }),
      attrs: (s) => ({
        'data-count': String(s.count),
        ...(s.hasMoments ? {} : { 'data-empty': 'true' }),
      }),
    }),
    label: slot<BaseSlotProps, Record<string, never>>({}),
    name: slot<BaseSlotProps, Record<string, never>>({}),
    note: slot<BaseSlotProps, Record<string, never>>({}),
    strip: slot<BaseSlotProps, { readonly active: boolean }>({
      role: 'region',
      focus: 'tab-stop',
      keys: CHART_READING_KEYS,
      present: (s) => s.hasMoments,
      state: (s) => ({ active: s.activeKey !== null }),
      attrs: (_s, { api }) => ({ 'aria-label': api.describe() }),
      on: {
        keyDown: (event, { api }) =>
          handleChartReadingKey(event, api.getActive() !== null, {
            step: api.step,
            first: api.readFirst,
            last: api.readLast,
            clear: api.clearReading,
          }),
        focus: ({ api }) => {
          api.focusStrip();
        },
        blur: ({ api }) => {
          api.clearReading();
        },
        pointerMove: ({ localX }, { api }) => {
          if (localX !== undefined) api.pointAt(localX);
        },
        pointerDown: ({ localX }, { api }) => {
          if (localX !== undefined) api.pointAt(localX);
        },
        hoverChange: (hovered, { api }) => {
          if (!hovered) api.leave();
        },
      },
      press: ({ api }) => {
        api.pressActive();
      },
    }),
    count: slot<CountSlotProps, Record<string, never>>({ props: { id: 'string' } }),
    reading: slot<BaseSlotProps, Record<string, never>>({
      role: 'status',
      present: (s) => s.hasMoments,
      attrs: () => ({ 'aria-live': 'polite' }),
    }),
    empty: slot<BaseSlotProps, Record<string, never>>({
      role: 'status',
      present: (s) => !s.hasMoments,
      attrs: () => ({ 'aria-live': 'polite' }),
    }),
  }),
  agent: {
    actions: ['step', 'readFirst', 'readLast', 'clearReading', 'pressActive'],
  },
});

export type TickStripPrimitiveInstance = ReturnType<typeof tickStripPrimitive.create>;

/** Renders moments on a stretch of time as small ticks beside a name. */
export function renderTickStrip(
  context: KitRenderContext | undefined,
  options: TickStripRenderOptions,
): NativeElement {
  const env = resolveRenderEnvironment(context);
  const { instance: explicitInstance, ...primitiveOptions } = options;
  const instance = mountPrimitive(tickStripPrimitive, primitiveOptions, env, explicitInstance);
  const { hasMoments, width } = instance.getState();
  const plot = instance.api.getPlot();
  const shared = { instance, context };

  const label = renderPart({
    ...shared,
    part: instance.part('label'),
    container: 'row',
    styleOverride: { width: plot.labelWidth },
    children: [
      renderPart({ ...shared, part: instance.part('name'), children: [options.label] }),
      options.note === undefined
        ? null
        : renderPart({ ...shared, part: instance.part('note'), children: [options.note] }),
    ],
  });

  return (
    renderPart({
      ...shared,
      part: instance.part('root'),
      container: 'row',
      styleOverride: { width },
      children: [
        label,
        hasMoments
          ? renderStrip(instance, context, options, plot, env.tokens)
          : renderPart({ ...shared, part: instance.part('empty'), children: [options.emptyLabel] }),
      ],
    }) ?? div().id(options.id)
  );
}

function buildTickStripSlice(options: TickStripOptions): Omit<TickStripStoreState, 'activeKey'> {
  const { min, max } = options.domain;
  const count = options.moments.filter(({ at }) => at >= min && at <= max).length;
  return {
    hasMoments: max > min && count > 0,
    count,
    label: options.label,
    width: chartDimension(options.width, DEFAULT_WIDTH, MIN_WIDTH, MAX_WIDTH),
    height: chartDimension(options.height, DEFAULT_HEIGHT, MIN_HEIGHT, MAX_HEIGHT),
  };
}

function buildTickStripPlot(
  options: TickStripOptions,
  width: number,
  height: number,
): TickStripPlot {
  const words =
    options.label.length * LABEL_CHAR +
    (options.note === undefined ? 0 : WORD_GAP + options.note.length * SMALL_CHAR);
  const labelWidth = Math.min(
    Math.round(width * MAX_LABEL_SHARE),
    chartDimension(options.labelWidth, Math.ceil(words), 0),
  );
  const stripWidth = width - labelWidth - LABEL_GAP;
  const inner = { left: INSET, width: stripWidth - 2 * INSET };
  return {
    labelWidth,
    width: stripWidth,
    height,
    ticks: clusterTickMoments(options.moments, options.domain, {
      ...inner,
      minGap: MIN_TICK_GAP,
      steps: options.steps ?? DEFAULT_STEPS,
      countRoom: (digits) => MERGED_WIDTH + INSET + digits * SMALL_CHAR,
    }),
    gapBands: computeGapBands(options.gaps ?? [], options.domain, {
      x: inner.left,
      width: inner.width,
    }),
  };
}

function buildTickShapes(
  id: string,
  plot: TickStripPlot,
  color: Color,
  tokens: KitTokens,
): readonly VectorShapeSpec[] {
  const middle = plot.height / 2;
  const line: (readonly TrendPixel[])[] = [];
  let start = INSET;
  for (const { left, right } of [...plot.gapBands].sort((a, b) => a.left - b.left)) {
    if (left > start)
      line.push([
        [start, middle],
        [left, middle],
      ] as const);
    start = Math.max(start, right);
  }
  if (start < plot.width - INSET) {
    line.push([
      [start, middle],
      [plot.width - INSET, middle],
    ] as const);
  }
  const ticksWhere = (merged: boolean): (readonly TrendPixel[])[] =>
    plot.ticks.filter((tick) => tick.count > 1 === merged).map((tick) => tickLine(tick, plot));
  return [
    ...gapShapes(`${id}-gaps`, plot.gapBands, 0, plot.height, tokens),
    ...polylineShapes(`${id}-line`, line, {
      strokeColor: tokens.colors.rule,
      strokeWidth: tokens.stroke.hairline,
    }),
    ...polylineShapes(`${id}-ticks`, ticksWhere(false), {
      strokeColor: color,
      strokeWidth: TICK_WIDTH,
    }),
    ...polylineShapes(`${id}-merged`, ticksWhere(true), {
      strokeColor: color,
      strokeWidth: MERGED_WIDTH,
    }),
  ];
}

function tickLine(tick: TickCluster, plot: TickStripPlot): readonly TrendPixel[] {
  const highest = plot.ticks.reduce((most, { step }) => Math.max(most, step), 1);
  const share = highest === 1 ? 1 : SHORTEST + ((1 - SHORTEST) * (tick.step - 1)) / (highest - 1);
  const half = (plot.height * share) / 2;
  const x = Math.round(tick.x) + PIXEL_SHIFT;
  return [
    [x, plot.height / 2 - half],
    [x, plot.height / 2 + half],
  ];
}

function renderStrip(
  instance: TickStripPrimitiveInstance,
  context: KitRenderContext | undefined,
  options: TickStripRenderOptions,
  plot: TickStripPlot,
  tokens: KitTokens,
): NativeElement | null {
  const shared = { instance, context };
  const active = plot.ticks[instance.api.getActive() ?? -1];
  const shapes = instance.api.getShapes(tokens);
  const counts = plot.ticks.flatMap((tick) => {
    if (!tick.showCount) return [];
    const node = renderPart({
      ...shared,
      part: instance.part('count', { id: tick.key }),
      children: [String(tick.count)],
    });
    return node === null
      ? []
      : [
          node
            .absolute()
            .left(Math.round(tick.x + MERGED_WIDTH))
            .top(tokens.space.s0),
        ];
  });
  const surface = renderVectorSurface({
    id: `${options.id}-surface`,
    width: plot.width,
    height: plot.height,
    shapes:
      active === undefined
        ? shapes
        : [
            ...shapes,
            {
              id: `${options.id}-active`,
              points: tickLine(active, plot),
              strokeColor: tokens.colors.foreground,
              strokeWidth: MERGED_WIDTH,
            },
          ],
    reusePaths: true,
    overlayNodes: counts,
  });
  return renderPart({
    ...shared,
    part: instance.part('strip'),
    container: 'div',
    notifyOnActivation: true,
    styleOverride: {
      width: plot.width,
      height: plot.height,
      cursor: active !== undefined && options.onPress !== undefined ? 'pointer' : 'default',
    },
    children: [surface, active === undefined ? null : renderPlate(shared, options, plot, active)],
  });
}

/** Names the tick being read, above the strip so that it covers no other tick. */
function renderPlate(
  shared: {
    readonly instance: TickStripPrimitiveInstance;
    readonly context: KitRenderContext | undefined;
  },
  options: TickStripRenderOptions,
  plot: TickStripPlot,
  tick: TickCluster,
): NativeElement | null {
  const text = nameTick(tick, options);
  const width = Math.min(plot.width, Math.ceil(text.length * SMALL_CHAR) + PLATE_PADDING);
  const left = Math.max(0, Math.min(plot.width - width, tick.x - width / 2));
  const above = -PLATE_HEIGHT - INSET;
  return (
    renderPart({
      ...shared,
      part: shared.instance.part('reading'),
      container: 'row',
      styleOverride: { width, height: PLATE_HEIGHT },
      children: [text],
    })
      ?.absolute()
      .left(Math.round(left))
      .top(above) ?? null
  );
}

function nameTick(tick: TickCluster, options: TickStripOptions): string {
  if (tick.count === 1) return tick.label;
  return options.formatCount?.(tick.count) ?? `${tick.count} moments`;
}
