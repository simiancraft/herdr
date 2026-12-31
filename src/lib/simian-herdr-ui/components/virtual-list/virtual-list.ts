/**
 * Headless `virtual-list` primitive and GPUI adapter renderer.
 *
 * Mounts visible rows via `gpui-base` `v_virtual_list` paired with a
 * name-matched vertical `Scrollbar`, keeping list-level `on_item_click` and
 * `on_item_secondary_click` handlers on the virtual list element so rows never
 * attach per-row click listeners. Reuses `behaviors/virtualizer.ts` and
 * `behaviors/selection.ts` for bounded windowing, active-descendant keyboard
 * navigation (`ArrowDown`, `ArrowUp`, `PageDown`, `PageUp`, `Home`, and `End`,
 * plus `Enter` and `Space`), and single or multiple selection.
 */

import type { VirtualListScrollHandle } from 'gpui-base';
import { Scrollbar, v_flex, v_virtual_list } from 'gpui-base';
import { div, type NativeElement } from 'gpui-kit';
import {
  type KitRenderContext,
  mountPrimitive,
  type RenderPartOptions,
  renderPart,
  resolveRenderEnvironment,
} from '../../adapter/render-part.ts';
import {
  createSelection,
  initialSelectionState,
  type SelectionBehaviorOptions,
  type SelectionChangeReason,
  type SelectionStateSlice,
  syncSelectionState,
} from '../../behaviors/selection.ts';
import {
  computeVirtualWindow,
  scrollOffsetForIndex,
  type VirtualWindowMetrics,
} from '../../behaviors/virtualizer.ts';
import {
  type BaseSlotProps,
  definePrimitive,
  type KitKeyEvent,
  type PrimitiveBaseOptions,
} from '../../define-primitive.ts';
import type { KitDensity, KitTone } from '../../skins/contract.ts';
import {
  type ChangeDetails,
  type ChangeDispatchOptions,
  type ChangeSource,
  type ControllerHandle,
  createChange,
  createController,
  sameStateValue,
} from '../../store.ts';

export type VirtualListSelectionMode = 'none' | 'single' | 'multiple';
export type VirtualListScrollReason = 'keyboard-scroll' | 'item-press' | 'imperative';

export interface VirtualListItem {
  readonly key: string;
  readonly title: string;
  readonly subtitle?: string | undefined;
  readonly meta?: string | undefined;
  readonly glyph?: string | undefined;
  readonly tone?: KitTone | undefined;
  readonly disabled?: boolean | undefined;
}

export interface VirtualListRowRenderState {
  readonly key: string;
  readonly index: number;
  readonly selected: boolean;
  readonly highlighted: boolean;
  readonly disabled: boolean;
}

type SelDispatch = ChangeDispatchOptions<SelectionChangeReason>;
type ScrollDispatch = ChangeDispatchOptions<VirtualListScrollReason>;
type RootPS = Readonly<{
  count: number;
  selectedCount: number;
  scrollTop: number;
  disabled: boolean;
  readOnly: boolean;
}>;
type RowPS = Readonly<{
  selected: boolean;
  highlighted: boolean;
  active: boolean;
  disabled: boolean;
}>;
type RowSlotProps = BaseSlotProps & Readonly<{ value: string; index: number; disabled?: boolean }>;

interface VirtualListOptions extends PrimitiveBaseOptions, Omit<SelectionBehaviorOptions, 'mode'> {
  readonly itemKeys: readonly string[];
  readonly disabledKeys?: readonly string[] | undefined;
  readonly itemSizes: number | readonly number[];
  readonly viewportHeight?: number | undefined;
  readonly overscan?: number | undefined;
  readonly scrollTop?: number | undefined;
  readonly defaultScrollTop?: number | undefined;
  readonly selectionMode?: VirtualListSelectionMode | undefined;
  readonly defaultHighlightedKey?: string | null | undefined;
  readonly showHeader?: boolean | undefined;
  readonly ariaLabel?: string | undefined;
  readonly scrollHandle?: VirtualListScrollHandle | null | undefined;
  readonly onScrollTopChange?:
    | ((scrollTop: number, details: ChangeDetails<VirtualListScrollReason>) => void)
    | undefined;
  readonly onHighlightedKeyChange?: ((key: string | null) => void) | undefined;
  readonly onItemClick?: ((key: string, index: number) => void) | undefined;
  readonly onItemSecondaryClick?: ((key: string, index: number) => void) | undefined;
  readonly controller?: VirtualListController | undefined;
}

