/**
 * A row of cards of any width on one retained track, for a `carousel` of content instead of
 * pictures. It has no chosen slide: it has a place, which a page arrow, a drag, a sideways
 * wheel, or a mark below the row moves, and which stays while cards come, go, or change width.
 *
 * Only cards in or near the view are drawn. The plain wheel is left to the page around the row.
 */

import { h_flex, v_flex } from 'gpui-base';
import { type Color, div, type NativeElement, svg } from 'gpui-kit';
import { renderSkinGlyph } from '../../adapter/apply-skin.ts';
import { renderChartMark } from '../../adapter/chart-mark.ts';
import { cancelClickGesture } from '../../adapter/click-gesture.ts';
import { formatPartAddress } from '../../adapter/host.ts';
import {
  type KitRenderContext,
  mountPrimitive,
  renderPart,
  resolveRenderEnvironment,
} from '../../adapter/render-part.ts';
import {
  anchorOf,
  type CardRow,
  cardsInView,
  cardsNear,
  clampToRow,
  offsetOfAnchor,
  offsetShowing,
  type PageDirection,
  pageOffset,
  type RowAnchor,
  type RowCard,
  restOffset,
  rowEnd,
  rowPosition,
} from '../../behaviors/card-row.ts';
import { CLICK_DRAG_THRESHOLD_PX } from '../../behaviors/click-gesture.ts';
import type { ChartMark } from '../../behaviors/mark-geometry.ts';
import { createRovingFocus, type RovingFocusBehavior } from '../../behaviors/roving-focus.ts';
import {
  type BaseSlotProps,
  definePrimitive,
  type KitWheelEvent,
  type PrimitiveBaseOptions,
} from '../../define-primitive.ts';
import { resolvePartStyle, type SkinPartStyle } from '../../skins/contract.ts';
import { NEUTRAL_SKIN } from '../../skins/neutral.ts';
import { type ControllerHandle, createController } from '../../store.ts';

/** Asks for one card in view. Each new `turn` is carried out once, so a redraw repeats nothing. */
interface CardRowReveal {
  readonly id: string;
  readonly turn: number;
  /** `false` puts the row there at once, as at the start of a visit. */
  readonly glide?: boolean | undefined;
}

interface StoreState {
  readonly cards: readonly RowCard[];
  readonly gap: number;
  /** Width of the view; `null` until the caller or the host has told it. */
  readonly view: number | null;
  readonly measured: number | null;
  readonly offset: number;
  readonly anchor: RowAnchor | null;
  /** Whether the host glides to `offset` or puts the row there. */
  readonly glides: boolean;
  /** Where the present glide began; the cards it passes are drawn until it is over. */
  readonly leaving: { readonly offset: number; readonly untilMs: number } | null;
  readonly turn: number | null;
  readonly label: string;
  readonly previousLabel: string;
  readonly nextLabel: string;
  readonly focusedKey: string | null;
  /** Address of the part that the pointer focused; no focus mark until the focus has left it. */
  readonly pointerOn: string | null;
}

interface MarkProps extends BaseSlotProps {
  readonly value: string;
  readonly label: string;
}

interface CardRowApi {
  /** How far the row is moved, in pixels. */
  readonly offset: () => number;
  readonly canPage: (direction: PageDirection) => boolean;
  readonly page: (direction: PageDirection) => void;
  /** Brings a card wholly into view with the smallest move. */
  readonly reveal: (id: string, glide?: boolean) => void;
  readonly isInView: (id: string) => boolean;
  /** Whether the Tab key stops at the mark of this card; the arrow keys lead to the others. */
  readonly isTabStop: (id: string) => boolean;
  readonly moveBy: (pixels: number) => boolean;
  readonly drag: {
    readonly start: (x: number) => void;
    readonly move: (x: number, held: boolean) => void;
    readonly end: () => void;
  };
  /** Notes what a part was pressed with; only the pointer leaves the focus mark out. */
  readonly pressedBy: (slot: string, key: string, source: string | null) => void;
  /** Tells the caller that the mark of a card was pressed. */
  readonly pressed: (id: string, context: unknown) => void;
  readonly roving: RovingFocusBehavior<StoreState, MarkProps>;
}

