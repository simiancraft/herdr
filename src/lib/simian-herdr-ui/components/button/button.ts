/**
 * Headless `button` primitive and GPUI adapter renderer.
 *
 * Delegates all activation, keyboard Enter/Space handling, disabled vs
 * focusable-when-disabled behavior, and async pending/error state to
 * `behaviors/press.ts`, and delegates all visual styling to the active `KitSkin`.
 */

import { div, type NativeElement, svg } from 'gpui-kit';
import { renderSkinPendingIndicator } from '../../adapter/apply-skin.ts';
import {
  type KitRenderContext,
  renderPart,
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
  type PrimitiveInstance,
} from '../../define-primitive.ts';
import {
  type KitDensity,
  type KitSize,
  type KitTone,
  resolvePartStyle,
} from '../../skins/contract.ts';
import { NEUTRAL_SKIN } from '../../skins/neutral.ts';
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
      attrs: (storeState) => ({
        ...(storeState.ariaLabel !== undefined ? { 'aria-label': storeState.ariaLabel } : {}),
        ...(storeState.selected !== undefined
          ? { 'aria-pressed': storeState.selected ? 'true' : 'false' }
          : {}),
        ...(storeState.pending ? { 'aria-busy': 'true' } : {}),
        ...(storeState.pending || (storeState.disabled && storeState.focusableWhenDisabled)
          ? { 'aria-disabled': 'true' }
          : {}),
        ...(storeState.disabled ? { 'data-disabled': '' } : {}),
        ...(storeState.pending ? { 'data-pending': '' } : {}),
        ...(storeState.selected === true ? { 'data-selected': '' } : {}),
        ...(storeState.label.length === 0 && !storeState.hasTrailing
          ? { 'data-icon-only': '' }
          : {}),
      }),
      press: ({ api }, event) => {
        api.press(event);
      },
    }),
    leading: slot<BaseSlotProps, ButtonPartState>({
      role: 'presentation',
      present: (storeState) => storeState.hasLeading,
      state: projectButtonPartState,
    }),
    label: slot<BaseSlotProps, ButtonPartState>({
      present: (storeState) => storeState.label.length > 0,
      state: projectButtonPartState,
    }),
    trailing: slot<BaseSlotProps, ButtonPartState>({
      role: 'presentation',
      present: (storeState) => storeState.hasTrailing,
      state: projectButtonPartState,
    }),
    spinner: slot<BaseSlotProps, ButtonPartState>({
      role: 'presentation',
      present: (storeState) =>
        (storeState.pending && !storeState.hasLeading) ||
        (!storeState.hasLeading && storeState.reservePendingSpace),
      state: projectButtonPartState,
    }),
  }),
  agent: {
    actions: ['press', 'clearError'],
  },
});

type ButtonPrimitiveInstance = ReturnType<typeof buttonPrimitive.create>;

/**
 * Creates an external imperative controller for a `button` instance.
 */
export function createButtonController(): ButtonController {
  return createController<ButtonApi>();
}

/**
 * Renders a `button` component into a GPUI `NativeElement` using the active skin.
 */
export function renderButton(
  context: KitRenderContext | undefined,
  options: ButtonRenderOptions,
): NativeElement {
  const env = resolveRenderEnvironment(context);
  const hasLeading =
    options.leadingZone !== undefined && options.leadingZone !== null
      ? true
      : options.leadingIcon !== undefined || options.leadingText !== undefined;
  const hasTrailing =
    options.trailingZone !== undefined && options.trailingZone !== null
      ? true
      : options.trailingIcon !== undefined || options.trailingText !== undefined;

  const primitiveOpts: ButtonOptions = {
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
  };

  const instance: ButtonPrimitiveInstance =
    options.instance ??
    (env.host !== undefined
      ? env.host.use(buttonPrimitive, primitiveOpts)
      : buttonPrimitive.create(primitiveOpts));

  if (options.instance !== undefined) {
    instance.setOptions(primitiveOpts);
  }
  instance.beginRenderPass();

  const effectiveDensity = options.density ?? env.density;
  const iconSize = resolveIconDimension(env.tokens, options.size, effectiveDensity);
  const genericInstance = instance as unknown as PrimitiveInstance;
  const isPending = instance.getState().pending;

  const spinnerStyle = resolvePartStyle(
    env.skin,
    env.tokens,
    {
      component: 'button',
      part: 'spinner',
      variant: options.variant,
      tone: options.tone,
      density: effectiveDensity,
      size: options.size,
      states: isPending ? ['busy'] : [],
    },
    NEUTRAL_SKIN,
  );
  const pendingNode = isPending
    ? renderSkinPendingIndicator(spinnerStyle, env.tokens, env.reducedMotion)
    : null;

  const spinnerPart = instance.part('spinner');
  const spinnerEl = renderPart({
    instance: genericInstance,
    part: spinnerPart,
    context,
    container: 'row',
    variant: options.variant,
    tone: options.tone,
    density: options.density,
    size: options.size,
    children: pendingNode !== null ? [pendingNode] : [],
  });

  // When a leading glyph slot exists, place the pending spinner in that slot so
  // neither the verb nor the button width shifts while busy.
  const leadingContent =
    isPending && hasLeading && pendingNode !== null
      ? pendingNode
      : (options.leadingZone ??
        (options.leadingIcon !== undefined
          ? svg(options.leadingIcon).size(iconSize)
          : options.leadingText));
  const leadingEl = renderPart({
    instance: genericInstance,
    part: instance.part('leading'),
    context,
    container: 'row',
    variant: options.variant,
    tone: options.tone,
    density: options.density,
    size: options.size,
    children: leadingContent !== undefined ? [leadingContent] : [],
  });

  const labelEl = renderPart({
    instance: genericInstance,
    part: instance.part('label'),
    context,
    variant: options.variant,
    tone: options.tone,
    density: options.density,
    size: options.size,
    children: options.label !== undefined ? [options.label] : [],
  });

  const trailingContent =
    options.trailingZone ??
    (options.trailingIcon !== undefined
      ? svg(options.trailingIcon).size(iconSize)
      : options.trailingText);
  const trailingEl = renderPart({
    instance: genericInstance,
    part: instance.part('trailing'),
    context,
    container: 'row',
    variant: options.variant,
    tone: options.tone,
    density: options.density,
    size: options.size,
    children: trailingContent !== undefined ? [trailingContent] : [],
  });

  const rootEl = renderPart({
    instance: genericInstance,
    part: instance.part('root'),
    context,
    container: 'row',
    variant: options.variant,
    tone: options.tone,
    density: options.density,
    size: options.size,
    focused: options.focused,
    tooltip: options.tooltip,
    children: [leadingEl, labelEl, trailingEl, spinnerEl],
  });

  return rootEl ?? div().id(options.id);
}

function projectButtonPartState(storeState: ButtonStoreState): ButtonPartState {
  return {
    disabled: storeState.disabled,
    focusableWhenDisabled: storeState.focusableWhenDisabled,
    pending: storeState.pending,
    selected: storeState.selected === true,
    iconOnly: storeState.label.length === 0 && !storeState.hasTrailing,
    hasError: storeState.error !== null,
    pressCount: storeState.pressCount,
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
  if (density === 'compact') {
    return tokens.density.compact.glyph;
  }
  return tokens.density.regular.glyph;
}
