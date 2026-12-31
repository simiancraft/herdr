/**
 * Headless `breadcrumb` primitive and GPUI adapter renderer.
 *
 * Models a hierarchical ancestor trail (`role="navigation"`, `role="list"`, and
 * `role="listitem"`) with soft interactive ancestor links, decorative 12px muted
 * chevrons, a current subject (`aria-current="page"`) with no trailing chevron,
 * and middle-ancestor collapsing under `maxItems` pressure.
 */

import { div, type NativeElement } from 'gpui-kit';
import {
  type KitRenderContext,
  mountPrimitive,
  renderPart,
  resolveRenderEnvironment,
} from '../../adapter/render-part.ts';
import {
  type BaseSlotProps,
  definePrimitive,
  type PrimitiveBaseOptions,
} from '../../define-primitive.ts';
import type { KitDensity } from '../../skins/contract.ts';

export interface BreadcrumbItem {
  readonly id: string;
  readonly label: string;
  readonly onPress?: (() => void) | undefined;
  readonly disabled?: boolean | undefined;
  readonly current?: boolean | undefined;
  readonly focused?: boolean | undefined;
  readonly tooltip?: string | undefined;
}

type ResolvedItem = BreadcrumbItem & {
  readonly disabled: boolean;
  readonly current: boolean;
  readonly focused: boolean;
};

type TrailEntry =
  | { readonly kind: 'item'; readonly item: ResolvedItem }
  | { readonly kind: 'ellipsis'; readonly id: string; readonly tooltip: string };

interface BreadcrumbOptions extends PrimitiveBaseOptions {
  readonly items: readonly BreadcrumbItem[];
  readonly maxItems?: number | undefined;
  readonly ariaLabel?: string | undefined;
  readonly onSelect?: ((item: BreadcrumbItem) => void) | undefined;
}

interface BreadcrumbRenderOptions extends BreadcrumbOptions {
  readonly id: string;
  readonly density?: KitDensity | undefined;
  readonly instance?: BreadcrumbPrimitiveInstance | undefined;
}

interface BreadcrumbStoreState {
  readonly ariaLabel: string;
  readonly visibleCount: number;
  readonly collapsedCount: number;
  readonly collapsedTooltip: string;
  readonly lastActivatedId: string | null;
  readonly activationCount: number;
}

type NodeSlotProps = BaseSlotProps & { readonly id: string; readonly disabled?: boolean };
type ItemSlotProps = NodeSlotProps & { readonly current?: boolean; readonly collapsed?: boolean };
type DividerSlotProps = BaseSlotProps & { readonly id: string; readonly isLast?: boolean };

const DIVIDER_CHEVRON = '›';
const ELLIPSIS_GLYPH = '…';
const NODE_SCHEMA = { id: 'string', disabled: 'boolean' } as const;