interface CardRowOptions extends PrimitiveBaseOptions {
  readonly cards?: readonly RowCard[] | undefined;
  readonly gap?: number | undefined;
  readonly viewWidth?: number | undefined;
  readonly reveal?: CardRowReveal | undefined;
  /** Duration of a glide, in milliseconds. */
  readonly glideMs?: number | undefined;
  readonly label?: string | undefined;
  readonly previousLabel?: string | undefined;
  readonly nextLabel?: string | undefined;
  /** Runs after the person moved the row, before the redraw. */
  readonly onMove?: (() => void) | undefined;
  readonly onMarkPress?: ((id: string, context: unknown) => void) | undefined;
  readonly controller?: ControllerHandle<CardRowApi> | undefined;
}

export interface CardRowItem extends RowCard {
  /** Names the card's mark. */
  readonly label: string;
  readonly mark: ChartMark;
  readonly color: Color;
  /** The same color for a card outside the view; it still needs three to one. */
  readonly quietColor: Color;
  /**
   * Takes the place of the mark of a card that wants attention: a sign, never a color alone.
   * While such a card is out of view, the arrow on its side carries the sign and names it.
   */
  readonly flag?:
    | { readonly icon: string; readonly color: Color; readonly label: string }
    | undefined;
  /**
   * Called only for a card in or near the view; `isSeen` says whether some of it, without its
   * `cardEdge`, is in view or glides through it.
   */
  readonly cardZone: (isSeen: boolean) => NativeElement;
}

interface CardRowRenderOptions extends Omit<CardRowOptions, 'cards' | 'glideMs'> {
  readonly id: string;
  readonly label: string;
  readonly items: readonly CardRowItem[];
  readonly gap: number;
  /** `line`: for marks that stand in a line with other controls instead of under the cards. */
  readonly marksVariant?: 'line' | undefined;
  /** Pixels from the top of the row to the middle of the arrows; the middle of the row without it. */
  readonly arrowCenter?: number | undefined;
  readonly previousIcon?: string | undefined;
  readonly nextIcon?: string | undefined;
  /** How far beside the view a card is still drawn, so that a short move meets no empty place. */
  readonly drawAhead?: number | undefined;
  /** The part of a card at either side that does not make it a seen one. */
  readonly cardEdge?: number | undefined;
}

/** The row of cards, and the marks that move it; `null` while all cards fit. */
interface CardRowZones {
  readonly rowZone: NativeElement;
  readonly marksZone: NativeElement | null;
}

const DRAW_AHEAD_PX = 48;
const MARK_SCHEMA = { value: 'string', label: 'string' } as const;

