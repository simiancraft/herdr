/**
 * Headless `navigation-menu` primitive and GPUI adapter renderer.
 *
 * Composes `createRovingFocus` (`behaviors/roving-focus.ts`) across direct
 * destination links (`role="link"`) and expandable group triggers
 * (`role="button"`) in horizontal or vertical orientation, mounting anchored
 * sub-destination panels via `renderAnchoredPopup` and restoring trigger focus
 * via `restoreTriggerFocus` (`adapter/popup-host.ts`). Moving roving focus
 * across ArrowRight, ArrowLeft, ArrowDown, ArrowUp, Home, and End or opening a
 * sub-destination preview panel always preserves the committed current location
 * (`aria-current="page"`) until explicit activation via click, Enter, or Space.
 */

import { h_flex } from 'gpui-base';
import { div, type NativeElement } from 'gpui-kit';
import { formatPartAddress } from '../../adapter/host.ts';
import { renderAnchoredPopup, restoreTriggerFocus } from '../../adapter/popup-host.ts';
import {
  type KitRenderContext,
  mountPrimitive,
  renderPart,
  resolveRenderEnvironment,
} from '../../adapter/render-part.ts';
import { createRovingFocus, type RovingFocusBehavior } from '../../behaviors/roving-focus.ts';
import {
  type BaseSlotProps,
  definePrimitive,
  type KitKeyEvent,
  type PrimitiveBaseOptions,
} from '../../define-primitive.ts';
import type { RegisteredPartRecord } from '../../primitive-types.ts';
import type { HandledKey } from '../../roles.ts';
import type { KitDensity } from '../../skins/contract.ts';
import {
  type ChangeDetails,
  type ChangeDispatchOptions,
  type ChangeSource,
  type ControllerHandle,
  createChange,
  createController,
} from '../../store.ts';

type NavigationMenuOrientation = 'horizontal' | 'vertical';
type NavigationMenuPanelMode = 'anchored' | 'inline';
type TopLevelSlot = 'link' | 'trigger';

export type NavigationMenuChangeReason = 'item-press' | 'sub-item-press' | 'imperative';
export type NavigationMenuOpenReason =
  | 'trigger-press'
  | 'trigger-key'
  | 'escape-key'
  | 'outside-press'
  | 'navigation-select'
  | 'roving-move'
  | 'imperative';

export interface NavigationMenuSubItem {
  readonly id: string;
  readonly label: string;
  readonly labelZone?: NativeElement | undefined;
  readonly description?: string | undefined;
  readonly glyph?: string | undefined;
  readonly badge?: string | number | undefined;
  readonly badgeZone?: NativeElement | undefined;
  readonly ariaLabel?: string | undefined;
  readonly disabled?: boolean | undefined;
  readonly focused?: boolean | undefined;
  readonly tooltip?: string | undefined;
  readonly onPress?: (() => void) | undefined;
}

export interface NavigationMenuItem extends NavigationMenuSubItem {
  readonly items?: readonly NavigationMenuSubItem[] | undefined;
}

type TopLevelProps = BaseSlotProps & {
  readonly id: string;
  readonly isExpandable: boolean;
  readonly disabled?: boolean | undefined;
  readonly ariaLabel?: string | undefined;
};
type SubLinkProps = BaseSlotProps & {
  readonly id: string;
  readonly parentId: string;
  readonly disabled?: boolean | undefined;
  readonly ariaLabel?: string | undefined;
};
type DecorProps = BaseSlotProps & {
  readonly id: string;
  readonly present?: boolean | undefined;
  readonly selected?: boolean | undefined;
  readonly open?: boolean | undefined;
  readonly disabled?: boolean | undefined;
};
type NavRootState = {
  readonly value: string;
  readonly openId: string | null;
  readonly orientation: NavigationMenuOrientation;
  readonly disabled: boolean;
};
type NavStoreState = NavRootState & {
  readonly panelMode: NavigationMenuPanelMode;
  readonly loop: boolean;
  readonly ariaLabel: string;
  readonly activeKey: string | null;
  readonly activeSubKey: string | null;
};
type NavItemState = {
  readonly selected: boolean;
  readonly open: boolean;
  readonly disabled: boolean;
};

