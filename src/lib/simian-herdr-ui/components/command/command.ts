/**
 * Headless `command` palette primitive and GPUI adapter renderer.
 *
 * Composes `createTextEntry`, `renderHostedInputEditor` (never calling
 * `InputState.new` during render), and `renderKeyboardHint` for trailing
 * command shortcuts. The combobox input owns active-descendant navigation
 * (`ArrowDown`, `ArrowUp`, `Home`, and `End`) across enabled filtered matches,
 * executes on `Enter` or row press, and clears non-empty queries on `Escape`
 * before invoking `onDismiss`.
 */

import { type InputState, v_flex } from 'gpui-base';
import { div, type NativeElement } from 'gpui-kit';
import { formatPartAddress } from '../../adapter/host.ts';
import {
  type KitRenderContext,
  mountPrimitive,
  type RenderPartOptions,
  renderPart,
  resolveRenderEnvironment,
} from '../../adapter/render-part.ts';
import { createHostedSelectionSource, renderHostedInputEditor } from '../../adapter/text-host.ts';
import {
  createTextEntry,
  initialTextEntryState,
  syncTextEntryState,
  type TextEntryBehavior,
  type TextEntryOptions,
  type TextEntryStateSlice,
} from '../../behaviors/text-entry.ts';
import {
  type BaseSlotProps,
  definePrimitive,
  type KitKeyEvent,
  type PrimitiveBaseOptions,
} from '../../define-primitive.ts';
import type { HandledKey } from '../../roles.ts';
import type { KitDensity } from '../../skins/contract.ts';
import { type ChangeSource, type ControllerHandle, createController } from '../../store.ts';
import { renderKeyboardHint } from '../keyboard-hint/keyboard-hint.ts';

export interface CommandItem {
  readonly id: string;
  readonly label: string;
  readonly group?: string | undefined;
  readonly description?: string | undefined;
  readonly glyph?: string | undefined;
  readonly keywords?: readonly string[] | undefined;
  readonly shortcutKeys?: readonly string[] | undefined;
  readonly shortcutJoiner?: string | undefined;
  readonly disabled?: boolean | undefined;
  readonly onSelect?: ((id: string) => void) | undefined;
}

interface GroupProps extends BaseSlotProps {
  readonly id: string;
  readonly label: string;
}

interface ItemProps extends BaseSlotProps {
  readonly id: string;
  readonly disabled?: boolean | undefined;
  readonly posInSet?: number | undefined;
  readonly setSize?: number | undefined;
  readonly hasGlyph?: boolean | undefined;
  readonly hasDescription?: boolean | undefined;
  readonly hasShortcut?: boolean | undefined;
}

type RootPartState = Readonly<Record<'disabled' | 'readOnly' | 'focused' | 'active', boolean>>;
type ItemPartState = Readonly<Record<'active' | 'selected' | 'disabled', boolean>>;

type CommandStoreState = TextEntryStateSlice &
  ReturnType<typeof buildMeta> & {
    readonly items: readonly CommandItem[];
    readonly filteredItems: readonly CommandItem[];
    readonly activeId: string | null;
    readonly lastExecutedId: string | null;
  };

interface CommandApi extends TextEntryBehavior {
  readonly getItems: () => readonly CommandItem[];
  readonly getFilteredItems: () => readonly CommandItem[];
  readonly getActiveId: () => string | null;
  readonly getLastExecutedId: () => string | null;
  readonly isItemDisabled: (id: string, ownDisabled?: boolean) => boolean;
  readonly setActiveId: (id: string | null) => string | null;
  readonly moveActive: (delta: number) => string | null;
  readonly moveActiveToEdge: (edge: 'first' | 'last') => string | null;
  readonly executeCommand: (id?: string, source?: ChangeSource) => boolean;
  readonly dismiss: () => void;
}

type CommandController = ControllerHandle<CommandApi>;

type CommandTextOpts = Pick<
  TextEntryOptions,
  'value' | 'defaultValue' | 'placeholder' | 'disabled' | 'readOnly' | 'onValueChange'
>;

