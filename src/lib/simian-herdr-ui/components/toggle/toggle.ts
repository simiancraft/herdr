/**
 * Headless `toggle` primitive and GPUI adapter renderer.
 *
 * Latches one action on or off with persistent `aria-pressed` state on a
 * `role="button"` target, reusing `behaviors/toggle.ts` state helpers and
 * cancelable `ChangeDetails<ToggleChangeReason>` transitions.
 */

import { div, type NativeElement, svg } from 'gpui-kit';
import {
  type KitRenderContext,
  mountPrimitive,
  renderPart,
  resolveRenderEnvironment,
} from '../../adapter/render-part.ts';
import {
  initialToggleState,
  syncToggleState,
  type ToggleChangeReason,
} from '../../behaviors/toggle.ts';
import {
  type BaseSlotProps,
  definePrimitive,
  type PrimitiveBaseOptions,
} from '../../define-primitive.ts';
import type { KitDensity, KitSize, KitTone } from '../../skins/contract.ts';
import {
  type ChangeDetails,
  type ChangeDispatchOptions,
  type ControllerHandle,
  createChange,
  createController,
} from '../../store.ts';

export type ToggleVariant = 'quiet' | 'outline' | 'subtle';

interface ToggleApi {
  readonly getPressed: () => boolean;
  readonly isPressed: () => boolean;
  readonly setPressed: (
    next: boolean,
    details?: ChangeDispatchOptions<ToggleChangeReason>,
  ) => boolean;
  readonly toggle: (details?: ChangeDispatchOptions<ToggleChangeReason>) => boolean;
  readonly reset: () => boolean;
}

export type ToggleController = ControllerHandle<ToggleApi>;

interface ToggleOptions extends PrimitiveBaseOptions {
  readonly pressed?: boolean | undefined;
  readonly defaultPressed?: boolean | undefined;
  readonly onPressedChange?:
    | ((pressed: boolean, details: ChangeDetails<ToggleChangeReason>) => void)
    | undefined;
  readonly label?: string | undefined;
  readonly ariaLabel?: string | undefined;
  readonly hasGlyph?: boolean | undefined;
  readonly disabled?: boolean | undefined;
  readonly focusableWhenDisabled?: boolean | undefined;
  readonly pending?: boolean | undefined;
  readonly controller?: ToggleController | undefined;
}

interface TogglePartState {
  readonly pressed: boolean;
  readonly selected: boolean;
  readonly disabled: boolean;
  readonly focusableWhenDisabled: boolean;
  readonly pending: boolean;
  readonly iconOnly: boolean;
}

interface ToggleStoreState {
  readonly pressed: boolean;
  readonly initialPressed: boolean;
  readonly disabled: boolean;
  readonly focusableWhenDisabled: boolean;
  readonly pending: boolean;
  readonly label: string;
  readonly ariaLabel: string | undefined;
  readonly hasGlyph: boolean;
}

interface ToggleRenderOptions extends Omit<ToggleOptions, 'id' | 'hasGlyph'> {
  readonly id: string;
  readonly tooltip?: string | undefined;
  readonly glyphIcon?: string | undefined;
  readonly glyphText?: string | undefined;
  readonly glyphZone?: NativeElement | null | undefined;
  readonly variant?: ToggleVariant | undefined;
  readonly tone?: KitTone | undefined;
  readonly density?: KitDensity | undefined;
  readonly size?: KitSize | undefined;
  readonly focused?: boolean | undefined;
  readonly held?: boolean | undefined;
  readonly instance?: TogglePrimitiveInstance | undefined;
}

