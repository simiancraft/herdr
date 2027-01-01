/**
 * Headless `checkbox` primitive and GPUI adapter renderer.
 *
 * Delegates unchecked, checked, and indeterminate state transitions, cancelable
 * `ChangeDetails`, read-only and disabled guards, and `Space` keyboard toggling
 * to `behaviors/toggle.ts`, and delegates all visual styling to the active `KitSkin`.
 */

import { v_flex } from 'gpui-base';
import { div, type NativeElement } from 'gpui-kit';
import {
  type KitRenderContext,
  mountPrimitive,
  renderPart,
  resolveRenderEnvironment,
} from '../../adapter/render-part.ts';
import {
  type CheckedValue,
  createToggle,
  formatAriaChecked,
  initialToggleState,
  syncToggleState,
  type ToggleBehavior,
  type ToggleBehaviorOptions,
  type ToggleStateSlice,
} from '../../behaviors/toggle.ts';
import {
  type BaseSlotProps,
  definePrimitive,
  type PrimitiveBaseOptions,
} from '../../define-primitive.ts';
import type { KitDensity, KitSize, KitTone } from '../../skins/contract.ts';
import { type ControllerHandle, createController } from '../../store.ts';

export type CheckboxApi = Omit<ToggleBehavior<CheckedValue>, 'handleKeyDown'>;
type CheckboxController = ControllerHandle<CheckboxApi>;

interface CheckboxOptions extends PrimitiveBaseOptions, ToggleBehaviorOptions<CheckedValue> {
  readonly label?: string | undefined;
  readonly description?: string | undefined;
  readonly ariaLabel?: string | undefined;
  readonly invalid?: boolean | undefined;
  readonly pending?: boolean | undefined;
  readonly controller?: CheckboxController | undefined;
}

interface CheckboxPartState {
  readonly checked: CheckedValue;
  readonly indeterminate: boolean;
  readonly disabled: boolean;
  readonly readOnly: boolean;
  readonly required: boolean;
  readonly invalid: boolean;
  readonly pending: boolean;
}

interface CheckboxStoreState extends ToggleStateSlice<CheckedValue> {
  readonly label: string;
  readonly description: string;
  readonly ariaLabel: string | undefined;
  readonly invalid: boolean;
  readonly pending: boolean;
}

interface CheckboxRenderOptions extends Omit<CheckboxOptions, 'id' | 'strict'> {
  readonly id: string;
  readonly tooltip?: string | undefined;
  readonly focused?: boolean | undefined;
  readonly tone?: KitTone | undefined;
  readonly density?: KitDensity | undefined;
  readonly size?: KitSize | undefined;
  readonly instance?: CheckboxPrimitiveInstance | undefined;
}

export const checkboxPrimitive = definePrimitive({
  name: 'checkbox',
  options: {
    checked: 'value',
    defaultChecked: 'value',
    onCheckedChange: 'callback',
    disabled: 'boolean',
    readOnly: 'boolean',
    required: 'boolean',
    invalid: 'boolean',
    pending: 'boolean',
    label: 'string',
    description: 'string',
    ariaLabel: 'string',
    controller: 'value',
  },
  state: (options: CheckboxOptions): CheckboxStoreState => ({
    ...initialToggleState<CheckedValue>(options, false),
    label: options.label ?? '',
    description: options.description ?? '',
    ariaLabel: options.ariaLabel,
    invalid: options.invalid === true,
    pending: options.pending === true,
  }),
  controlled: ['checked'],
  sync: (options: CheckboxOptions): Partial<CheckboxStoreState> => ({
    ...syncToggleState<CheckedValue>(options),
    label: options.label ?? '',
    description: options.description ?? '',
    ariaLabel: options.ariaLabel,
    invalid: options.invalid === true,
    pending: options.pending === true,
  }),
  api: (context): CheckboxApi => {
    const { handleKeyDown: _ignored, ...api } = createToggle<
      CheckedValue,
      CheckboxOptions,
      CheckboxStoreState
    >(context);
    return api;
  },
  slots: (slot) => ({
    root: slot<BaseSlotProps, CheckboxPartState>({
      role: 'checkbox',
      focus: 'tab-stop',
      state: projectCheckboxPartState,
      attrs: (s) => ({
        'aria-checked': formatAriaChecked(s.checked),
        ...(s.ariaLabel !== undefined || s.label ? { 'aria-label': s.ariaLabel ?? s.label } : {}),
        ...(s.disabled ? { 'aria-disabled': 'true', 'data-disabled': '' } : {}),
        ...(s.readOnly ? { 'aria-readonly': 'true', 'data-readonly': '' } : {}),
        ...(s.required ? { 'aria-required': 'true', 'data-required': '' } : {}),
        ...(s.invalid ? { 'aria-invalid': 'true', 'data-invalid': '' } : {}),
        ...(s.pending ? { 'aria-busy': 'true', 'data-pending': '' } : {}),
        'data-state': formatCheckboxDataState(s.checked),
      }),
      press: ({ api }, event) => {
        api.toggle({ reason: 'press', source: event?.source });
      },
    }),
    box: slot<BaseSlotProps, CheckboxPartState>({
      role: 'presentation',
      state: projectCheckboxPartState,
      attrs: (s) => ({
        'data-state': formatCheckboxDataState(s.checked),
        ...(s.invalid ? { 'data-invalid': '' } : {}),
      }),
    }),
    indicator: slot<BaseSlotProps, CheckboxPartState>({
      role: 'presentation',
      state: projectCheckboxPartState,
      attrs: (s) => ({ 'data-state': formatCheckboxDataState(s.checked) }),
    }),
    label: slot<BaseSlotProps, CheckboxPartState>({
      present: (s) => s.label.length > 0,
      state: projectCheckboxPartState,
    }),
    description: slot<BaseSlotProps, CheckboxPartState>({
      present: (s) => s.description.length > 0,
      state: projectCheckboxPartState,
    }),
    spinner: slot<BaseSlotProps, CheckboxPartState>({
      role: 'presentation',
      present: (s) => s.pending,
      state: projectCheckboxPartState,
    }),
  }),
  agent: {
    actions: ['toggle', 'setChecked', 'reset'],
  },
});

