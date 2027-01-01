/**
 * Headless `trigger-menu` primitive and GPUI adapter renderer.
 *
 * Pairs an invoking trigger button (`role="button"`, `aria-haspopup="menu"`,
 * `aria-expanded`, and conditional `aria-controls`) with an anchored `menu`
 * (`components/menu/menu.ts`). Reuses `createPopup` (`behaviors/popup.ts`) with
 * arrow-key open and `restoreTriggerFocus`, and mounts the floating layer
 * through `renderAnchoredPopup` (`adapter/popup-host.ts`).
 */

import { div, type NativeElement } from 'gpui-kit';
import { formatPartAddress } from '../../adapter/host.ts';
import { renderAnchoredPopup, restoreTriggerFocus } from '../../adapter/popup-host.ts';
import {
  type KitRenderContext,
  mountPrimitive,
  type RenderPartOptions,
  renderPart,
  resolveRenderEnvironment,
} from '../../adapter/render-part.ts';
import {
  createPopup,
  initialPopupState,
  type PopupAnchor,
  type PopupBehavior,
  type PopupBehaviorOptions,
  type PopupChangeReason,
  type PopupStateSlice,
  syncPopupState,
} from '../../behaviors/popup.ts';
import { isTypingKey } from '../../behaviors/typeahead.ts';
import {
  type BaseSlotProps,
  definePrimitive,
  type KitKeyEvent,
  type PrimitiveBaseOptions,
} from '../../define-primitive.ts';
import type { KitDensity, KitSize, KitTone } from '../../skins/contract.ts';
import { type ChangeSource, type ControllerHandle, createController } from '../../store.ts';
import type { ButtonVariant } from '../button/button.ts';
import { createMenuController, type MenuItem, type MenuOptions, renderMenu } from '../menu/menu.ts';

type FocusEdge = 'first' | 'last';
type MenuController = ReturnType<typeof createMenuController>;

interface TriggerMenuApi
  extends Pick<
    PopupBehavior,
    'isOpen' | 'setOpen' | 'handleSurfaceKeyDown' | 'handleOutsidePress'
  > {
  readonly getAnchor: () => PopupAnchor;
  readonly open: (
    reason?: PopupChangeReason,
    source?: ChangeSource,
    focusEdge?: FocusEdge | null,
  ) => boolean;
  readonly close: (reason?: PopupChangeReason, source?: ChangeSource) => boolean;
  readonly toggle: (reason?: PopupChangeReason, source?: ChangeSource) => boolean;
  readonly handleTriggerKeyDown: (event: KitKeyEvent) => boolean;
  readonly consumePendingFocus: () => FocusEdge | null;
}

type TriggerMenuController = ControllerHandle<TriggerMenuApi>;

interface TriggerMenuPrimitiveOptions extends PrimitiveBaseOptions, PopupBehaviorOptions {
  readonly triggerAriaLabel?: string | undefined;
  readonly menuAriaLabel?: string | undefined;
  readonly hasTriggerLabel?: boolean | undefined;
  readonly hasTriggerGlyph?: boolean | undefined;
  readonly showIndicator?: boolean | undefined;
  readonly hasCustomTrigger?: boolean | undefined;
  readonly closeOnSelect?: boolean | undefined;
  readonly closeOnCheck?: boolean | undefined;
  readonly onReturnFocus?: ((targetAddress: string) => void) | undefined;
  readonly controller?: TriggerMenuController | undefined;
}

type TriggerMenuStoreState = PopupStateSlice & ReturnType<typeof extractConfig>;
type TriggerMenuPartState = Pick<
  TriggerMenuStoreState,
  'open' | 'disabled' | 'anchor' | 'hasCustomTrigger'
>;
type TriggerMenuSurfacePartState = Omit<TriggerMenuPartState, 'disabled'>;

type ForwardedMenuOptions = Pick<
  MenuOptions,
  | 'items'
  | 'loop'
  | 'checkedIds'
  | 'defaultCheckedIds'
  | 'onCheckedIdsChange'
  | 'radioValues'
  | 'defaultRadioValues'
  | 'onRadioValuesChange'
  | 'onAction'
  | 'onCheckedChange'
>;

export interface TriggerMenuOptions
  extends Omit<
      TriggerMenuPrimitiveOptions,
      'id' | 'hasTriggerLabel' | 'hasTriggerGlyph' | 'hasCustomTrigger'
    >,
    ForwardedMenuOptions {
  readonly id: string;
  readonly triggerLabel?: string | undefined;
  readonly triggerGlyph?: string | undefined;
  readonly triggerVariant?: ButtonVariant | undefined;
  readonly triggerTone?: KitTone | undefined;
  readonly triggerSize?: KitSize | undefined;
  readonly triggerZone?: NativeElement | undefined;
  readonly focused?: boolean | undefined;
  readonly tooltip?: string | undefined;
  readonly density?: KitDensity | undefined;
  readonly instance?: TriggerMenuPrimitiveInstance | undefined;
}

