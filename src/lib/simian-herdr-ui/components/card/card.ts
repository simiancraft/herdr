/**
 * Headless `card` primitive and GPUI adapter renderer.
 *
 * Square glass surface with edge-flush art, a plate title band, an optional
 * selectable header button kept sibling to body rows and footer actions so
 * embedded controls never nest inside another button, rows, and a ruled footer.
 */

import { h_flex } from 'gpui-base';
import { div, image, type NativeElement } from 'gpui-kit';
import {
  type KitRenderContext,
  mountPrimitive,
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
  type KitPressEvent,
  type PrimitiveBaseOptions,
} from '../../define-primitive.ts';
import type { KitDensity } from '../../skins/contract.ts';
import { type ControllerHandle, createController } from '../../store.ts';

type ZoneInput = NativeElement | readonly (NativeElement | null | undefined)[] | null | undefined;
type CardRow = { readonly id?: string | undefined; readonly label: string; readonly value: string };
type CardPresence = Readonly<Record<'art' | 'title' | 'subtitle' | 'rows' | 'footer', boolean>>;
type CardSlot =
  'root' | 'art' | 'identity' | 'selectTrigger' | 'title' | 'subtitle' | 'rows' | 'footer';

interface CardApi extends Omit<PressBehavior, 'handleKeyDown'> {
  readonly isInteractive: () => boolean;
  readonly isSelected: () => boolean;
  readonly setSelected: (next: boolean) => boolean;
  readonly toggleSelected: () => boolean;
}

export type CardController = ControllerHandle<CardApi>;

interface CardOptions extends PrimitiveBaseOptions, PressBehaviorOptions {
  readonly selectable?: boolean | undefined;
  readonly selected?: boolean | undefined;
  readonly defaultSelected?: boolean | undefined;
  readonly onSelectedChange?: ((selected: boolean) => void) | undefined;
  readonly ariaLabel?: string | undefined;
  readonly artAlt?: string | undefined;
  readonly presence?: CardPresence | undefined;
  readonly controller?: CardController | undefined;
}

interface CardStoreState extends PressStateSlice {
  readonly interactive: boolean;
  readonly selectable: boolean;
  readonly selected: boolean;
  readonly ariaLabel: string | undefined;
  readonly artAlt: string | undefined;
  readonly presence: CardPresence;
}

export interface CardRenderOptions extends Omit<CardOptions, 'presence'> {
  readonly id: string;
  readonly title?: string | undefined;
  readonly subtitle?: string | undefined;
  readonly tooltip?: string | undefined;
  readonly artSrc?: string | undefined;
  readonly artZone?: NativeElement | null | undefined;
  readonly rows?: readonly (CardRow | NativeElement)[] | undefined;
  readonly bodyZone?: ZoneInput;
  readonly footerZone?: ZoneInput;
  readonly focused?: boolean | undefined;
  readonly density?: KitDensity | undefined;
  readonly instance?: CardPrimitiveInstance | undefined;
}