export const breadcrumbPrimitive = definePrimitive({
  name: 'breadcrumb',
  options: { items: 'list', maxItems: 'number', ariaLabel: 'string', onSelect: 'callback' },
  state: (options: BreadcrumbOptions): BreadcrumbStoreState => ({
    ...syncTrailState(options),
    lastActivatedId: null,
    activationCount: 0,
  }),
  sync: (options: BreadcrumbOptions): Partial<BreadcrumbStoreState> => syncTrailState(options),
  api: (context) => {
    const readTrail = () => resolveTrail(context.options().items, context.options().maxItems);
    return {
      getItems: () => readTrail().resolvedItems,
      getVisibleEntries: () => readTrail().entries,
      getCollapsedItems: () => readTrail().collapsedItems,
      getLastActivatedId: () => context.store.get().lastActivatedId,
      activate: (itemId: string): boolean => {
        const opts = context.options();
        const resolved = readTrail().resolvedItems.find((entry) => entry.id === itemId);
        const rawItem = opts.items.find((entry) => entry.id === itemId);
        if (!(resolved && rawItem) || resolved.disabled || resolved.current) return false;
        const prev = context.store.get();
        context.store.set({
          lastActivatedId: rawItem.id,
          activationCount: prev.activationCount + 1,
        });
        rawItem.onPress?.();
        opts.onSelect?.(rawItem);
        return true;
      },
    };
  },
  slots: (slot) => ({
    root: slot<BaseSlotProps, BreadcrumbStoreState>({
      role: 'navigation',
      state: (s) => s,
      attrs: (s) => ({
        'aria-label': s.ariaLabel,
        ...(s.collapsedCount > 0 ? { 'data-collapsed': '' } : {}),
      }),
    }),
    list: slot<BaseSlotProps, BreadcrumbStoreState>({
      role: 'list',
      state: (s) => s,
      attrs: (s) => ({ 'data-count': String(s.visibleCount) }),
    }),
    item: slot<
      ItemSlotProps,
      { readonly current: boolean; readonly disabled: boolean; readonly collapsed: boolean }
    >({
      role: 'listitem',
      props: { id: 'string', current: 'boolean', disabled: 'boolean', collapsed: 'boolean' },
      state: (_s, { props }) => ({
        current: props.current === true,
        disabled: props.disabled === true,
        collapsed: props.collapsed === true,
      }),
      attrs: (_s, { props }) => ({
        ...(props.current === true ? { 'data-current': '' } : {}),
        ...(props.disabled === true ? { 'data-disabled': '' } : {}),
        ...(props.collapsed === true ? { 'data-collapsed': '' } : {}),
      }),
    }),
    link: slot<NodeSlotProps, { readonly disabled: boolean }>({
      role: 'link',
      focus: 'tab-stop',
      props: NODE_SCHEMA,
      keys: ['Enter'],
      on: {
        keyDown: (event) => {
          if (event.key === 'Space') event.stopPropagation();
        },
      },
      state: (_s, { props }) => ({ disabled: props.disabled === true }),
      attrs: (_s, { props }) => (props.disabled === true ? { 'data-disabled': '' } : {}),
      press: ({ key, props, api }) => {
        if (props.disabled !== true) api.activate(key);
      },
    }),
    ellipsis: slot<BaseSlotProps, BreadcrumbStoreState>({
      present: (s) => s.collapsedCount > 0,
      state: (s) => s,
      attrs: (s) => ({
        'aria-label': `Collapsed ancestors: ${s.collapsedTooltip}`,
        'data-collapsed-count': String(s.collapsedCount),
      }),
    }),
    divider: slot<DividerSlotProps, Record<string, never>>({
      role: 'presentation',
      props: { id: 'string', isLast: 'boolean' },
      present: (_s, { props }) => props.isLast !== true,
      attrs: () => ({ 'aria-hidden': 'true' }),
    }),
    current: slot<NodeSlotProps, { readonly current: boolean; readonly disabled: boolean }>({
      props: NODE_SCHEMA,
      state: (_s, { props }) => ({ current: true, disabled: props.disabled === true }),
      attrs: (_s, { props }) => ({
        'aria-current': 'page',
        'data-current': '',
        ...(props.disabled === true ? { 'data-disabled': '' } : {}),
      }),
    }),
  }),
  agent: { actions: ['activate'] },
});

type BreadcrumbPrimitiveInstance = ReturnType<typeof breadcrumbPrimitive.create>;

