/**
 * Headless `button` primitive and GPUI adapter renderer.
 *
 * Delegates activation, Enter/Space handling, disabled vs focusable-when-disabled
 * behavior, and async pending/error state to `behaviors/press.ts`, and delegates
 * all visual styling to the active `KitSkin`.
 */

import { div, type NativeElement, svg } from 'gpui-kit';
import type { KeysTarget } from '../../adapter/host.ts';
import {
  type KitRenderContext,
  mountPrimitive,
  renderPart,
  renderSlotPendingMark,
  resolveRenderEnvironment,
} from '../../adapter/render-part.ts';
import {
  createPress,
  initialPressState,
  type PressActionDetails,
  type PressBehaviorOptions,
  type PressStateSlice,
  syncPressState,
} from '../../behaviors/press.ts';
import {
  type BaseSlotProps,
  definePrimitive,
  type PrimitiveBaseOptions,
} from '../../define-primitive.ts';
import type { KitDensity, KitSize, KitTone } from '../../skins/contract.ts';
import { type ControllerHandle, createController } from '../../store.ts';

export type ButtonVariant = 'default' | 'solid' | 'outline' | 'subtle' | 'ghost' | 'danger';

interface ButtonApi {
  readonly isUnavailable: () => boolean;
  readonly isPending: () => boolean;
  readonly getError: () => unknown;
  readonly press: () => boolean;
  readonly clearError: () => void;
}

export type ButtonController = ControllerHandle<ButtonApi>;

export interface ButtonOptions extends PrimitiveBaseOptions, PressBehaviorOptions {
  readonly label?: string | undefined;
  readonly ariaLabel?: string | undefined;
  readonly selected?: boolean | undefined;
  readonly hasLeading?: boolean | undefined;
  readonly hasTrailing?: boolean | undefined;
  readonly reservePendingSpace?: boolean | undefined;
  readonly controller?: ButtonController | undefined;
}

export interface ButtonPartState {
  readonly disabled: boolean;
  readonly focusableWhenDisabled: boolean;
  readonly pending: boolean;
  readonly selected: boolean;
  readonly iconOnly: boolean;
  readonly hasError: boolean;
  readonly pressCount: number;
}

interface ButtonStoreState extends PressStateSlice {
  readonly label: string;
  readonly ariaLabel: string | undefined;
  readonly selected: boolean | undefined;
  readonly hasLeading: boolean;
  readonly hasTrailing: boolean;
  readonly reservePendingSpace: boolean;
}

export interface ButtonRenderOptions {
  readonly id: string;
  readonly label?: string | undefined;
  readonly ariaLabel?: string | undefined;
  readonly tooltip?: string | undefined;
  readonly variant?: ButtonVariant | undefined;
  readonly tone?: KitTone | undefined;
  readonly density?: KitDensity | undefined;
  readonly size?: KitSize | undefined;
  readonly selected?: boolean | undefined;
  readonly disabled?: boolean | undefined;
  readonly focusableWhenDisabled?: boolean | undefined;
  readonly focused?: boolean | undefined;
  readonly reservePendingSpace?: boolean | undefined;
  readonly leadingIcon?: string | undefined;
  readonly trailingIcon?: string | undefined;
  readonly leadingText?: string | undefined;
  readonly trailingText?: string | undefined;
  readonly leadingZone?: NativeElement | null | undefined;
  readonly trailingZone?: NativeElement | null | undefined;
  readonly onPress?: ((details: PressActionDetails) => unknown) | undefined;
  /** The part that gets the keys from a press, for a button that its own press takes away. */
  readonly passKeysTo?: KeysTarget | undefined;
  readonly controller?: ButtonController | undefined;
  readonly instance?: ButtonPrimitiveInstance | undefined;
}

