/**
 * Headless `spinner` primitive and GPUI adapter renderer.
 *
 * Renders an open-arc busy indicator (14px compact, 16px regular) beside an
 * optional pending verb label. Cycles when motion is allowed, switches to a
 * static open arc when `reducedMotion` is enabled, and never implies a percentage.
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
import type { KitDensity, KitSize, KitTone } from '../../skins/contract.ts';

type SpinnerVariant = 'plate' | 'inline';

interface SpinnerOptions extends PrimitiveBaseOptions {
  readonly active?: boolean | undefined;
  readonly label?: string | undefined;
  readonly ariaLabel?: string | undefined;
  readonly disabled?: boolean | undefined;
}

interface SpinnerPartState {
  readonly active: boolean;
  readonly busy: boolean;
  readonly disabled: boolean;
  readonly hasLabel: boolean;
}

interface SpinnerStoreState extends SpinnerPartState {
  readonly label: string;
  readonly ariaLabel: string;
}

interface SpinnerRenderOptions extends Omit<SpinnerOptions, 'id'> {
  readonly id: string;
  readonly variant?: SpinnerVariant | undefined;
  readonly tone?: KitTone | undefined;
  readonly density?: KitDensity | undefined;
  readonly size?: KitSize | undefined;
  readonly reducedMotion?: boolean | undefined;
  readonly tooltip?: string | undefined;
  readonly instance?: SpinnerPrimitiveInstance | undefined;
}

export const spinnerPrimitive = definePrimitive({
  name: 'spinner',
  options: {
    active: 'boolean',
    label: 'string',
    ariaLabel: 'string',
    disabled: 'boolean',
  },
  state: (options: SpinnerOptions): SpinnerStoreState => buildSpinnerState(options),
  sync: (options: SpinnerOptions): Partial<SpinnerStoreState> => buildSpinnerState(options),
  api: (context) => ({
    isActive: (): boolean => context.store.get().active,
    getLabel: (): string => context.store.get().label,
  }),
  slots: (slot) => ({
    root: slot<BaseSlotProps, SpinnerPartState>({
      role: 'status',
      state: projectSpinnerPartState,
      attrs: (s) => ({
        'aria-label': s.ariaLabel,
        ...(s.active ? { 'aria-busy': 'true' } : {}),
        ...(s.disabled ? { 'aria-disabled': 'true', 'data-disabled': '' } : {}),
        'data-state': s.active ? 'busy' : 'idle',
      }),
    }),
    arc: slot<BaseSlotProps, SpinnerPartState>({
      role: 'presentation',
      present: (s) => s.active,
      state: projectSpinnerPartState,
      attrs: (s) => ({ 'data-state': s.active ? 'busy' : 'idle' }),
    }),
    label: slot<BaseSlotProps, SpinnerPartState>({
      present: (s) => s.hasLabel,
      state: projectSpinnerPartState,
    }),
  }),
});

type SpinnerPrimitiveInstance = ReturnType<typeof spinnerPrimitive.create>;

/** Renders a `spinner` component into a GPUI `NativeElement` using the active skin. */
export function renderSpinner(
  context: KitRenderContext | undefined,
  options: SpinnerRenderOptions,
): NativeElement {
  const env = resolveRenderEnvironment(context);
  const {
    variant,
    tone,
    density,
    size,
    reducedMotion,
    tooltip,
    instance: explicitInstance,
    ...primOpts
  } = options;
  const instance = mountPrimitive(spinnerPrimitive, primOpts, env, explicitInstance);
  const s = instance.getState();
  const shared = {
    instance,
    context,
    variant: variant ?? 'plate',
    tone,
    density,
    size,
    reducedMotion,
  };

  const arcEl = renderPart({
    ...shared,
    part: instance.part('arc'),
    container: 'row',
    pendingIndicator: true,
  });
  const labelEl = renderPart({
    ...shared,
    part: instance.part('label'),
    children: s.label.length > 0 ? [s.label] : [],
  });

  const rootEl = renderPart({
    ...shared,
    part: instance.part('root'),
    container: 'row',
    tooltip,
    children: [arcEl, labelEl],
  });

  return rootEl ?? div().id(options.id);
}

function buildSpinnerState(options: SpinnerOptions): SpinnerStoreState {
  const active = options.active !== false;
  const label = options.label !== undefined ? options.label.trim() : '';
  return {
    active,
    busy: active,
    disabled: options.disabled === true,
    hasLabel: label.length > 0,
    label,
    ariaLabel: options.ariaLabel ?? (label.length > 0 ? label : 'Working'),
  };
}

function projectSpinnerPartState(s: SpinnerStoreState): SpinnerPartState {
  return {
    active: s.active,
    busy: s.busy,
    disabled: s.disabled,
    hasLabel: s.hasLabel,
  };
}