interface CommandOptions extends PrimitiveBaseOptions, CommandTextOpts {
  readonly items: readonly CommandItem[];
  readonly defaultActiveId?: string | null | undefined;
  readonly ariaLabel?: string | undefined;
  readonly listAriaLabel?: string | undefined;
  readonly searchGlyph?: string | undefined;
  readonly clearLabel?: string | undefined;
  readonly showCount?: boolean | undefined;
  readonly hasNativeEditor?: boolean | undefined;
  readonly hasFooter?: boolean | undefined;
  readonly showExecutionReadout?: boolean | undefined;
  readonly onSelect?: ((id: string) => void) | undefined;
  readonly onDismiss?: (() => void) | undefined;
  readonly controller?: CommandController | undefined;
}

interface CommandRenderOptions
  extends Omit<CommandOptions, 'id' | 'hasNativeEditor' | 'hasFooter'> {
  readonly id: string;
  readonly density?: KitDensity | undefined;
  readonly focused?: boolean | undefined;
  readonly tooltip?: string | undefined;
  readonly inputState?: InputState | undefined;
  readonly emptyText?: string | undefined;
  readonly emptyZone?: NativeElement | null | undefined;
  readonly footerText?: string | undefined;
  readonly footerZone?: NativeElement | string | null | undefined;
  readonly onFocusChange?: ((focused: boolean) => void) | undefined;
  readonly instance?: ReturnType<typeof commandPrimitive.create> | undefined;
}

const INPUT_KEYS: readonly HandledKey[] = [
  'ArrowDown',
  'ArrowUp',
  'Home',
  'End',
  'Enter',
  'Escape',
  'ArrowLeft',
  'ArrowRight',
  'Backspace',
  'Delete',
];

const ITEM_PROPS = {
  id: 'string',
  disabled: 'boolean',
  posInSet: 'number',
  setSize: 'number',
  hasGlyph: 'boolean',
  hasDescription: 'boolean',
  hasShortcut: 'boolean',
} as const;

/** Filters command items case-insensitively across label, group, description, and keywords. */
export function filterCommandItems(
  items: readonly CommandItem[],
  query: string,
): readonly CommandItem[] {
  const terms = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (terms.length === 0) return items;
  return items.filter((item) => {
    const haystack = [
      item.label,
      item.group ?? '',
      item.description ?? '',
      ...(item.keywords ?? []),
    ]
      .join(' ')
      .toLowerCase();
    return terms.every((term) => haystack.includes(term));
  });
}

