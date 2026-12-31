/**
 * Headless `scroll-area` primitive and GPUI adapter renderer.
 *
 * Provides a bounded scroll viewport with permanently reserved scrollbar edge
 * padding (10px compact, 12px regular) so hovering never shifts content width,
 * deterministic proportional thumb math, wheel and keyboard scrolling
 * (ArrowUp, ArrowDown, ArrowLeft, ArrowRight, PageUp, PageDown, Home, and End),
 * and hover/active/focused/disabled/pending scrollbar states.
 */

import { div, type NativeElement } from 'gpui-kit';
import {
  type KitRenderContext,
  mountPrimitive,
  renderPart,
  resolveRenderEnvironment,
} from '../../adapter/render-part.ts';
import {
  type BaseSlotProps,
  definePrimitive,
  type KitKeyEvent,
  type KitWheelEvent,
  type PrimitiveBaseOptions,
} from '../../define-primitive.ts';
import type { KitDensity, SkinPartStyle } from '../../skins/contract.ts';
import {
  type ChangeDetails,
  type ChangeDispatchOptions,
  type ChangeSource,
  type ControllerHandle,
  createChange,
  createController,
} from '../../store.ts';

type ScrollAreaOrientation = 'vertical' | 'horizontal';
export type ScrollAreaChangeReason = 'wheel' | 'step-key' | 'imperative';

export interface ScrollThumbMetrics {
  readonly scrollable: boolean;
  readonly maxScroll: number;
  readonly scrollOffset: number;
  readonly ratio: number;
  readonly thumbLength: number;
  readonly thumbOffset: number;
}

interface ScrollAreaOptions extends PrimitiveBaseOptions {
  readonly orientation?: ScrollAreaOrientation | undefined;
  readonly viewportSize?: number | undefined;
  readonly contentSize?: number | undefined;
  readonly minThumbLength?: number | undefined;
  readonly step?: number | undefined;
  readonly scrollOffset?: number | undefined;
  readonly defaultScrollOffset?: number | undefined;
  readonly hovered?: boolean | undefined;
  readonly dragging?: boolean | undefined;
  readonly disabled?: boolean | undefined;
  readonly pending?: boolean | undefined;
  readonly ariaLabel?: string | undefined;
  readonly onScrollOffsetChange?:
    | ((offset: number, details: ChangeDetails<ScrollAreaChangeReason>) => void)
    | undefined;
  readonly controller?: ScrollAreaController | undefined;
}

interface ScrollAreaPartState {
  readonly orientation: ScrollAreaOrientation;
  readonly scrollable: boolean;
  readonly scrollOffset: number;
  readonly maxScroll: number;
  readonly highlighted: boolean;
  readonly active: boolean;
  readonly disabled: boolean;
  readonly pending: boolean;
}

interface ScrollAreaStoreState {
  readonly orientation: ScrollAreaOrientation;
  readonly viewportSize: number;
  readonly contentSize: number;
  readonly minThumbLength: number;
  readonly step: number;
  readonly scrollOffset: number;
  readonly hovered: boolean;
  readonly dragging: boolean;
  readonly disabled: boolean;
  readonly pending: boolean;
  readonly ariaLabel: string;
}

interface ScrollAreaApi {
  readonly getOffset: () => number;
  readonly getMetrics: () => ScrollThumbMetrics;
  readonly scrollTo: (
    offset: number,
    details?: ChangeDispatchOptions<ScrollAreaChangeReason>,
  ) => boolean;
  readonly scrollBy: (
    delta: number,
    details?: ChangeDispatchOptions<ScrollAreaChangeReason>,
  ) => boolean;
  readonly scrollToStart: (source?: ChangeSource) => boolean;
  readonly scrollToEnd: (source?: ChangeSource) => boolean;
  readonly setHovered: (hovered: boolean) => void;
  readonly handleKeyDown: (event: KitKeyEvent) => void;
  readonly handleWheel: (event: KitWheelEvent) => void;
}

export type ScrollAreaController = ControllerHandle<ScrollAreaApi>;

interface ScrollAreaRenderOptions extends Omit<ScrollAreaOptions, 'id'> {
  readonly id: string;
  readonly density?: KitDensity | undefined;
  readonly focused?: boolean | undefined;
  readonly tooltip?: string | undefined;
  readonly children?: readonly (NativeElement | string | null | undefined)[] | undefined;
  readonly instance?: ScrollAreaPrimitiveInstance | undefined;
}

const VERTICAL_KEYS = ['ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End'] as const;
const HORIZONTAL_KEYS = ['ArrowLeft', 'ArrowRight', 'PageUp', 'PageDown', 'Home', 'End'] as const;

