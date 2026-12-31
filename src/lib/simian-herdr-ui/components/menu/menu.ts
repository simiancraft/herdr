/**
 * Headless `menu` primitive and GPUI adapter renderer.
 *
 * Implements `role="menu"` with `createRovingFocus` vertical looping navigation
 * (`ArrowDown`, `ArrowUp`, `Home`, and `End`) and `createTypeahead` prefix and
 * repeated-letter jumping across action, checkbox, and radio menu items.
 * Composes `renderKeyboardHint` for trailing item shortcuts.
 */

import { div, type NativeElement } from 'gpui-kit';
import { formatPartAddress } from '../../adapter/host.ts';
import {
  type KitRenderContext,
  mountPrimitive,
  renderPart,
  resolveRenderEnvironment,
} from '../../adapter/render-part.ts';
import { createRovingFocus, type RovingFocusBehavior } from '../../behaviors/roving-focus.ts';
import { createTypeahead, type TypeaheadMatcher } from '../../behaviors/typeahead.ts';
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
  type ChangeSource,
  type ControllerHandle,
  createChange,
  createController,
} from '../../store.ts';
import { renderKeyboardHint } from '../keyboard-hint/keyboard-hint.ts';

type MenuItemKind = 'action' | 'checkbox' | 'radio' | 'separator' | 'label';
type MenuInteractiveKind = 'action' | 'checkbox' | 'radio';
type MenuInteractiveSlot = 'item' | 'checkboxItem' | 'radioItem';
type MenuItemTone = 'neutral' | 'danger';
type MenuChangeReason = 'item-press' | 'imperative';

export interface MenuItem {
  readonly id: string;
  readonly kind?: MenuItemKind | undefined;
  readonly label?: string | undefined;
  readonly ariaLabel?: string | undefined;
  readonly glyph?: string | undefined;
  readonly shortcutKeys?: readonly string[] | undefined;
  readonly tone?: MenuItemTone | undefined;
  readonly disabled?: boolean | undefined;
  readonly checked?: boolean | undefined;
  readonly groupKey?: string | undefined;
  readonly focused?: boolean | undefined;
  readonly tooltip?: string | undefined;
  readonly onAction?: ((itemId: string) => void) | undefined;
  readonly onCheckedChange?: ((checked: boolean) => void) | undefined;
}

interface MenuItemSlotProps extends BaseSlotProps {
  readonly id: string;
  readonly kind: MenuInteractiveKind;
  readonly label: string;
  readonly ariaLabel?: string | undefined;
  readonly groupKey?: string | undefined;
  readonly hasGlyph: boolean;
  readonly hasShortcut: boolean;
  readonly shortcutText?: string | undefined;
  readonly tone: MenuItemTone;
  readonly disabled?: boolean | undefined;
  readonly onAction?: ((itemId: string) => void) | undefined;
  readonly onCheckedChange?: ((checked: boolean) => void) | undefined;
}

interface MenuItemPartState {
  readonly kind: MenuInteractiveKind;
  readonly checked: boolean;
  readonly focused: boolean;
  readonly disabled: boolean;
}

interface MenuStoreState {
  readonly disabled: boolean;
  readonly loop: boolean;
  readonly ariaLabel: string;
  readonly ariaLabelledBy: string | undefined;
  readonly hasIndicatorColumn: boolean;
  readonly checkedIds: readonly string[];
  readonly radioValues: Readonly<Record<string, string>>;
  readonly activeItemKey: string | null;
}

interface MenuApi {
  readonly roving: RovingFocusBehavior<MenuStoreState, MenuItemSlotProps>;
  readonly typeahead: TypeaheadMatcher;
  readonly isChecked: (itemId: string) => boolean;
  readonly getRadioValue: (groupKey: string) => string | undefined;
  readonly slotOf: (itemId: string) => MenuInteractiveSlot | undefined;
  readonly activate: (itemId: string, source?: ChangeSource) => boolean;
  readonly focus: (itemId?: string) => string | null;
  readonly handleKeyDown: (fromKey: string | null, event: KitKeyEvent, fromRoot?: boolean) => void;
  readonly resetTypeahead: () => void;
}

