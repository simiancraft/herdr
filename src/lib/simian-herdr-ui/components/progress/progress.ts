/**
 * Headless `progress` primitive and GPUI adapter renderer.
 *
 * Exposes `role="progressbar"` with determinate, indeterminate, and unavailable
 * modes, range clamping, explicit textual status for unknown or missing values,
 * and zero-fill omission so 0% renders no false 1px artifact.
 */

import { div, type NativeElement } from 'gpui-kit';
import {
  type KitRenderContext,
  mountPrimitive,
  renderPart,
  resolveRenderEnvironment,
} from '../../adapter/render-part.ts';
import { measuredTrack } from '../../adapter/track-width.ts';
import {
  type BaseSlotProps,
  definePrimitive,
  type PrimitiveBaseOptions,
} from '../../define-primitive.ts';
import type { KitDensity, KitTone, SkinPartStyle } from '../../skins/contract.ts';

type ProgressMode = 'determinate' | 'indeterminate' | 'unavailable';

interface ProgressOptions extends PrimitiveBaseOptions {
  readonly value?: number | undefined;
  readonly defaultValue?: number | undefined;
  readonly min?: number | undefined;
  readonly max?: number | undefined;
  readonly indeterminate?: boolean | undefined;
  readonly unavailable?: boolean | undefined;
  readonly disabled?: boolean | undefined;
  readonly label?: string | undefined;
  readonly valueText?: string | undefined;
  readonly showValue?: boolean | undefined;
  readonly ariaLabel?: string | undefined;
}

interface ProgressPartState {
  readonly mode: ProgressMode;
  readonly value: number;
  readonly min: number;
  readonly max: number;
  readonly fraction: number;
  readonly indeterminate: boolean;
  readonly disabled: boolean;
}

interface ProgressStoreState extends ProgressPartState {
  readonly label: string;
  readonly valueText: string;
  readonly showValue: boolean;
  readonly ariaLabel: string | undefined;
}

interface ProgressRenderOptions extends Omit<ProgressOptions, 'id'> {
  readonly id: string;
  readonly tooltip?: string | undefined;
  readonly tone?: KitTone | undefined;
  readonly density?: KitDensity | undefined;
  readonly reducedMotion?: boolean | undefined;
  readonly instance?: ProgressPrimitiveInstance | undefined;
}

export const progressPrimitive = definePrimitive({
  name: 'progress',
  options: {
    value: 'number',
    defaultValue: 'number',
    min: 'number',
    max: 'number',
    indeterminate: 'boolean',
    unavailable: 'boolean',
    disabled: 'boolean',
    label: 'string',
    valueText: 'string',
    showValue: 'boolean',
    ariaLabel: 'string',
  },
  state: (options: ProgressOptions): ProgressStoreState =>
    resolveProgressState(options, options.defaultValue),
  controlled: ['value'],
  sync: (options: ProgressOptions, prev: ProgressStoreState): Partial<ProgressStoreState> =>
    resolveProgressState(options, options.value !== undefined ? options.value : prev.value),
  api: (context) => ({
    getValue: (): number => context.store.get().value,
    getFraction: (): number => context.store.get().fraction,
    getMode: (): ProgressMode => context.store.get().mode,
    setValue: (nextValue: number): void => {
      if (context.isControlled('value')) return;
      context.store.set(resolveProgressState(context.options(), nextValue));
    },
  }),
  slots: (slot) => ({
    root: slot<BaseSlotProps, ProgressPartState>({
      role: 'progressbar',
      state: projectProgressPartState,
      attrs: (s) => ({
        'aria-valuemin': String(s.min),
        'aria-valuemax': String(s.max),
        ...(s.mode === 'determinate' ? { 'aria-valuenow': String(s.value) } : {}),
        'aria-valuetext': s.valueText,
        ...(s.ariaLabel !== undefined ? { 'aria-label': s.ariaLabel } : {}),
        ...(s.mode === 'indeterminate' ? { 'aria-busy': 'true' } : {}),
        ...(s.disabled ? { 'aria-disabled': 'true', 'data-disabled': '' } : {}),
        'data-state': s.mode,
      }),
    }),
    header: slot<BaseSlotProps, ProgressPartState>({
      role: 'presentation',
      present: (s) => s.label.length > 0 || s.showValue,
      state: projectProgressPartState,
      attrs: (s) => ({ 'data-state': s.mode }),
    }),
    label: slot<BaseSlotProps, ProgressPartState>({
      present: (s) => s.label.length > 0,
      state: projectProgressPartState,
    }),
    value: slot<BaseSlotProps, ProgressPartState>({
      present: (s) => s.showValue,
      state: projectProgressPartState,
      attrs: (s) => ({ 'data-state': s.mode }),
    }),
    track: slot<BaseSlotProps, ProgressPartState>({
      role: 'presentation',
      state: projectProgressPartState,
      attrs: (s) => ({ 'data-state': s.mode }),
    }),
    fill: slot<BaseSlotProps, ProgressPartState>({
      role: 'presentation',
      present: (s) => s.mode !== 'unavailable',
      state: projectProgressPartState,
      attrs: (s) => ({ 'data-state': s.mode }),
    }),
  }),
  agent: {
    actions: ['setValue'],
  },
});

