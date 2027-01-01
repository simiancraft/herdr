/**
 * Headless `menubar` primitive and GPUI adapter renderer.
 *
 * Implements `role="menubar"` with `createRovingFocus` horizontal looping
 * navigation (`ArrowLeft`, `ArrowRight`, `Home`, and `End`) across persistent
 * `role="menuitem"` headings. Each heading composes `renderAnchoredPopup` and
 * `renderMenu`, switching open menus on `ArrowRight`, `ArrowLeft`, or pointer
 * hover while open, and restoring trigger focus on `Escape` or action select.
 */

import { div, type NativeElement } from 'gpui-kit';
import { formatPartAddress } from '../../adapter/host.ts';
import { renderAnchoredPopup, restoreTriggerFocus } from '../../adapter/popup-host.ts';
import {
  type KitRenderContext,
  mountPrimitive,
  renderPart,
  resolveRenderEnvironment,
} from '../../adapter/render-part.ts';
import { idPart } from '../../behaviors/id-part.ts';
import { createRovingFocus, type RovingFocusBehavior } from '../../behaviors/roving-focus.ts';
import { isTypingKey } from '../../behaviors/typeahead.ts';
import {
  type BaseSlotProps,
  definePrimitive,
  type KitKeyEvent,
  type PrimitiveBaseOptions,
} from '../../define-primitive.ts';
import type { HandledKey } from '../../roles.ts';
import type { KitDensity } from '../../skins/contract.ts';
import {
  type ChangeDetails,
  type ChangeSource,
  type ControllerHandle,
  createChange,
  createController,
} from '../../store.ts';
import { createMenuController, type MenuItem, type MenuOptions, renderMenu } from '../menu/menu.ts';

type MenubarChangeReason =
  | 'trigger-press'
  | 'trigger-key'
  | 'hover-switch'
  | 'roving-switch'
  | 'escape-key'
  | 'item-select'
  | 'outside-press'
  | 'imperative';
type MenuFocusEdge = 'first' | 'last';
type KeyScope = 'root' | 'trigger' | 'surface';

export interface MenubarHeading
  extends Pick<
    MenuOptions,
    | 'items'
    | 'checkedIds'
    | 'defaultCheckedIds'
    | 'onCheckedIdsChange'
    | 'radioValues'
    | 'defaultRadioValues'
    | 'onRadioValuesChange'
    | 'onAction'
    | 'onCheckedChange'
  > {
  readonly id: string;
  readonly label: string;
  readonly ariaLabel?: string | undefined;
  readonly menuAriaLabel?: string | undefined;
  readonly disabled?: boolean | undefined;
  readonly focused?: boolean | undefined;
  readonly tooltip?: string | undefined;
}

interface MenubarHeadingSlotProps extends BaseSlotProps {
  readonly id: string;
  readonly label: string;
  readonly ariaLabel?: string | undefined;
  readonly disabled?: boolean | undefined;
}

interface MenubarHeadingPartState {
  readonly open: boolean;
  readonly focused: boolean;
  readonly disabled: boolean;
}

interface MenubarStoreState {
  readonly disabled: boolean;
  readonly loop: boolean;
  readonly ariaLabel: string;
  readonly dismissOnOutsidePress: boolean;
  readonly showIndicator: boolean;
  readonly openMenuId: string | null;
  readonly activeHeadingKey: string | null;
}

interface MenubarApi {
  readonly roving: RovingFocusBehavior<MenubarStoreState, MenubarHeadingSlotProps>;
  readonly getOpenMenuId: () => string | null;
  readonly open: (id: string, reason?: MenubarChangeReason, source?: ChangeSource) => boolean;
  readonly close: (reason?: MenubarChangeReason, source?: ChangeSource) => boolean;
  readonly focus: (headingId?: string) => string | null;
  readonly handleTriggerPress: (headingId: string, source?: ChangeSource) => boolean;
  readonly handleHeadingHover: (headingId: string) => boolean;
  readonly handleKeyDown: (scope: KeyScope, headingId: string | null, event: KitKeyEvent) => void;
  readonly consumePendingMenuFocus: (headingId: string) => MenuFocusEdge | null;
  readonly bindMenuFocus: (fn: (headingId: string, edge: MenuFocusEdge) => boolean) => void;
}