/**
 * Computes deterministic scrollbar thumb length and offset from viewport,
 * content, and track dimensions, clamped within `[minThumbLength, trackLength]`.
 */
export function computeScrollThumbMetrics(params: {
  readonly viewportSize: number;
  readonly contentSize: number;
  readonly scrollOffset: number;
  readonly trackLength?: number | undefined;
  readonly minThumbLength?: number | undefined;
}): ScrollThumbMetrics {
  const viewport = Math.max(1, finiteOr(params.viewportSize, 1));
  const content = Math.max(0, finiteOr(params.contentSize, viewport));
  const track = Math.max(1, finiteOr(params.trackLength, viewport));
  const minThumb = Math.max(1, Math.min(track, finiteOr(params.minThumbLength, 24)));
  const maxScroll = Math.max(0, content - viewport);
  const scrollable = maxScroll > 0;
  const scrollOffset = scrollable
    ? Math.max(0, Math.min(maxScroll, finiteOr(params.scrollOffset, 0)))
    : 0;
  const ratio = scrollable ? scrollOffset / maxScroll : 0;
  const rawThumb = content > 0 ? Math.round((viewport / content) * track) : track;
  const thumbLength = scrollable ? Math.min(track, Math.max(minThumb, rawThumb)) : 0;
  const travel = Math.max(0, track - thumbLength);
  const thumbOffset = Math.round(ratio * travel);

  return { scrollable, maxScroll, scrollOffset, ratio, thumbLength, thumbOffset };
}

