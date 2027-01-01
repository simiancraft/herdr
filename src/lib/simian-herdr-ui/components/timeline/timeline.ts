/**
 * Headless `timeline` primitive and GPUI adapter renderer.
 *
 * Ordered event reader with an aligned timestamp column, single 1px hairline
 * spine terminating before the final entry, 8/10px tone nodes, and selectable
 * or passive entry plates using vertical ArrowUp, ArrowDown, Home, and End
 * roving focus.
 */

import { div, type NativeElement } from 'gpui-kit';
import {
  type KitRenderContext,
  mountPrimitive,
  type RenderPartOptions,
  renderPart,
  renderSlotPendingMark,
  resolveRenderEnvironment,
} from '../../adapter/render-part.ts';
import { idPart } from '../../behaviors/id-part.ts';
import { createRovingFocus, type RovingFocusBehavior } from '../../behaviors/roving-focus.ts';
import {
  type BaseSlotProps,
  definePrimitive,
  type PrimitiveBaseOptions,
} from '../../define-primitive.ts';
import type { KitDensity, KitTone } from '../../skins/contract.ts';
import {
  type ChangeDetails,
  type ChangeDispatchOptions,
  type ControllerHandle,
  createChange,
  createController,
} from '../../store.ts';

export type TimelineChangeReason = 'entry-press' | 'imperative';

interface ItemProps extends BaseSlotProps {
  readonly value: string;
  readonly disabled?: boolean | undefined;
  readonly position?: number | undefined;
  readonly count?: number | undefined;
  readonly hasNext?: boolean | undefined;
  readonly unreported?: boolean | undefined;
  readonly hasDetail?: boolean | undefined;
  readonly pending?: boolean | undefined;
  readonly ariaLabel?: string | undefined;
}
interface StoreState {
  readonly value: string;
  readonly selectable: boolean;
  readonly loop: boolean;
  readonly disabled: boolean;
  readonly label: string | undefined;
  readonly focusedKey: string | null;
}
interface TimelineApi {
  readonly value: () => string;
  readonly isSelectable: () => boolean;
  readonly isSelected: (v: string) => boolean;
  readonly isItemDisabled: (v: string, own?: boolean) => boolean;
  readonly select: (v: string, d?: ChangeDispatchOptions<TimelineChangeReason>) => boolean;
  readonly focus: (v?: string) => string | null;
  readonly roving: RovingFocusBehavior<StoreState, ItemProps>;
}
interface TimelineOptions extends PrimitiveBaseOptions {
  readonly value?: string | undefined;
  readonly defaultValue?: string | undefined;
  readonly onValueChange?:
    | ((value: string, details: ChangeDetails<TimelineChangeReason>) => void)
    | undefined;
  readonly selectable?: boolean | undefined;
  readonly loop?: boolean | undefined;
  readonly disabled?: boolean | undefined;
  readonly label?: string | undefined;
  readonly controller?: ControllerHandle<TimelineApi> | undefined;
}
export interface TimelineItemInput {
  readonly value: string;
  readonly timestamp?: string | null | undefined;
  readonly title: string;
  readonly detail?: string | undefined;
  readonly tone?: KitTone | undefined;
  readonly symbol?: string | undefined;
  readonly disabled?: boolean | undefined;
  readonly pending?: boolean | undefined;
  readonly focused?: boolean | undefined;
  readonly ariaLabel?: string | undefined;
  readonly tooltip?: string | undefined;
}
interface TimelineRenderOptions extends TimelineOptions {
  readonly id: string;
  readonly items: readonly TimelineItemInput[];
  readonly density?: KitDensity | undefined;
  readonly instance?: ReturnType<typeof timelinePrimitive.create> | undefined;
}

const ITEM_SCHEMA = {
  value: 'string',
  disabled: 'boolean',
  position: 'number',
  count: 'number',
  hasNext: 'boolean',
  unreported: 'boolean',
  hasDetail: 'boolean',
  pending: 'boolean',
  ariaLabel: 'string',
} as const;