export const togglePrimitive = definePrimitive({
  name: 'toggle',
  options: {
    pressed: 'boolean',
    defaultPressed: 'boolean',
    onPressedChange: 'callback',
    label: 'string',
    ariaLabel: 'string',
    hasGlyph: 'boolean',
    disabled: 'boolean',
    focusableWhenDisabled: 'boolean',
    pending: 'boolean',
    controller: 'value',
  },
  state: (o: ToggleOptions): ToggleStoreState => {
    const base = initialToggleState<boolean>(
      { checked: o.pressed, defaultChecked: o.defaultPressed, disabled: o.disabled },
      false,
    );
    return {
      pressed: base.checked,
      initialPressed: base.initialChecked,
      disabled: base.disabled,
      focusableWhenDisabled: o.focusableWhenDisabled === true,
      pending: o.pending === true,
      label: o.label ?? '',
      ariaLabel: o.ariaLabel,
      hasGlyph: o.hasGlyph === true,
    };
  },
  controlled: ['pressed'],
  sync: (o: ToggleOptions): Partial<ToggleStoreState> => {
    const synced = syncToggleState<boolean>({
      checked: o.pressed,
      defaultChecked: o.defaultPressed,
      disabled: o.disabled,
    });
    return {
      disabled: synced.disabled === true,
      focusableWhenDisabled: o.focusableWhenDisabled === true,
      pending: o.pending === true,
      label: o.label ?? '',
      ariaLabel: o.ariaLabel,
      hasGlyph: o.hasGlyph === true,
      ...(synced.initialChecked !== undefined ? { initialPressed: synced.initialChecked } : {}),
      ...(synced.checked !== undefined ? { pressed: synced.checked } : {}),
    };
  },
  api: (ctx): ToggleApi => {
    const change = createChange(ctx);
    const canMutate = (): boolean => !(ctx.store.get().disabled || ctx.store.get().pending);
    return {
      getPressed: () => ctx.store.get().pressed,
      isPressed: () => ctx.store.get().pressed,
      setPressed: (next, d) =>
        canMutate() &&
        change('pressed', next, { reason: d?.reason ?? 'imperative', source: d?.source }),
      toggle: (d) =>
        canMutate() &&
        change('pressed', !change.latest('pressed'), {
          reason: d?.reason ?? 'press',
          source: d?.source,
        }),
      reset: () =>
        !ctx.isControlled('pressed') &&
        change('pressed', ctx.store.get().initialPressed, {
          reason: 'reset',
          source: 'programmatic',
        }),
    };
  },
  slots: (slot) => ({
    root: slot<BaseSlotProps, TogglePartState>({
      role: 'button',
      focus: 'tab-stop',
      state: projectTogglePartState,
      attrs: (s) => ({
        'aria-pressed': s.pressed ? 'true' : 'false',
        'data-state': s.pressed ? 'on' : 'off',
        ...(s.ariaLabel !== undefined ? { 'aria-label': s.ariaLabel } : {}),
        ...(s.pending ? { 'aria-busy': 'true', 'data-pending': '' } : {}),
        ...(s.pending || (s.disabled && s.focusableWhenDisabled)
          ? { 'aria-disabled': 'true' }
          : {}),
        ...(s.disabled ? { 'data-disabled': '' } : {}),
        ...(s.pressed ? { 'data-selected': '' } : {}),
        ...(s.label.length === 0 ? { 'data-icon-only': '' } : {}),
      }),
      press: ({ api }, event) => {
        api.toggle({ reason: 'press', source: event?.source });
      },
    }),
    glyph: slot<BaseSlotProps, TogglePartState>({
      role: 'presentation',
      present: (s) => s.hasGlyph,
      state: projectTogglePartState,
      attrs: (s) => ({ 'data-state': s.pressed ? 'on' : 'off' }),
    }),
    label: slot<BaseSlotProps, TogglePartState>({
      present: (s) => s.label.length > 0,
      state: projectTogglePartState,
    }),
    mark: slot<BaseSlotProps, TogglePartState>({
      role: 'presentation',
      state: projectTogglePartState,
      attrs: (s) => ({ 'data-state': s.pressed ? 'on' : 'off' }),
    }),
    spinner: slot<BaseSlotProps, TogglePartState>({
      role: 'presentation',
      present: (s) => s.pending,
      state: projectTogglePartState,
    }),
  }),
  agent: { actions: ['toggle', 'setPressed', 'reset'] },
});