interface NavigationMenuApi {
  readonly value: () => string;
  readonly openId: () => string | null;
  readonly isCurrent: (itemId: string) => boolean;
  readonly isSectionSelected: (itemId: string) => boolean;
  readonly slotOf: (itemId: string) => TopLevelSlot | undefined;
  readonly select: (
    itemId: string,
    details?: ChangeDispatchOptions<NavigationMenuChangeReason>,
  ) => boolean;
  readonly openPanel: (
    itemId: string,
    reason?: NavigationMenuOpenReason,
    source?: ChangeSource,
  ) => boolean;
  readonly closePanel: (
    reason?: NavigationMenuOpenReason,
    source?: ChangeSource,
    restoreFocus?: boolean,
  ) => boolean;
  readonly togglePanel: (
    itemId: string,
    reason?: NavigationMenuOpenReason,
    source?: ChangeSource,
  ) => boolean;
  readonly focus: (itemId?: string) => string | null;
  readonly focusSubLink: (subId: string) => void;
  readonly onSubFocusRequest: (listener: (subId: string) => void) => () => void;
  readonly handleTopLevelKeyDown: (fromKey: string, event: KitKeyEvent) => void;
  readonly handleSubLinkKeyDown: (parentId: string, fromSubId: string, event: KitKeyEvent) => void;
  readonly roving: RovingFocusBehavior<NavStoreState, TopLevelProps>;
}

type NavigationMenuController = ControllerHandle<NavigationMenuApi>;

interface NavigationMenuOptions extends PrimitiveBaseOptions {
  readonly items: readonly NavigationMenuItem[];
  readonly value?: string | undefined;
  readonly defaultValue?: string | undefined;
  readonly onValueChange?:
    | ((value: string, details: ChangeDetails<NavigationMenuChangeReason>) => void)
    | undefined;
  readonly onSelect?: ((itemId: string) => void) | undefined;
  readonly openId?: string | null | undefined;
  readonly defaultOpenId?: string | null | undefined;
  readonly onOpenIdChange?:
    | ((openId: string | null, details: ChangeDetails<NavigationMenuOpenReason>) => void)
    | undefined;
  readonly orientation?: NavigationMenuOrientation | undefined;
  readonly panelMode?: NavigationMenuPanelMode | undefined;
  readonly loop?: boolean | undefined;
  readonly disabled?: boolean | undefined;
  readonly ariaLabel?: string | undefined;
  readonly onReturnFocus?: ((targetAddress: string) => void) | undefined;
  readonly controller?: NavigationMenuController | undefined;
}

interface NavigationMenuRenderOptions extends Omit<NavigationMenuOptions, 'id'> {
  readonly id: string;
  readonly density?: KitDensity | undefined;
  readonly instance?: NavigationMenuPrimitiveInstance | undefined;
}

const TOP_SLOTS: readonly TopLevelSlot[] = ['link', 'trigger'];
const HORIZONTAL_KEYS: readonly HandledKey[] = [
  'ArrowRight',
  'ArrowLeft',
  'ArrowDown',
  'Home',
  'End',
  'Enter',
  'Space',
  'Escape',
];
const VERTICAL_KEYS: readonly HandledKey[] = [
  'ArrowDown',
  'ArrowUp',
  'Home',
  'End',
  'Enter',
  'Space',
  'Escape',
];
const TOP_SCHEMA = {
  id: 'string',
  isExpandable: 'boolean',
  disabled: 'boolean',
  ariaLabel: 'string',
} as const;
const SUB_SCHEMA = {
  id: 'string',
  parentId: 'string',
  disabled: 'boolean',
  ariaLabel: 'string',
} as const;
const DECOR_SCHEMA = {
  id: 'string',
  present: 'boolean',
  selected: 'boolean',
  open: 'boolean',
  disabled: 'boolean',
} as const;
const focusSyncCleanup = new WeakMap<NavigationMenuPrimitiveInstance, () => void>();