export const timelinePrimitive = definePrimitive({
  name: 'timeline',
  options: {
    value: 'string',
    defaultValue: 'string',
    onValueChange: 'callback',
    selectable: 'boolean',
    loop: 'boolean',
    disabled: 'boolean',
    label: 'string',
    controller: 'value',
  },
  state: (o: TimelineOptions): StoreState => ({
    value: o.value ?? o.defaultValue ?? '',
    focusedKey: null,
    ...extractFlags(o),
  }),
  controlled: ['value'],
  sync: (o: TimelineOptions): Partial<StoreState> => ({
    ...(o.value !== undefined ? { value: o.value } : {}),
    ...extractFlags(o),
  }),
  api: (ctx): TimelineApi => {
    const get = ctx.store.get;
    const change = createChange(ctx);
    const isItemDisabled = (v: string, own?: boolean) =>
      get().disabled || (own ?? ctx.partProps<ItemProps>('entry', v)?.disabled === true);
    const roving = createRovingFocus<TimelineOptions, StoreState, ItemProps>(ctx, {
      slot: 'entry',
      stateKey: 'focusedKey',
      tabStopMode: 'roving',
      orientation: () => 'vertical',
      loop: () => get().loop,
      disabled: ({ key, props }) => isItemDisabled(key, props.disabled),
      focusable: ({ key, props }) => get().selectable && !isItemDisabled(key, props.disabled),
      preferred: ({ key }) => get().value === key,
    });
    return {
      value: () => get().value,
      isSelectable: () => get().selectable,
      isSelected: (v) => get().selectable && get().value === v,
      isItemDisabled,
      select: (v, d) =>
        get().selectable && !isItemDisabled(v)
          ? change('value', v, { reason: d?.reason ?? 'imperative', source: d?.source })
          : false,
      focus: (v) => (get().selectable ? roving.focus(v) : null),
      roving,
    };
  },
  slots: (slot) => ({
    root: slot<BaseSlotProps, Pick<StoreState, 'value' | 'selectable' | 'disabled'>>({
      role: 'list',
      state: (s) => ({ value: s.value, selectable: s.selectable, disabled: s.disabled }),
      attrs: (s) => ({
        ...(s.label ? { 'aria-label': s.label } : {}),
        ...(s.selectable ? { 'data-selectable': '' } : {}),
        ...(s.disabled ? { 'data-disabled': '' } : {}),
      }),
    }),
    row: slot<ItemProps, { readonly selected: boolean; readonly disabled: boolean }>({
      role: 'listitem',
      props: ITEM_SCHEMA,
      state: itemState,
      attrs: (s, { key, props, api }) => ({
        ...(props.position !== undefined ? { 'aria-posinset': String(props.position) } : {}),
        ...(props.count !== undefined ? { 'aria-setsize': String(props.count) } : {}),
        ...(s.selectable && s.value === key ? { 'data-selected': '' } : {}),
        ...(api.isItemDisabled(key, props.disabled) ? { 'data-disabled': '' } : {}),
        ...(props.hasNext === false ? { 'data-last': '' } : {}),
      }),
    }),
    timestamp: slot<ItemProps, { readonly unreported: boolean; readonly disabled: boolean }>({
      props: ITEM_SCHEMA,
      state: (_s, { key, props, api }) => ({
        unreported: props.unreported === true,
        disabled: api.isItemDisabled(key, props.disabled),
      }),
      attrs: (_s, { key, props, api }) => ({
        ...(props.unreported ? { 'data-unreported': '' } : {}),
        ...(api.isItemDisabled(key, props.disabled) ? { 'data-disabled': '' } : {}),
      }),
    }),
    rail: slot<ItemProps>({
      props: ITEM_SCHEMA,
      attrs: (_s, { props }) => (props.hasNext === false ? { 'data-last': '' } : {}),
    }),
    node: slot<ItemProps, { readonly selected: boolean; readonly disabled: boolean }>({
      role: 'presentation',
      props: ITEM_SCHEMA,
      state: itemState,
    }),
    spine: slot<ItemProps>({
      role: 'presentation',
      props: ITEM_SCHEMA,
      present: (_s, { props }) => props.hasNext === true,
    }),
    entry: slot<
      ItemProps,
      {
        readonly selected: boolean;
        readonly disabled: boolean;
        readonly pending: boolean;
        readonly focused: boolean;
      }
    >({
      role: 'button',
      focus: (s) => (s.selectable ? 'roving' : { none: 'Passive entry when selectable is false' }),
      props: ITEM_SCHEMA,
      keys: (s) => (s.selectable ? ['ArrowUp', 'ArrowDown', 'Home', 'End'] : []),
      on: {
        keyDown: (ev, { key, props, state, api }) => {
          if (state.selectable && !api.isItemDisabled(key, props.disabled))
            api.roving.handleKeyDown(key, ev);
        },
        focus: ({ key, state, api }) => {
          if (state.selectable) api.roving.handleItemFocus(key);
        },
      },
      state: (s, c) => ({
        ...itemState(s, c),
        pending: c.props.pending === true,
        focused: s.selectable && s.focusedKey === c.key,
      }),
      attrs: (s, { id, key, props, api }) => {
        const selected = s.selectable && s.value === key;
        const disabled = api.isItemDisabled(key, props.disabled);
        return {
          id: `${id}-entry-${idPart(key)}`,
          ...(s.selectable ? { tabindex: String(api.roving.tabIndexFor(s, key, disabled)) } : {}),
          ...(selected ? { 'aria-current': 'true', 'data-selected': '' } : {}),
          ...(disabled ? { 'aria-disabled': 'true', 'data-disabled': '' } : {}),
          ...(props.pending ? { 'aria-busy': 'true', 'data-pending': '' } : {}),
          ...(props.ariaLabel ? { 'aria-label': props.ariaLabel } : {}),
          'data-state': selected ? 'selected' : 'idle',
        };
      },
      press: ({ key, props, state, api }, event) => {
        if (!state.selectable || api.isItemDisabled(key, props.disabled)) return;
        api.roving.handleItemFocus(key);
        api.select(key, { reason: 'entry-press', source: event?.source });
      },
    }),
    title: slot<ItemProps, { readonly selected: boolean; readonly disabled: boolean }>({
      props: ITEM_SCHEMA,
      state: itemState,
    }),
    detail: slot<ItemProps, { readonly selected: boolean; readonly disabled: boolean }>({
      props: ITEM_SCHEMA,
      present: (_s, { props }) => props.hasDetail === true,
      state: itemState,
    }),
  }),
  agent: { actions: ['select', 'focus'] },
});