type MenuController = ControllerHandle<MenuApi>;

interface MenuPrimitiveOptions extends PrimitiveBaseOptions {
  readonly items: readonly MenuItem[];
  readonly ariaLabel?: string | undefined;
  readonly ariaLabelledBy?: string | undefined;
  readonly loop?: boolean | undefined;
  readonly disabled?: boolean | undefined;
  readonly checkedIds?: readonly string[] | undefined;
  readonly defaultCheckedIds?: readonly string[] | undefined;
  readonly onCheckedIdsChange?:
    | ((ids: readonly string[], details: ChangeDetails<MenuChangeReason>) => void)
    | undefined;
  readonly radioValues?: Readonly<Record<string, string>> | undefined;
  readonly defaultRadioValues?: Readonly<Record<string, string>> | undefined;
  readonly onRadioValuesChange?:
    | ((values: Readonly<Record<string, string>>, details: ChangeDetails<MenuChangeReason>) => void)
    | undefined;
  readonly onAction?: ((itemId: string) => void) | undefined;
  readonly onCheckedChange?: ((itemId: string, checked: boolean) => void) | undefined;
  readonly onDismiss?: ((reason: 'escape-key') => void) | undefined;
  readonly controller?: MenuController | undefined;
}

export interface MenuOptions extends Omit<MenuPrimitiveOptions, 'id'> {
  readonly id: string;
  readonly density?: KitDensity | undefined;
  readonly instance?: MenuPrimitiveInstance | undefined;
}

const MENU_KEYS: readonly HandledKey[] = [
  'ArrowDown',
  'ArrowUp',
  'Home',
  'End',
  'Enter',
  'Space',
  'Escape',
  'typeahead',
];
const INTERACTIVE_SLOTS: readonly MenuInteractiveSlot[] = ['item', 'checkboxItem', 'radioItem'];
const ITEM_PROPS = {
  id: 'string',
  kind: 'string',
  label: 'string',
  ariaLabel: 'string',
  groupKey: 'string',
  hasGlyph: 'boolean',
  hasShortcut: 'boolean',
  shortcutText: 'string',
  tone: 'string',
  disabled: 'boolean',
  onAction: 'callback',
  onCheckedChange: 'callback',
} as const;
const focusSyncCleanup = new WeakMap<MenuPrimitiveInstance, () => void>();

