/**
 * Headless `list-item` primitive and GPUI adapter renderer for single-line
 * (32/40) and two-line (48/56) interactive or passive rows.
 */

import { h_flex, v_flex } from 'gpui-base';
import { div, image, type NativeElement, svg } from 'gpui-kit';
import {
  type KitRenderContext,
  mountPrimitive,
  type RenderPartOptions,
  renderPart,
  resolveRenderEnvironment,
} from '../../adapter/render-part.ts';
import {
  createPress,
  initialPressState,
  type PressBehavior,
  type PressBehaviorOptions,
  type PressStateSlice,
  syncPressState,
} from '../../behaviors/press.ts';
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

type TruncateMode = 'end' | 'start';
type SelectReason = 'press' | 'imperative' | 'reset';
type SelectDispatch = ChangeDispatchOptions<SelectReason>;
type SelectHandler = (selected: boolean, details: ChangeDetails<SelectReason>) => void;
type P = BaseSlotProps;
type PS = Readonly<Record<'interactive' | 'selected' | 'disabled' | 'pending', boolean>>;

interface ListItemApi extends Omit<PressBehavior, 'handleKeyDown'> {
  readonly isInteractive: () => boolean;
  readonly isSelected: () => boolean;
  readonly setSelected: (next: boolean, d?: SelectDispatch) => boolean;
  readonly toggleSelected: (d?: SelectDispatch) => boolean;
}

interface ListItemOptions extends PrimitiveBaseOptions, PressBehaviorOptions {
  readonly subtitle?: string | undefined;
  readonly subtitleTruncate?: TruncateMode | undefined;
  readonly ariaLabel?: string | undefined;
  readonly interactive?: boolean | undefined;
  readonly selectable?: boolean | undefined;
  readonly selected?: boolean | undefined;
  readonly defaultSelected?: boolean | undefined;
  readonly onSelectedChange?: SelectHandler | undefined;
  readonly pending?: boolean | undefined;
  readonly hasGlyph?: boolean | undefined;
  readonly hasMetadata?: boolean | undefined;
  readonly hasTrailingAction?: boolean | undefined;
  readonly controller?: ControllerHandle<ListItemApi> | undefined;
}

type ListItemStoreState = PressStateSlice &
  Readonly<ReturnType<typeof extractFields>> & { readonly selected: boolean };

interface ListItemRenderOptions
  extends Omit<ListItemOptions, 'id' | 'hasGlyph' | 'hasMetadata' | 'hasTrailingAction'> {
  readonly id: string;
  readonly title: string;
  /** Illustrated layout with an optional full-width strip below the artwork and text. */
  readonly artwork?:
    | { readonly src: string; readonly alt: string; readonly footer?: NativeElement }
    | undefined;
  readonly metadata?: string | number | undefined;
  readonly metadataZone?: NativeElement | null | undefined;
  readonly metadataTone?: KitTone | undefined;
  readonly glyphIcon?: string | undefined;
  readonly glyphText?: string | undefined;
  readonly glyphZone?: NativeElement | null | undefined;
  readonly glyphTone?: KitTone | undefined;
  readonly trailingActionZone?: NativeElement | null | undefined;
  readonly tone?: KitTone | undefined;
  readonly density?: KitDensity | undefined;
  readonly focused?: boolean | undefined;
  readonly pressed?: boolean | undefined;
  readonly tooltip?: string | undefined;
  readonly instance?: ReturnType<typeof listItemPrimitive.create> | undefined;
}