export const scrollAreaPrimitive = definePrimitive({
  name: 'scroll-area',
  options: {
    orientation: 'string',
    viewportSize: 'number',
    contentSize: 'number',
    minThumbLength: 'number',
    step: 'number',
    scrollOffset: 'number',
    defaultScrollOffset: 'number',
    hovered: 'boolean',
    dragging: 'boolean',
    disabled: 'boolean',
    pending: 'boolean',
    ariaLabel: 'string',
    onScrollOffsetChange: 'callback',
    controller: 'value',
  },
  state: (options: ScrollAreaOptions): ScrollAreaStoreState =>
    buildScrollAreaState(options, options.scrollOffset ?? options.defaultScrollOffset ?? 0, false),
  controlled: ['scrollOffset'],
  sync: (options: ScrollAreaOptions, prev: ScrollAreaStoreState): Partial<ScrollAreaStoreState> =>
    buildScrollAreaState(options, options.scrollOffset ?? prev.scrollOffset, prev.hovered),
  api: (context): ScrollAreaApi => {
    const change = createChange(context);
    const getMetrics = (): ScrollThumbMetrics => {
      const s = context.store.get();
      return computeScrollThumbMetrics({
        viewportSize: s.viewportSize,
        contentSize: s.contentSize,
        scrollOffset: change.latest('scrollOffset'),
        minThumbLength: s.minThumbLength,
      });
    };
    const scrollTo = (
      raw: number,
      details?: ChangeDispatchOptions<ScrollAreaChangeReason>,
    ): boolean => {
      const s = context.store.get();
      if (s.disabled) return false;
      const maxScroll = Math.max(0, s.contentSize - s.viewportSize);
      const clamped = Math.max(0, Math.min(maxScroll, Math.round(finiteOr(raw, 0))));
      return change('scrollOffset', clamped, details);
    };
    const scrollBy = (
      delta: number,
      details?: ChangeDispatchOptions<ScrollAreaChangeReason>,
    ): boolean => scrollTo(change.latest('scrollOffset') + delta, details);

    return {
      getOffset: () => change.latest('scrollOffset'),
      getMetrics,
      scrollTo,
      scrollBy,
      scrollToStart: (source = 'keyboard') => scrollTo(0, { reason: 'step-key', source }),
      scrollToEnd: (source = 'keyboard') =>
        scrollTo(getMetrics().maxScroll, { reason: 'step-key', source }),
      setHovered: (hovered: boolean) => {
        if (context.options().hovered !== undefined) return;
        context.store.set({ hovered });
      },
      handleKeyDown: (event: KitKeyEvent) => {
        const s = context.store.get();
        if (s.disabled) return;
        const pageJump = Math.max(s.step, s.viewportSize - s.step);
        const decKey = s.orientation === 'horizontal' ? 'ArrowLeft' : 'ArrowUp';
        const incKey = s.orientation === 'horizontal' ? 'ArrowRight' : 'ArrowDown';
        if (event.key === decKey) {
          event.stopPropagation();
          scrollBy(-s.step, { reason: 'step-key', source: 'keyboard' });
        } else if (event.key === incKey) {
          event.stopPropagation();
          scrollBy(s.step, { reason: 'step-key', source: 'keyboard' });
        } else if (event.key === 'PageUp') {
          event.stopPropagation();
          scrollBy(-pageJump, { reason: 'step-key', source: 'keyboard' });
        } else if (event.key === 'PageDown') {
          event.stopPropagation();
          scrollBy(pageJump, { reason: 'step-key', source: 'keyboard' });
        } else if (event.key === 'Home') {
          event.stopPropagation();
          scrollTo(0, { reason: 'step-key', source: 'keyboard' });
        } else if (event.key === 'End') {
          event.stopPropagation();
          scrollTo(getMetrics().maxScroll, { reason: 'step-key', source: 'keyboard' });
        }
      },
      handleWheel: (event: KitWheelEvent) => {
        const s = context.store.get();
        if (s.disabled) return;
        const rawDelta = s.orientation === 'horizontal' ? event.deltaX : event.deltaY;
        if (rawDelta === 0) return;
        event.stopPropagation?.();
        scrollBy(-rawDelta, { reason: 'wheel', source: 'pointer' });
      },
    };
  },
  slots: (slot) => ({
    root: slot<BaseSlotProps, ScrollAreaPartState>({
      state: projectScrollAreaPartState,
      attrs: (s) => ({
        'data-orientation': s.orientation,
        'data-scroll-offset': String(s.scrollOffset),
        ...(s.hovered ? { 'data-hovered': '' } : {}),
        ...(s.disabled ? { 'aria-disabled': 'true', 'data-disabled': '' } : {}),
        ...(s.pending ? { 'aria-busy': 'true', 'data-pending': '' } : {}),
      }),
      on: { hoverChange: (hovered, { api }) => api.setHovered(hovered) },
    }),
    viewport: slot<BaseSlotProps, ScrollAreaPartState>({
      role: 'region',
      focus: 'tab-stop',
      keys: (s) => (s.orientation === 'horizontal' ? HORIZONTAL_KEYS : VERTICAL_KEYS),
      state: projectScrollAreaPartState,
      attrs: (s, { id }) => ({
        id: `${id}-viewport`,
        'aria-label': s.ariaLabel,
        ...(s.disabled ? { 'aria-disabled': 'true', 'data-disabled': '' } : {}),
        'data-scroll-offset': String(s.scrollOffset),
      }),
      on: {
        keyDown: (event, { api }) => api.handleKeyDown(event),
        wheel: (event, { api }) => api.handleWheel(event),
        hoverChange: (hovered, { api }) => api.setHovered(hovered),
      },
    }),
    content: slot<BaseSlotProps, ScrollAreaPartState>({
      role: 'presentation',
      state: projectScrollAreaPartState,
    }),
    rail: slot<BaseSlotProps, ScrollAreaPartState>({
      role: 'scrollbar',
      state: projectScrollAreaPartState,
      attrs: (s, { id }) => {
        const m = metricsOfState(s);
        return {
          'aria-controls': `${id}-viewport`,
          'aria-orientation': s.orientation,
          'aria-valuemin': '0',
          'aria-valuemax': String(m.maxScroll),
          'aria-valuenow': String(m.scrollOffset),
          ...(s.disabled ? { 'aria-disabled': 'true', 'data-disabled': '' } : {}),
          ...(s.hovered ? { 'data-hovered': '' } : {}),
        };
      },
      on: { hoverChange: (hovered, { api }) => api.setHovered(hovered) },
    }),
    thumb: slot<BaseSlotProps, ScrollAreaPartState>({
      role: 'presentation',
      present: (s) => metricsOfState(s).scrollable,
      state: projectScrollAreaPartState,
      attrs: (s) => ({
        ...(s.hovered ? { 'data-hovered': '' } : {}),
        ...(s.dragging ? { 'data-active': '' } : {}),
        ...(s.disabled ? { 'data-disabled': '' } : {}),
      }),
    }),
    spinner: slot<BaseSlotProps, ScrollAreaPartState>({
      role: 'presentation',
      present: (s) => s.pending,
      state: projectScrollAreaPartState,
    }),
  }),
  agent: { actions: ['scrollTo', 'scrollBy', 'scrollToStart', 'scrollToEnd'] },
});

type ScrollAreaPrimitiveInstance = ReturnType<typeof scrollAreaPrimitive.create>;

/** Creates an external imperative controller for a `scroll-area` instance. */
export function createScrollAreaController(): ScrollAreaController {
  return createController<ScrollAreaApi>();
}