interface MenubarPrimitiveOptions extends PrimitiveBaseOptions {
  readonly headings: readonly MenubarHeading[];
  readonly ariaLabel?: string | undefined;
  readonly loop?: boolean | undefined;
  readonly disabled?: boolean | undefined;
  readonly dismissOnOutsidePress?: boolean | undefined;
  readonly showIndicator?: boolean | undefined;
  readonly openMenuId?: string | null | undefined;
  readonly defaultOpenMenuId?: string | null | undefined;
  readonly onOpenMenuIdChange?:
    | ((menuId: string | null, details: ChangeDetails<MenubarChangeReason>) => void)
    | undefined;
  readonly onAction?: ((headingId: string, itemId: string) => void) | undefined;
  readonly onCheckedChange?:
    | ((headingId: string, itemId: string, checked: boolean) => void)
    | undefined;
  readonly controller?: ControllerHandle<MenubarApi> | undefined;
}

export interface MenubarOptions extends Omit<MenubarPrimitiveOptions, 'id'> {
  readonly id: string;
  readonly density?: KitDensity | undefined;
  readonly instance?: MenubarPrimitiveInstance | undefined;
}

const MENUBAR_KEYS: readonly HandledKey[] = [
  'ArrowLeft',
  'ArrowRight',
  'ArrowDown',
  'ArrowUp',
  'Home',
  'End',
  'Enter',
  'Space',
  'Escape',
];
const SURFACE_KEYS: readonly HandledKey[] = ['ArrowLeft', 'ArrowRight', 'Escape'];
const HEADING_PROPS = {
  id: 'string',
  label: 'string',
  ariaLabel: 'string',
  disabled: 'boolean',
} as const;
const focusSyncCleanup = new WeakMap<MenubarPrimitiveInstance, () => void>();
const submenuControllers = new WeakMap<
  MenubarPrimitiveInstance,
  Map<string, ReturnType<typeof createMenuController>>
>();