const menuControllers = new WeakMap<TriggerMenuPrimitiveInstance, MenuController>();

export const triggerMenuPrimitive = definePrimitive({
  name: 'trigger-menu',
  options: {
    open: 'boolean',
    defaultOpen: 'boolean',
    disabled: 'boolean',
    dismissOnEscape: 'boolean',
    dismissOnOutsidePress: 'boolean',
    anchor: 'string',
    onOpenChange: 'callback',
    triggerAriaLabel: 'string',
    menuAriaLabel: 'string',
    hasTriggerLabel: 'boolean',
    hasTriggerGlyph: 'boolean',
    showIndicator: 'boolean',
    hasCustomTrigger: 'boolean',
    closeOnSelect: 'boolean',
    closeOnCheck: 'boolean',
    onReturnFocus: 'callback',
    controller: 'value',
  },
  state: (options: TriggerMenuPrimitiveOptions): TriggerMenuStoreState => ({
    ...initialPopupState(options, 'bottom_left'),
    returnFocusTarget: formatPartAddress(options.id ?? 'trigger-menu', 'trigger', ''),
    ...extractConfig(options),
  }),
  controlled: ['open'],
  sync: (options: TriggerMenuPrimitiveOptions): Partial<TriggerMenuStoreState> => ({
    ...syncPopupState(options, 'bottom_left'),
    ...extractConfig(options),
  }),
  api: (context): TriggerMenuApi => {
    const triggerAddress = formatPartAddress(context.id, 'trigger', '');
    let pendingFocus: FocusEdge | null = null;
    const popup = createPopup(context, {
      openOnArrowKeys: true,
      onReturnFocus: (targetAddress) => context.options().onReturnFocus?.(targetAddress),
    });

    const open: TriggerMenuApi['open'] = (
      reason = 'imperative',
      source = 'programmatic',
      focusEdge = null,
    ) => {
      const opened = popup.openPopup(reason, source, triggerAddress);
      if (opened) pendingFocus = focusEdge;
      return opened;
    };
    const close: TriggerMenuApi['close'] = (reason = 'imperative', source = 'programmatic') => {
      pendingFocus = null;
      return popup.closePopup(reason, source);
    };
    const toggle: TriggerMenuApi['toggle'] = (reason = 'trigger-press', source = 'pointer') =>
      popup.isOpen()
        ? close(reason, source)
        : open(reason, source, source === 'keyboard' ? 'first' : null);

    const handleTriggerKeyDown = (event: KitKeyEvent): boolean => {
      const snap = context.store.get();
      if (snap.disabled) return false;
      if (event.key === 'Escape' && popup.isOpen() && snap.dismissOnEscape) {
        pendingFocus = null;
        return popup.handleTriggerKeyDown(event, triggerAddress);
      }
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        const edge: FocusEdge = event.key === 'ArrowUp' ? 'last' : 'first';
        if (!popup.isOpen()) {
          const opened = popup.handleTriggerKeyDown(event, triggerAddress);
          if (opened) pendingFocus = edge;
          return opened;
        }
        event.stopPropagation();
        pendingFocus = edge;
        return true;
      }
      if (!(popup.isOpen() && isTypingKey(event))) return false;
      event.stopPropagation();
      return true;
    };

    return {
      isOpen: () => isVisible(context.store.get()),
      getAnchor: () => context.store.get().anchor,
      setOpen: popup.setOpen,
      open,
      close,
      toggle,
      handleTriggerKeyDown,
      handleSurfaceKeyDown: (event) => {
        pendingFocus = null;
        return popup.handleSurfaceKeyDown(event);
      },
      handleOutsidePress: () => {
        pendingFocus = null;
        return popup.handleOutsidePress();
      },
      consumePendingFocus: () => {
        const next = pendingFocus;
        pendingFocus = null;
        return next;
      },
    };
  },
  slots: (slot) => {
    const own = slot<BaseSlotProps, TriggerMenuPartState>;
    const surf = slot<BaseSlotProps, TriggerMenuSurfacePartState>;
    return {
      root: own({
        state: projectPartState,
        attrs: (s) => ({
          'data-state': isVisible(s) ? 'open' : 'closed',
          'data-anchor': s.anchor,
          ...(s.disabled ? { 'data-disabled': '' } : {}),
        }),
      }),
      trigger: own({
        role: 'button',
        focus: 'tab-stop',
        keys: ['ArrowDown', 'ArrowUp', 'Escape'],
        state: projectPartState,
        attrs: (s, { id }) => {
          const visible = isVisible(s);
          return {
            id: `${id}-trigger`,
            'aria-haspopup': 'menu',
            'aria-expanded': visible ? 'true' : 'false',
            ...(visible ? { 'aria-controls': `${id}-menu` } : {}),
            ...(s.triggerAriaLabel !== undefined ? { 'aria-label': s.triggerAriaLabel } : {}),
            ...(s.disabled ? { 'data-disabled': '' } : {}),
            'data-state': visible ? 'open' : 'closed',
            'data-anchor': s.anchor,
          };
        },
        press: ({ api }, event) => {
          const source = event?.source ?? 'pointer';
          api.toggle(source === 'keyboard' ? 'trigger-key' : 'trigger-press', source);
        },
        on: { keyDown: (event, { api }) => api.handleTriggerKeyDown(event) },
      }),
      triggerGlyph: own({
        role: 'presentation',
        present: (s) => !s.hasCustomTrigger && s.hasTriggerGlyph,
        state: projectPartState,
      }),
      triggerLabel: own({
        present: (s) => !s.hasCustomTrigger && s.hasTriggerLabel,
        state: projectPartState,
      }),
      indicator: own({
        role: 'presentation',
        present: (s) => !s.hasCustomTrigger && s.showIndicator,
        state: projectPartState,
        attrs: (s) => ({ 'data-state': isVisible(s) ? 'open' : 'closed' }),
      }),
      surface: surf({
        present: isVisible,
        keys: ['Escape'],
        state: projectSurfaceState,
        attrs: (s, { id }) => ({
          id: `${id}-surface`,
          'data-state': 'open',
          'data-anchor': s.anchor,
        }),
        on: { keyDown: (event, { api }) => api.handleSurfaceKeyDown(event) },
      }),
    };
  },
  agent: { actions: ['setOpen', 'open', 'close', 'toggle'] },
});

