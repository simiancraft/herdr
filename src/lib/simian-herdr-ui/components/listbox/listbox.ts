/**
 * Headless `listbox` primitive and GPUI adapter renderer.
 *
 * Composes `createSelection`, `createRovingFocus`, and `createTypeahead` so
 * ArrowDown, ArrowUp, ArrowLeft, ArrowRight, Home, and End navigation and
 * prefix typeahead move keyboard focus and `highlightedKey` without mutating
 * committed `selectedKeys`. Pressing Enter, Space, or pointer click commits
 * selection via `toggleKey`, keeping the active keyboard target visually and
 * semantically distinct from committed choices.
 */

import { v_flex } from 'gpui-base';
import { div, type NativeElement, svg } from 'gpui-kit';
import {
  type KitRenderContext,
  mountPrimitive,
  type RenderPartOptions,
  renderPart,
  resolveRenderEnvironment,
} from '../../adapter/render-part.ts';
import { createRovingFocus, type RovingFocusBehavior } from '../../behaviors/roving-focus.ts';
import {
  createSelection,
  initialSelectionState,
  type SelectionBehavior,
  type SelectionBehaviorOptions,
  type SelectionStateSlice,
  syncSelectionState,
} from '../../behaviors/selection.ts';
import { createTypeahead } from '../../behaviors/typeahead.ts';
import {
  type BaseSlotProps,
  definePrimitive,
  type KitKeyEvent,
  type PrimitiveBaseOptions,
} from '../../define-primitive.ts';
import type { HandledKey } from '../../roles.ts';
import type { KitDensity, KitTone } from '../../skins/contract.ts';
import { type ControllerHandle, createController } from '../../store.ts';

type ListboxOrientation = 'vertical' | 'horizontal';

interface OptionSlotProps extends BaseSlotProps {
  readonly value: string;
  readonly label?: string | undefined;
  readonly textValue?: string | undefined;
  readonly ariaLabel?: string | undefined;
  readonly disabled?: boolean | undefined;
  readonly posInSet?: number | undefined;
  readonly setSize?: number | undefined;
  readonly hasGlyph?: boolean | undefined;
  readonly hasDescription?: boolean | undefined;
  readonly hasMeta?: boolean | undefined;
}

interface ListboxStoreState extends SelectionStateSlice {
  readonly orientation: ListboxOrientation;
  readonly loop: boolean;
  readonly typeaheadTimeoutMs: number | undefined;
  readonly ariaLabel: string | undefined;
  readonly ariaLabelledBy: string | undefined;
  readonly focusedKey: string | null;
}

type RootPartState = Pick<ListboxStoreState, 'mode' | 'orientation' | 'disabled' | 'readOnly'>;
type OptionPartState = Readonly<
  Record<'selected' | 'active' | 'focused' | 'disabled' | 'readOnly', boolean>
>;

interface ListboxApi extends SelectionBehavior {
  readonly isOptionDisabled: (key: string, ownDisabled?: boolean) => boolean;
  readonly focus: (key?: string) => string | null;
  readonly handleKeyDown: (event: KitKeyEvent, fromKey?: string, nowMs?: number) => boolean;
  readonly resetTypeahead: () => void;
  readonly roving: RovingFocusBehavior<ListboxStoreState, OptionSlotProps>;
}

type ListboxController = ControllerHandle<ListboxApi>;

interface ListboxPrimitiveOptions extends PrimitiveBaseOptions, SelectionBehaviorOptions {
  readonly highlightedKey?: string | null | undefined;
  readonly defaultHighlightedKey?: string | null | undefined;
  readonly orientation?: ListboxOrientation | undefined;
  readonly loop?: boolean | undefined;
  readonly typeaheadTimeoutMs?: number | undefined;
  readonly ariaLabel?: string | undefined;
  readonly ariaLabelledBy?: string | undefined;
  readonly controller?: ListboxController | undefined;
}

