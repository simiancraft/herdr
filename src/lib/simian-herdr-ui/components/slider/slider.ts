/**
 * Headless `slider` primitive and GPUI adapter renderer.
 *
 * Implements controlled and uncontrolled range selection with step snapping,
 * cancelable `ChangeDetails`, read-only and disabled guards, keyboard stepping
 * (ArrowRight, ArrowUp, ArrowLeft, ArrowDown, PageUp, PageDown, Home, and End),
 * track pointer positioning, and whole-thumb end geometry without retained host state.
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
  type PrimitiveBaseOptions,
} from '../../define-primitive.ts';
import type { KitDensity, KitTone } from '../../skins/contract.ts';
import {
  type ChangeDetails,
  type ChangeDispatchOptions,
  type ControllerHandle,
  createChange,
  createController,
} from '../../store.ts';

export type SliderChangeReason = 'step-key' | 'track-press' | 'drag' | 'reset' | 'imperative';

export interface SliderApi {
  readonly getValue: () => number;
  readonly getRatio: () => number;
  readonly formatValue: (value?: number) => string;
  readonly setValue: (next: number, details?: ChangeDispatchOptions<SliderChangeReason>) => boolean;
  readonly stepBy: (delta: number, details?: ChangeDispatchOptions<SliderChangeReason>) => boolean;
  readonly setToMin: (details?: ChangeDispatchOptions<SliderChangeReason>) => boolean;
  readonly setToMax: (details?: ChangeDispatchOptions<SliderChangeReason>) => boolean;
  readonly setFromPointer: (localX: number, reason?: 'track-press' | 'drag') => boolean;
  readonly reset: () => boolean;
}

export type SliderController = ControllerHandle<SliderApi>;

export interface SliderOptions extends PrimitiveBaseOptions {
  readonly value?: number | undefined;
  readonly defaultValue?: number | undefined;
  readonly onValueChange?:
    | ((value: number, details: ChangeDetails<SliderChangeReason>) => void)
    | undefined;
  readonly min?: number | undefined;
  readonly max?: number | undefined;
  readonly step?: number | undefined;
  readonly largeStep?: number | undefined;
  readonly label?: string | undefined;
  readonly ariaLabel?: string | undefined;
  readonly formatValue?: ((value: number) => string) | undefined;
  readonly trackWidthPx?: number | undefined;
  readonly thumbSizePx?: number | undefined;
  readonly disabled?: boolean | undefined;
  readonly readOnly?: boolean | undefined;
  readonly pending?: boolean | undefined;
  readonly controller?: SliderController | undefined;
}

export interface SliderPartState {
  readonly value: number;
  readonly min: number;
  readonly max: number;
  readonly disabled: boolean;
  readonly readOnly: boolean;
  readonly pending: boolean;
}

interface SliderStoreState extends SliderPartState {
  readonly dragOffset: number | null;
  readonly initialValue: number;
  readonly step: number;
  readonly largeStep: number;
  readonly label: string;
  readonly ariaLabel: string | undefined;
  readonly hasCustomFormat: boolean;
  readonly trackWidthPx: number;
  readonly thumbSizePx: number;
}

export interface SliderRenderOptions extends Omit<SliderOptions, 'thumbSizePx' | 'strict'> {
  readonly id: string;
  readonly tooltip?: string | undefined;
  readonly focused?: boolean | undefined;
  readonly tone?: KitTone | undefined;
  readonly density?: KitDensity | undefined;
  readonly instance?: SliderPrimitiveInstance | undefined;
}

export const sliderPrimitive = definePrimitive({
  name: 'slider',
  options: {
    value: 'number',
    defaultValue: 'number',
    onValueChange: 'callback',
    min: 'number',
    max: 'number',
    step: 'number',
    largeStep: 'number',
    label: 'string',
    ariaLabel: 'string',
    formatValue: 'callback',
    trackWidthPx: 'number',
    thumbSizePx: 'number',
    disabled: 'boolean',
    readOnly: 'boolean',
    pending: 'boolean',
    controller: 'value',
  },
  state: (options: SliderOptions): SliderStoreState => {
    const base = buildSliderSlice(options);
    const value = clampNumber(
      options.value ?? options.defaultValue ?? base.min,
      base.min,
      base.max,
    );
    return {
      ...base,
      value,
      dragOffset: null,
      initialValue: clampNumber(options.defaultValue ?? value, base.min, base.max),
    };
  },
  controlled: ['value'],
  sync: (options: SliderOptions, current: SliderStoreState): Partial<SliderStoreState> => {
    const base = buildSliderSlice(options);
    return {
      ...base,
      dragOffset: base.disabled || base.readOnly ? null : current.dragOffset,
      value: clampNumber(options.value ?? current.value, base.min, base.max),
      ...(options.defaultValue !== undefined
        ? { initialValue: clampNumber(options.defaultValue, base.min, base.max) }
        : {}),
    };
  },
  api: (context): SliderApi => {
    const change = createChange(context);
    const commit = (
      raw: number,
      snap: boolean,
      details?: ChangeDispatchOptions<SliderChangeReason>,
      fallbackReason: SliderChangeReason = 'imperative',
    ): boolean => {
      const s = context.store.get();
      if (s.disabled || s.readOnly) return false;
      const clamped = clampNumber(raw, s.min, s.max);
      const next =
        !snap || clamped === s.min || clamped === s.max
          ? clamped
          : clampNumber(snapToStep(clamped, s.min, s.step), s.min, s.max);
      return change('value', next, {
        reason: details?.reason ?? fallbackReason,
        source: details?.source,
      });
    };

    return {
      getValue: () => context.store.get().value,
      getRatio: () => {
        const { value, min, max } = context.store.get();
        return max <= min ? 0 : clampNumber((value - min) / (max - min), 0, 1);
      },
      formatValue: (explicit?: number) => {
        const v = explicit ?? context.store.get().value;
        const fmt = context.options().formatValue;
        return typeof fmt === 'function' ? fmt(v) : String(v);
      },
      setValue: (next, details) => commit(next, true, details, 'imperative'),
      stepBy: (delta, details) => commit(change.latest('value') + delta, true, details, 'step-key'),
      setToMin: (details) => commit(context.store.get().min, false, details, 'step-key'),
      setToMax: (details) => commit(context.store.get().max, false, details, 'step-key'),
      setFromPointer: (localX, reason = 'track-press') => {
        const { min, max, trackWidthPx, thumbSizePx } = context.store.get();
        const ratio = clampNumber(
          (localX - thumbSizePx / 2) / Math.max(1, trackWidthPx - thumbSizePx),
          0,
          1,
        );
        const raw = ratio <= 0 ? min : ratio >= 1 ? max : min + ratio * (max - min);
        return commit(raw, ratio > 0 && ratio < 1, { reason, source: 'pointer' });
      },
      reset: () => {
        if (context.isControlled('value')) return false;
        const { initialValue, min, max } = context.store.get();
        return change('value', clampNumber(initialValue, min, max), {
          reason: 'reset',
          source: 'programmatic',
        });
      },
    };
  },
  slots: (slot) => ({
    root: slot<BaseSlotProps, SliderPartState>({
      state: projectSliderPartState,
      attrs: (s) => ({
        ...(s.disabled ? { 'data-disabled': '' } : {}),
        ...(s.readOnly ? { 'data-readonly': '' } : {}),
        ...(s.pending ? { 'data-pending': '' } : {}),
      }),
    }),
    label: slot<BaseSlotProps, SliderPartState>({
      present: (s) => s.label.length > 0,
      state: projectSliderPartState,
    }),
    track: slot<BaseSlotProps, SliderPartState>({
      role: 'presentation',
      state: projectSliderPartState,
      on: {
        pointerDown: (event, { api, state, store }) => {
          if (event.localX === undefined || state.disabled || state.readOnly) return;
          event.stopPropagation();
          // Hold the point grabbed on the thumb so pressing its edge never jumps.
          const radius = state.thumbSizePx / 2;
          const center =
            radius + Math.round(api.getRatio() * (state.trackWidthPx - state.thumbSizePx));
          const offset = event.localX - center;
          const onThumb = Math.abs(offset) <= radius;
          store.set({ dragOffset: onThumb ? offset : 0 });
          if (!onThumb) api.setFromPointer(event.localX);
        },
        pointerMove: (event, { api, state, store }) => {
          if (state.dragOffset === null) return;
          if (event.button !== 'left') {
            store.set({ dragOffset: null });
            return;
          }
          if (event.localX !== undefined)
            api.setFromPointer(event.localX - state.dragOffset, 'drag');
        },
        pointerUp: (_event, { store, state }) => {
          if (state.dragOffset !== null) store.set({ dragOffset: null });
        },
      },
    }),
    rail: slot<BaseSlotProps, SliderPartState>({
      role: 'presentation',
      state: projectSliderPartState,
    }),
    fill: slot<BaseSlotProps, SliderPartState>({
      role: 'presentation',
      state: projectSliderPartState,
    }),
    thumb: slot<BaseSlotProps, SliderPartState>({
      role: 'slider',
      focus: 'tab-stop',
      keys: [
        'ArrowRight',
        'ArrowUp',
        'ArrowLeft',
        'ArrowDown',
        'Home',
        'End',
        'PageUp',
        'PageDown',
      ],
      state: projectSliderPartState,
      attrs: (s, { api }) => {
        const accessibleLabel = s.ariaLabel ?? (s.label.length > 0 ? s.label : undefined);
        return {
          'aria-valuenow': String(s.value),
          'aria-valuemin': String(s.min),
          'aria-valuemax': String(s.max),
          ...(s.hasCustomFormat ? { 'aria-valuetext': api.formatValue(s.value) } : {}),
          'aria-orientation': 'horizontal',
          ...(accessibleLabel !== undefined ? { 'aria-label': accessibleLabel } : {}),
          ...(s.disabled ? { 'aria-disabled': 'true', 'data-disabled': '' } : {}),
          ...(s.readOnly ? { 'aria-readonly': 'true', 'data-readonly': '' } : {}),
          ...(s.pending ? { 'aria-busy': 'true', 'data-pending': '' } : {}),
        };
      },
      on: { keyDown: (event, { state, api }) => handleSliderKeyDown(event, state, api) },
    }),
    value: slot<BaseSlotProps, SliderPartState>({ state: projectSliderPartState }),
    spinner: slot<BaseSlotProps, SliderPartState>({
      role: 'presentation',
      present: (s) => s.pending,
      state: projectSliderPartState,
    }),
  }),
  agent: { actions: ['setValue', 'stepBy', 'setToMin', 'setToMax', 'reset'] },
});

type SliderPrimitiveInstance = ReturnType<typeof sliderPrimitive.create>;

/** Creates an external imperative controller for a `slider` instance. */
export function createSliderController(): SliderController {
  return createController<SliderApi>();
}