interface VirtualListState extends SelectionStateSlice {
  readonly selectionMode: VirtualListSelectionMode;
  readonly itemKeys: readonly string[];
  readonly disabledKeys: readonly string[];
  readonly keyToIndex: ReadonlyMap<string, number>;
  readonly disabledKeySet: ReadonlySet<string>;
  readonly itemSizes: number | readonly number[];
  readonly viewportHeight: number;
  readonly overscan: number;
  readonly scrollTop: number;
  readonly showHeader: boolean;
  readonly ariaLabel: string;
}

interface VirtualListApi {
  readonly getSelectedKeys: () => readonly string[];
  readonly getHighlightedKey: () => string | null;
  readonly getScrollTop: () => number;
  readonly getWindowMetrics: () => VirtualWindowMetrics;
  readonly isSelected: (key: string) => boolean;
  readonly isHighlighted: (key: string) => boolean;
  readonly setHighlightedKey: (key: string | null) => void;
  readonly selectKey: (key: string, details?: SelDispatch) => boolean;
  readonly toggleKey: (key: string, details?: SelDispatch) => boolean;
  readonly selectAll: (details?: SelDispatch) => boolean;
  readonly clearSelection: (details?: SelDispatch) => boolean;
  readonly scrollToIndex: (index: number, strategy?: 'top' | 'center') => number;
  readonly scrollToOffset: (offset: number, details?: ScrollDispatch) => boolean;
  readonly activateKey: (key: string, source?: ChangeSource) => boolean;
  readonly secondaryActivateKey: (key: string) => boolean;
  readonly handleKeyDown: (event: KitKeyEvent) => void;
}

export type VirtualListController = ControllerHandle<VirtualListApi>;

interface VirtualListRenderOptions<T = VirtualListItem>
  extends Omit<VirtualListOptions, 'id' | 'itemKeys' | 'disabledKeys' | 'itemSizes'> {
  readonly id: string;
  readonly items: readonly T[];
  readonly itemExtent?: number | undefined;
  readonly itemSizes?: readonly number[] | undefined;
  readonly getKey?: ((item: T, index: number) => string) | undefined;
  readonly isItemDisabled?: ((item: T, index: number) => boolean) | undefined;
  readonly renderItem?:
    | ((item: T, index: number, rowState: VirtualListRowRenderState) => NativeElement)
    | undefined;
  readonly scrollbar?: 'visible' | 'hidden' | undefined;
  readonly headerLabel?: string | undefined;
  readonly emptyMessage?: string | undefined;
  readonly variant?: 'default' | 'well' | undefined;
  readonly density?: KitDensity | undefined;
  readonly focused?: boolean | undefined;
  readonly tooltip?: string | undefined;
  readonly instance?: ReturnType<typeof virtualListPrimitive.create> | undefined;
}

const VIRTUAL_LIST_KEYS = [
  'ArrowDown',
  'ArrowUp',
  'PageDown',
  'PageUp',
  'Home',
  'End',
  'Enter',
  'Space',
] as const;

