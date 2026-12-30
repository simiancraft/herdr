/**
 * Headless `switch` primitive and GPUI adapter renderer.
 *
 * Delegates all checked/unchecked state transitions, cancelable `ChangeDetails`,
 * read-only and disabled guards, and `Space` keyboard toggling to
 * `behaviors/toggle.ts`, and delegates all visual styling to the active `KitSkin`.
 */

import { v_flex } from 'gpui-base';
import { div, type NativeElement } from 'gpui-kit';
import { renderSkinPendingIndicator } from '../../adapter/apply-skin.ts';
import {
  type KitRenderContext,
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
  type PrimitiveInstance,
} from '../../define-primitive.ts';
import {
  type KitDensity,
  type KitSize,
  type KitTone,
  resolvePartStyle,
} from '../../skins/contract.ts';
import { NEUTRAL_SKIN } from '../../skins/neutral.ts';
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
    const toggleBehavior = createToggle<boolean, SwitchOptions, SwitchStoreState>(context);
    return {
      getChecked: toggleBehavior.getChecked,
      isChecked: toggleBehavior.isChecked,
      setChecked: toggleBehavior.setChecked,
      toggle: toggleBehavior.toggle,
      reset: toggleBehavior.reset,
    };
  },
  slots: (slot) => ({
    root: slot<BaseSlotProps, SwitchPartState>({
      role: 'switch',
      focus: 'tab-stop',
      state: projectSwitchPartState,
      attrs: (storeState) => ({
        'aria-checked': formatAriaChecked(storeState.checked),
        ...(storeState.ariaLabel !== undefined ? { 'aria-label': storeState.ariaLabel } : {}),
        ...(storeState.disabled ? { 'aria-disabled': 'true', 'data-disabled': '' } : {}),
        ...(storeState.readOnly ? { 'aria-readonly': 'true', 'data-readonly': '' } : {}),
        ...(storeState.required ? { 'aria-required': 'true', 'data-required': '' } : {}),
        ...(storeState.pending ? { 'aria-busy': 'true', 'data-pending': '' } : {}),
        'data-state': storeState.checked ? 'checked' : 'unchecked',
      }),
      press: ({ api }, event) => {
        api.toggle({ reason: 'press', source: event?.source });
      },
    }),
    track: slot<BaseSlotProps, SwitchPartState>({
      role: 'presentation',
      state: projectSwitchPartState,
      attrs: (storeState) => ({
        'data-state': storeState.checked ? 'checked' : 'unchecked',
      }),
    }),
    thumb: slot<BaseSlotProps, SwitchPartState>({
      role: 'presentation',
      state: projectSwitchPartState,
      attrs: (storeState) => ({
        'data-state': storeState.checked ? 'checked' : 'unchecked',
      }),
    }),
    label: slot<BaseSlotProps, SwitchPartState>({
      present: (storeState) => storeState.label.length > 0,
      state: projectSwitchPartState,
    }),
    description: slot<BaseSlotProps, SwitchPartState>({
      present: (storeState) => storeState.description.length > 0,
      state: projectSwitchPartState,
    }),
    spinner: slot<BaseSlotProps, SwitchPartState>({
      role: 'presentation',
      present: (storeState) => storeState.pending,
      state: projectSwitchPartState,
    }),
  }),
  agent: {
    actions: ['toggle', 'setChecked', 'reset'],
  },
});

type SwitchPrimitiveInstance = ReturnType<typeof switchPrimitive.create>;

/**
 * Creates an external imperative controller for a `switch` instance.
 */
export function createSwitchController(): SwitchController {
  return createController<SwitchApi>();
}

/**
 * Renders a `switch` component into a GPUI `NativeElement` using the active skin.
 */
export function renderSwitch(
  context: KitRenderContext | undefined,
  options: SwitchRenderOptions,
): NativeElement {
  const env = resolveRenderEnvironment(context);
  const primitiveOpts: SwitchOptions = {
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
  };

  const instance: SwitchPrimitiveInstance =
    options.instance ??
    (env.host !== undefined
      ? env.host.use(switchPrimitive, primitiveOpts)
      : switchPrimitive.create(primitiveOpts));

  if (options.instance !== undefined) {
    instance.setOptions(primitiveOpts);
  }
  instance.beginRenderPass();

  const genericInstance = instance as unknown as PrimitiveInstance;
  const effectiveDensity = options.density ?? env.density;

  const thumbEl = renderPart({
    instance: genericInstance,
    part: instance.part('thumb'),
    context,
    tone: options.tone,
    density: options.density,
    size: options.size,
  });

  const trackEl = renderPart({
    instance: genericInstance,
    part: instance.part('track'),
    context,
    tone: options.tone,
    density: options.density,
    size: options.size,
    children: [thumbEl],
  });

  const labelEl = renderPart({
    instance: genericInstance,
    part: instance.part('label'),
    context,
    tone: options.tone,
    density: options.density,
    size: options.size,
    children: options.label !== undefined ? [options.label] : [],
  });

  const descEl = renderPart({
    instance: genericInstance,
    part: instance.part('description'),
    context,
    tone: options.tone,
    density: options.density,
    size: options.size,
    children: options.description !== undefined ? [options.description] : [],
  });

  const textColumn =
    labelEl !== null && descEl !== null
      ? v_flex().gap(env.tokens.space.s2).children([labelEl, descEl])
      : (labelEl ?? descEl);

  const spinnerStyle = resolvePartStyle(
    env.skin,
    env.tokens,
    {
      component: 'switch',
      part: 'spinner',
      tone: options.tone,
      density: effectiveDensity,
      size: options.size,
      states: options.pending === true ? ['busy'] : [],
    },
    NEUTRAL_SKIN,
  );
  const spinnerEl = renderPart({
    instance: genericInstance,
    part: instance.part('spinner'),
    context,
    tone: options.tone,
    density: options.density,
    size: options.size,
    children: [renderSkinPendingIndicator(spinnerStyle, env.tokens, env.reducedMotion)],
  });

  const rootEl = renderPart({
    instance: genericInstance,
    part: instance.part('root'),
    context,
    container: 'row',
    tone: options.tone,
    density: options.density,
    size: options.size,
    focused: options.focused,
    tooltip: options.tooltip,
    children: [trackEl, textColumn, spinnerEl],
  });

  return rootEl ?? div().id(options.id);
}

function projectSwitchPartState(storeState: SwitchStoreState): SwitchPartState {
  return {
    checked: storeState.checked,
    disabled: storeState.disabled,
    readOnly: storeState.readOnly,
    required: storeState.required,
    pending: storeState.pending,
  };
}