export const commandPrimitive = definePrimitive({
  name: 'command',
  controlled: ['value'],
  options: {
    items: 'list',
    defaultActiveId: 'value',
    value: 'string',
    defaultValue: 'string',
    placeholder: 'string',
    disabled: 'boolean',
    readOnly: 'boolean',
    onValueChange: 'callback',
    ariaLabel: 'string',
    listAriaLabel: 'string',
    searchGlyph: 'string',
    clearLabel: 'string',
    showCount: 'boolean',
    hasNativeEditor: 'boolean',
    hasFooter: 'boolean',
    showExecutionReadout: 'boolean',
    onSelect: 'callback',
    onDismiss: 'callback',
    controller: 'value',
  },
  state: (o: CommandOptions): CommandStoreState => {
    const text = initialTextEntryState({
      ...o,
      placeholder: o.placeholder ?? 'Type a command or search...',
    });
    const filteredItems = filterCommandItems(o.items, text.value);
    return {
      ...text,
      ...buildMeta(o),
      items: o.items,
      filteredItems,
      activeId: resolveActive(filteredItems, o.defaultActiveId),
      lastExecutedId: null,
    };
  },
  sync: (o: CommandOptions, prev: CommandStoreState): Partial<CommandStoreState> => {
    const text = syncTextEntryState(
      { ...o, placeholder: o.placeholder ?? 'Type a command or search...' },
      prev,
    );
    const nextValue = text.value ?? prev.value;
    const filteredItems = filterCommandItems(o.items, nextValue);
    return {
      ...text,
      ...buildMeta(o),
      items: o.items,
      filteredItems,
      activeId:
        nextValue !== prev.value
          ? firstEnabledId(filteredItems)
          : resolveActive(filteredItems, prev.activeId),
    };
  },
  api: (ctx): CommandApi => {
    const textEntry = createTextEntry<CommandOptions, CommandStoreState>(ctx, {
      clearOnEscape: false,
    });
    const isItemDisabled = (id: string, own?: boolean): boolean =>
      ctx.store.get().disabled ||
      own === true ||
      ctx.store.get().items.find((i) => i.id === id)?.disabled === true;
    const syncFiltered = (): void => {
      const filteredItems = filterCommandItems(ctx.store.get().items, textEntry.getValue());
      ctx.store.set({ filteredItems, activeId: firstEnabledId(filteredItems) });
    };
    const wrapEdit =
      <A extends unknown[]>(fn: (...a: A) => boolean) =>
      (...a: A): boolean => {
        const ok = fn(...a);
        if (ok) syncFiltered();
        return ok;
      };
    const stepActive = (target: number | 'first' | 'last'): string | null => {
      const s = ctx.store.get();
      if (s.disabled) return s.activeId;
      const nextId = computeStepActive(s.filteredItems, s.activeId, target);
      ctx.store.set({ activeId: nextId });
      return nextId;
    };
    const setActiveId = (id: string | null): string | null => {
      const s = ctx.store.get();
      if (s.disabled) return s.activeId;
      if (id === null) {
        ctx.store.set({ activeId: null });
        return null;
      }
      const match = s.filteredItems.find((i) => i.id === id && i.disabled !== true);
      if (match === undefined) return s.activeId;
      ctx.store.set({ activeId: match.id });
      return match.id;
    };
    const executeCommand = (id?: string, _source?: ChangeSource): boolean => {
      const s = ctx.store.get();
      const targetId = id ?? s.activeId;
      if (s.disabled || targetId === null) return false;
      const pool = id !== undefined ? s.items : s.filteredItems;
      const item = pool.find((i) => i.id === targetId);
      if (item === undefined || item.disabled === true) return false;
      const mounted = s.filteredItems.some((i) => i.id === item.id);
      ctx.store.set({ ...(mounted ? { activeId: item.id } : {}), lastExecutedId: item.id });
      item.onSelect?.(item.id);
      ctx.options().onSelect?.(item.id);
      return true;
    };
    const clear = wrapEdit(textEntry.clear);
    const dismiss = (): void => {
      ctx.options().onDismiss?.();
    };
    const handleKeyDown = (event: KitKeyEvent): boolean => {
      const s = ctx.store.get();
      if (s.disabled) return false;
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        stepActive(event.key === 'ArrowDown' ? 1 : -1);
      } else if ((event.key === 'Home' || event.key === 'End') && !s.hasNativeEditor) {
        stepActive(event.key === 'Home' ? 'first' : 'last');
      } else if (event.key === 'Enter') {
        if (s.hasNativeEditor) return false;
        executeCommand(undefined, 'keyboard');
      } else if (event.key === 'Escape') {
        if (textEntry.getValue().length > 0 && !s.readOnly) clear('keyboard');
        else dismiss();
      } else {
        if (s.hasNativeEditor) return false;
        const before = textEntry.getValue();
        const handled = textEntry.handleKeyDown(event);
        if (textEntry.getValue() !== before) syncFiltered();
        return handled;
      }
      event.stopPropagation();
      return true;
    };
    return {
      ...textEntry,
      setValue: wrapEdit(textEntry.setValue),
      insertText: wrapEdit(textEntry.insertText),
      clear,
      reset: wrapEdit(textEntry.reset),
      handleKeyDown,
      getItems: () => ctx.store.get().items,
      getFilteredItems: () => ctx.store.get().filteredItems,
      getActiveId: () => ctx.store.get().activeId,
      getLastExecutedId: () => ctx.store.get().lastExecutedId,
      isItemDisabled,
      setActiveId,
      moveActive: (delta: number) => stepActive(delta),
      moveActiveToEdge: (edge: 'first' | 'last') => stepActive(edge),
      executeCommand,
      dismiss,
    };
  },
  slots: (slot) => {
    const itemBase = { props: ITEM_PROPS, state: projectItemState } as const;
    return {
      root: slot<BaseSlotProps, RootPartState>({
        state: projectRootState,
        attrs: (s) => ({
          ...(s.disabled ? { 'aria-disabled': 'true', 'data-disabled': '' } : {}),
          ...(s.value.length > 0 ? { 'data-has-query': '' } : {}),
          ...(s.filteredItems.length === 0 ? { 'data-empty': '' } : {}),
        }),
      }),
      searchBar: slot<BaseSlotProps, RootPartState>({
        role: 'presentation',
        state: projectRootState,
      }),
      searchGlyph: slot<BaseSlotProps, RootPartState>({
        role: 'presentation',
        state: projectRootState,
      }),
      input: slot<BaseSlotProps, RootPartState>({
        role: 'combobox',
        focus: (s) => (s.hasNativeEditor ? 'native' : 'tab-stop'),
        keys: INPUT_KEYS,
        state: projectRootState,
        attrs: (s, ctx) => {
          const mounted =
            s.activeId !== null &&
            s.filteredItems.some((i) => i.id === s.activeId && i.disabled !== true);
          return {
            'aria-label': s.ariaLabel,
            'aria-expanded': 'true',
            'aria-autocomplete': 'list',
            'aria-controls': `${ctx.id}-list`,
            ...(mounted && s.activeId !== null
              ? { 'aria-activedescendant': itemDomId(ctx.id, s.activeId) }
              : {}),
            ...(s.readOnly ? { 'aria-readonly': 'true', 'data-readonly': '' } : {}),
            ...(s.disabled ? { 'aria-disabled': 'true', 'data-disabled': '' } : {}),
            ...(s.value.length > 0 ? { 'data-has-query': '' } : {}),
          };
        },
        on: {
          keyDown: (ev, { api }) => {
            api.handleKeyDown(ev);
          },
          focus: ({ api }) => api.setFocused(true),
          blur: ({ api }) => api.setFocused(false),
        },
      }),
      clearButton: slot<BaseSlotProps, RootPartState>({
        role: 'button',
        focus: 'tab-stop',
        present: (s) => s.value.length > 0 && !s.disabled && !s.readOnly,
        state: projectRootState,
        attrs: (s) => ({ 'aria-label': s.clearLabel }),
        press: ({ api }, ev) => {
          api.clear(ev?.source ?? 'pointer');
        },
      }),
      countReadout: slot<BaseSlotProps, RootPartState>({
        present: (s) => s.showCount,
        state: projectRootState,
        attrs: (s) => (s.filteredItems.length === 0 ? { 'data-zero-matches': '' } : {}),
      }),
      list: slot<BaseSlotProps, RootPartState>({
        role: 'listbox',
        keys: { none: 'Command input owns keyboard navigation' },
        state: projectRootState,
        attrs: (s, ctx) => ({
          id: `${ctx.id}-list`,
          'aria-label': s.listAriaLabel,
          ...(s.disabled ? { 'aria-disabled': 'true', 'data-disabled': '' } : {}),
        }),
      }),
      group: slot<GroupProps, RootPartState>({
        role: 'group',
        props: { id: 'string', label: 'string' },
        state: projectRootState,
        attrs: (_s, { id, props }) =>
          props.label.length > 0
            ? { 'aria-labelledby': `${id}-groupLabel-${sanitizeKey(props.id)}` }
            : {},
      }),
      groupLabel: slot<GroupProps, RootPartState>({
        props: { id: 'string', label: 'string' },
        present: (_s, { props }) => props.label.length > 0,
        state: projectRootState,
        attrs: (_s, { id, props }) => ({ id: `${id}-groupLabel-${sanitizeKey(props.id)}` }),
      }),
      item: slot<ItemProps, ItemPartState>({
        role: 'option',
        focus: { none: 'Command input owns active-descendant focus' },
        ...itemBase,
        attrs: (s, { id, key, props, api }) => {
          const disabled = api.isItemDisabled(key, props.disabled);
          const isActive = !disabled && s.activeId === key;
          return {
            id: itemDomId(id, key),
            'aria-selected': isActive ? 'true' : 'false',
            ...(props.posInSet !== undefined ? { 'aria-posinset': String(props.posInSet) } : {}),
            ...(props.setSize !== undefined ? { 'aria-setsize': String(props.setSize) } : {}),
            ...(disabled ? { 'aria-disabled': 'true', 'data-disabled': '' } : {}),
            ...(isActive ? { 'data-active': '', 'data-selected': '' } : {}),
            ...(s.lastExecutedId === key ? { 'data-executed': '' } : {}),
          };
        },
        press: ({ key, props, api }, ev) => {
          if (!api.isItemDisabled(key, props.disabled))
            api.executeCommand(key, ev?.source ?? 'pointer');
        },
      }),
      itemGlyph: slot<ItemProps, ItemPartState>({
        role: 'presentation',
        ...itemBase,
        present: (_s, { props }) => props.hasGlyph === true,
      }),
      itemLabel: slot<ItemProps, ItemPartState>(itemBase),
      itemDescription: slot<ItemProps, ItemPartState>({
        ...itemBase,
        present: (_s, { props }) => props.hasDescription === true,
      }),
      itemShortcut: slot<ItemProps, ItemPartState>({
        role: 'presentation',
        ...itemBase,
        present: (_s, { props }) => props.hasShortcut === true,
      }),
      empty: slot<BaseSlotProps, RootPartState>({
        role: 'status',
        present: (s) => s.filteredItems.length === 0,
        state: projectRootState,
        attrs: () => ({ 'aria-live': 'polite', 'data-empty': '' }),
      }),
      footer: slot<BaseSlotProps, RootPartState>({
        present: (s) => s.hasFooter,
        state: projectRootState,
      }),
    };
  },
  agent: {
    actions: [
      'setValue',
      'clear',
      'setActiveId',
      'moveActive',
      'moveActiveToEdge',
      'executeCommand',
      'dismiss',
    ],
  },
});