export const menuPrimitive = definePrimitive({
  name: 'menu',
  options: {
    items: 'list',
    ariaLabel: 'string',
    ariaLabelledBy: 'string',
    loop: 'boolean',
    disabled: 'boolean',
    checkedIds: 'list',
    defaultCheckedIds: 'list',
    onCheckedIdsChange: 'callback',
    radioValues: 'value',
    defaultRadioValues: 'value',
    onRadioValuesChange: 'callback',
    onAction: 'callback',
    onCheckedChange: 'callback',
    onDismiss: 'callback',
    controller: 'value',
  },
  state: (options: MenuPrimitiveOptions): MenuStoreState => ({
    ...syncFlags(options),
    checkedIds: initialCheckedIds(options),
    radioValues: initialRadioValues(options),
    activeItemKey: null,
  }),
  controlled: ['checkedIds', 'radioValues'],
  sync: (options: MenuPrimitiveOptions, prev: MenuStoreState): Partial<MenuStoreState> => ({
    ...syncFlags(options),
    checkedIds: options.checkedIds !== undefined ? [...options.checkedIds] : prev.checkedIds,
    radioValues:
      options.radioValues !== undefined
        ? sameRecord(prev.radioValues, options.radioValues)
          ? prev.radioValues
          : { ...options.radioValues }
        : prev.radioValues,
  }),
  api: (context): MenuApi => {
    const change = createChange(context);
    const typeahead = createTypeahead();
    const readInteractive = (): RegisteredPartRecord[] =>
      INTERACTIVE_SLOTS.flatMap((slot) => [...context.partsOf(slot)]).sort(
        (a, b) => a.order - b.order,
      );
    const findItem = (itemId: string) => {
      for (const slot of INTERACTIVE_SLOTS) {
        const props = context.partProps<MenuItemSlotProps>(slot, itemId);
        if (props !== undefined) return { slot, props };
      }
      return undefined;
    };
    const roving = createRovingFocus<MenuPrimitiveOptions, MenuStoreState, MenuItemSlotProps>(
      { store: context.store, partsOf: readInteractive, onDestroy: context.onDestroy },
      {
        slot: 'item',
        stateKey: 'activeItemKey',
        tabStopMode: 'roving',
        orientation: () => 'vertical',
        loop: () => context.store.get().loop,
        disabled: ({ props }) => context.store.get().disabled || props.disabled === true,
        focusable: ({ props }) => !(context.store.get().disabled || props.disabled === true),
      },
    );

    const activate = (itemId: string, source: ChangeSource = 'programmatic'): boolean => {
      const found = findItem(itemId);
      if (found === undefined || context.store.get().disabled || found.props.disabled === true) {
        return false;
      }
      typeahead.reset();
      const { props } = found;
      const details = {
        reason: (source === 'programmatic' ? 'imperative' : 'item-press') as MenuChangeReason,
        source,
      };
      if (props.kind === 'checkbox') {
        const cur = change.latest('checkedIds');
        const next = !cur.includes(itemId);
        const list = next ? [...cur, itemId] : cur.filter((id) => id !== itemId);
        if (change('checkedIds', list, details)) {
          props.onCheckedChange?.(next);
          context.options().onCheckedChange?.(itemId, next);
        }
        return true;
      }
      if (props.kind === 'radio') {
        const groupKey = props.groupKey ?? 'default';
        const cur = change.latest('radioValues');
        const prevId = cur[groupKey];
        if (prevId === itemId) return true;
        if (change('radioValues', { ...cur, [groupKey]: itemId }, details)) {
          if (prevId !== undefined) findItem(prevId)?.props.onCheckedChange?.(false);
          props.onCheckedChange?.(true);
          context.options().onCheckedChange?.(itemId, true);
        }
        return true;
      }
      props.onAction?.(itemId);
      context.options().onAction?.(itemId);
      return true;
    };

    const handleKeyDown = (fromKey: string | null, event: KitKeyEvent, fromRoot = false): void => {
      if (event.key === 'Escape') {
        typeahead.reset();
        event.stopPropagation();
        context.options().onDismiss?.('escape-key');
        return;
      }
      if (event.key === 'Enter' || event.key === 'Space') {
        typeahead.reset();
        if (fromRoot && fromKey !== null) {
          event.stopPropagation();
          activate(fromKey, 'keyboard');
        }
        return;
      }
      if (
        event.key === 'ArrowDown' ||
        event.key === 'ArrowUp' ||
        event.key === 'Home' ||
        event.key === 'End'
      ) {
        typeahead.reset();
        if (fromKey === null) {
          const enabled = roving.items().filter((c) => c.focusable && !c.disabled);
          const edge =
            event.key === 'ArrowUp' || event.key === 'End'
              ? enabled[enabled.length - 1]?.key
              : enabled[0]?.key;
          if (edge !== undefined) {
            event.stopPropagation();
            roving.focus(edge);
          }
          return;
        }
        roving.handleKeyDown(fromKey, event);
        return;
      }
      const candidates = roving
        .items()
        .map((c) => ({ key: c.key, text: c.props.label, disabled: c.disabled }));
      const matched = typeahead.matchFromEvent(event, candidates, fromKey);
      if (matched !== null) {
        event.stopPropagation();
        roving.focus(matched);
      }
    };

    return {
      roving,
      typeahead,
      isChecked: (id) => {
        const found = findItem(id);
        return found !== undefined && isItemChecked(context.store.get(), id, found.props);
      },
      getRadioValue: (groupKey) => change.latest('radioValues')[groupKey],
      slotOf: (id) => findItem(id)?.slot,
      activate,
      focus: (id) => roving.focus(id),
      handleKeyDown,
      resetTypeahead: () => typeahead.reset(),
    };
  },
  slots: (slot) => {
    const itemEvents = {
      keyDown: (event: KitKeyEvent, ctx: { readonly key: string; readonly api: MenuApi }) =>
        ctx.api.handleKeyDown(ctx.key, event),
      focus: (ctx: { readonly key: string; readonly api: MenuApi }) =>
        ctx.api.roving.handleItemFocus(ctx.key),
    };
    const itemPress = (
      ctx: { readonly key: string; readonly api: MenuApi },
      event?: { readonly source: ChangeSource },
    ) => {
      ctx.api.activate(ctx.key, event?.source ?? 'pointer');
    };
    return {
      root: slot<BaseSlotProps, { readonly disabled: boolean }>({
        role: 'menu',
        keys: MENU_KEYS,
        state: (s) => ({ disabled: s.disabled }),
        attrs: (s) => ({
          'aria-orientation': 'vertical',
          ...(s.ariaLabelledBy !== undefined
            ? { 'aria-labelledby': s.ariaLabelledBy }
            : { 'aria-label': s.ariaLabel }),
          ...(s.disabled ? { 'aria-disabled': 'true' as const, 'data-disabled': '' } : {}),
          'data-orientation': 'vertical',
        }),
        on: { keyDown: (ev, { api }) => api.handleKeyDown(api.roving.activeStop(), ev, true) },
      }),
      groupLabel: slot<{ readonly id: string }, { readonly disabled: boolean }>({
        props: { id: 'string' },
        state: (s) => ({ disabled: s.disabled }),
      }),
      separator: slot<{ readonly id: string }, { readonly disabled: boolean }>({
        role: 'separator',
        props: { id: 'string' },
        state: (s) => ({ disabled: s.disabled }),
        attrs: () => ({ 'aria-orientation': 'horizontal' }),
      }),
      item: slot<MenuItemSlotProps, MenuItemPartState>({
        role: 'menuitem',
        focus: 'roving',
        props: ITEM_PROPS,
        keys: MENU_KEYS,
        state: projectItemState,
        attrs: buildItemAttrs,
        press: itemPress,
        on: itemEvents,
      }),
      checkboxItem: slot<MenuItemSlotProps, MenuItemPartState>({
        role: 'menuitemcheckbox',
        focus: 'roving',
        props: ITEM_PROPS,
        keys: MENU_KEYS,
        state: projectItemState,
        attrs: (s, ctx) => ({
          ...buildItemAttrs(s, ctx),
          'aria-checked': isItemChecked(s, ctx.key, ctx.props) ? 'true' : 'false',
        }),
        press: itemPress,
        on: itemEvents,
      }),
      radioItem: slot<MenuItemSlotProps, MenuItemPartState>({
        role: 'menuitemradio',
        focus: 'roving',
        props: ITEM_PROPS,
        keys: MENU_KEYS,
        state: projectItemState,
        attrs: (s, ctx) => ({
          ...buildItemAttrs(s, ctx),
          'aria-checked': isItemChecked(s, ctx.key, ctx.props) ? 'true' : 'false',
        }),
        press: itemPress,
        on: itemEvents,
      }),
      indicator: slot<MenuItemSlotProps, MenuItemPartState>({
        role: 'presentation',
        props: ITEM_PROPS,
        present: (s, { props }) =>
          s.hasIndicatorColumn || props.kind === 'checkbox' || props.kind === 'radio',
        state: projectItemState,
      }),
      glyph: slot<MenuItemSlotProps, MenuItemPartState>({
        role: 'presentation',
        props: ITEM_PROPS,
        present: (_s, { props }) => props.hasGlyph,
        state: projectItemState,
      }),
      label: slot<MenuItemSlotProps, MenuItemPartState>({
        props: ITEM_PROPS,
        state: projectItemState,
      }),
      shortcut: slot<MenuItemSlotProps, MenuItemPartState>({
        role: 'presentation',
        props: ITEM_PROPS,
        present: (_s, { props }) => props.hasShortcut,
        state: projectItemState,
      }),
    };
  },
  agent: { actions: ['activate', 'focus'] },
});