export interface ListboxOption {
  readonly value: string;
  readonly label: string;
  readonly description?: string | undefined;
  readonly meta?: string | number | undefined;
  readonly group?: string | undefined;
  readonly glyphIcon?: string | undefined;
  readonly glyphText?: string | undefined;
  readonly glyphZone?: NativeElement | null | undefined;
  readonly metaZone?: NativeElement | null | undefined;
  readonly disabled?: boolean | undefined;
  readonly focused?: boolean | undefined;
  readonly textValue?: string | undefined;
  readonly ariaLabel?: string | undefined;
  readonly tooltip?: string | undefined;
}

export interface ListboxOptions extends Omit<ListboxPrimitiveOptions, 'id'> {
  readonly id: string;
  readonly options: readonly ListboxOption[];
  readonly emptyLabel?: string | undefined;
  readonly emptyZone?: NativeElement | null | undefined;
  readonly density?: KitDensity | undefined;
  readonly tone?: KitTone | undefined;
  readonly instance?: ReturnType<typeof listboxPrimitive.create> | undefined;
}

const LISTBOX_KEYS: readonly HandledKey[] = [
  'ArrowDown',
  'ArrowUp',
  'ArrowLeft',
  'ArrowRight',
  'Home',
  'End',
  'Enter',
  'Space',
  'typeahead',
];

const OPTION_PROPS = {
  value: 'string',
  label: 'string',
  textValue: 'string',
  ariaLabel: 'string',
  disabled: 'boolean',
  posInSet: 'number',
  setSize: 'number',
  hasGlyph: 'boolean',
  hasDescription: 'boolean',
  hasMeta: 'boolean',
} as const;