/** Renders a `scroll-area` component into a GPUI `NativeElement` using the active skin. */
export function renderScrollArea(
  context: KitRenderContext | undefined,
  options: ScrollAreaRenderOptions,
): NativeElement {
  const env = resolveRenderEnvironment(context);
  const { density, focused, tooltip, children, instance: explicitInstance, ...primOpts } = options;
  const effectiveDensity = density ?? env.density ?? 'regular';
  const minThumbLength =
    options.minThumbLength ??
    (effectiveDensity === 'compact'
      ? env.tokens.density.compact.discSize
      : env.tokens.density.regular.discSize);
  const instance = mountPrimitive(
    scrollAreaPrimitive,
    { ...primOpts, minThumbLength },
    env,
    explicitInstance,
  );
  const s = instance.getState();
  const metrics = metricsOfState(s);
  const shared = { instance, context, variant: s.orientation, density };

  const contentOverride: SkinPartStyle | undefined =
    metrics.scrollOffset > 0
      ? s.orientation === 'horizontal'
        ? { margin: { left: -metrics.scrollOffset } }
        : { margin: { top: -metrics.scrollOffset } }
      : undefined;

  const contentEl = renderPart({
    ...shared,
    part: instance.part('content'),
    container: s.orientation === 'horizontal' ? 'row' : 'column',
    styleOverride: contentOverride,
    children,
  });

  const viewportSizeOverride: SkinPartStyle =
    s.orientation === 'horizontal' ? { width: s.viewportSize } : { height: s.viewportSize };

  const viewportEl = renderPart({
    ...shared,
    part: instance.part('viewport'),
    container: s.orientation === 'horizontal' ? 'row' : 'column',
    focused,
    styleOverride: viewportSizeOverride,
    children: [contentEl],
  });

  const thumbOverride: SkinPartStyle =
    s.orientation === 'horizontal'
      ? { width: metrics.thumbLength, inset: { left: metrics.thumbOffset } }
      : { height: metrics.thumbLength, inset: { top: metrics.thumbOffset } };

  const thumbEl = renderPart({
    ...shared,
    part: instance.part('thumb'),
    styleOverride: thumbOverride,
  });

  const railEl = renderPart({
    ...shared,
    part: instance.part('rail'),
    children: [thumbEl],
  });

  const spinnerEl = renderPart({
    ...shared,
    part: instance.part('spinner'),
    pendingIndicator: true,
  });

  const rootEl = renderPart({
    ...shared,
    part: instance.part('root'),
    container: 'row',
    tooltip,
    children: [viewportEl, railEl, spinnerEl],
  });

  return rootEl ?? div().id(options.id);
}

function buildScrollAreaState(
  options: ScrollAreaOptions,
  rawOffset: number,
  prevHovered: boolean,
): ScrollAreaStoreState {
  const viewportSize = Math.max(1, finiteOr(options.viewportSize, 160));
  const contentSize = Math.max(0, finiteOr(options.contentSize, viewportSize));
  const maxScroll = Math.max(0, contentSize - viewportSize);
  return {
    orientation: options.orientation ?? 'vertical',
    viewportSize,
    contentSize,
    minThumbLength: Math.max(1, finiteOr(options.minThumbLength, 24)),
    step: Math.max(1, finiteOr(options.step, 24)),
    scrollOffset: Math.max(0, Math.min(maxScroll, Math.round(finiteOr(rawOffset, 0)))),
    hovered: options.hovered !== undefined ? options.hovered : prevHovered,
    dragging: options.dragging === true,
    disabled: options.disabled === true,
    pending: options.pending === true,
    ariaLabel: options.ariaLabel ?? 'Scrollable region',
  };
}

function metricsOfState(s: ScrollAreaStoreState): ScrollThumbMetrics {
  return computeScrollThumbMetrics({
    viewportSize: s.viewportSize,
    contentSize: s.contentSize,
    scrollOffset: s.scrollOffset,
    minThumbLength: s.minThumbLength,
  });
}

function projectScrollAreaPartState(s: ScrollAreaStoreState): ScrollAreaPartState {
  const m = metricsOfState(s);
  return {
    orientation: s.orientation,
    scrollable: m.scrollable,
    scrollOffset: m.scrollOffset,
    maxScroll: m.maxScroll,
    highlighted: s.hovered,
    active: s.dragging,
    disabled: s.disabled,
    pending: s.pending,
  };
}

function finiteOr(candidate: number | undefined, fallback: number): number {
  return typeof candidate === 'number' && Number.isFinite(candidate) ? candidate : fallback;
}