export const virtualListPrimitive = definePrimitive({
  name: 'virtual-list',
  options: {
    itemKeys: 'list',
    disabledKeys: 'list',
    itemSizes: 'value',
    viewportHeight: 'number',
    overscan: 'number',
    scrollTop: 'number',
    defaultScrollTop: 'number',
    selectionMode: 'string',
    selectedKeys: 'list',
    defaultSelectedKeys: 'list',
    deselectable: 'boolean',
    maxSelected: 'number',
    disabled: 'boolean',
    readOnly: 'boolean',
    defaultHighlightedKey: 'key',
    showHeader: 'boolean',
    ariaLabel: 'string',
    scrollHandle: 'value',
    onSelectedKeysChange: 'callback',
    onScrollTopChange: 'callback',
    onHighlightedKeyChange: 'callback',
    onItemClick: 'callback',
    onItemSecondaryClick: 'callback',
    controller: 'value',
  },
  state: (o: VirtualListOptions): VirtualListState => {
    const selectionMode = resolveMode(o.selectionMode);
    const sel = initialSelectionState(toSelOpts(o, selectionMode));
    const disabledKeys = o.disabledKeys ?? [];
    const keyToIndex = indexKeys(o.itemKeys);
    const disabledKeySet = new Set(disabledKeys);
    return {
      ...sel,
      highlightedKey: pickHighlight(
        o.itemKeys,
        keyToIndex,
        disabledKeySet,
        o.defaultHighlightedKey,
        sel.highlightedKey,
      ),
      selectionMode,
      itemKeys: o.itemKeys,
      disabledKeys,
      keyToIndex,
      disabledKeySet,
      itemSizes: o.itemSizes,
      viewportHeight: posOr(o.viewportHeight, 280),
      overscan: Math.max(0, Math.trunc(o.overscan ?? 3)),
      scrollTop: Math.max(0, Math.round(o.scrollTop ?? o.defaultScrollTop ?? 0)),
      showHeader: o.showHeader === true,
      ariaLabel: o.ariaLabel ?? 'Virtual list',
    };
  },
  controlled: ['selectedKeys', 'scrollTop'],
  sync: (o: VirtualListOptions, prev: VirtualListState): Partial<VirtualListState> => {
    const selectionMode = resolveMode(o.selectionMode);
    const disabledKeys = o.disabledKeys ?? [];
    const sameKeys = sameStateValue(prev.itemKeys, o.itemKeys);
    const sameDisabled = sameStateValue(prev.disabledKeys, disabledKeys);
    const keyToIndex = sameKeys ? prev.keyToIndex : indexKeys(o.itemKeys);
    const disabledKeySet = sameDisabled ? prev.disabledKeySet : new Set(disabledKeys);
    const keepHi =
      prev.highlightedKey !== null &&
      keyToIndex.has(prev.highlightedKey) &&
      !disabledKeySet.has(prev.highlightedKey);
    return {
      ...syncSelectionState(toSelOpts(o, selectionMode)),
      selectionMode,
      highlightedKey: keepHi
        ? prev.highlightedKey
        : pickHighlight(o.itemKeys, keyToIndex, disabledKeySet, o.defaultHighlightedKey, null),
      ...(sameKeys ? {} : { itemKeys: o.itemKeys, keyToIndex }),
      ...(sameDisabled ? {} : { disabledKeys, disabledKeySet }),
      itemSizes: o.itemSizes,
      viewportHeight: posOr(o.viewportHeight, 280),
      overscan: Math.max(0, Math.trunc(o.overscan ?? 3)),
      ...(o.scrollTop !== undefined ? { scrollTop: Math.max(0, Math.round(o.scrollTop)) } : {}),
      showHeader: o.showHeader === true,
      ariaLabel: o.ariaLabel ?? 'Virtual list',
    };
  },
  api: (ctx): VirtualListApi => {
    const sel = createSelection<VirtualListOptions, VirtualListState>(ctx);
    const change = createChange(ctx);
    const getWindowMetrics = (): VirtualWindowMetrics => {
      const s = ctx.store.get();
      return computeVirtualWindow({
        count: s.itemKeys.length,
        itemSizes: s.itemSizes,
        scrollTop: change.latest('scrollTop'),
        viewportHeight: s.viewportHeight,
        overscan: s.overscan,
      });
    };
    const revealIndex = (
      idx: number,
      reason: VirtualListScrollReason,
      source: ChangeSource,
      strategy?: 'top' | 'center',
    ): number => {
      const s = ctx.store.get();
      const nextTop = scrollOffsetForIndex(
        getWindowMetrics(),
        idx,
        change.latest('scrollTop'),
        s.viewportHeight,
      );
      change('scrollTop', nextTop, { reason, source });
      if (strategy !== undefined) ctx.options().scrollHandle?.scroll_to_item(idx, strategy);
      return nextTop;
    };
    const scrollToOffset = (raw: number, details?: ScrollDispatch): boolean => {
      const s = ctx.store.get();
      if (s.disabled) return false;
      const max = Math.max(0, getWindowMetrics().totalSize - s.viewportHeight);
      return change('scrollTop', Math.max(0, Math.min(max, Math.round(raw))), details);
    };
    const scrollToIndex = (index: number, strategy: 'top' | 'center' = 'top'): number => {
      const s = ctx.store.get();
      if (s.itemKeys.length === 0) return 0;
      const clamped = Math.max(0, Math.min(s.itemKeys.length - 1, Math.trunc(index)));
      return revealIndex(clamped, 'imperative', 'programmatic', strategy);
    };
    const setHighlightedKey = (key: string | null): void => {
      const s = ctx.store.get();
      if (key !== null && (!s.keyToIndex.has(key) || s.disabledKeySet.has(key))) return;
      if (s.highlightedKey === key) return;
      sel.setHighlightedKey(key);
      ctx.options().onHighlightedKeyChange?.(key);
    };
    const moveTo = (idx: number): void => {
      const s = ctx.store.get();
      const key = s.itemKeys[idx];
      if (key === undefined || s.disabledKeySet.has(key)) return;
      setHighlightedKey(key);
      revealIndex(idx, 'keyboard-scroll', 'keyboard', 'top');
    };
    const commitSelection = (
      key: string,
      reason: SelectionChangeReason,
      source: ChangeSource,
    ): boolean => {
      const s = ctx.store.get();
      if (s.disabled || s.disabledKeySet.has(key) || s.selectionMode === 'none') return false;
      return s.selectionMode === 'multiple' || s.deselectable
        ? sel.toggleKey(key, { reason, source })
        : sel.selectKey(key, { reason, source });
    };
    const activateKey = (key: string, source: ChangeSource = 'pointer'): boolean => {
      const s = ctx.store.get();
      const idx = s.keyToIndex.get(key);
      if (s.disabled || idx === undefined || s.disabledKeySet.has(key)) return false;
      setHighlightedKey(key);
      revealIndex(idx, 'item-press', source);
      commitSelection(key, 'item-press', source);
      ctx.options().onItemClick?.(key, idx);
      return true;
    };
    const secondaryActivateKey = (key: string): boolean => {
      const s = ctx.store.get();
      const idx = s.keyToIndex.get(key);
      if (s.disabled || idx === undefined || s.disabledKeySet.has(key)) return false;
      setHighlightedKey(key);
      ctx.options().onItemSecondaryClick?.(key, idx);
      return true;
    };
    const handleKeyDown = (event: KitKeyEvent): void => {
      const s = ctx.store.get();
      const count = s.itemKeys.length;
      if (s.disabled || count === 0) return;
      const cur = s.highlightedKey !== null ? (s.keyToIndex.get(s.highlightedKey) ?? -1) : -1;
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        event.stopPropagation();
        const dir = event.key === 'ArrowDown' ? 1 : -1;
        const start = cur < 0 ? (dir === 1 ? 0 : count - 1) : cur + dir;
        const next = findEnabled(s, start, dir);
        if (next !== -1) moveTo(next);
      } else if (event.key === 'Home' || event.key === 'End') {
        event.stopPropagation();
        const next = event.key === 'Home' ? findEnabled(s, 0, 1) : findEnabled(s, count - 1, -1);
        if (next !== -1) moveTo(next);
      } else if (event.key === 'PageDown' || event.key === 'PageUp') {
        event.stopPropagation();
        const next = stepPage(s, getWindowMetrics(), cur, event.key === 'PageDown' ? 1 : -1);
        if (next !== -1) moveTo(next);
      } else if (event.key === 'Enter' || event.key === 'Space') {
        event.stopPropagation();
        if (event.isHeld || s.highlightedKey === null) return;
        const idx = s.keyToIndex.get(s.highlightedKey);
        if (idx === undefined || s.disabledKeySet.has(s.highlightedKey)) return;
        commitSelection(s.highlightedKey, 'item-key', 'keyboard');
        ctx.options().onItemClick?.(s.highlightedKey, idx);
      }
    };
    return {
      getSelectedKeys: sel.getSelectedKeys,
      getHighlightedKey: sel.getHighlightedKey,
      getScrollTop: () => change.latest('scrollTop'),
      getWindowMetrics,
      isSelected: sel.isSelected,
      isHighlighted: sel.isHighlighted,
      setHighlightedKey,
      selectKey: (key, d) => {
        const s = ctx.store.get();
        return (
          s.selectionMode !== 'none' &&
          s.keyToIndex.has(key) &&
          !s.disabledKeySet.has(key) &&
          sel.selectKey(key, d)
        );
      },
      toggleKey: (key, d) => {
        const s = ctx.store.get();
        return (
          s.selectionMode !== 'none' &&
          s.keyToIndex.has(key) &&
          !s.disabledKeySet.has(key) &&
          sel.toggleKey(key, d)
        );
      },
      selectAll: (d) => {
        const s = ctx.store.get();
        return (
          s.selectionMode === 'multiple' &&
          sel.selectAll(
            s.itemKeys.filter((k) => !s.disabledKeySet.has(k)),
            d,
          )
        );
      },
      clearSelection: sel.clearSelection,
      scrollToIndex,
      scrollToOffset,
      activateKey,
      secondaryActivateKey,
      handleKeyDown,
    };
  },
  slots: (slot) => ({
    root: slot<BaseSlotProps, RootPS>({
      state: projectRoot,
      attrs: (s) => ({
        'data-count': String(s.itemKeys.length),
        'data-selection-mode': s.selectionMode,
        'data-scroll-top': String(s.scrollTop),
        ...(s.disabled ? { 'data-disabled': '' } : {}),
        ...(s.readOnly ? { 'data-readonly': '' } : {}),
      }),
    }),
    header: slot<BaseSlotProps, RootPS>({ present: (s) => s.showHeader, state: projectRoot }),
    viewport: slot<BaseSlotProps, RootPS>({
      role: 'listbox',
      focus: 'tab-stop',
      keys: VIRTUAL_LIST_KEYS,
      state: projectRoot,
      attrs: (s, { id }) => ({
        id: `${id}-viewport`,
        'aria-label': s.ariaLabel,
        'aria-orientation': 'vertical',
        ...(s.highlightedKey !== null
          ? { 'aria-activedescendant': `${id}-row-${s.highlightedKey}` }
          : {}),
        ...(s.selectionMode === 'multiple' ? { 'aria-multiselectable': 'true' } : {}),
        ...(s.readOnly ? { 'aria-readonly': 'true' } : {}),
        ...(s.disabled ? { 'aria-disabled': 'true', 'data-disabled': '' } : {}),
        'data-scroll-top': String(s.scrollTop),
        'data-count': String(s.itemKeys.length),
        ...(s.highlightedKey !== null ? { 'data-highlighted-key': s.highlightedKey } : {}),
        'data-selected-count': String(s.selectedKeys.length),
      }),
      on: { keyDown: (ev, { api }) => api.handleKeyDown(ev) },
    }),
    row: slot<RowSlotProps, RowPS>({
      role: 'option',
      props: { value: 'key', index: 'number', disabled: 'boolean' },
      focus: { none: 'Viewport owns active-descendant focus across virtualized off-screen items' },
      press: { none: 'v_virtual_list dispatches list-level on_item_click by key' },
      state: (s, { props }) => projectRow(s, props),
      attrs: (s, { id, props }) => {
        const rs = projectRow(s, props);
        return {
          id: `${id}-row-${props.value}`,
          'aria-selected': rs.selected ? 'true' : 'false',
          'aria-posinset': String(props.index + 1),
          'aria-setsize': String(s.itemKeys.length),
          ...(rs.disabled ? { 'aria-disabled': 'true', 'data-disabled': '' } : {}),
          'data-key': props.value,
          'data-index': String(props.index),
          ...(rs.selected ? { 'data-selected': '' } : {}),
          ...(rs.highlighted ? { 'data-highlighted': '' } : {}),
        };
      },
    }),
    glyph: slot<BaseSlotProps, RowPS>({ role: 'presentation', state: emptyRowPS }),
    title: slot<BaseSlotProps, RowPS>({ state: emptyRowPS }),
    subtitle: slot<BaseSlotProps, RowPS>({ state: emptyRowPS }),
    meta: slot<BaseSlotProps, RowPS>({ state: emptyRowPS }),
    empty: slot<BaseSlotProps, RootPS>({
      role: 'status',
      present: (s) => s.itemKeys.length === 0,
      state: projectRoot,
    }),
  }),
  agent: {
    actions: ['selectKey', 'toggleKey', 'clearSelection', 'scrollToIndex', 'scrollToOffset'],
  },
});

