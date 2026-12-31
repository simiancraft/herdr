/**
 * Headless `tree` primitive and GPUI adapter renderer.
 *
 * Reuses `behaviors/tree.ts` (`flattenVisibleTree`, `findTreeAncestry`,
 * `resolveTreeKeyAction`), `behaviors/selection.ts` (`createSelection`), and
 * `behaviors/typeahead.ts` (`createTypeahead`) for in-place branch expansion,
 * WAI-ARIA APG roving keyboard navigation, single and multiple selection, and
 * a persistent ancestry inspection bar (`ancestryBar`) that keeps the selected
 * node's full ancestor trail and detail readout even when collapsed.
 */

import { type Context, div, type KeyEvent, type NativeElement, svg } from 'gpui-kit';
import { formatPartAddress } from '../../adapter/host.ts';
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
  type SelectionBehavior,
  type SelectionBehaviorOptions,
  type SelectionMode,
  type SelectionStateSlice,
  syncSelectionState,
} from '../../behaviors/selection.ts';
import {
  type FlattenedTreeNode,
  findTreeAncestry,
  flattenVisibleTree,
  resolveTreeKeyAction,
  type TreeNodeInput,
} from '../../behaviors/tree.ts';
import { createTypeahead } from '../../behaviors/typeahead.ts';
import {
  type BaseSlotProps,
  definePrimitive,
  type KitKeyEvent,
  type KitPressEvent,
  type PrimitiveBaseOptions,
} from '../../define-primitive.ts';
import type { HandledKey } from '../../roles.ts';
import type { KitDensity, KitTone } from '../../skins/contract.ts';
import {
  type ChangeDetails,
  type ChangeDispatchOptions,
  type ControllerHandle,
  createChange,
  createController,
  sameStateValue,
} from '../../store.ts';

type TreeExpansionReason =
  'branch-key' | 'chevron-press' | 'item-press' | 'expand-all' | 'collapse-all' | 'imperative';

export interface TreeNode extends TreeNodeInput {
  readonly children?: readonly TreeNode[] | undefined;
  readonly glyphIcon?: string | undefined;
  readonly glyphText?: string | undefined;
  readonly glyphZone?: NativeElement | null | undefined;
  readonly detailZone?: NativeElement | null | undefined;
  readonly ariaLabel?: string | undefined;
  readonly tooltip?: string | undefined;
  readonly focused?: boolean | undefined;
}

interface TreeItemSlotProps extends BaseSlotProps {
  readonly value: string;
  readonly label: string;
  readonly level: number;
  readonly posInSet: number;
  readonly setSize: number;
  readonly isBranch: boolean;
  readonly isExpanded: boolean;
  readonly disabled: boolean;
  readonly ariaLabel?: string | undefined;
  readonly hasGlyph?: boolean | undefined;
  readonly hasDetail?: boolean | undefined;
}

interface TreeStoreState extends SelectionStateSlice {
  readonly nodes: readonly TreeNode[];
  readonly selectionMode: SelectionMode;
  readonly expandedKeys: readonly string[];
  readonly focusedKey: string | null;
  readonly showAncestry: boolean;
  readonly expandOnClick: boolean;
  readonly typeaheadTimeoutMs: number | undefined;
  readonly ariaLabel: string | undefined;
  readonly ariaLabelledBy: string | undefined;
}

type RootPS = Pick<TreeStoreState, 'selectionMode' | 'showAncestry' | 'disabled' | 'readOnly'>;
type ItemPS = Readonly<
  Record<'selected' | 'active' | 'focused' | 'open' | 'disabled' | 'readOnly', boolean>
>;
type ExpandDispatch = ChangeDispatchOptions<TreeExpansionReason>;