export const menubarPrimitive = definePrimitive({
  name: 'menubar',
  options: {
    headings: 'list',
    ariaLabel: 'string',
    loop: 'boolean',
    disabled: 'boolean',
    dismissOnOutsidePress: 'boolean',
    showIndicator: 'boolean',
    openMenuId: 'string',
    defaultOpenMenuId: 'string',
    onOpenMenuIdChange: 'callback',
    onAction: 'callback',
    onCheckedChange: 'callback',
    controller: 'value',
  },
  state: (options: MenubarPrimitiveOptions): MenubarStoreState => ({
    ...syncFlags(options),
    openMenuId: options.openMenuId ?? options.defaultOpenMenuId ?? null,
    activeHeadingKey: null,
  }),
  controlled: ['openMenuId'],
  sync: (
    options: MenubarPrimitiveOptions,
    prev: MenubarStoreState,
  ): Partial<MenubarStoreState> => ({
    ...syncFlags(options),
    openMenuId: options.openMenuId !== undefined ? options.openMenuId : prev.openMenuId,
  }),
  api: (context): MenubarApi => {
    const change = createChange(context);
    let pendingFocus: { readonly menuId: string; readonly edge: MenuFocusEdge } | null = null;
    let menuFocusFn: ((headingId: string, edge: MenuFocusEdge) => boolean) | null = null;
    context.onDestroy(() => {
      pendingFocus = null;
      menuFocusFn = null;
    });

    const isDisabled = (headingId: string): boolean => {
      if (context.store.get().disabled) return true;
      const props = context.partProps<MenubarHeadingSlotProps>('trigger', headingId);
      return props === undefined || props.disabled === true;
    };

    const roving = createRovingFocus<
      MenubarPrimitiveOptions,
      MenubarStoreState,
      MenubarHeadingSlotProps
    >(context, {
      slot: 'trigger',
      stateKey: 'activeHeadingKey',
      tabStopMode: 'roving',
      orientation: () => 'horizontal',
      loop: () => context.store.get().loop,
      disabled: ({ props }) => context.store.get().disabled || props.disabled === true,
      focusable: ({ props }) => !(context.store.get().disabled || props.disabled === true),
      preferred: ({ key }) => context.store.get().openMenuId === key,
      onFocusMove: (nextKey) => {
        if (change.latest('openMenuId') !== null) {
          pendingFocus = null;
          change('openMenuId', nextKey, { reason: 'roving-switch', source: 'keyboard' });
        }
      },
    });

    const open = (
      headingId: string,
      reason: MenubarChangeReason = 'imperative',
      source: ChangeSource = 'programmatic',
    ): boolean => {
      if (isDisabled(headingId)) return false;
      roving.handleItemFocus(headingId);
      return change('openMenuId', headingId, { reason, source });
    };

    const close = (
      reason: MenubarChangeReason = 'imperative',
      source: ChangeSource = 'programmatic',
    ): boolean => {
      pendingFocus = null;
      const closingId = change.latest('openMenuId');
      if (closingId === null) return false;
      const changed = change('openMenuId', null, { reason, source });
      if (changed && (reason === 'escape-key' || reason === 'item-select')) {
        roving.focus(closingId);
      }
      return changed;
    };

    const openWithFocus = (headingId: string, edge: MenuFocusEdge): boolean => {
      if (isDisabled(headingId)) return false;
      if (change.latest('openMenuId') === headingId) {
        menuFocusFn?.(headingId, edge);
        return true;
      }
      pendingFocus = { menuId: headingId, edge };
      const opened = open(headingId, 'trigger-key', 'keyboard');
      if (!opened) pendingFocus = null;
      return opened;
    };

    const handleTriggerPress = (headingId: string, source: ChangeSource = 'pointer'): boolean => {
      if (isDisabled(headingId)) return false;
      const isOpen = change.latest('openMenuId') === headingId;
      if (source === 'keyboard') {
        return isOpen ? close('trigger-key', 'keyboard') : openWithFocus(headingId, 'first');
      }
      pendingFocus = null;
      return isOpen
        ? close('trigger-press', 'pointer')
        : open(headingId, 'trigger-press', 'pointer');
    };

    const handleHeadingHover = (headingId: string): boolean => {
      if (isDisabled(headingId)) return false;
      const currentOpen = change.latest('openMenuId');
      if (currentOpen === null || currentOpen === headingId) return false;
      pendingFocus = null;
      roving.focus(headingId);
      return change('openMenuId', headingId, { reason: 'hover-switch', source: 'pointer' });
    };

    const handleKeyDown = (scope: KeyScope, headingId: string | null, event: KitKeyEvent): void => {
      if (context.store.get().disabled) return;
      if (event.key === 'Escape') {
        if (change.latest('openMenuId') !== null) {
          event.stopPropagation();
          close('escape-key', 'keyboard');
        }
        return;
      }
      if (change.latest('openMenuId') !== null && isTypingKey(event)) {
        event.stopPropagation();
        return;
      }
      const key = headingId ?? change.latest('openMenuId') ?? roving.activeStop();
      if (key === null) return;
      if (scope === 'surface') {
        if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
          roving.handleKeyDown(key, event);
        }
        return;
      }
      if (scope === 'root' && (event.key === 'Enter' || event.key === 'Space')) {
        event.stopPropagation();
        handleTriggerPress(key, 'keyboard');
        return;
      }
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        event.stopPropagation();
        openWithFocus(key, event.key === 'ArrowUp' ? 'last' : 'first');
        return;
      }
      if (
        event.key === 'ArrowLeft' ||
        event.key === 'ArrowRight' ||
        event.key === 'Home' ||
        event.key === 'End'
      ) {
        roving.handleKeyDown(key, event);
      }
    };

    return {
      roving,
      getOpenMenuId: () => change.latest('openMenuId'),
      open,
      close,
      focus: (headingId) => roving.focus(headingId),
      handleTriggerPress,
      handleHeadingHover,
      handleKeyDown,
      consumePendingMenuFocus: (headingId) => {
        if (pendingFocus === null || pendingFocus.menuId !== headingId) return null;
        const edge = pendingFocus.edge;
        pendingFocus = null;
        return edge;
      },
      bindMenuFocus: (fn) => {
        menuFocusFn = fn;
      },
    };
  },
  slots: (slot) => ({
    root: slot<BaseSlotProps, { readonly open: boolean; readonly disabled: boolean }>({
      role: 'menubar',
      keys: MENUBAR_KEYS,
      state: (s) => ({ open: s.openMenuId !== null, disabled: s.disabled }),
      attrs: (s) => ({
        'aria-label': s.ariaLabel,
        'aria-orientation': 'horizontal',
        ...(s.disabled ? { 'aria-disabled': 'true' as const, 'data-disabled': '' } : {}),
        'data-orientation': 'horizontal',
        'data-state': s.openMenuId !== null ? 'open' : 'closed',
      }),
      on: { keyDown: (ev, { api }) => api.handleKeyDown('root', null, ev) },
    }),
    itemWrapper: slot<MenubarHeadingSlotProps, MenubarHeadingPartState>({
      props: HEADING_PROPS,
      state: projectHeadingState,
      attrs: (s, ctx) => ({
        'data-state': isHeadingOpen(s, ctx.key, ctx.props) ? 'open' : 'closed',
        ...(s.disabled || ctx.props.disabled === true ? { 'data-disabled': '' } : {}),
      }),
    }),
    trigger: slot<MenubarHeadingSlotProps, MenubarHeadingPartState>({
      role: 'menuitem',
      focus: 'roving',
      props: HEADING_PROPS,
      keys: MENUBAR_KEYS,
      state: projectHeadingState,
      attrs: (s, { id, key, props, api }) => {
        const disabled = s.disabled || props.disabled === true;
        const open = isHeadingOpen(s, key, props);
        return {
          tabindex: String(api.roving.tabIndexFor(s, key, disabled)),
          'aria-haspopup': 'menu',
          'aria-expanded': open ? 'true' : 'false',
          ...(open ? { 'aria-controls': formatSubmenuId(id, key) } : {}),
          ...(props.ariaLabel !== undefined ? { 'aria-label': props.ariaLabel } : {}),
          ...(disabled ? { 'aria-disabled': 'true' as const, 'data-disabled': '' } : {}),
          'data-state': open ? 'open' : 'closed',
        };
      },
      press: ({ key, api }, event) => {
        api.handleTriggerPress(key, event?.source ?? 'pointer');
      },
      on: {
        keyDown: (ev, { key, api }) => api.handleKeyDown('trigger', key, ev),
        focus: ({ key, api }) => api.roving.handleItemFocus(key),
        hoverChange: (hovered, { key, api }) => {
          if (hovered) api.handleHeadingHover(key);
        },
      },
    }),
    triggerLabel: slot<MenubarHeadingSlotProps, MenubarHeadingPartState>({
      props: HEADING_PROPS,
      state: projectHeadingState,
    }),
    indicator: slot<MenubarHeadingSlotProps, MenubarHeadingPartState>({
      role: 'presentation',
      props: HEADING_PROPS,
      present: (s) => s.showIndicator,
      state: projectHeadingState,
    }),
    popupSurface: slot<MenubarHeadingSlotProps, MenubarHeadingPartState>({
      props: HEADING_PROPS,
      keys: SURFACE_KEYS,
      present: (s, ctx) => isHeadingOpen(s, ctx.key, ctx.props),
      state: projectHeadingState,
      attrs: () => ({ 'data-state': 'open' }),
      on: { keyDown: (ev, { key, api }) => api.handleKeyDown('surface', key, ev) },
    }),
  }),
  agent: { actions: ['open', 'close', 'focus'] },
});