const cardRowPrimitive = definePrimitive({
  name: 'carousel',
  options: {
    cards: 'value',
    gap: 'number',
    viewWidth: 'number',
    reveal: 'value',
    glideMs: 'number',
    label: 'string',
    previousLabel: 'string',
    nextLabel: 'string',
    onMove: 'callback',
    onMarkPress: 'callback',
    controller: 'value',
  },
  state: (o: CardRowOptions): StoreState => syncRow(o, EMPTY_ROW),
  sync: syncRow,
  api: (ctx): CardRowApi => {
    let held: { x: number; offset: number; moved: boolean } | null = null;
    let inView: { readonly of: StoreState | null; readonly ids: ReadonlySet<string> } = {
      of: null,
      ids: new Set(),
    };
    const place = () => ctx.store.get().offset;
    const go = (target: number, glide: boolean): boolean => {
      const s = ctx.store.get();
      const moved = moveRow(s, target, glide, ctx.options().glideMs ?? 0);
      if (moved === null) return false;
      ctx.store.set(moved);
      ctx.options().onMove?.();
      return true;
    };
    const canPage = (direction: PageDirection) => {
      const s = ctx.store.get();
      return direction === 'back' ? s.offset > 0 : s.offset < rowEnd(rowOf(s));
    };
    return {
      offset: place,
      canPage,
      page: (direction) => {
        if (canPage(direction)) go(pageOffset(rowOf(ctx.store.get()), place(), direction), true);
      },
      reveal: (id, glide = true) => {
        const row = rowOf(ctx.store.get());
        const at = row.cards.findIndex((card) => card.id === id);
        if (at >= 0) go(offsetShowing(row, at, place()), glide);
      },
      isInView: (id) => {
        const s = ctx.store.get();
        // Every mark asks, so the cards are gone through once for each state.
        if (inView.of !== s) {
          const shown = cardsInView(rowOf(s), s.offset);
          const cards = shown === null ? [] : s.cards.slice(shown.first, shown.last + 1);
          inView = { of: s, ids: new Set(cards.map((card) => card.id)) };
        }
        return inView.ids.has(id);
      },
      isTabStop: (id) => {
        const { cards, focusedKey } = ctx.store.get();
        // The focused mark, or the first one where its card has gone.
        if (id === focusedKey) return true;
        return id === cards[0]?.id && !cards.some((card) => card.id === focusedKey);
      },
      moveBy: (pixels) => go(place() + pixels, false),
      drag: {
        start: (x) => {
          held = rowEnd(rowOf(ctx.store.get())) > 0 ? { x, offset: place(), moved: false } : null;
        },
        move: (x, pressed) => {
          if (held === null) return;
          if (!pressed) {
            held = null;
            return;
          }
          const by = held.x - x;
          if (!held.moved && Math.abs(by) < CLICK_DRAG_THRESHOLD_PX) return;
          if (!held.moved) cancelClickGesture();
          held.moved = true;
          go(held.offset + by, false);
        },
        end: () => {
          if (held?.moved === true) {
            // The host reports the click on a card after the release: the card followed the pointer.
            cancelClickGesture();
            go(restOffset(rowOf(ctx.store.get()), place()), true);
          }
          held = null;
        },
      },
      pressedBy: (slot, key, source) => {
        const pointerOn = source === 'pointer' ? formatPartAddress(ctx.id, slot, key) : null;
        if (pointerOn !== ctx.store.get().pointerOn) ctx.store.set({ pointerOn });
      },
      pressed: (id, context) => ctx.options().onMarkPress?.(id, context),
      roving: createRovingFocus<CardRowOptions, StoreState, MarkProps>(ctx, {
        slot: 'mark',
        stateKey: 'focusedKey',
        tabStopMode: 'roving',
        orientation: () => 'horizontal',
      }),
    };
  },
  slots: (slot) => ({
    root: slot<BaseSlotProps, StoreState>({
      role: 'region',
      state: (s) => s,
      attrs: (s) => ({
        'aria-roledescription': 'carousel',
        'aria-label': s.label,
        'data-offset': String(s.offset),
      }),
    }),
    previous: slot<BaseSlotProps, object>({
      role: 'button',
      focus: 'tab-stop',
      present: (_s, { api }) => api.canPage('back'),
      attrs: (s, { id }) => ({ id: `${id}-previous`, 'aria-label': s.previousLabel }),
      // The cards lie behind the arrow: without this they would take the press too.
      on: { pointerDown: (event) => event.stopPropagation() },
      press: ({ api }, event) => {
        api.pressedBy('previous', '', event?.source ?? null);
        api.page('back');
      },
    }),
    next: slot<BaseSlotProps, object>({
      role: 'button',
      focus: 'tab-stop',
      present: (_s, { api }) => api.canPage('on'),
      attrs: (s, { id }) => ({ id: `${id}-next`, 'aria-label': s.nextLabel }),
      on: { pointerDown: (event) => event.stopPropagation() },
      press: ({ api }, event) => {
        api.pressedBy('next', '', event?.source ?? null);
        api.page('on');
      },
    }),
    viewport: slot<BaseSlotProps, StoreState>({
      state: (s) => s,
      attrs: (_s, { id }) => ({ id: `${id}-viewport` }),
      on: {
        pointerDown: (event, { api }) => api.drag.start(event.x),
        pointerMove: (event, { api }) => api.drag.move(event.x, event.button === 'left'),
        pointerUp: (_event, { api }) => api.drag.end(),
        wheel: (event, { state, api }) => {
          const across = sidewaysOf(event);
          if (across === 0 || rowEnd(rowOf(state)) === 0) return;
          // Also at either end of the row: a sideways wheel must not move what lies around it.
          event.stopPropagation();
          api.moveBy(-across);
        },
      },
    }),
    track: slot<BaseSlotProps, StoreState>({
      state: (s) => s,
      attrs: (_s, { id }) => ({ id: `${id}-track` }),
    }),
    marks: slot<BaseSlotProps, StoreState>({
      role: 'group',
      present: (s) => rowEnd(rowOf(s)) > 0,
      state: (s) => s,
      attrs: (s, { id }) => ({ id: `${id}-marks`, 'aria-label': s.label }),
    }),
    mark: slot<MarkProps, { readonly active: boolean }>({
      role: 'button',
      focus: 'roving',
      props: MARK_SCHEMA,
      keys: ['ArrowLeft', 'ArrowRight', 'Home', 'End'],
      on: {
        keyDown: (event, { key, api }) => {
          api.pressedBy('mark', key, null);
          api.roving.handleKeyDown(key, event);
        },
        focus: ({ key, api }) => api.roving.handleItemFocus(key),
      },
      state: (_s, { key, api }) => ({ active: api.isInView(key) }),
      attrs: (_s, { id, key, props, api }) => ({
        id: `${id}-mark-${key}`,
        tabindex: api.isTabStop(key) ? '0' : '-1',
        'aria-label': props.label,
        'data-state': api.isInView(key) ? 'active' : 'inactive',
      }),
      press: ({ key, api }, event) => {
        api.roving.handleItemFocus(key);
        api.pressedBy('mark', key, event?.source ?? null);
        api.reveal(key);
        api.pressed(key, event?.context);
      },
    }),
    position: slot<BaseSlotProps, StoreState>({
      role: 'status',
      present: (s) => rowEnd(rowOf(s)) > 0,
      state: (s) => s,
      attrs: (_s, { id }) => ({ id: `${id}-position`, 'aria-live': 'polite' }),
    }),
  }),
  agent: { actions: ['page', 'reveal'] },
});