export const listItemPrimitive = definePrimitive({
  name: 'list-item',
  options: {
    subtitle: 'string',
    subtitleTruncate: 'string',
    ariaLabel: 'string',
    interactive: 'boolean',
    selectable: 'boolean',
    selected: 'boolean',
    defaultSelected: 'boolean',
    onSelectedChange: 'callback',
    disabled: 'boolean',
    focusableWhenDisabled: 'boolean',
    pending: 'boolean',
    onPress: 'action',
    hasGlyph: 'boolean',
    hasMetadata: 'boolean',
    hasTrailingAction: 'boolean',
    controller: 'value',
  },
  state: (o: ListItemOptions): ListItemStoreState => ({
    ...initialPressState(o),
    ...extractFields(o),
    selected: o.selected ?? o.defaultSelected ?? false,
  }),
  controlled: ['selected'],
  sync: (o: ListItemOptions): Partial<ListItemStoreState> => ({
    ...syncPressState(o),
    ...extractFields(o),
    ...(o.selected !== undefined ? { selected: o.selected } : {}),
  }),
  api: (ctx): ListItemApi => {
    const { getError, clearError, press: runPress } = createPress(ctx);
    const change = createChange(ctx);
    const isPending = () => ctx.store.get().pending || ctx.store.get().extPending;
    const isUnavailable = () => ctx.store.get().disabled || isPending();
    const setSelected = (next: boolean, d?: SelectDispatch) =>
      !isUnavailable() &&
      change('selected', next, { reason: d?.reason ?? 'imperative', source: d?.source });
    const toggleSelected = (d?: SelectDispatch) =>
      setSelected(!change.latest('selected'), { reason: d?.reason ?? 'press', source: d?.source });
    return {
      isInteractive: () => ctx.store.get().interactive,
      isSelected: () => ctx.store.get().selected,
      isUnavailable,
      isPending,
      getError,
      clearError,
      setSelected,
      toggleSelected,
      press: (ev) => {
        const s = ctx.store.get();
        if (!s.interactive || isUnavailable()) return false;
        if (s.selectable) toggleSelected({ reason: 'press', source: ev?.source });
        return runPress(ev);
      },
    };
  },
  slots: (slot) => ({
    root: slot<P, PS>({ role: 'listitem', state: project, attrs: commonAttrs }),
    main: slot<P, PS>({
      role: 'button',
      focus: (s) => (s.interactive ? 'tab-stop' : { none: 'passive row is non-interactive' }),
      state: project,
      attrs: (s) => ({
        ...commonAttrs(s),
        ...(s.ariaLabel !== undefined ? { 'aria-label': s.ariaLabel } : {}),
        ...(s.selected ? { 'aria-current': 'true' } : {}),
        ...(s.pending || s.extPending ? { 'aria-busy': 'true', 'aria-disabled': 'true' } : {}),
        ...(s.disabled && s.focusableWhenDisabled ? { 'aria-disabled': 'true' } : {}),
      }),
      press: ({ state, api }, ev) => {
        if (state.interactive) api.press(ev);
      },
    }),
    glyph: slot<P, PS>({ role: 'presentation', present: (s) => s.hasGlyph, state: project }),
    content: slot<P, PS>({ state: project }),
    title: slot<P, PS>({ state: project }),
    subtitle: slot<P, PS>({
      present: (s) => s.twoLine,
      state: project,
      attrs: (s) => ({ 'data-truncate': s.subtitleTruncate }),
    }),
    metadata: slot<P, PS>({ present: (s) => s.hasMetadata, state: project }),
    spinner: slot<P, PS>({
      role: 'presentation',
      present: (s) => s.pending || s.extPending,
      state: project,
    }),
    trailingAction: slot<P, PS>({ present: (s) => s.hasTrailingAction, state: project }),
  }),
  agent: { actions: ['press', 'setSelected', 'toggleSelected', 'clearError'] },
});

/** Creates an external imperative controller for a `list-item` instance. */
export const createListItemController = (): ControllerHandle<ListItemApi> =>
  createController<ListItemApi>();