interface TreeApi extends SelectionBehavior {
  readonly getExpandedKeys: () => readonly string[];
  readonly isExpanded: (id: string) => boolean;
  readonly getVisibleNodes: () => readonly FlattenedTreeNode[];
  readonly getAncestry: (
    targetId?: string | null,
  ) => { readonly ids: readonly string[]; readonly labels: readonly string[] } | null;
  readonly getInspectedId: () => string | null;
  readonly expand: (id: string, details?: ExpandDispatch) => boolean;
  readonly collapse: (id: string, details?: ExpandDispatch) => boolean;
  readonly toggleExpanded: (id: string, details?: ExpandDispatch) => boolean;
  readonly expandAll: (details?: ExpandDispatch) => boolean;
  readonly collapseAll: (details?: ExpandDispatch) => boolean;
  readonly activeTabStop: (snapshot?: TreeStoreState) => string | null;
  readonly tabIndexFor: (snapshot: TreeStoreState, id: string, ownDisabled?: boolean) => 0 | -1;
  readonly focusItem: (id: string) => string | null;
  readonly handleItemFocus: (id: string) => void;
  readonly handleItemPress: (id: string, event?: KitPressEvent) => void;
  readonly handleKeyDown: (event: KitKeyEvent, fromKey?: string, nowMs?: number) => boolean;
  readonly resetTypeahead: () => void;
  readonly onFocusRequest: (listener: (targetKey: string) => void) => () => void;
}

type TreeController = ControllerHandle<TreeApi>;

interface TreePrimitiveOptions
  extends PrimitiveBaseOptions,
    Omit<SelectionBehaviorOptions, 'mode'> {
  readonly nodes: readonly TreeNode[];
  readonly selectionMode?: SelectionMode | undefined;
  readonly expandedKeys?: readonly string[] | undefined;
  readonly defaultExpandedKeys?: readonly string[] | undefined;
  readonly onExpandedKeysChange?:
    | ((keys: readonly string[], details: ChangeDetails<TreeExpansionReason>) => void)
    | undefined;
  readonly showAncestry?: boolean | undefined;
  readonly expandOnClick?: boolean | undefined;
  readonly typeaheadTimeoutMs?: number | undefined;
  readonly ariaLabel?: string | undefined;
  readonly ariaLabelledBy?: string | undefined;
  readonly controller?: TreeController | undefined;
}

export interface TreeOptions extends Omit<TreePrimitiveOptions, 'id'> {
  readonly id: string;
  readonly ancestryEmptyLabel?: string | undefined;
  readonly emptyLabel?: string | undefined;
  readonly emptyZone?: NativeElement | null | undefined;
  readonly variant?: 'glass' | 'surface' | undefined;
  readonly density?: KitDensity | undefined;
  readonly tone?: KitTone | undefined;
  readonly instance?: ReturnType<typeof treePrimitive.create> | undefined;
}

const TREE_KEYS: readonly HandledKey[] = [
  'ArrowDown',
  'ArrowUp',
  'ArrowRight',
  'ArrowLeft',
  'Home',
  'End',
  'Enter',
  'Space',
  'typeahead',
];

const ITEM_PROPS = {
  value: 'string',
  label: 'string',
  level: 'number',
  posInSet: 'number',
  setSize: 'number',
  isBranch: 'boolean',
  isExpanded: 'boolean',
  disabled: 'boolean',
  ariaLabel: 'string',
  hasGlyph: 'boolean',
  hasDetail: 'boolean',
} as const;

const KEY_ALIASES: Readonly<Record<string, string>> = {
  up: 'ArrowUp',
  arrowup: 'ArrowUp',
  down: 'ArrowDown',
  arrowdown: 'ArrowDown',
  left: 'ArrowLeft',
  arrowleft: 'ArrowLeft',
  right: 'ArrowRight',
  arrowright: 'ArrowRight',
  home: 'Home',
  end: 'End',
  enter: 'Enter',
  return: 'Enter',
  space: 'Space',
  ' ': 'Space',
};

const focusSyncCleanup = new WeakMap<object, () => void>();