type TogglePrimitiveInstance = ReturnType<typeof togglePrimitive.create>;

/** Creates an external imperative controller for a `toggle` instance. */
export function createToggleController(): ToggleController {
  return createController<ToggleApi>();
}

/** Renders a `toggle` component into a GPUI `NativeElement` using the active skin. */
export function renderToggle(
  context: KitRenderContext | undefined,
  options: ToggleRenderOptions,
): NativeElement {
  const env = resolveRenderEnvironment(context);
  const hasGlyph =
    (options.glyphZone !== undefined && options.glyphZone !== null) ||
    options.glyphIcon !== undefined ||
    options.glyphText !== undefined;

  const instance = mountPrimitive(
    togglePrimitive,
    {
      id: options.id,
      ...(options.pressed !== undefined ? { pressed: options.pressed } : {}),
      ...(options.defaultPressed !== undefined ? { defaultPressed: options.defaultPressed } : {}),
      onPressedChange: options.onPressedChange,
      label: options.label,
      ariaLabel: options.ariaLabel,
      hasGlyph,
      disabled: options.disabled,
      focusableWhenDisabled: options.focusableWhenDisabled,
      pending: options.pending,
      controller: options.controller,
    },
    env,
    options.instance,
  );

  const iconSize = resolveIconDimension(env.tokens, options.size, options.density ?? env.density);
  const shared = {
    instance,
    context,
    variant: options.variant ?? 'quiet',
    tone: options.tone,
    density: options.density,
    size: options.size,
  };
  const glyphContent =
    options.glyphZone ??
    (options.glyphIcon !== undefined ? svg(options.glyphIcon).size(iconSize) : options.glyphText);

  const pressed = instance.getState().pressed;
  const lift = {
    position: 'relative',
    inset: { top: pressed ? -env.tokens.space.s1 : env.tokens.space.s0 },
    transitions: [{ property: 'top', duration: env.tokens.motion.fastMs, easing: 'ease-out' }],
  } as const;
  const glyphEl = renderPart({
    styleOverride: lift,
    ...shared,
    part: instance.part('glyph'),
    container: 'row',
    children: glyphContent !== undefined ? [glyphContent] : [],
  });
  const labelEl = renderPart({
    styleOverride: lift,
    ...shared,
    part: instance.part('label'),
    children: options.label !== undefined ? [options.label] : [],
  });
  const spinnerEl = renderPart({
    ...shared,
    part: instance.part('spinner'),
    pendingIndicator: true,
  });
  const markEl = renderPart({
    ...shared,
    part: instance.part('mark'),
    styleOverride: {
      opacity: pressed ? env.tokens.opacity.full : env.tokens.opacity.transparent,
      transitions: [
        { property: 'opacity', duration: env.tokens.motion.tintMs, easing: 'ease-out' },
      ],
    },
  });

  return (
    renderPart({
      ...shared,
      part: instance.part('root'),
      container: 'row',
      focused: options.focused,
      extraStates: options.held === true ? ['active'] : undefined,
      tooltip: options.tooltip,
      children: [glyphEl, labelEl, spinnerEl, markEl],
    }) ?? div().id(options.id)
  );
}

function projectTogglePartState(s: ToggleStoreState): TogglePartState {
  return {
    pressed: s.pressed,
    selected: s.pressed,
    disabled: s.disabled,
    focusableWhenDisabled: s.focusableWhenDisabled,
    pending: s.pending,
    iconOnly: s.label.length === 0,
  };
}

function resolveIconDimension(
  tokens: ReturnType<typeof resolveRenderEnvironment>['tokens'],
  size: KitSize | undefined,
  density: KitDensity | undefined,
): number {
  if (size === 'xs') return tokens.control.iconXs;
  if (size === 'sm') return tokens.control.iconSm;
  if (size === 'lg') return tokens.control.iconLg;
  if (size === 'md') return tokens.control.iconMd;
  return density === 'compact' ? tokens.density.compact.glyph : tokens.density.regular.glyph;
}