export const navigationMenuPrimitive = definePrimitive({
  name: 'navigation-menu',
  options: {
    items: 'list',
    value: 'string',
    defaultValue: 'string',
    onValueChange: 'callback',
    onSelect: 'callback',
    openId: 'value',
    defaultOpenId: 'value',
    onOpenIdChange: 'callback',
    orientation: 'string',
    panelMode: 'string',
    loop: 'boolean',
    disabled: 'boolean',
    ariaLabel: 'string',
    onReturnFocus: 'callback',
    controller: 'value',
  },
  state: (options: NavigationMenuOptions): NavStoreState => ({
    ...syncNavConfig(options),
    value: options.value ?? options.defaultValue ?? resolveInitialValue(options.items),
    openId: options.openId !== undefined ? options.openId : (options.defaultOpenId ?? null),
    activeKey: null,
    activeSubKey: null,
  }),
  controlled: ['value', 'openId'],
  sync: (options: NavigationMenuOptions): Partial<NavStoreState> => ({
    ...syncNavConfig(options),
    ...(options.value !== undefined ? { value: options.value } : {}),
    ...(options.openId !== undefined ? { openId: options.openId } : {}),
  }),
  api: (context): NavigationMenuApi => {
    const change = createChange(context);
    const subListeners = new Set<(subId: string) => void>();
    context.onDestroy(() => subListeners.clear());

    const readTop = (): RegisteredPartRecord[] =>
      TOP_SLOTS.flatMap((slot) => [...context.partsOf(slot)]).sort((a, b) => a.order - b.order);
    const findTop = (itemId: string) => {
      for (const slot of TOP_SLOTS) {
        const props = context.partProps<TopLevelProps>(slot, itemId);
        if (props !== undefined) return { slot, props };
      }
      return undefined;
    };
    const isSectionSelected = (itemId: string): boolean =>
      matchesSection(context.options().items, change.latest('value'), itemId);

    const roving = createRovingFocus<NavigationMenuOptions, NavStoreState, TopLevelProps>(
      { store: context.store, partsOf: readTop, onDestroy: context.onDestroy },
      {
        slot: 'link',
        stateKey: 'activeKey',
        tabStopMode: 'roving',
        orientation: () => context.store.get().orientation,
        loop: () => context.store.get().loop,
        disabled: ({ props }) => context.store.get().disabled || props.disabled === true,
        focusable: ({ props }) => !(context.store.get().disabled || props.disabled === true),
        preferred: ({ key }) => isSectionSelected(key),
      },
    );

    const emitSubFocus = (subId: string): void => {
      context.store.set({ activeSubKey: subId });
      for (const listener of subListeners) listener(subId);
    };

    const closePanel = (
      reason: NavigationMenuOpenReason = 'imperative',
      source?: ChangeSource,
      restoreFocus = false,
    ): boolean => {
      const currentOpen = change.latest('openId');
      if (currentOpen === null) return false;
      const changed = change('openId', null, { reason, source });
      if (changed) {
        context.store.set({ activeSubKey: null });
        if (restoreFocus) {
          roving.handleItemFocus(currentOpen);
          context.options().onReturnFocus?.(formatPartAddress(context.id, 'trigger', currentOpen));
        }
      }
      return changed;
    };

    const openPanel = (
      itemId: string,
      reason: NavigationMenuOpenReason = 'imperative',
      source?: ChangeSource,
    ): boolean => {
      if (context.store.get().disabled) return false;
      const entry = context.options().items.find((i) => i.id === itemId);
      if (entry === undefined || entry.disabled === true || !hasSubItems(entry)) return false;
      const changed = change('openId', itemId, { reason, source });
      if (changed) context.store.set({ activeSubKey: null });
      return changed;
    };

    const togglePanel = (
      itemId: string,
      reason: NavigationMenuOpenReason = 'trigger-press',
      source?: ChangeSource,
    ): boolean =>
      change.latest('openId') === itemId
        ? closePanel(reason, source, false)
        : openPanel(itemId, reason, source);

    const select = (
      itemId: string,
      details?: ChangeDispatchOptions<NavigationMenuChangeReason>,
    ): boolean => {
      if (context.store.get().disabled) return false;
      const target = findDestination(context.options().items, itemId);
      if (target === null || target.disabled) return false;
      const reason =
        details?.reason ?? (target.parentId !== null ? 'sub-item-press' : 'item-press');
      const source = details?.source ?? 'programmatic';
      const changed = change('value', itemId, { reason, source });
      target.onPress?.();
      context.options().onSelect?.(itemId);
      if (target.parentId !== null && context.store.get().panelMode === 'anchored') {
        closePanel('navigation-select', source, source === 'keyboard');
      } else if (target.parentId === null && change.latest('openId') !== null) {
        closePanel('navigation-select', source, false);
      }
      return changed;
    };

    const handleTopLevelKeyDown = (fromKey: string, event: KitKeyEvent): void => {
      const state = context.store.get();
      const found = findTop(fromKey);
      if (state.disabled || found?.props.disabled === true) return;
      if (event.key === 'Escape' && change.latest('openId') !== null) {
        event.stopPropagation();
        closePanel('escape-key', 'keyboard', true);
        return;
      }
      if (
        state.orientation === 'horizontal' &&
        event.key === 'ArrowDown' &&
        found?.props.isExpandable === true
      ) {
        event.stopPropagation();
        if (change.latest('openId') !== fromKey) openPanel(fromKey, 'trigger-key', 'keyboard');
        const firstSub = enabledSubIds(context.options().items, fromKey)[0];
        if (firstSub !== undefined) emitSubFocus(firstSub);
        return;
      }
      const moved = roving.handleKeyDown(fromKey, event);
      if (
        moved !== undefined &&
        change.latest('openId') !== null &&
        state.panelMode === 'anchored'
      ) {
        closePanel('roving-move', 'keyboard', false);
      }
    };

    const handleSubLinkKeyDown = (
      parentId: string,
      fromSubId: string,
      event: KitKeyEvent,
    ): void => {
      if (context.store.get().disabled) return;
      if (event.key === 'Escape') {
        event.stopPropagation();
        closePanel('escape-key', 'keyboard', true);
        return;
      }
      const enabled = enabledSubIds(context.options().items, parentId);
      if (enabled.length === 0) return;
      const idx = Math.max(0, enabled.indexOf(fromSubId));
      const loop = context.store.get().loop;
      const nextIdx =
        event.key === 'ArrowDown'
          ? idx + 1 < enabled.length
            ? idx + 1
            : loop
              ? 0
              : idx
          : event.key === 'ArrowUp'
            ? idx - 1 >= 0
              ? idx - 1
              : loop
                ? enabled.length - 1
                : idx
            : event.key === 'Home'
              ? 0
              : event.key === 'End'
                ? enabled.length - 1
                : null;
      if (nextIdx !== null) {
        event.stopPropagation();
        const targetSub = enabled[nextIdx];
        if (targetSub !== undefined) emitSubFocus(targetSub);
      }
    };

    return {
      value: () => change.latest('value'),
      openId: () => change.latest('openId'),
      isCurrent: (id) => change.latest('value') === id,
      isSectionSelected,
      slotOf: (id) => findTop(id)?.slot,
      select,
      openPanel,
      closePanel,
      togglePanel,
      focus: (id) => roving.focus(id),
      focusSubLink: emitSubFocus,
      onSubFocusRequest: (listener) => {
        subListeners.add(listener);
        return () => subListeners.delete(listener);
      },
      handleTopLevelKeyDown,
      handleSubLinkKeyDown,
      roving,
    };
  },
  slots: (slot) => {
    const topKeys = (s: NavStoreState) =>
      s.orientation === 'vertical' ? VERTICAL_KEYS : HORIZONTAL_KEYS;
    const topEvents = {
      keyDown: (
        event: KitKeyEvent,
        ctx: { readonly key: string; readonly api: NavigationMenuApi },
      ) => ctx.api.handleTopLevelKeyDown(ctx.key, event),
      focus: (ctx: { readonly key: string; readonly api: NavigationMenuApi }) =>
        ctx.api.roving.handleItemFocus(ctx.key),
    };
    const decorState = (s: NavStoreState, ctx: { readonly props: DecorProps }) => ({
      selected: ctx.props.selected === true,
      disabled: s.disabled || ctx.props.disabled === true,
    });
    return {
      root: slot<BaseSlotProps, NavRootState>({
        role: 'navigation',
        state: projectRootState,
        attrs: (s) => ({
          'aria-label': s.ariaLabel,
          'data-orientation': s.orientation,
          ...(s.disabled ? { 'data-disabled': '' } : {}),
        }),
      }),
      list: slot<BaseSlotProps, NavRootState>({
        role: 'list',
        state: projectRootState,
        attrs: (s) => ({
          'data-orientation': s.orientation,
          ...(s.disabled ? { 'data-disabled': '' } : {}),
        }),
      }),
      item: slot<
        {
          readonly id: string;
          readonly hasChildren: boolean;
          readonly disabled?: boolean | undefined;
        },
        NavItemState
      >({
        role: 'listitem',
        props: { id: 'string', hasChildren: 'boolean', disabled: 'boolean' },
        state: (s, { key, props, api }) => ({
          selected: api.isSectionSelected(key),
          open: s.openId === key,
          disabled: s.disabled || props.disabled === true,
        }),
        attrs: (s, { key, props, api }) => ({
          'data-orientation': s.orientation,
          ...(api.isSectionSelected(key) ? { 'data-current': '' } : {}),
          ...(props.hasChildren ? { 'data-state': s.openId === key ? 'open' : 'closed' } : {}),
          ...(s.disabled || props.disabled === true ? { 'data-disabled': '' } : {}),
        }),
      }),
      link: slot<TopLevelProps, NavItemState>({
        role: 'link',
        focus: 'roving',
        props: TOP_SCHEMA,
        keys: topKeys,
        state: (s, { key, props }) => ({
          selected: s.value === key,
          open: false,
          disabled: s.disabled || props.disabled === true,
        }),
        attrs: (s, { id, key, props, api }) => {
          const disabled = s.disabled || props.disabled === true;
          return {
            id: `${id}-link-${sanitizeKey(key)}`,
            tabindex: String(api.roving.tabIndexFor(s, key, disabled)),
            ...(s.value === key ? { 'aria-current': 'page', 'data-current': '' } : {}),
            ...(disabled ? { 'aria-disabled': 'true' as const, 'data-disabled': '' } : {}),
            ...(props.ariaLabel ? { 'aria-label': props.ariaLabel } : {}),
            'data-orientation': s.orientation,
          };
        },
        on: topEvents,
        press: ({ key, props, state, api }, event) => {
          if (state.disabled || props.disabled === true) return;
          api.roving.handleItemFocus(key);
          api.select(key, { reason: 'item-press', source: event?.source ?? 'pointer' });
        },
      }),
      trigger: slot<TopLevelProps, NavItemState>({
        role: 'button',
        focus: 'roving',
        props: TOP_SCHEMA,
        keys: topKeys,
        state: (s, { key, props, api }) => ({
          selected: api.isSectionSelected(key),
          open: s.openId === key,
          disabled: s.disabled || props.disabled === true,
        }),
        attrs: (s, { id, key, props, api }) => {
          const disabled = s.disabled || props.disabled === true;
          const open = s.openId === key;
          const safeKey = sanitizeKey(key);
          return {
            id: `${id}-trigger-${safeKey}`,
            tabindex: String(api.roving.tabIndexFor(s, key, disabled)),
            'aria-expanded': open ? 'true' : 'false',
            ...(open ? { 'aria-controls': `${id}-viewport-${safeKey}` } : {}),
            ...(s.value === key
              ? { 'aria-current': 'page', 'data-current': '' }
              : api.isSectionSelected(key)
                ? { 'aria-current': 'true', 'data-current': '' }
                : {}),
            ...(disabled ? { 'aria-disabled': 'true' as const, 'data-disabled': '' } : {}),
            ...(props.ariaLabel ? { 'aria-label': props.ariaLabel } : {}),
            'data-state': open ? 'open' : 'closed',
            'data-orientation': s.orientation,
          };
        },
        on: topEvents,
        press: ({ key, props, state, api }, event) => {
          if (state.disabled || props.disabled === true) return;
          api.roving.handleItemFocus(key);
          const source = event?.source ?? 'pointer';
          api.togglePanel(key, source === 'keyboard' ? 'trigger-key' : 'trigger-press', source);
        },
      }),
      glyph: slot<DecorProps, { readonly selected: boolean; readonly disabled: boolean }>({
        role: 'presentation',
        props: DECOR_SCHEMA,
        present: (_s, { props }) => props.present === true,
        state: decorState,
        attrs: () => ({ 'aria-hidden': 'true' }),
      }),
      label: slot<DecorProps, { readonly selected: boolean; readonly disabled: boolean }>({
        props: DECOR_SCHEMA,
        state: decorState,
      }),
      badge: slot<DecorProps, { readonly selected: boolean; readonly disabled: boolean }>({
        props: DECOR_SCHEMA,
        present: (_s, { props }) => props.present === true,
        state: decorState,
      }),
      indicator: slot<DecorProps, NavItemState>({
        role: 'presentation',
        props: DECOR_SCHEMA,
        state: (s, { props }) => ({
          open: props.open === true,
          selected: props.selected === true,
          disabled: s.disabled || props.disabled === true,
        }),
        attrs: () => ({ 'aria-hidden': 'true' }),
      }),
      viewport: slot<
        { readonly id: string },
        { readonly open: boolean; readonly disabled: boolean }
      >({
        props: { id: 'string' },
        present: (s, { key }) => s.openId === key,
        keys: ['Escape'],
        state: (s, { key }) => ({ open: s.openId === key, disabled: s.disabled }),
        attrs: (s, { id, key }) => ({
          id: `${id}-viewport-${sanitizeKey(key)}`,
          'data-state': s.openId === key ? 'open' : 'closed',
          'data-orientation': s.orientation,
        }),
        on: {
          keyDown: (ev, { api }) => {
            if (ev.key === 'Escape') {
              ev.stopPropagation();
              api.closePanel('escape-key', 'keyboard', true);
            }
          },
        },
      }),
      subList: slot<
        { readonly id: string },
        { readonly open: boolean; readonly disabled: boolean }
      >({
        role: 'list',
        props: { id: 'string' },
        present: (s, { key }) => s.openId === key,
        state: (s, { key }) => ({ open: s.openId === key, disabled: s.disabled }),
        attrs: (_s, { id, key }) => ({
          id: `${id}-sublist-${sanitizeKey(key)}`,
          'aria-labelledby': `${id}-trigger-${sanitizeKey(key)}`,
        }),
      }),
      subItem: slot<SubLinkProps, { readonly selected: boolean; readonly disabled: boolean }>({
        role: 'listitem',
        props: SUB_SCHEMA,
        present: (s, { props }) => s.openId === props.parentId,
        state: (s, { key, props }) => ({
          selected: s.value === key,
          disabled: s.disabled || props.disabled === true,
        }),
        attrs: (s, { key, props }) => ({
          ...(s.value === key ? { 'data-current': '' } : {}),
          ...(s.disabled || props.disabled === true ? { 'data-disabled': '' } : {}),
        }),
      }),
      subLink: slot<SubLinkProps, { readonly selected: boolean; readonly disabled: boolean }>({
        role: 'link',
        focus: 'tab-stop',
        props: SUB_SCHEMA,
        keys: VERTICAL_KEYS,
        present: (s, { props }) => s.openId === props.parentId,
        state: (s, { key, props }) => ({
          selected: s.value === key,
          disabled: s.disabled || props.disabled === true,
        }),
        attrs: (s, { id, key, props }) => {
          const disabled = s.disabled || props.disabled === true;
          return {
            id: `${id}-sublink-${sanitizeKey(key)}`,
            ...(s.value === key ? { 'aria-current': 'page', 'data-current': '' } : {}),
            ...(disabled ? { 'aria-disabled': 'true' as const, 'data-disabled': '' } : {}),
            ...(props.ariaLabel ? { 'aria-label': props.ariaLabel } : {}),
          };
        },
        on: {
          keyDown: (event, { key, props, api }) =>
            api.handleSubLinkKeyDown(props.parentId, key, event),
          focus: ({ key, store }) => {
            store.set({ activeSubKey: key });
          },
        },
        press: ({ key, props, state, api }, event) => {
          if (state.disabled || props.disabled === true) return;
          api.select(key, { reason: 'sub-item-press', source: event?.source ?? 'pointer' });
        },
      }),
      subDescription: slot<
        {
          readonly id: string;
          readonly parentId: string;
          readonly present?: boolean | undefined;
          readonly disabled?: boolean | undefined;
        },
        { readonly disabled: boolean }
      >({
        props: { id: 'string', parentId: 'string', present: 'boolean', disabled: 'boolean' },
        present: (s, { props }) => s.openId === props.parentId && props.present === true,
        state: (s, { props }) => ({ disabled: s.disabled || props.disabled === true }),
      }),
    };
  },
  agent: { actions: ['select', 'openPanel', 'closePanel', 'togglePanel', 'focus'] },
});