export const treePrimitive = definePrimitive({
  name: 'tree',
  options: {
    nodes: 'list',
    selectionMode: 'string',
    selectedKeys: 'list',
    defaultSelectedKeys: 'list',
    deselectable: 'boolean',
    maxSelected: 'number',
    disabled: 'boolean',
    readOnly: 'boolean',
    onSelectedKeysChange: 'callback',
    expandedKeys: 'list',
    defaultExpandedKeys: 'list',
    onExpandedKeysChange: 'callback',
    showAncestry: 'boolean',
    expandOnClick: 'boolean',
    typeaheadTimeoutMs: 'number',
    ariaLabel: 'string',
    ariaLabelledBy: 'string',
    controller: 'value',
  },
  state: (o: TreePrimitiveOptions): TreeStoreState => {
    const selectionMode: SelectionMode = o.selectionMode === 'multiple' ? 'multiple' : 'single';
    return {
      ...initialSelectionState(toSelOpts(o, selectionMode)),
      ...syncTreeFields(o, selectionMode),
      expandedKeys: normalizeKeys(o.expandedKeys ?? o.defaultExpandedKeys ?? []),
      focusedKey: null,
    };
  },
  controlled: ['selectedKeys', 'expandedKeys'],
  sync: (o: TreePrimitiveOptions, prev: TreeStoreState): Partial<TreeStoreState> => {
    const selectionMode: SelectionMode = o.selectionMode === 'multiple' ? 'multiple' : 'single';
    const nextExp =
      o.expandedKeys !== undefined ? normalizeKeys(o.expandedKeys) : prev.expandedKeys;
    return {
      ...syncSelectionState(toSelOpts(o, selectionMode)),
      ...syncTreeFields(o, selectionMode),
      ...(o.expandedKeys !== undefined && !sameStateValue(prev.expandedKeys, nextExp)
        ? { expandedKeys: nextExp }
        : {}),
    };
  },
  api: (ctx): TreeApi => {
    const sel = createSelection<TreePrimitiveOptions, TreeStoreState>(ctx);
    const change = createChange(ctx);
    const typeahead = createTypeahead({ timeoutMs: ctx.options().typeaheadTimeoutMs });
    const focusListeners = new Set<(targetKey: string) => void>();
    ctx.onDestroy(() => focusListeners.clear());

    const getExpandedKeys = (): readonly string[] => change.latest('expandedKeys');
    const getVisibleNodes = (snap?: TreeStoreState): FlattenedTreeNode[] => {
      const s = snap ?? ctx.store.get();
      return flattenVisibleTree(s.nodes, new Set(snap ? snap.expandedKeys : getExpandedKeys()));
    };
    const setFocus = (id: string, emit = false): void => {
      ctx.store.set({ focusedKey: id, highlightedKey: id });
      if (emit) for (const fn of focusListeners) fn(id);
    };
    const activeTabStop = (s: TreeStoreState = ctx.store.get()): string | null => {
      if (s.disabled) return null;
      const enabled = getVisibleNodes(s).filter((n) => !n.disabled);
      if (enabled.length === 0) return null;
      for (const candidate of [s.focusedKey, s.highlightedKey, s.selectedKeys[0]]) {
        if (candidate && enabled.some((n) => n.id === candidate)) return candidate;
      }
      return enabled[0]?.id ?? null;
    };
    const findMeta = (id: string) => {
      const s = ctx.store.get();
      return s.disabled ? null : findNodeInfo(s.nodes, id, false);
    };
    const expand = (id: string, details?: ExpandDispatch): boolean => {
      const info = findMeta(id);
      if (!info || info.disabled || (info.node.children?.length ?? 0) === 0) return false;
      const cur = getExpandedKeys();
      return cur.includes(id)
        ? false
        : change('expandedKeys', [...cur, id], {
            reason: details?.reason ?? 'imperative',
            source: details?.source,
          });
    };
    const collapse = (id: string, details?: ExpandDispatch): boolean => {
      const info = findMeta(id);
      if (!info || info.disabled) return false;
      const cur = getExpandedKeys();
      return cur.includes(id)
        ? change(
            'expandedKeys',
            cur.filter((k) => k !== id),
            { reason: details?.reason ?? 'imperative', source: details?.source },
          )
        : false;
    };
    const toggleExpanded = (id: string, details?: ExpandDispatch): boolean =>
      getExpandedKeys().includes(id) ? collapse(id, details) : expand(id, details);

    const handleItemPress = (id: string, ev?: KitPressEvent): void => {
      const info = findMeta(id);
      if (!info || info.disabled) return;
      typeahead.reset();
      setFocus(id);
      const source = ev?.source ?? 'pointer';
      sel.toggleKey(id, { reason: source === 'keyboard' ? 'item-key' : 'item-press', source });
      if (
        source === 'pointer' &&
        ctx.store.get().expandOnClick &&
        (info.node.children?.length ?? 0) > 0
      ) {
        toggleExpanded(id, { reason: 'item-press', source: 'pointer' });
      }
    };

    const handleKeyDown = (ev: KitKeyEvent, fromKey?: string, nowMs?: number): boolean => {
      const s = ctx.store.get();
      if (s.disabled || ev.modifiers.control || ev.modifiers.alt || ev.modifiers.platform)
        return false;
      const visible = getVisibleNodes();
      const origin = fromKey ?? s.focusedKey ?? s.highlightedKey ?? activeTabStop(s);
      if (visible.length === 0 || origin === null) return false;

      const action = resolveTreeKeyAction(visible, origin, ev.key);
      if (action.kind !== 'none') {
        ev.stopPropagation();
        typeahead.reset();
        if (action.kind === 'focus') setFocus(action.id, true);
        else if (action.kind === 'expand') {
          setFocus(action.id);
          expand(action.id, { reason: 'branch-key', source: 'keyboard' });
        } else if (action.kind === 'collapse') {
          setFocus(action.id);
          collapse(action.id, { reason: 'branch-key', source: 'keyboard' });
        } else if (!ev.isHeld) {
          setFocus(action.id);
          sel.toggleKey(action.id, { reason: 'item-key', source: 'keyboard' });
        }
        return true;
      }

      const candidates = visible.map((n) => ({ key: n.id, text: n.label, disabled: n.disabled }));
      const matched = typeahead.matchFromEvent(ev, candidates, origin, nowMs);
      if (matched === null) return false;
      ev.stopPropagation();
      setFocus(matched, true);
      return true;
    };

    const getInspectedId = (): string | null => {
      const s = ctx.store.get();
      return sel.getPrimaryValue() ?? s.focusedKey ?? s.highlightedKey ?? activeTabStop(s);
    };

    return {
      ...sel,
      getExpandedKeys,
      isExpanded: (id) => getExpandedKeys().includes(id),
      getVisibleNodes,
      getAncestry: (targetId) => {
        const id = targetId !== undefined ? targetId : getInspectedId();
        return id !== null ? findTreeAncestry(ctx.store.get().nodes, id) : null;
      },
      getInspectedId,
      expand,
      collapse,
      toggleExpanded,
      expandAll: (d) =>
        ctx.store.get().disabled
          ? false
          : change('expandedKeys', collectEnabledBranches(ctx.store.get().nodes, false), {
              reason: d?.reason ?? 'expand-all',
              source: d?.source,
            }),
      collapseAll: (d) =>
        ctx.store.get().disabled
          ? false
          : change('expandedKeys', [], { reason: d?.reason ?? 'collapse-all', source: d?.source }),
      activeTabStop,
      tabIndexFor: (snap, id, ownDisabled = false) =>
        snap.disabled || ownDisabled ? -1 : activeTabStop(snap) === id ? 0 : -1,
      focusItem: (id) => {
        if (
          !getVisibleNodes().some((n) => n.id === id && !n.disabled) ||
          ctx.store.get().disabled
        ) {
          return null;
        }
        setFocus(id, true);
        return id;
      },
      handleItemFocus: (id) => {
        const info = findMeta(id);
        if (info && !info.disabled) setFocus(id);
      },
      handleItemPress,
      handleKeyDown,
      resetTypeahead: () => typeahead.reset(),
      onFocusRequest: (fn) => {
        focusListeners.add(fn);
        return () => focusListeners.delete(fn);
      },
    };
  },
  slots: (slot) => {
    const itemSub = { props: ITEM_PROPS, state: projectItemState } as const;
    return {
      root: slot<BaseSlotProps, RootPS>({
        state: projectRootState,
        attrs: (s, { api }) => ({
          'data-selection-mode': s.selectionMode,
          'data-visible-count': String(api.getVisibleNodes().length),
          ...(s.disabled ? { 'data-disabled': '' } : {}),
          ...(s.readOnly ? { 'data-readonly': '' } : {}),
        }),
      }),
      ancestryBar: slot<BaseSlotProps, RootPS>({
        present: (s) => s.showAncestry,
        state: projectRootState,
        attrs: (_s, { api }) => {
          const id = api.getInspectedId();
          const anc = api.getAncestry(id);
          return {
            ...(id !== null ? { 'data-inspected-id': id } : {}),
            ...(anc !== null ? { 'data-depth': String(anc.ids.length) } : {}),
          };
        },
      }),
      ancestryTrail: slot<BaseSlotProps, RootPS>({
        present: (s) => s.showAncestry,
        state: projectRootState,
      }),
      ancestryDetail: slot<BaseSlotProps, RootPS>({
        present: (s) => s.showAncestry,
        state: projectRootState,
      }),
      tree: slot<BaseSlotProps, RootPS>({
        role: 'tree',
        keys: TREE_KEYS,
        state: projectRootState,
        on: {
          keyDown: (ev, { api }) => {
            api.handleKeyDown(ev);
          },
        },
        attrs: (s) => ({
          'aria-orientation': 'vertical',
          ...(s.selectionMode === 'multiple' ? { 'aria-multiselectable': 'true' } : {}),
          ...(s.ariaLabel
            ? { 'aria-label': s.ariaLabel }
            : !s.ariaLabelledBy
              ? { 'aria-label': 'Tree' }
              : {}),
          ...(s.ariaLabelledBy ? { 'aria-labelledby': s.ariaLabelledBy } : {}),
          ...(s.disabled ? { 'aria-disabled': 'true', 'data-disabled': '' } : {}),
          ...(s.readOnly ? { 'data-readonly': '' } : {}),
        }),
      }),
      item: slot<TreeItemSlotProps, ItemPS>({
        role: 'treeitem',
        focus: 'roving',
        keys: TREE_KEYS,
        ...itemSub,
        on: {
          keyDown: (ev, { key, props, api }) => {
            if (!props.disabled) api.handleKeyDown(ev, key);
          },
          focus: ({ key, props, api }) => {
            if (!props.disabled) api.handleItemFocus(key);
          },
        },
        press: ({ key, props, api }, ev) => {
          if (!props.disabled) api.handleItemPress(key, ev);
        },
        attrs: (s, { id, key, props, api }) => {
          const selected = api.isSelected(key);
          const disabled = s.disabled || props.disabled;
          return {
            id: `${id}-item-${sanitizeKey(key)}`,
            tabindex: String(api.tabIndexFor(s, key, disabled)),
            'aria-level': String(props.level),
            'aria-posinset': String(props.posInSet),
            'aria-setsize': String(props.setSize),
            ...(props.isBranch ? { 'aria-expanded': props.isExpanded ? 'true' : 'false' } : {}),
            'aria-selected': selected ? 'true' : 'false',
            ...(disabled ? { 'aria-disabled': 'true', 'data-disabled': '' } : {}),
            ...(s.readOnly ? { 'data-readonly': '' } : {}),
            ...(selected ? { 'data-selected': '' } : {}),
            ...(s.highlightedKey === key ? { 'data-active': '', 'data-highlighted': '' } : {}),
            ...(props.isBranch ? { 'data-branch': '' } : { 'data-leaf': '' }),
            'data-level': String(props.level),
            ...(props.ariaLabel ? { 'aria-label': props.ariaLabel } : {}),
          };
        },
      }),
      chevron: slot<TreeItemSlotProps, ItemPS>({
        role: 'presentation',
        ...itemSub,
        press: ({ key, props, api }, ev) => {
          if (props.disabled) return;
          if (props.isBranch)
            api.toggleExpanded(key, { reason: 'chevron-press', source: 'pointer' });
          else api.handleItemPress(key, ev);
        },
      }),
      glyph: slot<TreeItemSlotProps, ItemPS>({
        role: 'presentation',
        ...itemSub,
        present: (_s, { props }) => props.hasGlyph === true,
      }),
      label: slot<TreeItemSlotProps, ItemPS>(itemSub),
      detail: slot<TreeItemSlotProps, ItemPS>({
        ...itemSub,
        present: (_s, { props }) => props.hasDetail === true,
      }),
      empty: slot<BaseSlotProps, RootPS>({
        role: 'status',
        present: (_s, { api }) => api.getVisibleNodes().length === 0,
        state: projectRootState,
      }),
    };
  },
  agent: {
    actions: [
      'selectKey',
      'toggleKey',
      'clearSelection',
      'expand',
      'collapse',
      'toggleExpanded',
      'expandAll',
      'collapseAll',
      'focusItem',
    ],
  },
});

