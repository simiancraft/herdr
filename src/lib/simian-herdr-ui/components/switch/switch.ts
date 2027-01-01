/**
 * Headless `switch` primitive and GPUI adapter renderer.
 *
 * Delegates checked/unchecked state transitions, cancelable `ChangeDetails`,
 * read-only and disabled guards, and `Space` keyboard toggling to
 * `behaviors/toggle.ts`, and delegates all visual styling to the active `KitSkin`.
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
  createToggle,
  formatAriaChecked,
  initialToggleState,
  syncToggleState,
  type ToggleBehavior,
  type ToggleBehaviorOptions,
  type ToggleChangeReason,
  type ToggleStateSlice,
} from '../../behaviors/toggle.ts';
import {
  type BaseSlotProps,
  definePrimitive,
  type PrimitiveBaseOptions,
} from '../../define-primitive.ts';
import type { KitDensity, KitSize, KitTone } from '../../skins/contract.ts';
import { type ChangeDetails, type ControllerHandle, createController } from '../../store.ts';

export type SwitchApi = Omit<ToggleBehavior<boolean>, 'handleKeyDown' | 'isIndeterminate'>;
export type SwitchController = ControllerHandle<SwitchApi>;

export interface SwitchOptions extends PrimitiveBaseOptions, ToggleBehaviorOptions<boolean> {
  readonly label?: string | undefined;
  readonly description?: string | undefined;
  readonly ariaLabel?: string | undefined;
  readonly pending?: boolean | undefined;
  readonly controller?: SwitchController | undefined;
}

export interface SwitchPartState {
  readonly checked: boolean;
  readonly disabled: boolean;
  readonly readOnly: boolean;
  readonly required: boolean;
  readonly pending: boolean;
}

interface SwitchStoreState extends ToggleStateSlice<boolean> {
  readonly label: string;
  readonly description: string;
  readonly ariaLabel: string | undefined;
  readonly pending: boolean;
}

export interface SwitchRenderOptions {
  readonly id: string;
  readonly checked?: boolean | undefined;
  readonly defaultChecked?: boolean | undefined;
  readonly onCheckedChange?:
    | ((checked: boolean, details: ChangeDetails<ToggleChangeReason>) => void)
    | undefined;
  readonly label?: string | undefined;
  readonly description?: string | undefined;
  readonly ariaLabel?: string | undefined;
  readonly tooltip?: string | undefined;
  readonly disabled?: boolean | undefined;
  readonly readOnly?: boolean | undefined;
  readonly required?: boolean | undefined;
  readonly pending?: boolean | undefined;
  readonly focused?: boolean | undefined;
  readonly tone?: KitTone | undefined;
  readonly density?: KitDensity | undefined;
  readonly size?: KitSize | undefined;
  readonly controller?: SwitchController | undefined;
  readonly instance?: SwitchPrimitiveInstance | undefined;
}

export const switchPrimitive = definePrimitive({
  name: 'switch',
  options: {
    checked: 'boolean',
    defaultChecked: 'boolean',
    onCheckedChange: 'callback',
    disabled: 'boolean',
    readOnly: 'boolean',
    required: 'boolean',
    pending: 'boolean',
    label: 'string',
    description: 'string',
    ariaLabel: 'string',
    controller: 'value',
  },
  state: (options: SwitchOptions): SwitchStoreState => ({
    ...initialToggleState<boolean>(options, false),
    label: options.label ?? '',
    description: options.description ?? '',
    ariaLabel: options.ariaLabel,
    pending: options.pending === true,
  }),
  controlled: ['checked'],
  sync: (options: SwitchOptions): Partial<SwitchStoreState> => ({
    ...syncToggleState<boolean>(options),
    label: options.label ?? '',
    description: options.description ?? '',
    ariaLabel: options.ariaLabel,
    pending: options.pending === true,
  }),
  api: (context): SwitchApi => {
    const toggle = createToggle<boolean, SwitchOptions, SwitchStoreState>(context);
    return {
      getChecked: toggle.getChecked,
      isChecked: toggle.isChecked,
      setChecked: toggle.setChecked,
      toggle: toggle.toggle,
      reset: toggle.reset,
    };
  },
  slots: (slot) => ({
    root: slot<BaseSlotProps, SwitchPartState>({
      role: 'switch',
      focus: 'tab-stop',
      state: projectSwitchPartState,
      attrs: (s) => ({
        'aria-checked': formatAriaChecked(s.checked),
        ...(s.ariaLabel !== undefined ? { 'aria-label': s.ariaLabel } : {}),
        ...(s.disabled ? { 'aria-disabled': 'true', 'data-disabled': '' } : {}),
        ...(s.readOnly ? { 'aria-readonly': 'true', 'data-readonly': '' } : {}),
        ...(s.required ? { 'aria-required': 'true', 'data-required': '' } : {}),
        ...(s.pending ? { 'aria-busy': 'true', 'data-pending': '' } : {}),
        'data-state': s.checked ? 'checked' : 'unchecked',
      }),
      press: ({ api }, event) => {
        api.toggle({ reason: 'press', source: event?.source });
      },
    }),
    track: slot<BaseSlotProps, SwitchPartState>({
      role: 'presentation',
      state: projectSwitchPartState,
      attrs: (s) => ({ 'data-state': s.checked ? 'checked' : 'unchecked' }),
    }),
    thumb: slot<BaseSlotProps, SwitchPartState>({
      role: 'presentation',
      state: projectSwitchPartState,
      attrs: (s) => ({ 'data-state': s.checked ? 'checked' : 'unchecked' }),
    }),
    label: slot<BaseSlotProps, SwitchPartState>({
      present: (s) => s.label.length > 0,
      state: projectSwitchPartState,
    }),
    description: slot<BaseSlotProps, SwitchPartState>({
      present: (s) => s.description.length > 0,
      state: projectSwitchPartState,
    }),
    spinner: slot<BaseSlotProps, SwitchPartState>({
      role: 'presentation',
      present: (s) => s.pending,
      state: projectSwitchPartState,
    }),
  }),
  agent: {
    actions: ['toggle', 'setChecked', 'reset'],
  },
});

type SwitchPrimitiveInstance = ReturnType<typeof switchPrimitive.create>;

/** Creates an external imperative controller for a `switch` instance. */
export function createSwitchController(): SwitchController {
  return createController<SwitchApi>();
}