/** Creates an external controller for a card row: its place, and a way to ask for a card. */
export function createCardRowController(): ControllerHandle<CardRowApi> {
  return createController<CardRowApi>();
}

/** The row with its marks below. */
export function renderCardRow(
  context: KitRenderContext | undefined,
  options: CardRowRenderOptions,
): NativeElement {
  const { rowZone, marksZone } = cardRowZones(context, options);
  return v_flex()
    .w_full()
    .children(marksZone === null ? [rowZone] : [rowZone, marksZone]);
}

/** The row and its marks apart, for a screen that keeps the marks in view while the row scrolls. */
export function cardRowZones(
  context: KitRenderContext | undefined,
  options: CardRowRenderOptions,
): CardRowZones {
  const env = resolveRenderEnvironment(context);
  const { items, previousIcon, nextIcon, drawAhead, cardEdge, arrowCenter } = options;
  const instance = mountPrimitive(
    cardRowPrimitive,
    {
      id: options.id,
      label: options.label,
      gap: options.gap,
      cards: items.map(({ id, width }) => ({ id, width })),
      viewWidth: options.viewWidth,
      reveal: options.reveal,
      glideMs: env.reducedMotion ? 0 : env.tokens.motion.slowMs,
      previousLabel: options.previousLabel,
      nextLabel: options.nextLabel,
      onMove: options.onMove,
      onMarkPress: options.onMarkPress,
      controller: options.controller,
    },
    env,
  );
  const { pointerOn } = instance.getState();
  if (pointerOn !== null && env.host?.isPartFocused(pointerOn) === false) {
    instance.store.set({ pointerOn: null });
  }
  const s = instance.getState();
  const row = rowOf(s);
  const base = { instance, context };
  const near = drawnCards(s, drawAhead ?? DRAW_AHEAD_PX);
  const seen = drawnCards(s, 0 - (cardEdge ?? 0));
  const cards = items.map((item, at) =>
    near[at] === true
      ? div()
          .flex_none()
          .w(item.width)
          .child(item.cardZone(seen[at] === true))
      : div().id(`${options.id}-place-${item.id}`).flex_none().w(item.width),
  );
  const track = renderPart({
    ...base,
    part: instance.part('track'),
    container: 'row',
    children: cards,
    styleOverride: {
      position: 'relative',
      flexShrink: 0,
      alignItems: 'start',
      gap: s.gap,
      inset: { left: 0 - s.offset },
      // Always declared: a host that loses the transition for one frame jumps on the next glide.
      transitions: [
        {
          property: 'left',
          duration: s.glides ? env.tokens.motion.slowMs : env.tokens.motion.instantMs,
          easing: 'ease-out',
        },
      ],
    },
  });
  const viewport = renderPart({
    ...base,
    part: instance.part('viewport'),
    container: 'row',
    windowDrag: 'over-presses',
    styleOverride: {
      width: 'full',
      alignItems: 'start',
      justifyContent: rowEnd(row) > 0 ? 'start' : 'center',
    },
    children: [track],
  });
  if (options.viewWidth === undefined) {
    viewport?.on_size_change(({ width }, cx) => {
      if (Number.isFinite(width) && width > 0 && instance.getState().measured !== width) {
        instance.store.set({ measured: width });
        cx.notify();
      }
    });
  }

  const hidden = hiddenFlags(row, s.offset, items);
  const arrow = (slot: 'previous' | 'next', name: string, icon: string | undefined) => {
    const flagged = hidden[slot];
    const [first] = flagged;
    const tone = first === undefined ? undefined : 'danger';
    const style = resolvePartStyle(
      env.skin,
      env.tokens,
      { component: 'carousel', part: slot, variant: 'overlay', tone },
      NEUTRAL_SKIN,
    );
    const label = [name, ...flagTexts(flagged)].join('. ');
    const sign =
      first === undefined
        ? null
        : svg(first.icon).size(env.tokens.space.s20).text_color(first.color);
    const way = icon === undefined ? arrowGlyph(slot, style) : arrowIcon(icon, style);
    const button = renderPart({
      ...base,
      part: instance.part(slot),
      container: 'row',
      variant: 'overlay',
      tone,
      tooltip: label,
      quietFocus: s.pointerOn === formatPartAddress(options.id, slot, ''),
      children: slot === 'previous' ? [way, sign] : [sign, way],
    });
    if (button === null) return null;
    const size = typeof style.height === 'number' ? style.height : 0;
    const place = h_flex().absolute().items_center();
    if (arrowCenter === undefined) place.top(0).bottom(0);
    else place.top(arrowCenter - size / 2);
    if (slot === 'previous') place.left(env.tokens.space.s8);
    else place.right(env.tokens.space.s8);
    return place.child(button);
  };
  const stage = div().relative().flex_none();
  // A view told narrower than its place keeps both arrows inside it.
  if (options.viewWidth === undefined) stage.w_full();
  else stage.w(options.viewWidth);
  for (const part of [
    viewport,
    arrow('previous', s.previousLabel, previousIcon),
    arrow('next', s.nextLabel, nextIcon),
  ]) {
    if (part !== null) stage.child(part);
  }

  return {
    rowZone:
      renderPart({
        ...base,
        part: instance.part('root'),
        container: 'column',
        // Clipped content has no height of its own to a layout: a page around it would squeeze it.
        styleOverride: { flexShrink: 0 },
        children: [stage],
      }) ?? div().id(options.id),
    marksZone: rowEnd(row) > 0 ? renderMarks(context, instance, items, options.marksVariant) : null,
  };
}