/** Creates an external imperative controller for a `tree` instance. */
export const createTreeController = (): TreeController => createController<TreeApi>();

/** Renders a `tree` component into a GPUI `NativeElement` using the active skin. */
export function renderTree(
  context: KitRenderContext | undefined,
  options: TreeOptions,
): NativeElement {
  const env = resolveRenderEnvironment(context);
  const density: KitDensity = options.density ?? env.density ?? 'regular';
  const {
    ancestryEmptyLabel,
    emptyLabel,
    emptyZone,
    variant,
    density: _d,
    tone,
    instance: ext,
    ...primOpts
  } = options;
  const instance = mountPrimitive(treePrimitive, primOpts, env, ext);

  focusSyncCleanup.get(instance)?.();
  if (env.host !== undefined) {
    const host = env.host;
    focusSyncCleanup.set(
      instance,
      instance.api.onFocusRequest((targetKey) => {
        const addr = formatPartAddress(instance.id, 'item', targetKey);
        host.focusPart(addr);
        host.recordInteraction(addr, 'keyboard');
      }),
    );
  }

  const s = instance.getState();
  const visible = instance.api.getVisibleNodes();
  const nodeLookup = indexTreeNodes(s.nodes);
  const shared = { instance, context, variant, tone, density };
  const paint = (
    part: RenderPartOptions['part'],
    extra?: Omit<RenderPartOptions, 'instance' | 'part'>,
  ) => renderPart({ ...shared, part, ...extra });

  const baseInset = env.tokens.density[density].rowInsetX;
  const indentStep = density === 'compact' ? env.tokens.space.s12 : env.tokens.space.s16;

  const rowEls = visible.map((flat) => {
    const raw = nodeLookup.get(flat.id);
    const glyphNode =
      raw?.glyphZone ??
      (raw?.glyphIcon
        ? svg(raw.glyphIcon).size(env.tokens.density[density].glyph)
        : raw?.glyphText);
    const detailNode = raw?.detailZone ?? flat.detail;
    const slotProps: TreeItemSlotProps = {
      value: flat.id,
      label: flat.label,
      level: flat.level,
      posInSet: flat.posInSet,
      setSize: flat.setSize,
      isBranch: flat.isBranch,
      isExpanded: flat.isExpanded,
      disabled: s.disabled || flat.disabled,
      ariaLabel: raw?.ariaLabel,
      hasGlyph: Boolean(glyphNode),
      hasDetail: detailNode !== undefined && detailNode !== '',
    };
    return paint(instance.part('item', slotProps), {
      container: 'row',
      focused: raw?.focused,
      tooltip: raw?.tooltip,
      notifyOnActivation: true,
      styleOverride: { padding: { left: baseInset + indentStep * (flat.level - 1) } },
      children: [
        paint(instance.part('chevron', slotProps), {
          container: 'row',
          variant: flat.isBranch ? 'branch' : 'leaf',
          notifyOnActivation: true,
          glyphOrientation: flat.isBranch ? (flat.isExpanded ? 'down' : 'right') : undefined,
          children: flat.isBranch ? undefined : [],
        }),
        paint(instance.part('glyph', slotProps), {
          container: 'row',
          children: glyphNode ? [glyphNode] : [],
        }),
        paint(instance.part('label', slotProps), { children: [flat.label] }),
        paint(instance.part('detail', slotProps), {
          container: 'row',
          children: detailNode !== undefined ? [detailNode] : [],
        }),
      ],
    });
  });

  const treePart = instance.part('tree');
  const treeEl = paint(treePart, {
    container: 'column',
    notifyOnActivation: true,
    children: [
      ...rowEls,
      paint(instance.part('empty'), {
        container: 'row',
        children: [emptyZone ?? emptyLabel ?? 'No items in tree'],
      }),
    ],
  });
  if (treeEl !== null) {
    treeEl.on_key_down((keyEv: KeyEvent, cx: Context) => {
      const kitEv = toTreeKeyEvent(keyEv, cx);
      const revBefore = instance.store.version();
      const prevFocused = instance.getState().focusedKey;
      treePart.onKeyDown?.(kitEv);
      const nextFocused = instance.getState().focusedKey;
      if (nextFocused !== null && nextFocused !== prevFocused) {
        const addr = formatPartAddress(instance.id, 'item', nextFocused);
        env.host?.focusPart(addr, cx);
        env.host?.recordInteraction(addr, 'keyboard');
      }
      if (
        (instance.store.version() !== revBefore || kitEv.isPropagationStopped()) &&
        typeof cx.notify === 'function'
      ) {
        cx.notify();
      }
    });
  }

  const inspectedId = instance.api.getInspectedId();
  const ancestry = instance.api.getAncestry(inspectedId);
  const detailText = buildAncestryDetail(
    inspectedId !== null ? nodeLookup.get(inspectedId)?.detail : undefined,
    ancestry?.ids.length,
    s.selectionMode,
    s.selectedKeys.length,
  );
  const ancestryBarEl = paint(instance.part('ancestryBar'), {
    container: 'row',
    children: [
      paint(instance.part('ancestryTrail'), {
        container: 'row',
        children: buildAncestryTrail(
          ancestry?.labels,
          ancestryEmptyLabel ?? 'No node selected',
          env.tokens.colors.foreground,
          env.tokens.colors.soft,
        ),
      }),
      detailText.length > 0
        ? paint(instance.part('ancestryDetail'), { container: 'row', children: [detailText] })
        : null,
    ],
  });

  return (
    paint(instance.part('root'), { container: 'column', children: [ancestryBarEl, treeEl] }) ??
    div().id(options.id)
  );
}