type TriggerMenuPrimitiveInstance = ReturnType<typeof triggerMenuPrimitive.create>;

/** Creates an external imperative controller for a `trigger-menu` instance. */
export function createTriggerMenuController(): TriggerMenuController {
  return createController<TriggerMenuApi>();
}

/** Renders a `trigger-menu` component into a GPUI `NativeElement` using the active skin. */
export function renderTriggerMenu(
  context: KitRenderContext | undefined,
  options: TriggerMenuOptions,
): NativeElement {
  const env = resolveRenderEnvironment(context);
  const triggerLabel = options.triggerLabel?.trim() ?? '';
  const triggerGlyph = options.triggerGlyph?.trim() ?? '';
  const instance = mountPrimitive(
    triggerMenuPrimitive,
    {
      ...options,
      hasTriggerLabel: triggerLabel.length > 0,
      hasTriggerGlyph: triggerGlyph.length > 0,
      hasCustomTrigger: options.triggerZone !== undefined,
      onReturnFocus: (targetAddress) => {
        restoreTriggerFocus(env.host, targetAddress);
        options.onReturnFocus?.(targetAddress);
      },
    },
    env,
    options.instance,
  );

  let menuController = menuControllers.get(instance);
  if (menuController === undefined) {
    menuController = createMenuController();
    menuControllers.set(instance, menuController);
  }

  const s = instance.getState();
  const visible = isVisible(s);
  const emit = (
    name: Parameters<typeof instance.part>[0],
    extra?: Omit<RenderPartOptions, 'instance' | 'part' | 'context'>,
  ) =>
    renderPart({
      instance,
      context,
      density: options.density,
      part: instance.part(name),
      ...extra,
    });

  const triggerEl = emit('trigger', {
    container: 'row',
    variant: s.hasCustomTrigger ? 'custom' : (options.triggerVariant ?? 'default'),
    tone: s.hasCustomTrigger ? undefined : options.triggerTone,
    size: s.hasCustomTrigger ? undefined : options.triggerSize,
    focused: options.focused,
    tooltip: options.tooltip,
    notifyOnActivation: true,
    children:
      options.triggerZone !== undefined
        ? [options.triggerZone]
        : [
            emit('triggerGlyph', {
              container: 'row',
              children: triggerGlyph.length > 0 ? [triggerGlyph] : [],
            }),
            emit('triggerLabel', { children: triggerLabel.length > 0 ? [triggerLabel] : [] }),
            emit('indicator', { container: 'row', glyphOrientation: visible ? 'up' : 'down' }),
          ],
  });

  let surfaceEl: NativeElement | null = null;
  if (visible && env.anchorVisible) {
    const menuId = `${instance.id}-menu`;
    const focusEdge = instance.api.consumePendingFocus();
    const targetItem =
      focusEdge !== null ? findEdgeEnabledItem(options.items, focusEdge) : undefined;
    if (targetItem !== undefined) {
      env.host?.requestFocus(
        formatPartAddress(menuId, resolveMenuItemSlot(targetItem), targetItem.id),
      );
      menuController.call((api) => api.roving.handleItemFocus(targetItem.id));
    }

    const menuEl = renderMenu(context, {
      id: menuId,
      items: options.items,
      ariaLabel:
        s.menuAriaLabel ?? (triggerLabel.length > 0 ? undefined : (s.triggerAriaLabel ?? 'Menu')),
      ariaLabelledBy:
        s.menuAriaLabel === undefined && triggerLabel.length > 0
          ? `${instance.id}-trigger`
          : undefined,
      loop: options.loop,
      disabled: s.disabled,
      checkedIds: options.checkedIds,
      defaultCheckedIds: options.defaultCheckedIds,
      onCheckedIdsChange: options.onCheckedIdsChange,
      radioValues: options.radioValues,
      defaultRadioValues: options.defaultRadioValues,
      onRadioValuesChange: options.onRadioValuesChange,
      density: options.density,
      controller: menuController,
      onAction: (itemId) => {
        options.onAction?.(itemId);
        if (s.closeOnSelect) {
          instance.api.close('item-select', env.host?.interactions().lastSource ?? 'pointer');
        }
      },
      onCheckedChange: (itemId, checked) => {
        options.onCheckedChange?.(itemId, checked);
        if (s.closeOnSelect && s.closeOnCheck) {
          instance.api.close('item-select', env.host?.interactions().lastSource ?? 'pointer');
        }
      },
      onDismiss: (reason) => {
        if (s.dismissOnEscape) instance.api.close(reason, 'keyboard');
      },
    });
    if (targetItem !== undefined) {
      menuController.call((api) => api.roving.handleItemFocus(targetItem.id));
    }

    surfaceEl = emit('surface', {
      container: 'column',
      variant: s.anchor,
      notifyOnActivation: true,
      children: [menuEl],
    });
  }

  const anchoredEl = renderAnchoredPopup({
    motion: { owner: instance, env },
    id: `${instance.id}-popup`,
    trigger: triggerEl ?? div().id(`${instance.id}-trigger-fallback`),
    open: visible,
    surface: surfaceEl,
    anchor: s.anchor,
    dismissOnOutsidePress: s.dismissOnOutsidePress,
    onOutsidePress: () => instance.api.handleOutsidePress(),
  });
  return emit('root', { container: 'row', children: [anchoredEl] }) ?? div().id(options.id);
}