/** Creates an external imperative controller for a `command` instance. */
export const createCommandController = (): CommandController => createController<CommandApi>();

/** Renders a `command` palette component into a GPUI `NativeElement` using the active skin. */
export function renderCommand(
  context: KitRenderContext | undefined,
  options: CommandRenderOptions,
): NativeElement {
  const env = resolveRenderEnvironment(context);
  const density: KitDensity = options.density ?? env.density ?? 'regular';
  const inputAddr = formatPartAddress(options.id, 'input', '');
  const liveState =
    options.disabled !== true &&
    (options.inputState !== undefined || env.host?.getInputState(inputAddr) !== undefined);
  const hasFooter =
    (options.footerZone !== undefined && options.footerZone !== null) ||
    (options.footerText ?? '').length > 0 ||
    options.showExecutionReadout === true;
  const {
    density: _d,
    focused,
    tooltip,
    inputState,
    emptyText,
    emptyZone,
    footerText,
    footerZone,
    onFocusChange,
    instance: ext,
    ...primOpts
  } = options;
  const instance = mountPrimitive(
    commandPrimitive,
    { ...primOpts, hasNativeEditor: liveState, hasFooter },
    env,
    ext,
  );
  const s = instance.getState();
  const isFocused =
    !s.disabled &&
    (focused === true ||
      (env.host?.isPartFocused(inputAddr) ?? false) ||
      ((env.host?.focusedPartAddress() ?? null) === null && s.focused));
  const paint = (
    part: RenderPartOptions['part'],
    extra?: Omit<RenderPartOptions, 'instance' | 'part' | 'context' | 'density'>,
  ) => renderPart({ instance, context, density, part, ...extra });

  const editor = renderHostedInputEditor({
    id: `${options.id}-editor`,
    address: inputAddr,
    host: env.host,
    inputState,
    tokens: env.tokens,
    value: s.value,
    placeholder: s.placeholder,
    disabled: s.disabled,
    readOnly: s.readOnly,
    focused: isFocused,
    selectionRange: [s.selectionStart, s.selectionEnd],
    selectionRequest:
      s.selectionRequestId > 0
        ? { id: s.selectionRequestId, range: [s.selectionStart, s.selectionEnd] }
        : undefined,
    selectionSource: createHostedSelectionSource(instance, (cur) => cur.value),
    onValueChange: (next) => instance.api.setValue(next, { reason: 'input', source: 'keyboard' }),
    onSelectionChange: ([start, end]) => instance.api.syncNativeSelection(start, end),
    onSubmit: () => {
      instance.api.executeCommand(undefined, 'keyboard');
    },
    onFocusChange: (next) => {
      instance.api.setFocused(next);
      onFocusChange?.(next);
    },
  });

  const trimmed = s.value.trim();
  const countLabel =
    trimmed.length > 0
      ? `${s.filteredItems.length} / ${s.items.length}`
      : `${s.items.length} ${s.items.length === 1 ? 'command' : 'commands'}`;
  const searchBar = paint(instance.part('searchBar'), {
    container: 'row',
    focused: isFocused,
    children: [
      paint(instance.part('searchGlyph'), {
        container: 'row',
        focused: isFocused,
        children: [s.searchGlyph],
      }),
      paint(instance.part('input'), {
        container: 'row',
        focused: isFocused,
        notifyOnActivation: true,
        children: [editor],
      }),
      paint(instance.part('countReadout'), {
        container: 'row',
        tone: s.filteredItems.length === 0 ? 'warning' : 'neutral',
        children: [countLabel],
      }),
      paint(instance.part('clearButton'), {
        container: 'row',
        notifyOnActivation: true,
        children: ['×'],
      }),
    ],
  });

  let posInSet = 0;
  const groups = groupItems(s.filteredItems).map((bucket) => {
    const gProps: GroupProps = { id: bucket.key, label: bucket.label };
    const rows = bucket.items.map((item) => {
      posInSet += 1;
      const keys = item.shortcutKeys ?? [];
      const ip: ItemProps = {
        id: item.id,
        disabled: item.disabled,
        posInSet,
        setSize: s.filteredItems.length,
        hasGlyph: (item.glyph ?? '').length > 0,
        hasDescription: (item.description ?? '').length > 0,
        hasShortcut: keys.length > 0,
      };
      const lbl = paint(instance.part('itemLabel', ip), { children: [item.label] });
      const desc = paint(instance.part('itemDescription', ip), {
        children: item.description !== undefined ? [item.description] : [],
      });
      const textCol =
        lbl && desc
          ? v_flex()
              .flex_1()
              .min_w(env.tokens.space.s0)
              .gap(env.tokens.space.s2)
              .children([lbl, desc])
          : (lbl?.flex_1().min_w(env.tokens.space.s0) ?? desc);
      const scPart = instance.part('itemShortcut', ip);
      return paint(instance.part('item', ip), {
        container: 'row',
        notifyOnActivation: true,
        children: [
          paint(instance.part('itemGlyph', ip), {
            container: 'row',
            children: item.glyph !== undefined ? [item.glyph] : [],
          }),
          textCol,
          paint(scPart, {
            container: 'row',
            children: scPart.present
              ? [
                  renderKeyboardHint(context, {
                    id: `${options.id}-shortcut-${sanitizeKey(item.id)}`,
                    keys,
                    joiner: item.shortcutJoiner,
                    disabled: s.disabled || item.disabled === true,
                    density,
                  }),
                ]
              : undefined,
          }),
        ],
      });
    });
    return paint(instance.part('group', gProps), {
      container: 'column',
      children: [
        paint(instance.part('groupLabel', gProps), {
          children: bucket.label.length > 0 ? [bucket.label] : [],
        }),
        ...rows,
      ],
    });
  });

  const emptyEl = paint(instance.part('empty'), {
    container: 'row',
    children: [
      emptyZone ??
        emptyText ??
        (trimmed.length > 0 ? `No commands found for "${trimmed}"` : 'No commands available'),
    ],
  });
  const listEl = paint(instance.part('list'), {
    container: 'column',
    children: [...groups, emptyEl],
  });
  const footerEl = paint(instance.part('footer'), {
    container: 'row',
    children: resolveFooter(s, footerZone, footerText),
  });

  return (
    paint(instance.part('root'), {
      container: 'column',
      tooltip,
      children: [searchBar, listEl, footerEl],
    }) ?? div().id(options.id)
  );
}