/** Renders a `breadcrumb` ancestor trail into a GPUI `NativeElement` using the active skin. */
export function renderBreadcrumb(
  context: KitRenderContext | undefined,
  options: BreadcrumbRenderOptions,
): NativeElement {
  const env = resolveRenderEnvironment(context);
  const instance = mountPrimitive(breadcrumbPrimitive, options, env, options.instance);
  const entries = instance.api.getVisibleEntries();
  const focusedEntry = entries.find(
    (e) => e.kind === 'item' && !e.item.current && !e.item.disabled && e.item.focused,
  );
  const focusedId = focusedEntry?.kind === 'item' ? focusedEntry.item.id : null;
  const shared = { instance, context, density: options.density, container: 'row' as const };

  const items = entries.map((entry, index) => {
    const isLast = index === entries.length - 1;
    const isEllipsis = entry.kind === 'ellipsis';
    const entryId = isEllipsis ? entry.id : entry.item.id;
    const dividerEl = renderPart({
      ...shared,
      part: instance.part('divider', { id: entryId, isLast }),
      children: [DIVIDER_CHEVRON],
    });
    const contentEl = isEllipsis
      ? renderPart({
          ...shared,
          part: instance.part('ellipsis'),
          tooltip: entry.tooltip,
          children: [ELLIPSIS_GLYPH],
        })
      : renderPart({
          ...shared,
          part: instance.part(entry.item.current ? 'current' : 'link', {
            id: entry.item.id,
            disabled: entry.item.disabled,
          }),
          focused: !entry.item.current && entry.item.id === focusedId,
          tooltip: entry.item.tooltip,
          children: [entry.item.label],
        });
    return renderPart({
      ...shared,
      part: instance.part(
        'item',
        isEllipsis
          ? { id: entryId, collapsed: true }
          : { id: entry.item.id, current: entry.item.current, disabled: entry.item.disabled },
      ),
      variant: isEllipsis ? 'ellipsis' : entry.item.current ? 'current' : undefined,
      children: [contentEl, dividerEl],
    });
  });

  const listEl = renderPart({ ...shared, part: instance.part('list'), children: items });
  return (
    renderPart({ ...shared, part: instance.part('root'), children: [listEl] }) ??
    div().id(options.id)
  );
}

function syncTrailState(options: BreadcrumbOptions) {
  const trail = resolveTrail(options.items, options.maxItems);
  const trimmed = options.ariaLabel?.trim();
  return {
    ariaLabel: trimmed !== undefined && trimmed.length > 0 ? trimmed : 'Breadcrumb',
    visibleCount: trail.entries.length,
    collapsedCount: trail.collapsedItems.length,
    collapsedTooltip: trail.collapsedTooltip,
  };
}

function resolveTrail(items: readonly BreadcrumbItem[], maxItems: number | undefined) {
  const hasCurrent = items.some((item) => item.current === true);
  const resolvedItems: ResolvedItem[] = items.map((item, idx) => ({
    ...item,
    disabled: item.disabled === true,
    current: item.current ?? (idx === items.length - 1 && !hasCurrent),
    focused: item.focused === true,
  }));
  const limit =
    maxItems !== undefined && Number.isFinite(maxItems) ? Math.floor(maxItems) : undefined;
  const head = resolvedItems[0];
  if (!head || limit === undefined || resolvedItems.length <= limit || resolvedItems.length <= 2) {
    return {
      resolvedItems,
      entries: resolvedItems.map((item): TrailEntry => ({ kind: 'item', item })),
      collapsedItems: [] as readonly ResolvedItem[],
      collapsedTooltip: '',
    };
  }
  const tailCount = Math.max(1, Math.min(resolvedItems.length - 2, limit - 2));
  const tailStart = resolvedItems.length - tailCount;
  const collapsedItems = resolvedItems.slice(1, tailStart);
  const collapsedTooltip = collapsedItems.map((item) => item.label).join(` ${DIVIDER_CHEVRON} `);
  const ellipsisId = resolvedItems.some((item) => item.id === 'ellipsis')
    ? 'collapsed-middle'
    : 'ellipsis';
  return {
    resolvedItems,
    entries: [
      { kind: 'item', item: head },
      { kind: 'ellipsis', id: ellipsisId, tooltip: collapsedTooltip },
      ...resolvedItems.slice(tailStart).map((item): TrailEntry => ({ kind: 'item', item })),
    ] as readonly TrailEntry[],
    collapsedItems,
    collapsedTooltip,
  };
}