function toSelOpts(o: TreePrimitiveOptions, mode: SelectionMode): SelectionBehaviorOptions {
  return {
    mode,
    selectedKeys: o.selectedKeys,
    defaultSelectedKeys: o.defaultSelectedKeys,
    deselectable: o.deselectable,
    maxSelected: o.maxSelected,
    disabled: o.disabled,
    readOnly: o.readOnly,
    onSelectedKeysChange: o.onSelectedKeysChange,
  };
}

function syncTreeFields(o: TreePrimitiveOptions, selectionMode: SelectionMode) {
  return {
    nodes: o.nodes,
    selectionMode,
    showAncestry: o.showAncestry !== false,
    expandOnClick: o.expandOnClick !== false,
    typeaheadTimeoutMs: o.typeaheadTimeoutMs,
    ariaLabel: o.ariaLabel,
    ariaLabelledBy: o.ariaLabelledBy,
  };
}

function normalizeKeys(raw: readonly string[]): string[] {
  return [...new Set(raw.filter((k) => k.length > 0))];
}

function findNodeInfo(
  nodes: readonly TreeNode[],
  targetId: string,
  parentDisabled: boolean,
): { readonly node: TreeNode; readonly disabled: boolean } | null {
  for (const node of nodes) {
    const disabled = parentDisabled || node.disabled === true;
    if (node.id === targetId) return { node, disabled };
    if (node.children?.length) {
      const match = findNodeInfo(node.children, targetId, disabled);
      if (match !== null) return match;
    }
  }
  return null;
}