/** Creates an external imperative controller for a `virtual-list` instance. */
export const createVirtualListController = (): VirtualListController =>
  createController<VirtualListApi>();

/** Renders a `virtual-list` component into a GPUI `NativeElement` using the active skin. */
export function renderVirtualList<T = VirtualListItem>(
  context: KitRenderContext | undefined,
  options: VirtualListRenderOptions<T>,
): NativeElement {
  const env = resolveRenderEnvironment(context);
  const density: KitDensity = options.density ?? env.density ?? 'regular';
  const defaultExtent = env.tokens.density[density].rowH;
  const { items } = options;
  const { itemKeys, disabledKeys } = extractItemMeta(items, options.getKey, options.isItemDisabled);
  const gpuiItemSizes: number | number[] =
    options.itemSizes !== undefined
      ? normalizeSizes(options.itemSizes, items.length, defaultExtent)
      : posOr(options.itemExtent, defaultExtent);

  const instance = mountPrimitive(
    virtualListPrimitive,
    {
      ...options,
      itemKeys,
      disabledKeys,
      itemSizes: gpuiItemSizes,
      showHeader: options.showHeader ?? Boolean(options.headerLabel),
    },
    env,
    options.instance,
  );
  const s = instance.getState();
  const shared: Omit<RenderPartOptions, 'part'> = {
    instance,
    context,
    variant: options.variant,
    density,
  };

  const renderRow = (item: T, index: number): NativeElement => {
    const key = itemKeys[index] ?? String(index);
    const live = instance.getState();
    const selected = live.selectedKeys.includes(key);
    const highlighted = live.highlightedKey === key;
    const rowDisabled = live.disabled || live.disabledKeySet.has(key);
    const h =
      typeof gpuiItemSizes === 'number' ? gpuiItemSizes : (gpuiItemSizes[index] ?? defaultExtent);

    if (options.renderItem !== undefined) {
      const customEl = options.renderItem(item, index, {
        key,
        index,
        selected,
        highlighted,
        disabled: rowDisabled,
      });
      return (
        renderPart({
          ...shared,
          part: instance.part('row', { value: key, index, disabled: rowDisabled }),
          container: 'row',
          styleOverride: { height: h },
          children: [customEl],
        }) ?? customEl
      );
    }

    const desc = item as unknown as VirtualListItem;
    const extraStates = collectRowStates(selected, highlighted, rowDisabled);
    const glyphEl = desc.glyph
      ? renderPart({
          ...shared,
          part: instance.part('glyph', { id: key }),
          tone: desc.tone,
          extraStates,
          children: [desc.glyph],
        })
      : null;
    const titleEl = renderPart({
      ...shared,
      part: instance.part('title', { id: key }),
      container: 'div',
      extraStates,
      children: [desc.title],
    });
    const subtitleEl = desc.subtitle
      ? renderPart({
          ...shared,
          part: instance.part('subtitle', { id: key }),
          container: 'div',
          extraStates,
          children: [desc.subtitle],
        })
      : null;
    const metaEl = desc.meta
      ? renderPart({
          ...shared,
          part: instance.part('meta', { id: key }),
          tone: desc.tone,
          extraStates,
          container: 'div',
          children: [desc.meta],
        })
      : null;
    const textCol = v_flex()
      .flex_1()
      .min_w(env.tokens.space.s0)
      .overflow_hidden()
      .children([titleEl, subtitleEl].filter((n): n is NativeElement => n !== null));

    return (
      renderPart({
        ...shared,
        part: instance.part('row', { value: key, index, disabled: rowDisabled }),
        container: 'row',
        tone: desc.tone,
        styleOverride: { height: h },
        children: [glyphEl, textCol, metaEl],
      }) ?? div().id(`${options.id}-row-${key}`)
    );
  };

  const vpChildren: Array<NativeElement | null> = [];
  if (items.length === 0) {
    vpChildren.push(
      renderPart({
        ...shared,
        part: instance.part('empty'),
        container: 'row',
        children: [options.emptyMessage ?? 'No items'],
      }),
    );
  } else {
    const listDomId = `${options.id}-list`;
    let listEl = v_virtual_list(
      listDomId,
      items.length,
      gpuiItemSizes,
      (idx) => itemKeys[idx] ?? String(idx),
      (range) => {
        const out: NativeElement[] = [];
        for (let i = range.start; i < range.end; i += 1) {
          const item = items[i];
          if (item !== undefined) out.push(renderRow(item, i));
        }
        return out;
      },
    ).size_full();
    if (options.scrollHandle != null) listEl = listEl.track_scroll(options.scrollHandle);
    listEl = listEl
      .on_item_click((key, cx) => {
        cx.stop_propagation();
        const rev = instance.store.version();
        if (
          instance.api.activateKey(key, 'pointer') &&
          (instance.store.version() !== rev || options.onItemClick !== undefined)
        ) {
          cx.notify();
        }
      })
      .on_item_secondary_click((key, _ev, cx) => {
        cx.stop_propagation();
        const rev = instance.store.version();
        if (
          instance.api.secondaryActivateKey(key) &&
          (instance.store.version() !== rev || options.onItemSecondaryClick !== undefined)
        ) {
          cx.notify();
        }
      });
    vpChildren.push(listEl);
    if ((options.scrollbar ?? 'visible') === 'visible') {
      vpChildren.push(Scrollbar.vertical(listDomId).absolute().inset_0());
    }
  }

  const headerEl = renderPart({
    ...shared,
    part: instance.part('header'),
    container: 'row',
    children: [
      options.headerLabel !== undefined ? div().child(options.headerLabel) : null,
      div().child(formatReadout(s, computeHeaderWindowBounds(s))),
    ],
  });
  const viewportEl = renderPart({
    ...shared,
    part: instance.part('viewport'),
    container: 'column',
    focused: options.focused,
    styleOverride: { height: s.viewportHeight },
    children: vpChildren,
  });
  return (
    renderPart({
      ...shared,
      part: instance.part('root'),
      container: 'column',
      tooltip: options.tooltip,
      children: [headerEl, viewportEl],
    }) ?? div().id(options.id)
  );
}