export const buttonPrimitive = definePrimitive({
  name: 'button',
  options: {
    label: 'string',
    ariaLabel: 'string',
    selected: 'boolean',
    disabled: 'boolean',
    focusableWhenDisabled: 'boolean',
    hasLeading: 'boolean',
    hasTrailing: 'boolean',
    reservePendingSpace: 'boolean',
    onPress: 'action',
    controller: 'value',
  },
  state: (options: ButtonOptions): ButtonStoreState => ({
    ...initialPressState(options),
    label: options.label ?? '',
    ariaLabel: options.ariaLabel,
    selected: options.selected,
    hasLeading: options.hasLeading === true,
    hasTrailing: options.hasTrailing === true,
    reservePendingSpace: options.reservePendingSpace === true,
  }),
  sync: (options: ButtonOptions): Partial<ButtonStoreState> => ({
    ...syncPressState(options),
    label: options.label ?? '',
    ariaLabel: options.ariaLabel,
    selected: options.selected,
    hasLeading: options.hasLeading === true,
    hasTrailing: options.hasTrailing === true,
    reservePendingSpace: options.reservePendingSpace === true,
  }),
  api: (context) => {
    const pressBehavior = createPress(context);
    return {
      isUnavailable: pressBehavior.isUnavailable,
      isPending: pressBehavior.isPending,
      getError: pressBehavior.getError,
      press: (event?: Parameters<typeof pressBehavior.press>[0]) => pressBehavior.press(event),
      clearError: pressBehavior.clearError,
    };
  },
  slots: (slot) => ({
    root: slot<BaseSlotProps, ButtonPartState>({
      role: 'button',
      focus: 'tab-stop',
      state: projectButtonPartState,
      attrs: (s) => ({
        ...(s.ariaLabel !== undefined ? { 'aria-label': s.ariaLabel } : {}),
        ...(s.selected !== undefined ? { 'aria-pressed': s.selected ? 'true' : 'false' } : {}),
        ...(s.pending ? { 'aria-busy': 'true', 'data-pending': '' } : {}),
        ...(s.pending || (s.disabled && s.focusableWhenDisabled)
          ? { 'aria-disabled': 'true' }
          : {}),
        ...(s.disabled ? { 'data-disabled': '' } : {}),
        ...(s.selected === true ? { 'data-selected': '' } : {}),
        ...(s.label.length === 0 && !s.hasTrailing ? { 'data-icon-only': '' } : {}),
      }),
      press: ({ api }, event) => {
        api.press(event);
      },
    }),
    leading: slot<BaseSlotProps, ButtonPartState>({
      role: 'presentation',
      present: (s) => s.hasLeading,
      state: projectButtonPartState,
    }),
    label: slot<BaseSlotProps, ButtonPartState>({
      present: (s) => s.label.length > 0,
      state: projectButtonPartState,
    }),
    trailing: slot<BaseSlotProps, ButtonPartState>({
      role: 'presentation',
      present: (s) => s.hasTrailing,
      state: projectButtonPartState,
    }),
    spinner: slot<BaseSlotProps, ButtonPartState>({
      role: 'presentation',
      present: (s) => (s.pending && !s.hasLeading) || (!s.hasLeading && s.reservePendingSpace),
      state: projectButtonPartState,
    }),
  }),
  agent: {
    actions: ['press', 'clearError'],
  },
});

type ButtonPrimitiveInstance = ReturnType<typeof buttonPrimitive.create>;

/** Creates an external imperative controller for a `button` instance. */
export function createButtonController(): ButtonController {
  return createController<ButtonApi>();
}