export const listboxPrimitive = definePrimitive({
  name: 'listbox',
  options: {
    mode: 'string',
    selectedKeys: 'list',
    defaultSelectedKeys: 'list',
    deselectable: 'boolean',
    maxSelected: 'number',
    disabled: 'boolean',
    readOnly: 'boolean',
    onSelectedKeysChange: 'callback',
    highlightedKey: 'value',
    defaultHighlightedKey: 'value',
    orientation: 'string',
    loop: 'boolean',
    typeaheadTimeoutMs: 'number',
    ariaLabel: 'string',
    ariaLabelledBy: 'string',
    controller: 'value',
  },
  state: (o: ListboxPrimitiveOptions): ListboxStoreState => {
    const sel = initialSelectionState(o);
    return {
      ...sel,
      highlightedKey:
        o.highlightedKey !== undefined
          ? o.highlightedKey
          : o.defaultHighlightedKey !== undefined
            ? o.defaultHighlightedKey
            : sel.highlightedKey,
      ...syncListboxFields(o),
      focusedKey: null,
    };
  },
  controlled: ['selectedKeys'],
  sync: (o: ListboxPrimitiveOptions): Partial<ListboxStoreState> => ({
    ...syncSelectionState(o),
    ...(o.highlightedKey !== undefined ? { highlightedKey: o.highlightedKey } : {}),
    ...syncListboxFields(o),
  }),
  api: (context): ListboxApi => {
    const selection = createSelection<ListboxPrimitiveOptions, ListboxStoreState>(context);
    const typeahead = createTypeahead({ timeoutMs: context.options().typeaheadTimeoutMs });
    const isOptionDisabled = (key: string, own?: boolean): boolean =>
      own === true ||
      context.store.get().disabled ||
      context.partProps<OptionSlotProps>('option', key)?.disabled === true;

    const roving = createRovingFocus<ListboxPrimitiveOptions, ListboxStoreState, OptionSlotProps>(
      context,
      {
        slot: 'option',
        stateKey: 'focusedKey',
        tabStopMode: 'roving',
        orientation: () => context.store.get().orientation,
        loop: () => context.store.get().loop,
        disabled: ({ key, props }) => isOptionDisabled(key, props.disabled),
        preferred: ({ key }) => {
          const s = context.store.get();
          return (s.highlightedKey ?? s.selectedKeys[0] ?? null) === key;
        },
        onFocusMove: (nextKey) => selection.setHighlightedKey(nextKey),
      },
    );

    const handleKeyDown = (event: KitKeyEvent, fromKey?: string, nowMs?: number): boolean => {
      const s = context.store.get();
      if (s.disabled) return false;
      const origin = fromKey ?? selection.getHighlightedKey() ?? roving.activeStop();

      if (
        s.mode === 'multiple' &&
        !s.readOnly &&
        (event.modifiers.control || event.modifiers.platform) &&
        event.key.toLowerCase() === 'a'
      ) {
        event.stopPropagation();
        typeahead.reset();
        const keys = roving
          .items()
          .filter((i) => !i.disabled)
          .map((i) => i.key);
        return selection.selectAll(keys, { reason: 'select-all', source: 'keyboard' });
      }
      if (event.key === 'Enter' || event.key === 'Space') {
        typeahead.reset();
        if (fromKey !== undefined || origin === null || isOptionDisabled(origin)) return false;
        event.stopPropagation();
        roving.handleItemFocus(origin);
        selection.setHighlightedKey(origin);
        return selection.toggleKey(origin, { reason: 'item-key', source: 'keyboard' });
      }
      const moved = roving.handleKeyDown(origin ?? '', event);
      if (moved !== undefined) {
        typeahead.reset();
        selection.setHighlightedKey(moved.key);
        return true;
      }
      const candidates = roving.items().map((i) => ({
        key: i.key,
        text: i.props.textValue ?? i.props.label ?? i.key,
        disabled: i.disabled,
      }));
      const matched = typeahead.matchFromEvent(event, candidates, origin, nowMs);
      if (matched === null) return false;
      event.stopPropagation();
      roving.focus(matched);
      selection.setHighlightedKey(matched);
      return true;
    };

    return {
      ...selection,
      isOptionDisabled,
      focus: (key?: string) => {
        const target = roving.focus(key);
        if (target !== null) selection.setHighlightedKey(target);
        return target;
      },
      handleKeyDown,
      resetTypeahead: () => typeahead.reset(),
      roving,
    };
  },
  slots: (slot) => {
    const sub = { props: OPTION_PROPS, state: projectOptionState } as const;
    return {
      root: slot<BaseSlotProps, RootPartState>({
        role: 'listbox',
        keys: LISTBOX_KEYS,
        on: {
          keyDown: (ev, { api }) => {
            api.handleKeyDown(ev);
          },
        },
        state: projectRootState,
        attrs: (s) => ({
          'aria-orientation': s.orientation,
          ...(s.mode === 'multiple' ? { 'aria-multiselectable': 'true' } : {}),
          ...(s.ariaLabel ? { 'aria-label': s.ariaLabel } : {}),
          ...(s.ariaLabelledBy ? { 'aria-labelledby': s.ariaLabelledBy } : {}),
          ...(s.readOnly ? { 'aria-readonly': 'true', 'data-readonly': '' } : {}),
          ...(s.disabled ? { 'aria-disabled': 'true', 'data-disabled': '' } : {}),
          'data-mode': s.mode,
          'data-orientation': s.orientation,
        }),
      }),
      groupLabel: slot<BaseSlotProps & { readonly value: string }, RootPartState>({
        props: { value: 'string' },
        state: projectRootState,
        attrs: (_s, { id, key }) => ({ id: `${id}-group-${sanitizeKey(key)}` }),
      }),
      option: slot<OptionSlotProps, OptionPartState>({
        role: 'option',
        focus: 'roving',
        ...sub,
        keys: LISTBOX_KEYS,
        on: {
          keyDown: (ev, { key, props, api }) => {
            if (!api.isOptionDisabled(key, props.disabled)) api.handleKeyDown(ev, key);
          },
          focus: ({ key, props, api }) => {
            if (api.isOptionDisabled(key, props.disabled)) return;
            api.roving.handleItemFocus(key);
            api.setHighlightedKey(key);
          },
        },
        attrs: (s, { id, key, props, api }) => {
          const selected = api.isSelected(key);
          const disabled = api.isOptionDisabled(key, props.disabled);
          return {
            id: `${id}-option-${sanitizeKey(key)}`,
            tabindex: String(api.roving.tabIndexFor(s, key, disabled)),
            'aria-selected': selected ? 'true' : 'false',
            ...(props.posInSet !== undefined ? { 'aria-posinset': String(props.posInSet) } : {}),
            ...(props.setSize !== undefined ? { 'aria-setsize': String(props.setSize) } : {}),
            ...(disabled ? { 'aria-disabled': 'true', 'data-disabled': '' } : {}),
            ...(s.readOnly ? { 'data-readonly': '' } : {}),
            ...(selected ? { 'data-selected': '' } : {}),
            ...(s.highlightedKey === key ? { 'data-active': '', 'data-highlighted': '' } : {}),
            ...(props.ariaLabel ? { 'aria-label': props.ariaLabel } : {}),
          };
        },
        press: ({ key, props, api }, ev) => {
          if (api.isOptionDisabled(key, props.disabled)) return;
          api.resetTypeahead();
          api.roving.handleItemFocus(key);
          api.setHighlightedKey(key);
          api.toggleKey(key, {
            reason: ev?.source === 'keyboard' ? 'item-key' : 'item-press',
            source: ev?.source,
          });
        },
      }),
      indicator: slot<OptionSlotProps, OptionPartState>({ role: 'presentation', ...sub }),
      glyph: slot<OptionSlotProps, OptionPartState>({
        role: 'presentation',
        ...sub,
        present: (_s, { props }) => props.hasGlyph === true,
      }),
      label: slot<OptionSlotProps, OptionPartState>(sub),
      description: slot<OptionSlotProps, OptionPartState>({
        ...sub,
        present: (_s, { props }) => props.hasDescription === true,
      }),
      meta: slot<OptionSlotProps, OptionPartState>({
        ...sub,
        present: (_s, { props }) => props.hasMeta === true,
      }),
      empty: slot<BaseSlotProps, RootPartState>({
        role: 'status',
        present: (_s, { api }) => api.roving.items().length === 0,
        state: projectRootState,
      }),
    };
  },
  agent: {
    actions: [
      'selectKey',
      'toggleKey',
      'selectAll',
      'clearSelection',
      'setHighlightedKey',
      'focus',
    ],
  },
});