/** Renders a `slider` component into a GPUI `NativeElement` using the active skin. */
export function renderSlider(
  context: KitRenderContext | undefined,
  options: SliderRenderOptions,
): NativeElement {
  const env = resolveRenderEnvironment(context);
  const { focused, tooltip, tone, density, instance: explicitInstance, ...primOpts } = options;
  const effectiveDensity = density ?? env.density ?? 'regular';
  const thumbSize =
    effectiveDensity === 'compact'
      ? env.tokens.density.compact.indicator
      : env.tokens.density.regular.indicator;
  const trackWidth = Math.max(thumbSize, options.trackWidthPx ?? env.tokens.space.s32 * 5);
  const instance = mountPrimitive(
    sliderPrimitive,
    { ...primOpts, trackWidthPx: trackWidth, thumbSizePx: thumbSize },
    env,
    explicitInstance,
  );

  const ratio = instance.api.getRatio();
  const thumbLeft = Math.round(ratio * (trackWidth - thumbSize));
  const thumbTop = -Math.round((thumbSize - env.tokens.control.sliderTrackH) / 2);
  const fillWidth = ratio <= 0 ? 0 : Math.round(thumbLeft + thumbSize / 2);
  // Keep the thumb and fill locked to the pointer throughout a drag.
  const dragging = instance.getState().dragOffset !== null;
  const shared = { instance, context, tone, density, reducedMotion: dragging || env.reducedMotion };

  const trackEl = renderPart({
    ...shared,
    part: instance.part('track'),
    container: 'column',
    windowDrag: dragging,
    styleOverride: { width: trackWidth },
    children: [
      renderPart({
        ...shared,
        part: instance.part('rail'),
        styleOverride: { width: trackWidth },
        children: [
          renderPart({
            ...shared,
            part: instance.part('fill'),
            styleOverride: { width: fillWidth },
          }),
          renderPart({
            ...shared,
            part: instance.part('thumb'),
            focused,
            tooltip,
            styleOverride: { position: 'absolute', inset: { left: thumbLeft, top: thumbTop } },
          }),
        ],
      }),
    ],
  });
  const rootEl = renderPart({
    ...shared,
    part: instance.part('root'),
    container: 'row',
    children: [
      renderPart({
        ...shared,
        part: instance.part('label'),
        children: options.label ? [options.label] : [],
      }),
      trackEl,
      renderPart({
        ...shared,
        part: instance.part('value'),
        container: 'row',
        children: [instance.api.formatValue()],
      }),
      renderPart({ ...shared, part: instance.part('spinner'), pendingIndicator: true }),
    ],
  });
  return rootEl ?? div().id(options.id);
}