/** Creates an external imperative controller for a `timeline` instance. */
export function createTimelineController(): ControllerHandle<TimelineApi> {
  return createController<TimelineApi>();
}

/** Renders a `timeline` component into a GPUI `NativeElement` using the active skin. */
export function renderTimeline(
  context: KitRenderContext | undefined,
  options: TimelineRenderOptions,
): NativeElement {
  const env = resolveRenderEnvironment(context);
  const inst = mountPrimitive(timelinePrimitive, options, env, options.instance);
  const prepared = options.items.map((item, i) => buildRowMeta(item, i, options.items.length));
  for (const row of prepared) inst.part('entry', row.props);
  const entryVariant = inst.getState().selectable ? 'interactive' : 'passive';
  type Extra = Omit<RenderPartOptions, 'instance' | 'part' | 'context' | 'density'>;
  type ItemSlot = Exclude<keyof typeof timelinePrimitive.slots, 'root'>;
  const p = (slot: ItemSlot, props: ItemProps, extra?: Extra) =>
    renderPart({
      instance: inst,
      context,
      density: options.density,
      part: inst.part(slot, props),
      ...extra,
    });

  const rows = prepared.map(({ item, props, tsText, detailText }) => {
    const busy = item.pending
      ? renderSlotPendingMark(env, {
          component: 'timeline',
          part: 'entry',
          density: options.density ?? env.density,
          states: ['busy'],
        })
      : null;
    const tsEl = p('timestamp', props, {
      container: 'row',
      variant: props.unreported ? 'unreported' : 'reported',
      children: [tsText],
    });
    const nodeEl = p('node', props, {
      tone: item.tone ?? 'neutral',
      children: item.symbol ? [item.symbol] : undefined,
    });
    const railEl = p('rail', props, { container: 'column', children: [nodeEl, p('spine', props)] });
    const titleEl = p('title', props, {
      container: 'row',
      children: busy ? [item.title, busy] : [item.title],
    });
    const detailEl = p('detail', props, { children: detailText ? [detailText] : [] });
    const entryEl = p('entry', props, {
      container: 'column',
      variant: entryVariant,
      focused: item.focused,
      tooltip: item.tooltip,
      children: [titleEl, detailEl],
    });
    return p('row', props, { container: 'row', children: [tsEl, railEl, entryEl] });
  });

  return (
    renderPart({
      instance: inst,
      context,
      density: options.density,
      part: inst.part('root'),
      container: 'column',
      children: rows,
    }) ?? div().id(options.id)
  );
}

function extractFlags(o: TimelineOptions) {
  const hasSelection =
    o.value !== undefined || o.defaultValue !== undefined || o.onValueChange !== undefined;
  return {
    selectable: o.selectable ?? hasSelection,
    loop: o.loop ?? true,
    disabled: o.disabled === true,
    label: o.label,
  };
}

function buildRowMeta(item: TimelineItemInput, idx: number, count: number) {
  const rawTs = typeof item.timestamp === 'string' ? item.timestamp.trim() : '';
  const unreported = rawTs.length === 0;
  const detailText = item.detail?.trim() ?? '';
  const props: ItemProps = {
    value: item.value,
    disabled: item.disabled,
    position: idx + 1,
    count,
    hasNext: idx < count - 1,
    unreported,
    hasDetail: detailText.length > 0,
    pending: item.pending,
    ariaLabel: item.ariaLabel,
  };
  return { item, props, tsText: unreported ? 'Not reported' : rawTs, detailText };
}

function itemState(
  s: StoreState,
  c: { readonly key: string; readonly props: ItemProps; readonly api: TimelineApi },
) {
  return {
    selected: s.selectable && s.value === c.key,
    disabled: c.api.isItemDisabled(c.key, c.props.disabled),
  };
}