function resolveMode(mode: VirtualListSelectionMode | undefined): VirtualListSelectionMode {
  return mode === 'none' || mode === 'multiple' ? mode : 'single';
}

function toSelOpts(
  o: VirtualListOptions,
  mode: VirtualListSelectionMode,
): SelectionBehaviorOptions {
  return {
    mode: mode === 'multiple' ? 'multiple' : 'single',
    selectedKeys: mode === 'none' ? [] : o.selectedKeys,
    defaultSelectedKeys: mode === 'none' ? [] : o.defaultSelectedKeys,
    deselectable: o.deselectable,
    maxSelected: o.maxSelected,
    disabled: o.disabled,
    readOnly: o.readOnly,
    onSelectedKeysChange: o.onSelectedKeysChange,
  };
}

function posOr(n: number | undefined, fallback: number): number {
  return typeof n === 'number' && Number.isFinite(n) && n > 0 ? n : fallback;
}

const KEY_INDEX_CACHE = new WeakMap<readonly string[], ReadonlyMap<string, number>>();

function indexKeys(keys: readonly string[]): ReadonlyMap<string, number> {
  const cached = KEY_INDEX_CACHE.get(keys);
  if (cached !== undefined) {
    return cached;
  }
  const map = new Map<string, number>();
  for (let i = 0; i < keys.length; i += 1) {
    const k = keys[i];
    if (k !== undefined) map.set(k, i);
  }
  KEY_INDEX_CACHE.set(keys, map);
  return map;
}