type NavigationMenuPrimitiveInstance = ReturnType<typeof navigationMenuPrimitive.create>;

/** Creates an external imperative controller for a `navigation-menu` instance. */
export function createNavigationMenuController(): NavigationMenuController {
  return createController<NavigationMenuApi>();
}

/** Renders a `navigation-menu` component into a GPUI `NativeElement` using the active skin. */
export function renderNavigationMenu(
  context: KitRenderContext | undefined,
  options: NavigationMenuRenderOptions,
): NativeElement {
  const env = resolveRenderEnvironment(context);
  const { density, instance: explicitInstance, ...primOpts } = options;
  const instance = mountPrimitive(
    navigationMenuPrimitive,
    {
      ...primOpts,
      onReturnFocus: (addr) => {
        restoreTriggerFocus(env.host, addr);
        options.onReturnFocus?.(addr);
      },
    },
    env,
    explicitInstance,
  );

  focusSyncCleanup.get(instance)?.();
  if (env.host !== undefined) {
    const host = env.host;
    const unsubRoving = instance.api.roving.onFocusRequest((targetKey) => {
      const slot = instance.api.slotOf(targetKey);
      if (slot !== undefined) {
        const addr = formatPartAddress(instance.id, slot, targetKey);
        host.focusPart(addr);
        host.recordInteraction(addr, 'keyboard');
      }
    });
    const unsubSub = instance.api.onSubFocusRequest((subId) => {
      const addr = formatPartAddress(instance.id, 'subLink', subId);
      host.focusPart(addr);
      host.recordInteraction(addr, 'keyboard');
    });
    focusSyncCleanup.set(instance, () => {
      unsubRoving();
      unsubSub();
    });
  }

  for (const item of options.items) {
    const expandable = hasSubItems(item);
    instance.part(expandable ? 'trigger' : 'link', {
      id: item.id,
      isExpandable: expandable,
      disabled: item.disabled,
      ariaLabel: item.ariaLabel,
    });
  }

  const s = instance.getState();
  const hasLiveFocus = env.host !== undefined && env.host.focusedPartAddress() !== null;
  const shared = { instance, context, variant: s.orientation, density };

  const itemNodes = options.items.map((item) => {
    const expandable = hasSubItems(item);
    const selected = instance.api.isSectionSelected(item.id);
    const open = s.openId === item.id;
    const staticFocused = !hasLiveFocus && item.focused === true ? true : undefined;
    const headChildren = renderItemDecorations(shared, instance, item, selected);

    if (!expandable) {
      const linkEl = renderPart({
        ...shared,
        part: instance.part('link', {
          id: item.id,
          isExpandable: false,
          disabled: item.disabled,
          ariaLabel: item.ariaLabel,
        }),
        container: 'row',
        focused: staticFocused,
        tooltip: item.tooltip,
        notifyOnActivation: true,
        children: headChildren,
      });
      return renderPart({
        ...shared,
        part: instance.part('item', { id: item.id, hasChildren: false, disabled: item.disabled }),
        container: s.orientation === 'vertical' ? 'column' : 'row',
        children: [linkEl],
      });
    }

    const indicatorEl = renderPart({
      ...shared,
      part: instance.part('indicator', { id: item.id, open, selected, disabled: item.disabled }),
      container: 'row',
    });
    const triggerEl = renderPart({
      ...shared,
      part: instance.part('trigger', {
        id: item.id,
        isExpandable: true,
        disabled: item.disabled,
        ariaLabel: item.ariaLabel,
      }),
      container: 'row',
      focused: staticFocused,
      tooltip: item.tooltip,
      notifyOnActivation: true,
      children: [...headChildren, indicatorEl],
    });

    const subItemNodes = (item.items ?? []).map((sub) => {
      const subRow = h_flex()
        .w_full()
        .items_center()
        .gap(env.tokens.space.s6)
        .children(
          renderItemDecorations(shared, instance, sub, s.value === sub.id).filter(
            (n): n is NativeElement => n !== null,
          ),
        );
      const descEl = renderPart({
        ...shared,
        part: instance.part('subDescription', {
          id: sub.id,
          parentId: item.id,
          present: Boolean(sub.description),
          disabled: sub.disabled,
        }),
        children: sub.description ? [sub.description] : [],
      });
      descEl?.whitespace_normal();
      const subLinkEl = renderPart({
        ...shared,
        part: instance.part('subLink', {
          id: sub.id,
          parentId: item.id,
          disabled: sub.disabled,
          ariaLabel: sub.ariaLabel,
        }),
        container: 'column',
        focused: !hasLiveFocus && sub.focused === true ? true : undefined,
        tooltip: sub.tooltip,
        notifyOnActivation: true,
        children: [subRow, descEl],
      });
      return renderPart({
        ...shared,
        part: instance.part('subItem', { id: sub.id, parentId: item.id, disabled: sub.disabled }),
        container: 'column',
        children: [subLinkEl],
      });
    });

    const subListEl = renderPart({
      ...shared,
      part: instance.part('subList', { id: item.id }),
      container: 'column',
      children: subItemNodes,
    });
    const viewportEl = renderPart({
      ...shared,
      part: instance.part('viewport', { id: item.id }),
      container: 'column',
      notifyOnActivation: true,
      children: [subListEl],
    });
    const groupChildren: Array<NativeElement | null> =
      s.panelMode === 'anchored'
        ? [
            renderAnchoredPopup({
              motion: { owner: instance, env },
              id: `${instance.id}-popup-${sanitizeKey(item.id)}`,
              trigger:
                triggerEl ?? div().id(`${instance.id}-trigger-fallback-${sanitizeKey(item.id)}`),
              open,
              surface: viewportEl,
              anchor: 'bottom_left',
              dismissOnOutsidePress: true,
              onOutsidePress: () => instance.api.closePanel('outside-press', 'pointer', false),
            }),
          ]
        : [triggerEl, viewportEl];
    return renderPart({
      ...shared,
      part: instance.part('item', { id: item.id, hasChildren: true, disabled: item.disabled }),
      container: s.orientation === 'vertical' ? 'column' : 'row',
      children: groupChildren,
    });
  });

  const listEl = renderPart({
    ...shared,
    part: instance.part('list'),
    container: s.orientation === 'vertical' ? 'column' : 'row',
    children: itemNodes,
  });
  return (
    renderPart({
      ...shared,
      part: instance.part('root'),
      container: s.orientation === 'vertical' ? 'column' : 'row',
      children: [listEl],
    }) ?? div().id(options.id)
  );
}