export const cardPrimitive = definePrimitive({
  name: 'card',
  options: {
    selectable: 'boolean',
    selected: 'boolean',
    defaultSelected: 'boolean',
    onSelectedChange: 'callback',
    disabled: 'boolean',
    focusableWhenDisabled: 'boolean',
    onPress: 'action',
    ariaLabel: 'string',
    artAlt: 'string',
    presence: 'value',
    controller: 'value',
  },
  controlled: ['selected'],
  state: (o: CardOptions): CardStoreState => ({
    ...initialPressState(o),
    ...cardFlags(o, o.defaultSelected ?? false),
  }),
  sync: (o: CardOptions, s: CardStoreState): Partial<CardStoreState> => ({
    ...syncPressState(o),
    ...cardFlags(o, s.selected),
  }),
  api: (ctx): CardApi => {
    const pb = createPress(ctx);
    const setSelected = (next: boolean): boolean => {
      const opts = ctx.options();
      if (opts.selectable !== true || pb.isUnavailable() || ctx.store.get().selected === next)
        return false;
      if (!ctx.isControlled('selected')) ctx.store.set({ selected: next });
      opts.onSelectedChange?.(next);
      return true;
    };
    const toggleSelected = () => setSelected(!ctx.store.get().selected);
    const press = (event?: KitPressEvent): boolean => {
      if (!ctx.store.get().interactive) return false;
      const ok = pb.press(event);
      if (ok && ctx.options().selectable === true) toggleSelected();
      return ok;
    };
    return {
      ...pb,
      isInteractive: () => ctx.store.get().interactive,
      isSelected: () => ctx.store.get().selected && ctx.store.get().selectable,
      setSelected,
      toggleSelected,
      press,
    };
  },
  slots: (slot) => {
    const id = (s: CardStoreState) => s;
    const mk = (present: (s: CardStoreState) => boolean) =>
      slot<BaseSlotProps, CardStoreState>({ present, state: id });
    return {
      root: slot<BaseSlotProps, CardStoreState>({
        role: 'article',
        state: id,
        attrs: (s, ctx) => ({
          ...cardAttrs(s, ctx.id),
          ...(s.presence.art ? { 'data-has-art': '' } : {}),
          ...(s.disabled ? { 'data-disabled': '' } : {}),
        }),
      }),
      art: slot<BaseSlotProps, CardStoreState>({
        present: (s) => s.presence.art,
        state: id,
        attrs: (s) => (s.artAlt ? { 'aria-label': s.artAlt } : { 'aria-hidden': 'true' }),
      }),
      identity: slot<BaseSlotProps, CardStoreState>({
        present: (s) => s.presence.title || s.presence.subtitle || s.interactive,
        state: id,
        attrs: (s) => ({
          ...(s.interactive ? { 'data-interactive': '' } : {}),
          ...(s.selected && s.selectable ? { 'data-selected': '' } : {}),
        }),
      }),
      selectTrigger: slot<BaseSlotProps, CardStoreState>({
        role: 'button',
        focus: 'tab-stop',
        present: (s) => s.interactive,
        state: id,
        attrs: (s, ctx) => ({
          id: `${ctx.id}-select-trigger`,
          ...cardAttrs(s, ctx.id),
          ...(s.selectable ? { 'aria-pressed': s.selected ? 'true' : 'false' } : {}),
          ...(s.pending ? { 'aria-busy': 'true', 'data-pending': '' } : {}),
          ...(s.pending || (s.disabled && s.focusableWhenDisabled)
            ? { 'aria-disabled': 'true' }
            : {}),
          ...(s.disabled ? { 'data-disabled': '' } : {}),
        }),
        press: ({ api }, event) => {
          api.press(event);
        },
      }),
      title: slot<BaseSlotProps, CardStoreState>({
        present: (s) => s.presence.title,
        state: id,
        attrs: (_s, ctx) => ({ id: `${ctx.id}-title` }),
      }),
      subtitle: mk((s) => s.presence.subtitle),
      rows: mk((s) => s.presence.rows),
      footer: mk((s) => s.presence.footer),
    };
  },
  agent: { actions: ['press', 'toggleSelected', 'clearError'] },
});

type CardPrimitiveInstance = ReturnType<typeof cardPrimitive.create>;

/** Creates an external imperative controller for a `card` instance. */
export function createCardController(): CardController {
  return createController<CardApi>();
}