function pickHighlight(
  keys: readonly string[],
  keyToIndex: ReadonlyMap<string, number>,
  disabled: ReadonlySet<string>,
  explicit: string | null | undefined,
  selected: string | null,
): string | null {
  if (explicit === null) return null;
  if (explicit !== undefined && keyToIndex.has(explicit) && !disabled.has(explicit))
    return explicit;
  if (selected !== null && keyToIndex.has(selected) && !disabled.has(selected)) return selected;
  return keys.find((k) => !disabled.has(k)) ?? null;
}

function findEnabled(s: VirtualListState, from: number, step: 1 | -1): number {
  for (let i = from; i >= 0 && i < s.itemKeys.length; i += step) {
    const k = s.itemKeys[i];
    if (k !== undefined && !s.disabledKeySet.has(k)) return i;
  }
  return -1;
}

function stepPage(
  s: VirtualListState,
  metrics: VirtualWindowMetrics,
  cur: number,
  dir: 1 | -1,
): number {
  const count = s.itemKeys.length;
  const base = dir === 1 ? Math.max(0, cur) : cur < 0 ? count - 1 : cur;
  const targetPx = Math.max(0, (metrics.itemOffsets[base] ?? 0) + dir * s.viewportHeight);
  let idx = Math.max(0, Math.min(count - 1, base + dir));
  while (
    dir === 1
      ? idx < count - 1 && (metrics.itemOffsets[idx] ?? 0) < targetPx
      : idx > 0 && (metrics.itemOffsets[idx] ?? 0) > targetPx
  ) {
    idx += dir;
  }
  const primary = findEnabled(s, idx, dir);
  const next = primary !== -1 ? primary : findEnabled(s, idx, (dir * -1) as 1 | -1);
  return next !== -1 && (cur < 0 || (dir === 1 ? next >= base : next <= base)) ? next : -1;
}