/** So many flagged cards are named on an arrow; further ones are counted. */
const NAMED_FLAGS = 3;

const EMPTY_ROW: StoreState = {
  cards: [],
  gap: 0,
  view: null,
  measured: null,
  offset: 0,
  anchor: null,
  glides: false,
  leaving: null,
  turn: null,
  label: '',
  previousLabel: '',
  nextLabel: '',
  focusedKey: null,
  pointerOn: null,
};

// The flagged cards on either side of the view; one that the edge cuts off counts as hidden.
function hiddenFlags(row: CardRow, offset: number, items: readonly CardRowItem[]) {
  const shown = cardsInView(row, offset);
  const flagsOf = (part: readonly CardRowItem[]) =>
    part.flatMap(({ label, flag }) =>
      flag === undefined
        ? []
        : [{ name: label, icon: flag.icon, color: flag.color, says: flag.label }],
    );
  return {
    // The nearest first, at either side.
    previous: flagsOf(items.slice(0, shown?.first ?? 0)).reverse(),
    next: flagsOf(shown === null ? [] : items.slice(shown.last + 1)),
  };
}

// `Needs you: alpha, beta, gamma, and 2 more`, one such text for each kind of flag.
function flagTexts(
  flagged: readonly { readonly name: string; readonly says: string }[],
): readonly string[] {
  const kinds = [...new Set(flagged.map(({ says }) => says))];
  return kinds.map((says) => {
    const names = flagged.filter((flag) => flag.says === says).map(({ name }) => name);
    const more = names.length - NAMED_FLAGS;
    const listed = more > 0 ? [...names.slice(0, NAMED_FLAGS), `${more} more`] : names;
    return `${says.charAt(0).toUpperCase()}${says.slice(1)}: ${listed.join(', ')}`;
  });
}