/** Renders a `switch` component into a GPUI `NativeElement` using the active skin. */
export function renderSwitch(
  context: KitRenderContext | undefined,
  options: SwitchRenderOptions,
): NativeElement {
  const env = resolveRenderEnvironment(context);
  const instance = mountPrimitive(
    switchPrimitive,
    {
      id: options.id,
      ...(options.checked !== undefined ? { checked: options.checked } : {}),
      ...(options.defaultChecked !== undefined ? { defaultChecked: options.defaultChecked } : {}),
      onCheckedChange: options.onCheckedChange,
      disabled: options.disabled,
      readOnly: options.readOnly,
      required: options.required,
      pending: options.pending,
      label: options.label,
      description: options.description,
      ariaLabel: options.ariaLabel,
      controller: options.controller,
    },
    env,
    options.instance,
  );

  const shared = {
    instance,
    context,
    tone: options.tone,
    density: options.density,
    size: options.size,
  };

  const thumbEl = renderPart({ ...shared, part: instance.part('thumb') });
  const trackEl = renderPart({ ...shared, part: instance.part('track'), children: [thumbEl] });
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
    focused: options.focused,
    notifyOnActivation: true,
    tooltip: options.tooltip,
    children: [trackEl, textColumn, spinnerEl],
  });

  // Never wider than its place: there the words break into lines.
  return rootEl?.max_w_full() ?? div().id(options.id);
}

function projectSwitchPartState(s: SwitchStoreState): SwitchPartState {
  return {
    checked: s.checked,
    disabled: s.disabled,
    readOnly: s.readOnly,
    required: s.required,
    pending: s.pending,
  };
}