function projectRoot(s: VirtualListState): RootPS {
  return {
    count: s.itemKeys.length,
    selectedCount: s.selectedKeys.length,
    scrollTop: s.scrollTop,
    disabled: s.disabled,
    readOnly: s.readOnly,
  };
}

function projectRow(s: VirtualListState, props: RowSlotProps): RowPS {
  const selected = s.selectedKeys.includes(props.value);
  const highlighted = s.highlightedKey === props.value;
  return {
    selected,
    highlighted,
    active: highlighted,
    disabled: s.disabled || props.disabled === true || s.disabledKeySet.has(props.value),
  };
}

function emptyRowPS(s: VirtualListState): RowPS {
  return { selected: false, highlighted: false, active: false, disabled: s.disabled };
}

const ITEM_META_CACHE = new WeakMap<
  readonly unknown[],
  { readonly itemKeys: readonly string[]; readonly disabledKeys: readonly string[] }
>();

function extractItemMeta<T>(
  items: readonly T[],
  getKey: ((item: T, index: number) => string) | undefined,
  isDisabled: ((item: T, index: number) => boolean) | undefined,
): { readonly itemKeys: readonly string[]; readonly disabledKeys: readonly string[] } {
  if (getKey === undefined && isDisabled === undefined) {
    const cached = ITEM_META_CACHE.get(items as readonly unknown[]);
    if (cached !== undefined) {
      return cached;
    }
  }
  const itemKeys: string[] = [];
  const disabledKeys: string[] = [];
  for (let i = 0; i < items.length; i += 1) {
    const item = items[i];
    if (item === undefined) continue;
    const key =
      getKey !== undefined
        ? getKey(item, i)
        : typeof item === 'object' &&
            item !== null &&
            'key' in item &&
            typeof (item as { key?: unknown }).key === 'string'
          ? (item as { key: string }).key
          : String(i);
    itemKeys.push(key);
    const dis =
      isDisabled !== undefined
        ? isDisabled(item, i)
        : typeof item === 'object' &&
          item !== null &&
          'disabled' in item &&
          (item as { disabled?: unknown }).disabled === true;
    if (dis) disabledKeys.push(key);
  }
  const result = { itemKeys, disabledKeys };
  if (getKey === undefined && isDisabled === undefined) {
    ITEM_META_CACHE.set(items as readonly unknown[], result);
  }
  return result;
}