// The line of marks: one per card, and which of the cards stand in view.
function renderMarks(
  context: KitRenderContext | undefined,
  instance: ReturnType<typeof cardRowPrimitive.create>,
  items: readonly CardRowItem[],
  variant: 'line' | undefined,
): NativeElement | null {
  const { tokens: t } = resolveRenderEnvironment(context);
  const s = instance.getState();
  const base = { instance, context, container: 'row' } as const;
  const marks = items.map((item) => {
    const part = instance.part('mark', { value: item.id, label: markLabel(item) });
    const { active } = part.state;
    const size = t.control.iconSm;
    return renderPart({
      ...base,
      part,
      tooltip: markLabel(item),
      quietFocus: s.pointerOn === formatPartAddress(instance.id, 'mark', item.id),
      children: [
        item.flag === undefined
          ? renderChartMark({
              id: `${part.attrs.id ?? item.id}-shape`,
              mark: item.mark,
              color: active ? item.color : item.quietColor,
              behind: t.colors.canvas,
              size,
              radius: active ? t.space.s5 : t.space.s4,
            })
          : svg(item.flag.icon).size(size).text_color(item.flag.color),
      ],
    });
  });
  const position = renderPart({
    ...base,
    part: instance.part('position'),
    variant: 'beside',
    children: [rowPosition(rowOf(s), s.offset)],
  });
  // A mark keeps its full area to press; the position, then the marks, take a further line.
  return (
    renderPart({
      ...base,
      variant,
      part: instance.part('marks'),
      children: [...marks, position],
    })?.flex_wrap() ?? null
  );
}

function markLabel({ label, flag }: CardRowItem): string {
  return flag === undefined ? label : `${label}, ${flag.label}`;
}