/** Renders a `list-item` component into a GPUI `NativeElement` using the active skin. */
export function renderListItem(
  context: KitRenderContext | undefined,
  o: ListItemRenderOptions,
): NativeElement {
  const env = resolveRenderEnvironment(context);
  const density: KitDensity = o.density ?? env.density ?? 'regular';
  const glyph =
    o.glyphZone ??
    (o.glyphIcon ? svg(o.glyphIcon).size(env.tokens.density[density].glyph) : o.glyphText);
  const meta = o.metadataZone ?? (o.metadata !== undefined ? String(o.metadata) : undefined);
  const instance = mountPrimitive(
    listItemPrimitive,
    {
      ...o,
      hasGlyph: Boolean(glyph),
      hasMetadata: Boolean(meta),
      hasTrailingAction: o.trailingActionZone != null,
    },
    env,
    o.instance,
  );
  const s = instance.getState();
  const rowVar = s.twoLine ? `two-line-${density}` : 'single';
  const shared = { instance, context, density, container: 'row' as const };
  const row = (
    slot: keyof typeof listItemPrimitive.slotNames,
    extra?: Omit<RenderPartOptions, 'instance' | 'part'>,
  ) => renderPart({ ...shared, part: instance.part(slot), ...extra });
  const art = o.artwork;
  const { space, colors, fontSize, opacity, stroke } = env.tokens;
  const sub = row('subtitle', {
    container: 'div',
    variant: art ? 'illustrated' : s.subtitleTruncate,
    styleOverride: !art && s.subtitleTruncate === 'start' ? { truncate: 'start' } : undefined,
    children: [o.subtitle],
  });
  if (art) sub?.whitespace_normal().w_full().px(space.s8).py(space.s6);
  const title = row('title', { container: 'div', children: [o.title] });
  if (art)
    title
      ?.text_center()
      .text_size(fontSize.lg)
      .py(space.s4)
      .border_b(stroke.hairline)
      .border_color(colors.rule);
  const content = row('content', {
    container: 'column',
    children: [title, sub],
  });
  const illustration = art
    ? v_flex()
        .w(density === 'compact' ? space.s32 * 3 : space.s32 * 4)
        .h(density === 'compact' ? space.s32 * 2 : space.s32 * 2 + space.s16)
        .flex_none()
        .justify_center()
        .overflow_hidden()
        .bg(colors.well)
        .opacity(s.disabled ? opacity.disabled : opacity.full)
        .child(image(art.src).w_full().flex_none().accessibility_label(art.alt))
    : null;
  const mainEl = row('main', {
    variant: s.interactive ? rowVar : `passive-${rowVar}`,
    tone: o.tone,
    focused: o.focused,
    extraStates: o.pressed ? ['pressed'] : undefined,
    tooltip: o.tooltip,
    styleOverride: art ? { padding: space.s0, gap: space.s0 } : undefined,
    container: art ? 'column' : 'row',
    children: art
      ? [
          h_flex()
            .w_full()
            .items_center()
            .child(illustration ?? div())
            .child(content ?? div())
            .children(
              [
                row('glyph', { tone: o.glyphTone ?? o.tone, children: [glyph] }),
                row('metadata', { tone: o.metadataTone ?? o.tone, children: [meta] }),
                row('spinner', { pendingIndicator: true }),
              ].filter((node): node is NativeElement => node !== null),
            ),
          art.footer
            ? h_flex()
                .w_full()
                .bg(colors.glass)
                .px(space.s8)
                .py(space.s4)
                .border_t(stroke.hairline)
                .border_color(colors.rule)
                .text_size(fontSize.sm)
                .opacity(s.disabled ? opacity.muted : opacity.full)
                .child(art.footer)
            : null,
        ]
      : [
          row('glyph', { tone: o.glyphTone ?? o.tone, children: [glyph] }),
          content,
          row('metadata', { tone: o.metadataTone ?? o.tone, children: [meta] }),
          row('spinner', { pendingIndicator: true }),
        ],
  });
  const trail = row('trailingAction', { children: [o.trailingActionZone] });
  return row('root', { variant: rowVar, children: [mainEl, trail] }) ?? div().id(o.id);
}

function extractFields(o: ListItemOptions) {
  return {
    twoLine: (o.subtitle ?? '').length > 0,
    subtitleTruncate: (o.subtitleTruncate ?? 'end') as TruncateMode,
    ariaLabel: o.ariaLabel,
    interactive: o.interactive ?? Boolean(o.selectable || o.onPress || o.onSelectedChange),
    selectable: o.selectable === true,
    extPending: o.pending === true,
    hasGlyph: o.hasGlyph === true,
    hasMetadata: o.hasMetadata === true,
    hasTrailingAction: o.hasTrailingAction === true,
  };
}

function project(s: ListItemStoreState): PS {
  return {
    interactive: s.interactive,
    selected: s.selected,
    disabled: s.disabled,
    pending: s.pending || s.extPending,
  };
}

function commonAttrs(s: ListItemStoreState) {
  return {
    'data-layout': s.twoLine ? 'two-line' : 'single-line',
    ...(s.interactive ? { 'data-interactive': '' } : { 'data-passive': '' }),
    ...(s.selected ? { 'data-selected': '' } : {}),
    ...(s.disabled ? { 'data-disabled': '' } : {}),
    ...(s.pending || s.extPending ? { 'data-pending': '' } : {}),
  };
}