/** Creates an external imperative controller for a `listbox` instance. */
export const createListboxController = (): ListboxController => createController<ListboxApi>();

/** Renders a `listbox` component into a GPUI `NativeElement` using the active skin. */
export function renderListbox(
  context: KitRenderContext | undefined,
  options: ListboxOptions,
): NativeElement {
  const env = resolveRenderEnvironment(context);
  const density: KitDensity = options.density ?? env.density ?? 'regular';
  const {
    options: items,
    emptyLabel,
    emptyZone,
    density: _d,
    tone,
    instance: ext,
    ...primOpts
  } = options;
  const instance = mountPrimitive(listboxPrimitive, primOpts, env, ext);

  const prepared = items.map((opt, idx) => {
    const glyphNode =
      opt.glyphZone ??
      (opt.glyphIcon ? svg(opt.glyphIcon).size(env.tokens.density[density].glyph) : opt.glyphText);
    const metaNode = opt.metaZone ?? (opt.meta !== undefined ? String(opt.meta) : undefined);
    const slotProps: OptionSlotProps = {
      value: opt.value,
      label: opt.label,
      textValue: opt.textValue ?? opt.label,
      ariaLabel: opt.ariaLabel,
      disabled: opt.disabled,
      posInSet: idx + 1,
      setSize: items.length,
      hasGlyph: Boolean(glyphNode),
      hasDescription: (opt.description ?? '').length > 0,
      hasMeta: Boolean(metaNode),
    };
    return { opt, slotProps, glyphNode, metaNode };
  });
  for (const entry of prepared) instance.part('option', entry.slotProps);

  const s = instance.getState();
  const shared = { instance, context, variant: s.mode, tone, density };
  const paint = (
    part: RenderPartOptions['part'],
    extra?: Omit<RenderPartOptions, 'instance' | 'part'>,
  ) => renderPart({ ...shared, part, ...extra });

  const rows: NativeElement[] = [];
  let lastGroup: string | undefined;
  let groupSeq = 0;

  for (const { opt, slotProps, glyphNode, metaNode } of prepared) {
    if (opt.group && opt.group !== lastGroup) {
      lastGroup = opt.group;
      groupSeq += 1;
      const g = paint(instance.part('groupLabel', { value: `${groupSeq}-${opt.group}` }), {
        children: [opt.group],
      });
      if (g) rows.push(g);
    }
    const labelEl = paint(instance.part('label', slotProps), { children: [opt.label] });
    const descEl = paint(instance.part('description', slotProps), {
      children: opt.description !== undefined ? [opt.description] : [],
    });
    const textCol =
      labelEl && descEl
        ? v_flex()
            .flex_1()
            .min_w(env.tokens.space.s0)
            .gap(env.tokens.space.s2)
            .children([labelEl, descEl])
        : (labelEl?.flex_1().min_w(env.tokens.space.s0) ?? descEl);
    const optEl = paint(instance.part('option', slotProps), {
      container: 'row',
      focused: opt.focused,
      tooltip: opt.tooltip,
      notifyOnActivation: true,
      children: [
        paint(instance.part('indicator', slotProps), {
          container: 'row',
          children: instance.api.isSelected(opt.value) ? ['✓'] : [],
        }),
        paint(instance.part('glyph', slotProps), {
          container: 'row',
          children: glyphNode ? [glyphNode] : [],
        }),
        textCol,
        paint(instance.part('meta', slotProps), {
          container: 'row',
          children: metaNode ? [metaNode] : [],
        }),
      ],
    });
    if (optEl) rows.push(optEl);
  }

  const emptyEl = paint(instance.part('empty'), {
    container: 'row',
    children: [emptyZone ?? emptyLabel ?? 'No options available'],
  });
  if (emptyEl) rows.push(emptyEl);

  return (
    paint(instance.part('root'), {
      container: s.orientation === 'horizontal' ? 'row' : 'column',
      notifyOnActivation: true,
      children: rows,
    }) ?? div().id(options.id)
  );
}

function syncListboxFields(o: ListboxPrimitiveOptions) {
  return {
    orientation: o.orientation ?? ('vertical' as ListboxOrientation),
    loop: o.loop ?? true,
    typeaheadTimeoutMs: o.typeaheadTimeoutMs,
    ariaLabel: o.ariaLabel,
    ariaLabelledBy: o.ariaLabelledBy,
  };
}

function projectRootState(s: ListboxStoreState): RootPartState {
  return {
    mode: s.mode,
    orientation: s.orientation,
    disabled: s.disabled,
    readOnly: s.readOnly,
  };
}

function projectOptionState(
  s: ListboxStoreState,
  ctx: {
    readonly key: string;
    readonly props: { readonly disabled?: boolean | undefined };
    readonly api: ListboxApi;
  },
): OptionPartState {
  return {
    selected: ctx.api.isSelected(ctx.key),
    active: s.highlightedKey === ctx.key,
    focused: s.focusedKey === ctx.key,
    disabled: ctx.api.isOptionDisabled(ctx.key, ctx.props.disabled),
    readOnly: s.readOnly,
  };
}

function sanitizeKey(raw: string): string {
  return raw.replace(/[^A-Za-z0-9_-]/g, '_');
}