/** Renders a `button` component into a GPUI `NativeElement` using the active skin. */
export function renderButton(
  context: KitRenderContext | undefined,
  options: ButtonRenderOptions,
): NativeElement {
  const env = resolveRenderEnvironment(context);
  const hasLeading =
    (options.leadingZone !== undefined && options.leadingZone !== null) ||
    options.leadingIcon !== undefined ||
    options.leadingText !== undefined;
  const hasTrailing =
    (options.trailingZone !== undefined && options.trailingZone !== null) ||
    options.trailingIcon !== undefined ||
    options.trailingText !== undefined;

  const instance = mountPrimitive(
    buttonPrimitive,
    {
      id: options.id,
      label: options.label,
      ariaLabel: options.ariaLabel,
      selected: options.selected,
      disabled: options.disabled,
      focusableWhenDisabled: options.focusableWhenDisabled,
      hasLeading,
      hasTrailing,
      reservePendingSpace: options.reservePendingSpace,
      onPress: options.onPress,
      controller: options.controller,
    },
    env,
    options.instance,
  );

  const effectiveDensity = options.density ?? env.density;
  const iconSize = resolveIconDimension(env.tokens, options.size, effectiveDensity);
  const isPending = instance.getState().pending;
  const shared = {
    instance,
    context,
    variant: options.variant,
    tone: options.tone,
    density: options.density,
    size: options.size,
  };

  const pendingMark = isPending
    ? renderSlotPendingMark(env, {
        component: 'button',
        part: 'spinner',
        variant: options.variant,
        tone: options.tone,
        density: effectiveDensity,
        size: options.size,
        states: ['busy'],
      })
    : null;

  const showSpinner =
    (isPending && !hasLeading) || (!hasLeading && options.reservePendingSpace === true);
  const spinnerEl = showSpinner
    ? renderPart({
        ...shared,
        part: instance.part('spinner'),
        container: 'row',
        children: pendingMark !== null ? [pendingMark] : [],
      })
    : null;

  const leadingContent =
    isPending && hasLeading && pendingMark !== null
      ? pendingMark
      : (options.leadingZone ??
        (options.leadingIcon !== undefined
          ? svg(options.leadingIcon).size(iconSize)
          : options.leadingText));
  const leadingEl = hasLeading
    ? renderPart({
        ...shared,
        part: instance.part('leading'),
        container: 'row',
        children: leadingContent !== undefined ? [leadingContent] : [],
      })
    : null;

  const hasLabel = options.label !== undefined && options.label.length > 0;
  const labelEl = hasLabel
    ? renderPart({
        ...shared,
        part: instance.part('label'),
        children: options.label !== undefined ? [options.label] : [],
      })
    : null;

  const trailingContent =
    options.trailingZone ??
    (options.trailingIcon !== undefined
      ? svg(options.trailingIcon).size(iconSize)
      : options.trailingText);
  const trailingEl = hasTrailing
    ? renderPart({
        ...shared,
        part: instance.part('trailing'),
        container: 'row',
        children: trailingContent !== undefined ? [trailingContent] : [],
      })
    : null;

  const rootEl = renderPart({
    ...shared,
    part: instance.part('root'),
    passKeysTo: options.passKeysTo,
    container: 'row',
    focused: options.focused,
    tooltip: options.tooltip,
    children: [leadingEl, labelEl, trailingEl, spinnerEl],
  });

  return rootEl ?? div().id(options.id);
}

function projectButtonPartState(s: ButtonStoreState): ButtonPartState {
  return {
    disabled: s.disabled,
    focusableWhenDisabled: s.focusableWhenDisabled,
    pending: s.pending,
    selected: s.selected === true,
    iconOnly: s.label.length === 0 && !s.hasTrailing,
    hasError: s.error !== null,
    pressCount: s.pressCount,
  };
}

function resolveIconDimension(
  tokens: ReturnType<typeof resolveRenderEnvironment>['tokens'],
  size: KitSize | undefined,
  density: KitDensity | undefined,
): number {
  if (size !== undefined) {
    switch (size) {
      case 'xs':
        return tokens.control.iconXs;
      case 'sm':
        return tokens.control.iconSm;
      case 'lg':
        return tokens.control.iconLg;
      case 'md':
        return tokens.control.iconMd;
    }
  }
  return density === 'compact' ? tokens.density.compact.glyph : tokens.density.regular.glyph;
}