function arrowGlyph(slot: 'previous' | 'next', style: SkinPartStyle): NativeElement | string {
  return renderSkinGlyph(style, slot === 'previous' ? 'left' : 'right');
}

function arrowIcon(path: string, style: SkinPartStyle): NativeElement {
  const icon = svg(path);
  if (style.glyph?.size !== undefined) icon.size(style.glyph.size);
  if (style.glyph?.color !== undefined) icon.text_color(style.glyph.color);
  return icon;
}

function rowOf({ cards, gap, view }: StoreState): CardRow {
  return { cards, gap, view: view ?? Number.POSITIVE_INFINITY };
}

// The place holds while the options are the same; a changed row is entered at the same card.
function syncRow(o: CardRowOptions, cur: StoreState): StoreState {
  const view = o.viewWidth ?? cur.measured;
  const gap = o.gap ?? 0;
  const cards = o.cards ?? [];
  const same = view === cur.view && gap === cur.gap && sameCards(cards, cur.cards);
  let next: StoreState = {
    ...cur,
    label: o.label ?? 'Cards',
    previousLabel: o.previousLabel ?? 'Previous cards',
    nextLabel: o.nextLabel ?? 'Next cards',
  };
  if (!same) {
    next = { ...next, cards, gap, view, glides: false, leaving: null };
    const widthBefore = cur.cards.find((card) => card.id === cur.anchor?.id)?.width;
    const widthNow = cards.find((card) => card.id === cur.anchor?.id)?.width;
    const resized = view !== cur.view || (widthNow !== undefined && widthNow !== widthBefore);
    next = { ...next, offset: Math.round(offsetOfAnchor(rowOf(next), cur.anchor, resized)) };
  }
  const { reveal } = o;
  if (reveal === undefined || reveal.turn === cur.turn || view === null) return next;
  const at = cards.findIndex((card) => card.id === reveal.id);
  const target = at < 0 ? next.offset : offsetShowing(rowOf(next), at, next.offset);
  return {
    ...next,
    ...moveRow(next, target, reveal.glide !== false, o.glideMs ?? 0),
    turn: reveal.turn,
  };
}

function sameCards(a: readonly RowCard[], b: readonly RowCard[]): boolean {
  return (
    a.length === b.length &&
    a.every((card, at) => card.id === b[at]?.id && card.width === b[at]?.width)
  );
}

// A way longer than the view is no glide: all cards on it would have to be drawn.
function moveRow(
  s: StoreState,
  target: number,
  glide: boolean,
  glideMs: number,
): Pick<StoreState, 'offset' | 'anchor' | 'glides' | 'leaving'> | null {
  const row = rowOf(s);
  const offset = clampToRow(row, Math.round(target));
  if (offset === s.offset) return null;
  const now = Date.now();
  const from = s.leaving !== null && now < s.leaving.untilMs ? s.leaving.offset : s.offset;
  const glides = glide && glideMs > 0 && Math.abs(offset - s.offset) <= row.view;
  return {
    offset,
    anchor: anchorOf(row, offset),
    glides,
    leaving: glides ? { offset: from, untilMs: now + glideMs } : null,
  };
}

// The cards near the view and, until a glide is over, those on its way.
function drawnCards(s: StoreState, ahead: number): readonly boolean[] {
  const row = rowOf(s);
  const near = cardsNear(row, s.offset, ahead);
  if (s.leaving === null || Date.now() >= s.leaving.untilMs) return near;
  const from = Math.min(s.leaving.offset, s.offset);
  const way = { ...row, view: row.view + Math.abs(s.leaving.offset - s.offset) };
  const passed = cardsNear(way, from, 0);
  return near.map((isNear, at) => isNear || passed[at] === true);
}

// The host itself turns Shift with the wheel into a sideways one on some platforms only.
function sidewaysOf(event: KitWheelEvent): number {
  if (Math.abs(event.deltaX) > Math.abs(event.deltaY)) return event.deltaX;
  return event.modifiers.shift ? event.deltaY : 0;
}