/** Renders a `card` component into a GPUI `NativeElement` using the active skin. */
export function renderCard(
  context: KitRenderContext | undefined,
  options: CardRenderOptions,
): NativeElement {
  const env = resolveRenderEnvironment(context);
  const title = options.title?.trim() ?? '';
  const subtitle = options.subtitle?.trim() ?? '';
  const artSrc = options.artSrc?.trim() ?? '';
  const body = buildCardRows(env.tokens, options.id, options.rows, options.bodyZone);
  const footer = toList(options.footerZone);
  const presence: CardPresence = {
    art: artSrc.length > 0 || (options.artZone !== undefined && options.artZone !== null),
    title: title.length > 0,
    subtitle: subtitle.length > 0,
    rows: body.length > 0,
    footer: footer.length > 0,
  };
  const {
    title: _t,
    subtitle: _s,
    tooltip,
    artSrc: _a,
    artZone,
    rows: _r,
    bodyZone: _b,
    footerZone: _f,
    focused,
    density,
    instance: explicit,
    ...primOpts
  } = options;
  const instance = mountPrimitive(cardPrimitive, { ...primOpts, presence }, env, explicit);
  const put = (
    name: CardSlot,
    children: readonly (NativeElement | string | null | undefined)[],
    container?: 'row' | 'column',
    extra?: {
      readonly variant?: string | undefined;
      readonly focused?: boolean | undefined;
      readonly tooltip?: string | undefined;
    },
  ) =>
    renderPart({
      instance,
      context,
      density,
      part: instance.part(name),
      children,
      container,
      ...extra,
    });

  const artAlt = options.artAlt?.trim();
  const artEl =
    artZone ??
    (artSrc
      ? artAlt
        ? image(artSrc).w_full().flex_none().accessibility_label(artAlt)
        : image(artSrc).w_full().flex_none()
      : null);
  const heading = [put('title', [title]), put('subtitle', [subtitle])];
  const { interactive } = instance.getState();
  const headerChildren = interactive
    ? [put('selectTrigger', heading, 'column', { focused, tooltip })]
    : heading;
  return (
    put(
      'root',
      [
        put('art', [artEl], artZone ? undefined : 'column'),
        put('identity', headerChildren, 'column', {
          variant: interactive ? 'interactive' : 'static',
        }),
        put('rows', body, 'column'),
        put('footer', footer, 'row'),
      ],
      'column',
    ) ?? div().id(options.id)
  );
}

function cardFlags(o: CardOptions, prevSelected: boolean) {
  const selectable = o.selectable === true;
  return {
    interactive: selectable || o.onPress !== undefined,
    selectable,
    selected: selectable && (o.selected ?? prevSelected),
    ariaLabel: o.ariaLabel,
    artAlt: o.artAlt?.trim() || undefined,
    presence: o.presence ?? {
      art: false,
      title: false,
      subtitle: false,
      rows: false,
      footer: false,
    },
  };
}

function cardAttrs(s: CardStoreState, id: string): Record<string, string> {
  return {
    ...(s.ariaLabel !== undefined
      ? { 'aria-label': s.ariaLabel }
      : s.presence.title
        ? { 'aria-labelledby': `${id}-title` }
        : {}),
    ...(s.interactive ? { 'data-interactive': '' } : {}),
    ...(s.selected && s.selectable ? { 'data-selected': '' } : {}),
  };
}

function toList(zone: ZoneInput): NativeElement[] {
  if (zone === undefined || zone === null) return [];
  return Array.isArray(zone)
    ? zone.filter((item): item is NativeElement => Boolean(item))
    : [zone as NativeElement];
}

function buildCardRows(
  t: ReturnType<typeof resolveRenderEnvironment>['tokens'],
  cardId: string,
  rows: readonly (CardRow | NativeElement)[] | undefined,
  bodyZone: ZoneInput,
): NativeElement[] {
  return [
    ...(rows ?? []).map((entry, i) =>
      'label' in entry && 'value' in entry && typeof entry.label === 'string'
        ? h_flex()
            .id(`${cardId}-row-${entry.id ?? i}`)
            .w_full()
            .items_center()
            .justify_between()
            .gap(t.space.s8)
            .children([
              div().text_size(t.fontSize.sm).text_color(t.colors.soft).child(entry.label),
              div()
                .text_size(t.fontSize.sm)
                .font_weight(t.fontWeight.medium)
                .text_color(t.colors.foreground)
                .child(entry.value),
            ])
        : (entry as NativeElement),
    ),
    ...toList(bodyZone),
  ];
}