function handleSliderKeyDown(
  event: { readonly key: string; readonly stopPropagation: () => void },
  state: SliderStoreState,
  api: SliderApi,
): void {
  const details = { reason: 'step-key' as const, source: 'keyboard' as const };
  const deltas: Readonly<Record<string, number>> = {
    ArrowRight: state.step,
    ArrowUp: state.step,
    ArrowLeft: -state.step,
    ArrowDown: -state.step,
    PageUp: state.largeStep,
    PageDown: -state.largeStep,
  };
  const delta = deltas[event.key];
  if (delta !== undefined) {
    event.stopPropagation();
    api.stepBy(delta, details);
  } else if (event.key === 'Home') {
    event.stopPropagation();
    api.setToMin(details);
  } else if (event.key === 'End') {
    event.stopPropagation();
    api.setToMax(details);
  }
}

function projectSliderPartState(s: SliderStoreState): SliderPartState {
  return {
    value: s.value,
    min: s.min,
    max: s.max,
    disabled: s.disabled,
    readOnly: s.readOnly,
    pending: s.pending,
  };
}

function buildSliderSlice(options: SliderOptions) {
  const a = options.min !== undefined && Number.isFinite(options.min) ? options.min : 0;
  const b = options.max !== undefined && Number.isFinite(options.max) ? options.max : 100;
  const pos = (v: number | undefined, fallback: number) =>
    v !== undefined && Number.isFinite(v) && v > 0 ? v : fallback;
  return {
    min: Math.min(a, b),
    max: Math.max(a, b),
    step: pos(options.step, 1),
    largeStep: pos(options.largeStep, 10),
    trackWidthPx: pos(options.trackWidthPx, 160),
    thumbSizePx: pos(options.thumbSizePx, 14),
    label: options.label ?? '',
    ariaLabel: options.ariaLabel,
    hasCustomFormat: typeof options.formatValue === 'function',
    disabled: options.disabled === true,
    readOnly: options.readOnly === true,
    pending: options.pending === true,
  };
}

function clampNumber(value: number, min: number, max: number): number {
  return Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : min;
}

function snapToStep(raw: number, min: number, step: number): number {
  const stepped = min + Math.round((raw - min) / step) * step;
  const dot = (n: number) => {
    const s = String(n);
    const idx = s.indexOf('.');
    return idx === -1 ? 0 : s.length - idx - 1;
  };
  const decimals = Math.max(dot(min), dot(step));
  if (decimals === 0) return Math.round(stepped);
  const factor = 10 ** decimals;
  return Math.round(stepped * factor) / factor;
}