type MenuPrimitiveInstance = ReturnType<typeof menuPrimitive.create>;

/** Creates an external imperative controller for a `menu` instance. */
export function createMenuController(): MenuController {
  return createController<MenuApi>();
}

/** Renders a `menu` component into a GPUI `NativeElement` using the active skin. */
export function renderMenu(
  context: KitRenderContext | undefined,
  options: MenuOptions,
): NativeElement {
  const env = resolveRenderEnvironment(context);
  const { density, instance: explicitInstance, ...primOpts } = options;
  const instance = mountPrimitive(menuPrimitive, primOpts, env, explicitInstance);

  focusSyncCleanup.get(instance)?.();
  if (env.host !== undefined) {
    const host = env.host;
    focusSyncCleanup.set(
      instance,
      instance.api.roving.onFocusRequest((targetKey) => {
        const slot = instance.api.slotOf(targetKey);
        if (slot !== undefined) {
          const addr = formatPartAddress(instance.id, slot, targetKey);
          host.focusPart(addr);
          host.recordInteraction(addr, 'keyboard');
        }
      }),
    );
  }

  for (const entry of options.items) {
    const item = toInteractiveSlot(entry);
    if (item !== null) instance.part(item.slot, item.props);
  }

  const s = instance.getState();
  const shared = { instance, context, density };
  const rowNodes: Array<NativeElement | null> = options.items.map((entry) => {
    const kind = entry.kind ?? 'action';
    if (kind === 'separator') {
      return renderPart({ ...shared, part: instance.part('separator', { id: entry.id }) });
    }
    if (kind === 'label') {
      return renderPart({
        ...shared,
        part: instance.part('groupLabel', { id: entry.id }),
        children: entry.label !== undefined ? [entry.label] : [],
      });
    }
    const item = toInteractiveSlot(entry);
    if (item === null) return null;
    const { slot, props } = item;
    const checked = isItemChecked(s, props.id, props);
    const mark =
      props.kind === 'checkbox' && checked ? '✓' : props.kind === 'radio' && checked ? '●' : '';
    const shortcutNode =
      entry.shortcutKeys !== undefined && entry.shortcutKeys.length > 0
        ? renderKeyboardHint(context, {
            id: `${options.id}-hint-${sanitizeKey(entry.id)}`,
            keys: entry.shortcutKeys,
            disabled: s.disabled || props.disabled === true,
            density,
          })
        : null;
    return renderPart({
      ...shared,
      tone: props.tone,
      part: instance.part(slot, props),
      container: 'row',
      focused: entry.focused,
      tooltip: entry.tooltip,
      notifyOnActivation: true,
      children: [
        renderPart({
          ...shared,
          tone: props.tone,
          part: instance.part('indicator', props),
          container: 'row',
          children: mark.length > 0 ? [mark] : [],
        }),
        renderPart({
          ...shared,
          tone: props.tone,
          part: instance.part('glyph', props),
          container: 'row',
          children: entry.glyph !== undefined ? [entry.glyph] : [],
        }),
        renderPart({
          ...shared,
          tone: props.tone,
          part: instance.part('label', props),
          children: [props.label],
        }),
        renderPart({
          ...shared,
          tone: props.tone,
          part: instance.part('shortcut', props),
          container: 'row',
          children: shortcutNode !== null ? [shortcutNode] : [],
        }),
      ],
    });
  });

  const rootEl = renderPart({
    ...shared,
    part: instance.part('root'),
    container: 'column',
    notifyOnActivation: true,
    children: rowNodes,
  });
  return rootEl ?? div().id(options.id);
}