type ProgressPrimitiveInstance = ReturnType<typeof progressPrimitive.create>;

/** Renders a `progress` component into a GPUI `NativeElement` using the active skin. */
export function renderProgress(
  context: KitRenderContext | undefined,
  options: ProgressRenderOptions,
): NativeElement {
  const env = resolveRenderEnvironment(context);
  const {
    tooltip,
    tone,
    density,
    reducedMotion,
    instance: explicitInstance,
    ...primOpts
  } = options;
  const instance = mountPrimitive(progressPrimitive, primOpts, env, explicitInstance);
  const snapshot = instance.getState();
  const shared = { instance, context, variant: snapshot.mode, tone, density, reducedMotion };

  const headerEl = renderPart({
    ...shared,
    part: instance.part('header'),
    container: 'row',
    children: [
      renderPart({
        ...shared,
        part: instance.part('label'),
        children: snapshot.label.length > 0 ? [snapshot.label] : [],
      }),
      renderPart({
        ...shared,
        part: instance.part('value'),
        children: snapshot.valueText.length > 0 ? [snapshot.valueText] : [],
      }),
    ],
  });

  const buildFill = (width?: number) => {
    // A measured zero-width fill can animate from and back to zero without a sliver.
    if (snapshot.mode === 'determinate' && snapshot.fraction === 0 && width === undefined)
      return [];
    const fill = renderPart({
      ...shared,
      part: instance.part('fill'),
      styleOverride:
        width === undefined
          ? resolveFillStyleOverride(snapshot)
          : { width: width * snapshot.fraction },
    });
    return width === undefined && snapshot.mode === 'determinate' && snapshot.fraction < 1
      ? [
          fill,
          div()
            .h_full()
            .flex_grow(1 - snapshot.fraction),
        ]
      : [fill];
  };
  const measure =
    snapshot.mode === 'determinate' &&
    !env.reducedMotion &&
    reducedMotion !== true &&
    (env.host !== undefined || explicitInstance !== undefined);
  const trackEl = renderPart({
    ...shared,
    part: instance.part('track'),
    container: 'row',
    children: measure ? [measuredTrack(instance, options.id, buildFill)] : buildFill(),
  });

  return (
    renderPart({
      ...shared,
      part: instance.part('root'),
      container: 'column',
      tooltip,
      children: [headerEl, trackEl],
    }) ?? div().id(options.id)
  );
}

function projectProgressPartState(s: ProgressStoreState): ProgressPartState {
  const { label: _l, valueText: _vt, showValue: _sv, ariaLabel: _al, ...partState } = s;
  return partState;
}

function resolveProgressState(
  options: ProgressOptions,
  uncontrolledValue: number | undefined,
): ProgressStoreState {
  const min = finiteOr(options.min, 0);
  const max = Math.max(finiteOr(options.max, 100), min);
  const mode: ProgressMode =
    options.unavailable === true
      ? 'unavailable'
      : options.indeterminate === true
        ? 'indeterminate'
        : 'determinate';

  const rawValue = options.value !== undefined ? options.value : (uncontrolledValue ?? min);
  const value = Math.min(max, Math.max(min, finiteOr(rawValue, min)));
  const span = max - min;
  const fraction = mode === 'determinate' && span > 0 ? (value - min) / span : 0;
  const percent = Math.round(fraction * 100);
  const valueText =
    options.valueText !== undefined && options.valueText.length > 0
      ? options.valueText
      : mode === 'unavailable'
        ? 'Unavailable'
        : mode === 'indeterminate'
          ? 'Working...'
          : `${percent}%`;
  const showValue =
    mode === 'indeterminate' || mode === 'unavailable' ? true : options.showValue !== false;

  return {
    mode,
    value,
    min,
    max,
    fraction,
    indeterminate: mode === 'indeterminate',
    disabled: options.disabled === true,
    label: options.label ?? '',
    valueText,
    showValue,
    ariaLabel: options.ariaLabel,
  };
}

function resolveFillStyleOverride(state: ProgressStoreState): SkinPartStyle | undefined {
  if (state.mode !== 'determinate' || state.fraction <= 0) return undefined;
  return state.fraction >= 1 ? { width: 'full' } : { flexGrow: state.fraction };
}

function finiteOr(candidate: number | undefined, fallback: number): number {
  return typeof candidate === 'number' && Number.isFinite(candidate) ? candidate : fallback;
}