type CheckboxPrimitiveInstance = ReturnType<typeof checkboxPrimitive.create>;

/**
 * Derives a parent checkbox's tri-state checked value from child booleans:
 * all true -> `true`, all false (or empty) -> `false`, mixed -> `'indeterminate'`.
 */
export function deriveParentCheckboxState(values: readonly boolean[]): CheckedValue {
  if (values.length === 0) return false;
  const checkedCount = values.filter(Boolean).length;
  if (checkedCount === 0) return false;
  return checkedCount === values.length ? true : 'indeterminate';
}

/** Creates an external imperative controller for a `checkbox` instance. */
export function createCheckboxController(): CheckboxController {
  return createController<CheckboxApi>();
}

/** Renders a `checkbox` component into a GPUI `NativeElement` using the active skin. */
export function renderCheckbox(
  context: KitRenderContext | undefined,
  options: CheckboxRenderOptions,
): NativeElement {
  const env = resolveRenderEnvironment(context);
  const {
    tooltip,
    focused,
    tone,
    density,
    size,
    instance: explicitInstance,
    ...primOpts
  } = options;
  const instance = mountPrimitive(checkboxPrimitive, primOpts, env, explicitInstance);
  const shared = { instance, context, tone, density, size };

  const currentChecked = instance.getState().checked;
  const indicatorEl = renderPart({
    ...shared,
    part: instance.part('indicator'),
    styleOverride: {
      opacity: currentChecked === false ? env.tokens.opacity.transparent : env.tokens.opacity.full,
      transitions: [
        { property: 'opacity', duration: env.tokens.motion.tintMs, easing: 'ease-out' },
      ],
    },
    container: 'row',
    sign: currentChecked === 'indeterminate' ? 'minus' : 'check',
  });
  const boxEl = renderPart({
    ...shared,
    part: instance.part('box'),
    container: 'row',
    children: [indicatorEl],
  });
  const labelEl = renderPart({
    ...shared,
    part: instance.part('label'),
    children: options.label !== undefined ? [options.label] : [],
  });
  const descEl = renderPart({
    ...shared,
    part: instance.part('description'),
    children: options.description !== undefined ? [options.description] : [],
  });
  const spinnerEl = renderPart({
    ...shared,
    part: instance.part('spinner'),
    pendingIndicator: true,
  });
  const textColumn =
    labelEl !== null && descEl !== null
      ? v_flex().min_w(env.tokens.space.s0).gap(env.tokens.space.s2).children([labelEl, descEl])
      : (labelEl ?? descEl);

  const rootEl = renderPart({
    ...shared,
    part: instance.part('root'),
    container: 'row',
    focused,
    tooltip,
    children: [boxEl, textColumn, spinnerEl],
  });

  // Never wider than its place: there the words break into lines.
  return rootEl?.max_w_full() ?? div().id(options.id);
}

function projectCheckboxPartState(s: CheckboxStoreState): CheckboxPartState {
  return {
    checked: s.checked,
    indeterminate: s.checked === 'indeterminate',
    disabled: s.disabled,
    readOnly: s.readOnly,
    required: s.required,
    invalid: s.invalid,
    pending: s.pending,
  };
}

function formatCheckboxDataState(checked: CheckedValue): 'checked' | 'unchecked' | 'indeterminate' {
  if (checked === 'indeterminate') return 'indeterminate';
  return checked ? 'checked' : 'unchecked';
}