function syncFlags(options: MenuPrimitiveOptions) {
  return {
    disabled: options.disabled === true,
    loop: options.loop ?? true,
    ariaLabel: options.ariaLabel ?? 'Menu',
    ariaLabelledBy: options.ariaLabelledBy,
    hasIndicatorColumn: options.items.some((i) => i.kind === 'checkbox' || i.kind === 'radio'),
  };
}

function initialCheckedIds(options: MenuPrimitiveOptions): readonly string[] {
  if (options.checkedIds !== undefined) return [...options.checkedIds];
  if (options.defaultCheckedIds !== undefined) return [...options.defaultCheckedIds];
  return options.items.filter((i) => i.kind === 'checkbox' && i.checked === true).map((i) => i.id);
}

function initialRadioValues(options: MenuPrimitiveOptions): Readonly<Record<string, string>> {
  if (options.radioValues !== undefined) return { ...options.radioValues };
  if (options.defaultRadioValues !== undefined) return { ...options.defaultRadioValues };
  const initial: Record<string, string> = {};
  for (const i of options.items) {
    if (i.kind === 'radio' && i.checked === true) initial[i.groupKey ?? 'default'] = i.id;
  }
  return initial;
}

function toInteractiveSlot(
  entry: MenuItem,
): { readonly slot: MenuInteractiveSlot; readonly props: MenuItemSlotProps } | null {
  const kind = entry.kind ?? 'action';
  if (kind === 'separator' || kind === 'label') return null;
  const slot: MenuInteractiveSlot =
    kind === 'checkbox' ? 'checkboxItem' : kind === 'radio' ? 'radioItem' : 'item';
  const keys = entry.shortcutKeys?.filter((k) => k.trim().length > 0) ?? [];
  return {
    slot,
    props: {
      id: entry.id,
      kind,
      label: entry.label ?? entry.id,
      ariaLabel: entry.ariaLabel,
      groupKey: entry.groupKey,
      hasGlyph: entry.glyph !== undefined && entry.glyph.length > 0,
      hasShortcut: keys.length > 0,
      shortcutText: keys.length > 0 ? keys.join('+') : undefined,
      tone: entry.tone ?? 'neutral',
      disabled: entry.disabled,
      onAction: entry.onAction,
      onCheckedChange: entry.onCheckedChange,
    },
  };
}