function renderItemDecorations(
  shared: {
    readonly instance: NavigationMenuPrimitiveInstance;
    readonly context: KitRenderContext | undefined;
    readonly variant: NavigationMenuOrientation;
    readonly density: KitDensity | undefined;
  },
  instance: NavigationMenuPrimitiveInstance,
  entry: NavigationMenuSubItem,
  selected: boolean,
): Array<NativeElement | null> {
  const badgeText =
    entry.badge !== undefined && String(entry.badge).trim().length > 0
      ? String(entry.badge).trim()
      : undefined;
  return [
    renderPart({
      ...shared,
      part: instance.part('glyph', {
        id: entry.id,
        present: Boolean(entry.glyph),
        selected,
        disabled: entry.disabled,
      }),
      container: 'row',
      children: entry.glyph ? [entry.glyph] : [],
    }),
    renderPart({
      ...shared,
      part: instance.part('label', { id: entry.id, selected, disabled: entry.disabled }),
      children: [entry.labelZone ?? entry.label],
    }),
    renderPart({
      ...shared,
      part: instance.part('badge', {
        id: entry.id,
        present: entry.badgeZone !== undefined || badgeText !== undefined,
        selected,
        disabled: entry.disabled,
      }),
      container: 'row',
      children: [entry.badgeZone ?? badgeText],
    }),
  ];
}