function collectEnabledBranches(nodes: readonly TreeNode[], parentDisabled: boolean): string[] {
  const out: string[] = [];
  for (const node of nodes) {
    const disabled = parentDisabled || node.disabled === true;
    if (!disabled && node.children?.length) {
      out.push(node.id, ...collectEnabledBranches(node.children, disabled));
    }
  }
  return out;
}

function indexTreeNodes(nodes: readonly TreeNode[]): Map<string, TreeNode> {
  const map = new Map<string, TreeNode>();
  const walk = (list: readonly TreeNode[]): void => {
    for (const node of list) {
      map.set(node.id, node);
      if (node.children?.length) walk(node.children);
    }
  };
  walk(nodes);
  return map;
}

function buildAncestryTrail(
  labels: readonly string[] | undefined,
  emptyFallback: string,
  fg: ReturnType<typeof resolveRenderEnvironment>['tokens']['colors']['foreground'],
  soft: ReturnType<typeof resolveRenderEnvironment>['tokens']['colors']['soft'],
): Array<NativeElement | string> {
  if (!labels?.length) return [emptyFallback];
  const out: Array<NativeElement | string> = [];
  for (let i = 0; i < labels.length; i += 1) {
    const seg = labels[i];
    if (seg === undefined) continue;
    const isLast = i === labels.length - 1;
    out.push(
      div()
        .text_color(isLast ? fg : soft)
        .child(seg),
    );
    if (!isLast) out.push(div().text_color(soft).child(' › '));
  }
  return out;
}