function extractConfig(options: TriggerMenuPrimitiveOptions) {
  return {
    triggerAriaLabel: options.triggerAriaLabel?.trim() || undefined,
    menuAriaLabel: options.menuAriaLabel?.trim() || undefined,
    hasTriggerLabel: options.hasTriggerLabel === true,
    hasTriggerGlyph: options.hasTriggerGlyph === true,
    showIndicator: options.showIndicator !== false,
    hasCustomTrigger: options.hasCustomTrigger === true,
    closeOnSelect: options.closeOnSelect !== false,
    closeOnCheck: options.closeOnCheck !== false,
  };
}

function isVisible(state: TriggerMenuStoreState): boolean {
  return state.open && !state.disabled;
}

function projectPartState(state: TriggerMenuStoreState): TriggerMenuPartState {
  return {
    open: isVisible(state),
    disabled: state.disabled,
    anchor: state.anchor,
    hasCustomTrigger: state.hasCustomTrigger,
  };
}

function projectSurfaceState(state: TriggerMenuStoreState): TriggerMenuSurfacePartState {
  const { disabled: _disabled, ...rest } = projectPartState(state);
  return rest;
}

function findEdgeEnabledItem(items: readonly MenuItem[], edge: FocusEdge): MenuItem | undefined {
  const enabled = items.filter((entry) => {
    const kind = entry.kind ?? 'action';
    return kind !== 'separator' && kind !== 'label' && entry.disabled !== true;
  });
  return edge === 'last' ? enabled[enabled.length - 1] : enabled[0];
}

function resolveMenuItemSlot(entry: MenuItem): 'item' | 'checkboxItem' | 'radioItem' {
  if (entry.kind === 'checkbox') return 'checkboxItem';
  if (entry.kind === 'radio') return 'radioItem';
  return 'item';
}