type MenubarPrimitiveInstance = ReturnType<typeof menubarPrimitive.create>;

/** Creates an external imperative controller for a `menubar` instance. */
export function createMenubarController(): ControllerHandle<MenubarApi> {
  return createController<MenubarApi>();
}

/** Renders a `menubar` component into a GPUI `NativeElement` using the active skin. */
export function renderMenubar(
  context: KitRenderContext | undefined,
  options: MenubarOptions,
): NativeElement {
  const env = resolveRenderEnvironment(context);
  const { density, instance: explicitInstance, ...primOpts } = options;
  const instance = mountPrimitive(menubarPrimitive, primOpts, env, explicitInstance);

  focusSyncCleanup.get(instance)?.();
  if (env.host !== undefined) {
    const host = env.host;
    focusSyncCleanup.set(
      instance,
      instance.api.roving.onFocusRequest((targetKey) => {
        const addr = formatPartAddress(instance.id, 'trigger', targetKey);
        restoreTriggerFocus(host, addr);
        host.recordInteraction(addr, 'keyboard');
      }),
    );
  }

  let activeControllers = submenuControllers.get(instance);
  if (activeControllers === undefined) {
    activeControllers = new Map();
    submenuControllers.set(instance, activeControllers);
  }
  for (const heading of options.headings) {
    instance.part('trigger', toHeadingSlotProps(heading));
  }

  const focusSubmenuEdge = (headingId: string, edge: MenuFocusEdge): boolean => {
    const heading = options.headings.find((h) => h.id === headingId);
    const targetId = heading ? resolveMenuEdgeItemId(heading.items, edge) : undefined;
    return (
      targetId !== undefined &&
      activeControllers.get(headingId)?.call((api) => api.focus(targetId)) !== null
    );
  };
  instance.api.bindMenuFocus(focusSubmenuEdge);

  const s = instance.getState();
  const shared = { instance, context, density };
  const wrapperNodes = options.headings.map((heading) => {
    const slotProps = toHeadingSlotProps(heading);
    const isOpen = isHeadingOpen(s, heading.id, slotProps);
    const triggerDomId = `${instance.id}-trigger-${heading.id}`;
    let menuCtrl = activeControllers.get(heading.id);
    if (menuCtrl === undefined) {
      menuCtrl = createMenuController();
      activeControllers.set(heading.id, menuCtrl);
    }

    const triggerEl =
      renderPart({
        ...shared,
        part: instance.part('trigger', slotProps),
        container: 'row',
        focused: heading.focused,
        tooltip: heading.tooltip,
        notifyOnActivation: true,
        children: [
          renderPart({
            ...shared,
            part: instance.part('triggerLabel', slotProps),
            children: [heading.label],
          }),
          renderPart({
            ...shared,
            part: instance.part('indicator', slotProps),
            container: 'row',
            glyphOrientation: isOpen ? 'up' : 'down',
          }),
        ],
      }) ?? div().id(triggerDomId);

    let surfaceEl: NativeElement | null = null;
    if (isOpen && env.anchorVisible) {
      const menuEl = renderMenu(context, {
        id: formatSubmenuId(instance.id, heading.id),
        ariaLabel: heading.menuAriaLabel ?? heading.label,
        ariaLabelledBy: heading.menuAriaLabel === undefined ? triggerDomId : undefined,
        items: heading.items,
        checkedIds: heading.checkedIds,
        defaultCheckedIds: heading.defaultCheckedIds,
        onCheckedIdsChange: heading.onCheckedIdsChange,
        radioValues: heading.radioValues,
        defaultRadioValues: heading.defaultRadioValues,
        onRadioValuesChange: heading.onRadioValuesChange,
        density,
        controller: menuCtrl,
        onAction: (itemId) => {
          heading.onAction?.(itemId);
          options.onAction?.(heading.id, itemId);
          instance.api.close('item-select', 'keyboard');
        },
        onCheckedChange: (itemId, checked) => {
          heading.onCheckedChange?.(itemId, checked);
          options.onCheckedChange?.(heading.id, itemId, checked);
        },
        onDismiss: () => {
          instance.api.close('escape-key', 'keyboard');
        },
      });
      const pendingEdge = instance.api.consumePendingMenuFocus(heading.id);
      const targetId =
        pendingEdge === null ? undefined : resolveMenuEdgeItemId(heading.items, pendingEdge);
      if (targetId !== undefined) {
        menuCtrl.call((api) => {
          const slot = api.slotOf(targetId);
          if (slot !== undefined) {
            env.host?.requestFocus(
              formatPartAddress(formatSubmenuId(instance.id, heading.id), slot, targetId),
            );
          }
          api.roving.handleItemFocus(targetId);
        });
      }
      surfaceEl = renderPart({
        ...shared,
        part: instance.part('popupSurface', slotProps),
        container: 'column',
        notifyOnActivation: true,
        children: [menuEl],
      });
    }

    const popupEl = renderAnchoredPopup({
      motion: { owner: instance, env },
      id: `${instance.id}-popup-${idPart(heading.id)}`,
      trigger: triggerEl,
      open: isOpen,
      surface: surfaceEl,
      anchor: 'bottom_left',
      dismissOnOutsidePress: s.dismissOnOutsidePress,
      onOutsidePress: () => instance.api.close('outside-press', 'pointer'),
    });
    return renderPart({
      ...shared,
      part: instance.part('itemWrapper', slotProps),
      container: 'row',
      children: [popupEl],
    });
  });

  const rootEl = renderPart({
    ...shared,
    part: instance.part('root'),
    container: 'row',
    notifyOnActivation: true,
    children: wrapperNodes,
  });
  return rootEl ?? div().id(options.id);
}