function buildMeta(o: CommandOptions) {
  return {
    ariaLabel: o.ariaLabel ?? 'Command palette',
    listAriaLabel: o.listAriaLabel ?? 'Available commands',
    searchGlyph: o.searchGlyph ?? '⌘',
    clearLabel: o.clearLabel ?? 'Clear query',
    showCount: o.showCount !== false,
    hasNativeEditor: o.hasNativeEditor === true,
    hasFooter: o.hasFooter === true,
    showExecutionReadout: o.showExecutionReadout === true,
  };
}

function groupItems(items: readonly CommandItem[]) {
  const map = new Map<string, { label: string; items: CommandItem[] }>();
  for (const item of items) {
    const label = (item.group ?? '').trim();
    const bucket = map.get(label);
    if (bucket !== undefined) bucket.items.push(item);
    else map.set(label, { label, items: [item] });
  }
  return [...map.values()].map((e, i) => ({
    key: e.label.length > 0 ? `${i + 1}-${e.label}` : `ungrouped-${i + 1}`,
    label: e.label,
    items: e.items as readonly CommandItem[],
  }));
}

function orderedEnabled(items: readonly CommandItem[]): readonly CommandItem[] {
  return groupItems(items).flatMap((b) => b.items.filter((i) => i.disabled !== true));
}