function syncNavConfig(options: NavigationMenuOptions) {
  const orientation: NavigationMenuOrientation = options.orientation ?? 'horizontal';
  const trimmed = options.ariaLabel?.trim();
  return {
    orientation,
    panelMode: options.panelMode ?? (orientation === 'vertical' ? 'inline' : 'anchored'),
    loop: options.loop ?? true,
    disabled: options.disabled === true,
    ariaLabel: trimmed !== undefined && trimmed.length > 0 ? trimmed : 'Primary navigation',
  };
}

function projectRootState(s: NavStoreState): NavRootState {
  return { value: s.value, openId: s.openId, orientation: s.orientation, disabled: s.disabled };
}

function hasSubItems(item: NavigationMenuItem): boolean {
  return item.items !== undefined && item.items.length > 0;
}

function resolveInitialValue(items: readonly NavigationMenuItem[]): string {
  const direct = items.find((i) => i.disabled !== true && !hasSubItems(i));
  if (direct !== undefined) return direct.id;
  for (const item of items) {
    if (item.disabled === true) continue;
    const sub = item.items?.find((s) => s.disabled !== true);
    if (sub !== undefined) return sub.id;
  }
  return items[0]?.id ?? '';
}

function matchesSection(
  items: readonly NavigationMenuItem[],
  value: string,
  sectionId: string,
): boolean {
  if (value.length === 0) return false;
  if (value === sectionId) return true;
  return items.find((i) => i.id === sectionId)?.items?.some((sub) => sub.id === value) === true;
}

function findDestination(items: readonly NavigationMenuItem[], targetId: string) {
  for (const item of items) {
    if (item.id === targetId)
      return { parentId: null, disabled: item.disabled === true, onPress: item.onPress };
    for (const sub of item.items ?? []) {
      if (sub.id === targetId)
        return {
          parentId: item.id,
          disabled: item.disabled === true || sub.disabled === true,
          onPress: sub.onPress,
        };
    }
  }
  return null;
}

function enabledSubIds(items: readonly NavigationMenuItem[], parentId: string): readonly string[] {
  const parent = items.find((i) => i.id === parentId);
  if (parent === undefined || parent.disabled === true || parent.items === undefined) return [];
  return parent.items.filter((sub) => sub.disabled !== true).map((sub) => sub.id);
}

function sanitizeKey(raw: string): string {
  return raw.replace(/[^A-Za-z0-9_-]/g, '_');
}