function buildAncestryDetail(
  detail: string | undefined,
  depth: number | undefined,
  mode: SelectionMode,
  selectedCount: number,
): string {
  const parts: string[] = [];
  if (detail) parts.push(detail);
  else if (depth !== undefined) parts.push(`L${depth}`);
  if (mode === 'multiple' && selectedCount > 1) parts.push(`${selectedCount} selected`);
  return parts.join(' · ');
}

function projectRootState(s: TreeStoreState): RootPS {
  return {
    selectionMode: s.selectionMode,
    showAncestry: s.showAncestry,
    disabled: s.disabled,
    readOnly: s.readOnly,
  };
}

function projectItemState(
  s: TreeStoreState,
  ctx: { readonly key: string; readonly props: TreeItemSlotProps; readonly api: TreeApi },
): ItemPS {
  return {
    selected: ctx.api.isSelected(ctx.key),
    active: s.highlightedKey === ctx.key,
    focused: s.focusedKey === ctx.key,
    open: ctx.props.isBranch && ctx.props.isExpanded,
    disabled: s.disabled || ctx.props.disabled,
    readOnly: s.readOnly,
  };
}

function toTreeKeyEvent(ev: KeyEvent, cx: Context): KitKeyEvent {
  let stopped = false;
  return {
    key: KEY_ALIASES[ev.key.toLowerCase()] ?? ev.key,
    keystroke: ev.keystroke,
    keyChar: ev.key_char,
    isHeld: ev.is_held === true,
    modifiers: {
      shift: ev.modifiers?.shift === true,
      control: ev.modifiers?.control === true,
      alt: ev.modifiers?.alt === true,
      platform: ev.modifiers?.platform === true,
    },
    stopPropagation: () => {
      stopped = true;
      cx.stop_propagation();
    },
    isPropagationStopped: () => stopped,
  };
}

function sanitizeKey(raw: string): string {
  return raw.replace(/[^A-Za-z0-9_-]/g, '_');
}