function firstEnabledId(items: readonly CommandItem[]): string | null {
  return orderedEnabled(items)[0]?.id ?? null;
}

function resolveActive(
  items: readonly CommandItem[],
  requested: string | null | undefined,
): string | null {
  if (requested === null) return null;
  if (requested !== undefined && items.some((i) => i.id === requested && i.disabled !== true)) {
    return requested;
  }
  return firstEnabledId(items);
}

function computeStepActive(
  items: readonly CommandItem[],
  currentId: string | null,
  move: number | 'first' | 'last',
): string | null {
  const enabled = orderedEnabled(items);
  if (enabled.length === 0) return null;
  if (move === 'first') return enabled[0]?.id ?? null;
  if (move === 'last') return enabled[enabled.length - 1]?.id ?? null;
  const cur = enabled.findIndex((i) => i.id === currentId);
  const idx =
    cur === -1
      ? move >= 0
        ? 0
        : enabled.length - 1
      : (((cur + move) % enabled.length) + enabled.length) % enabled.length;
  return enabled[idx]?.id ?? null;
}

function resolveFooter(
  state: CommandStoreState,
  footerZone: NativeElement | string | null | undefined,
  footerText: string | undefined,
): readonly (NativeElement | string)[] {
  if (footerZone !== undefined && footerZone !== null) return [footerZone];
  if (footerText !== undefined && footerText.length > 0) return [footerText];
  if (state.showExecutionReadout) {
    const last =
      state.lastExecutedId !== null
        ? state.items.find((i) => i.id === state.lastExecutedId)
        : undefined;
    return [
      last !== undefined
        ? `Last run: ${last.label} (${last.id})`
        : 'Ready · Enter to run · Esc to clear',
    ];
  }
  return [];
}

function projectRootState(s: CommandStoreState): RootPartState {
  return {
    disabled: s.disabled,
    readOnly: s.readOnly,
    focused: !s.disabled && s.focused,
    active: s.value.length > 0,
  };
}

function projectItemState(
  s: CommandStoreState,
  ctx: {
    readonly key: string;
    readonly props: { readonly disabled?: boolean | undefined };
    readonly api: CommandApi;
  },
): ItemPartState {
  const disabled = ctx.api.isItemDisabled(ctx.key, ctx.props.disabled);
  const active = !disabled && s.activeId === ctx.key;
  return { active, selected: active, disabled };
}

function itemDomId(instanceId: string, itemId: string): string {
  return `${instanceId}-item-${sanitizeKey(itemId)}`;
}

function sanitizeKey(raw: string): string {
  return raw.replace(/[^A-Za-z0-9_-]/g, '_');
}