function syncFlags(options: MenubarPrimitiveOptions) {
  return {
    disabled: options.disabled === true,
    loop: options.loop ?? true,
    ariaLabel: options.ariaLabel ?? 'Menubar',
    dismissOnOutsidePress: options.dismissOnOutsidePress !== false,
    showIndicator: options.showIndicator !== false,
  };
}

function toHeadingSlotProps(heading: MenubarHeading): MenubarHeadingSlotProps {
  return {
    id: heading.id,
    label: heading.label,
    ariaLabel: heading.ariaLabel,
    disabled: heading.disabled,
  };
}

function isHeadingOpen(s: MenubarStoreState, key: string, props: MenubarHeadingSlotProps): boolean {
  return !s.disabled && props.disabled !== true && s.openMenuId === key;
}

function projectHeadingState(
  s: MenubarStoreState,
  ctx: { readonly key: string; readonly props: MenubarHeadingSlotProps },
): MenubarHeadingPartState {
  return {
    open: isHeadingOpen(s, ctx.key, ctx.props),
    focused: s.activeHeadingKey === ctx.key,
    disabled: s.disabled || ctx.props.disabled === true,
  };
}

function resolveMenuEdgeItemId(
  items: readonly MenuItem[],
  edge: MenuFocusEdge,
): string | undefined {
  const enabled = items.filter((i) => {
    const kind = i.kind ?? 'action';
    return kind !== 'separator' && kind !== 'label' && i.disabled !== true;
  });
  return edge === 'last' ? enabled[enabled.length - 1]?.id : enabled[0]?.id;
}

function formatSubmenuId(instanceId: string, headingId: string): string {
  return `${instanceId}-menu-${idPart(headingId)}`;
}