function normalizeSizes(sizes: readonly number[], count: number, fallback: number): number[] {
  const last = sizes[sizes.length - 1] ?? fallback;
  return Array.from({ length: count }, (_unused, i) => posOr(sizes[i] ?? last, fallback));
}

function collectRowStates(
  selected: boolean,
  highlighted: boolean,
  disabled: boolean,
): readonly ('selected' | 'highlighted' | 'disabled')[] {
  const out: Array<'selected' | 'highlighted' | 'disabled'> = [];
  if (selected) out.push('selected');
  if (highlighted) out.push('highlighted');
  if (disabled) out.push('disabled');
  return out;
}

function computeHeaderWindowBounds(s: VirtualListState): {
  readonly start: number;
  readonly end: number;
} {
  const count = s.itemKeys.length;
  if (count === 0) return { start: 0, end: 0 };
  if (typeof s.itemSizes === 'number') {
    const extent = Math.max(1, s.itemSizes);
    const viewportH = Math.max(1, s.viewportHeight);
    const firstVisible = Math.min(count - 1, Math.floor(Math.max(0, s.scrollTop) / extent));
    const lastVisible = Math.min(count, Math.ceil((Math.max(0, s.scrollTop) + viewportH) / extent));
    const start = Math.max(0, firstVisible - s.overscan);
    const end = Math.min(count, Math.max(start + 1, lastVisible + s.overscan));
    return { start, end };
  }
  const full = computeVirtualWindow({
    count,
    itemSizes: s.itemSizes,
    scrollTop: s.scrollTop,
    viewportHeight: s.viewportHeight,
    overscan: s.overscan,
  });
  return { start: full.start, end: full.end };
}

function formatReadout(
  s: VirtualListState,
  bounds: { readonly start: number; readonly end: number },
): string {
  const total = s.itemKeys.length;
  if (total === 0) return '0 items';
  const idx = s.highlightedKey !== null ? (s.keyToIndex.get(s.highlightedKey) ?? -1) : -1;
  const pos = idx >= 0 ? `row ${idx + 1}/${total}` : `${total} items`;
  return `${pos} · ${s.selectedKeys.length} selected · window ${bounds.start + 1}-${bounds.end}`;
}