function isItemChecked(s: MenuStoreState, key: string, props: MenuItemSlotProps): boolean {
  if (props.kind === 'checkbox') return s.checkedIds.includes(key);
  if (props.kind === 'radio') return s.radioValues[props.groupKey ?? 'default'] === key;
  return false;
}

function projectItemState(
  s: MenuStoreState,
  ctx: { readonly key: string; readonly props: MenuItemSlotProps },
): MenuItemPartState {
  return {
    kind: ctx.props.kind,
    checked: isItemChecked(s, ctx.key, ctx.props),
    focused: s.activeItemKey === ctx.key,
    disabled: s.disabled || ctx.props.disabled === true,
  };
}

function buildItemAttrs(
  s: MenuStoreState,
  ctx: { readonly key: string; readonly props: MenuItemSlotProps; readonly api: MenuApi },
) {
  const disabled = s.disabled || ctx.props.disabled === true;
  return {
    tabindex: String(ctx.api.roving.tabIndexFor(s, ctx.key, disabled)),
    ...(ctx.props.ariaLabel !== undefined ? { 'aria-label': ctx.props.ariaLabel } : {}),
    ...(ctx.props.shortcutText !== undefined
      ? { 'aria-keyshortcuts': ctx.props.shortcutText }
      : {}),
    ...(disabled ? { 'aria-disabled': 'true' as const, 'data-disabled': '' } : {}),
    ...(ctx.props.tone === 'danger' ? { 'data-tone': 'danger' } : {}),
  };
}

function sameRecord(a: Readonly<Record<string, string>>, b: Readonly<Record<string, string>>) {
  const keys = Object.keys(a);
  return keys.length === Object.keys(b).length && keys.every((k) => a[k] === b[k]);
}

function sanitizeKey(raw: string): string {
  return raw.replace(/[^A-Za-z0-9_-]/g, '_');
}
