import { h_flex, v_flex } from 'gpui-base';
import {
  type Color,
  type Context,
  div,
  type Entity,
  type MouseButtonEvent,
  type MouseMoveEvent,
  type NativeElement,
  type Path,
  svg,
} from 'gpui-kit';
import { onPressClick, stopEvent } from '../../../../lib/simian-herdr-ui/adapter/click-gesture.ts';
import { ICONS } from '../../model/assets.ts';
import { MINI_OPEN_ID } from '../../model/focus/path.ts';
import { attentionWords } from '../../model/format/fleet.ts';
import type { MapCall, MapMark } from '../../model/select/map-marks.ts';
import { button } from '../../ui/button.ts';
import { applyKeyboardFocusMark } from '../../ui/focus.ts';
import { iconWord } from '../../ui/icon-word.ts';
import { scrollArea } from '../../ui/scroll-area.ts';
import type { UiTokens } from '../../ui/tokens.ts';
import { CONTROL, ICON_SIZE, OPACITY, RADIUS, RULE, SPACE, TEXT_SIZE } from '../../ui/tokens.ts';
import { MARK_SIDE, type MarkPath, markPaths, paintMarks, spokenMark } from './marks.ts';

const HIDDEN = 0;
const PIN_SIDE = 14;
/** Of a computer that is away: its area, and what stands on it. */
const AWAY_AREA = '24';
const AWAY_DOT = '73';
const LIST_W = 240;
const LIST_ROW_H = 28;
export const LAST_PLACE = 'Last place viewed';
export interface Dot {
  x: number;
  y: number;
  host: string;
  site: { key: string; name: string; target: { kind: string } };
  parent: { name: string } | undefined;
}
export interface PlacesProps {
  t: UiTokens;
  width: number;
  height: number;
  dots: Iterable<Dot>;
  pin: Dot | undefined;
  focused: Dot | undefined;
  /** Who wants something of the person, or answers the question asked of the map. */
  marks: ReadonlyMap<string, MapMark>;
  markPaths: readonly MarkPath[];
  /** Asked who needs the person, all others step back behind those who do. */
  stepsBack: boolean;
  /** Computers that are away: all of theirs is paler. */
  away: ReadonlySet<string>;
  ink: (host: string) => Color;
  alpha: (color: Color, a: string) => Color;
  jump: (key: string, cx: Context) => void;
  /** A press on a place, which may become a drag of the part in view. */
  press?: ((event: MouseButtonEvent, cx: Context) => void) | undefined;
  /** The mark is where one was last, on a screen that has no place itself. */
  isPast?: boolean | undefined;
}

/** What the picture hears of the pointer, where there is a part in view to move. */
export interface Grip {
  readonly down: (event: MouseButtonEvent, cx: Context) => void;
  readonly move: (event: MouseMoveEvent, cx: Context) => void;
  readonly up: (cx: Context) => void;
}

export interface MiniProps extends PlacesProps {
  mode: 'tree' | 'atlas' | 'cards' | null;
  /** The part in view; none before any screen showed one. */
  box: { x: number; y: number; width: number; height: number } | null;
  /** What `drawPlaces` makes of the same dots, or the view that shows it. */
  places: NativeElement | Entity | null;
  regions: readonly { host: string; path: Path }[];
  focus: string | null;
  fit: (tab: 'tree' | 'universe', cx: Context) => void;
  open: boolean;
  toggle: (cx: Context) => void;
  grip: Grip | null;
  wheel: (delta: number, cx: Context) => void;
  pinch: (delta: number, cx: Context) => void;
}
type NameProps = Pick<MiniProps, 'pin' | 'mode' | 'isPast'>;
/** The strip shows less, so its name also says how many call. */
export function spokenStrip(props: NameProps & Pick<PlacesProps, 'marks'>): string {
  let needs = 0;
  let failed = 0;
  for (const mark of props.marks.values()) {
    if (mark === 'needs') needs++;
    else if (mark === 'failed') failed++;
  }
  const calls = attentionWords(needs, false, { failed });
  return calls === null ? spokenPlace(props) : `${spokenPlace(props)} · ${calls.text}`;
}
/** In the strip: where one is, and which computers hold somebody who calls. */
export function drawStripMarks(props: PlacesProps, pinSide: number): NativeElement {
  const { t, marks } = props;
  const layer = div().absolute().inset_0();
  const ring = drawPin(props, pinSide);
  if (ring) layer.child(ring);
  return layer.children(paintMarks(t, markPaths(stripCalls(props, pinSide), marks)));
}
/** The places and the marks on them; the frame of the window's own view lies beneath. */
export function drawPlaces(props: PlacesProps) {
  const { t, width, height, dots, focused, marks, away, ink, alpha, jump, press } = props;
  const plot = div().absolute().inset_0();
  const ordinary = div().absolute().inset_0();
  if (props.stepsBack) ordinary.opacity(OPACITY.emphasisQuiet);
  const hits: ReturnType<typeof div>[] = [];
  for (const dot of dots) {
    const { x, y, site, parent, host } = dot;
    const kind = site.target.kind;
    const size = kind === 'machine' ? 9 : kind === 'system' ? 6 : 3;
    const color = kind === 'body' ? t.text : ink(host);
    const mark = marks.get(site.key);
    if (mark === undefined)
      ordinary.child(
        div()
          .absolute()
          .left(x - size / 2)
          .top(y - size / 2)
          .size(size)
          .rounded(kind === 'machine' ? 2 : size)
          .bg(away.has(host) ? alpha(color, AWAY_DOT) : color),
      );
    const id = `mini-${site.key}`;
    const hit = site.target.kind === 'body' ? 7 : 24;
    const label = site.name + (parent ? ` · ${parent.name}` : '');
    hits.push(
      onPressClick(
        div()
          .id(id)
          .absolute()
          .left(x - hit / 2)
          .top(y - hit / 2)
          .size(hit)
          .rounded(hit)
          .cursor_pointer()
          .accessibility_label(label + spokenMark(mark))
          .opacity(HIDDEN)
          .hover((s) => s.opacity(OPACITY.full).bg(alpha(ink(host), '60')))
          .child(
            // Over the line under the picture, so that it covers nothing else.
            h_flex()
              .absolute()
              .top(height + RULE.hairline + hit / 2 - y)
              .left(hit / 2 - x)
              .w(width)
              .h(CONTROL.smallMapBarH - RULE.hairline)
              .items_center()
              .bg(alpha(t.panelDenseBg, 'ff'))
              .rounded(RADIUS.swatch)
              .px(SPACE.s6)
              .text_color(t.text)
              .text_size(TEXT_SIZE.caption)
              .child(div().flex_1().min_w(0).truncate().child(label)),
          ),
        id,
        (_, cx) => jump(site.key, cx),
        { onMouseDown: press },
      ),
    );
  }
  plot.child(ordinary);
  const pin = drawPin(props);
  if (pin) plot.child(pin);
  plot.children(paintMarks(t, props.markPaths));
  if (focused)
    plot.child(
      div()
        .absolute()
        .left(focused.x - 10)
        .top(focused.y - 10)
        .size(20)
        .border(RULE.strong)
        .border_color(t.cyan)
        .rounded(RADIUS.swatch),
    );
  return plot.children(hits);
}
/** The picture with the line under it: the whole map, the whole tree, and the list of places. */
export function drawMinimap(props: MiniProps): NativeElement {
  const { t, mode, pin, focused, focus, fit, open, toggle, grip } = props;
  const plot = drawPicture(props)
    .id('mini-picture')
    .mb(CONTROL.smallMapBarH)
    .on_scroll_wheel((event, cx) => {
      cx.stop_propagation();
      props.wheel(event.delta.y, cx);
    })
    .on_pinch((event, cx) => {
      cx.stop_propagation();
      props.pinch(event.delta, cx);
    });
  if (grip)
    plot
      .on_mouse_down('left', grip.down)
      .on_window_mouse_move(grip.move)
      .on_window_mouse_up('left', (_, cx) => grip.up(cx));
  const bar = h_flex()
    .absolute()
    .bottom(SPACE.s0)
    .left(SPACE.s0)
    .items_center()
    .gap(SPACE.s4)
    .w_full()
    .h(CONTROL.smallMapBarH)
    .px(SPACE.s3)
    .border_t(RULE.hairline)
    .border_color(t.borderStrong)
    .on_scroll_wheel(stopEvent);
  for (const tab of ['universe', 'tree'] as const)
    bar.child(
      button(t, {
        id: `mini-${tab}`,
        focused: focus === `mini-${tab}`,
        icon: ICONS[tab],
        size: 'sm',
        selected: mode === (tab === 'tree' ? 'tree' : 'atlas'),
        tooltip: tab === 'universe' ? 'Fit Universe' : 'Fit Tree',
        onClick: (cx) => fit(tab, cx),
      }),
    );
  const isLast = props.isPast === true && pin !== undefined && (!focused || focused === pin);
  const caption = focused?.site.name ?? placeName(props);
  const choose = 'mini-places';
  const trigger = h_flex()
    .id(choose)
    .flex_1()
    .min_w(0)
    .h(26)
    .items_center()
    .cursor_pointer()
    .text_color(isLast ? t.textDim : t.text)
    .text_size(TEXT_SIZE.caption)
    .hover((s) => s.bg(t.hoverBg))
    .tooltip(isLast ? LAST_PLACE : 'Choose a place')
    .child(
      h_flex()
        .flex_1()
        .min_w(0)
        .justify_end()
        .gap(SPACE.s4)
        // The name gives way, never the word before it.
        .children(isLast ? [div().flex_none().child('Last:')] : [])
        .child(div().min_w(0).truncate().child(caption)),
    )
    .child(
      svg(open ? ICONS.chevronDown : ICONS.chevronUp)
        .size(ICON_SIZE.sm)
        .flex_none()
        .text_color(t.text),
    );
  bar.child(onPressClick(trigger, choose, (_, cx) => toggle(cx)));
  // The picture comes last: the name of the place under the pointer lies over the line.
  return frame(t, props.alpha(t.panelDenseBg, 'ff'))
    .id('mini-map')
    .accessibility_label(spokenPlace(props))
    .relative()
    .child(bar)
    .child(plot);
}

/** The small map of the folded rail: where one is, and the way to the large form. */
export function drawMiniMark(
  props: PictureProps &
    NameProps &
    Pick<PlacesProps, 'marks'> & { focused: boolean; open: boolean; press: (cx: Context) => void },
): NativeElement {
  const { t, focused, open } = props;
  const id = MINI_OPEN_ID;
  const name = spokenStrip(props);
  const mark = frame(t, props.alpha(t.panelDenseBg, 'ff'))
    .id(id)
    .cursor_pointer()
    .overflow_hidden()
    .tooltip(name)
    .accessibility_label(name)
    .when(open, (el) => el.border_color(t.cyan))
    .hover((s) => s.border_color(t.cyan))
    .child(drawPicture(props));
  return onPressClick(applyKeyboardFocusMark(mark, t, focused), id, (_, cx) => props.press(cx));
}

/** Every place by name, those near the marked one first. */
export function drawPlaceList(
  { t, dots, pin, jump, alpha }: PlacesProps,
  room: number,
): NativeElement {
  const options = [...dots];
  if (pin) {
    const distance = (dot: Dot) => Math.hypot(pin.x - dot.x, pin.y - dot.y);
    options.sort((a, b) => distance(a) - distance(b));
  }
  const rows = options.map(({ site, parent }) => {
    const label = site.name + (parent ? ` · ${parent.name}` : '');
    const id = `choose-${site.key}`;
    const chosen = pin?.site.key === site.key;
    return onPressClick(
      div()
        .id(id)
        .w_full()
        .h(LIST_ROW_H)
        .flex_none()
        .cursor_pointer()
        .px(SPACE.s6)
        .py(SPACE.s4)
        .text_size(TEXT_SIZE.caption)
        .truncate()
        .tooltip(label)
        .text_color(chosen ? t.cyan : t.text)
        .hover((s) => s.bg(t.hoverBg))
        .child(
          chosen
            ? iconWord({ icon: ICONS.finished, spoken: 'Chosen', word: label, color: t.cyan })
            : label,
        ),
      id,
      (_, cx) => jump(site.key, cx),
    );
  });
  return frame(t, alpha(t.panelDenseBg, 'ff')).child(
    scrollArea({
      id: 'mini-places-list',
      width: LIST_W,
      height: Math.min(rows.length * LIST_ROW_H, Math.max(LIST_ROW_H, room)),
      itemZones: rows,
    }),
  );
}

function frame(t: UiTokens, bg: Color): NativeElement {
  return v_flex()
    .flex_none()
    .bg(bg)
    .rounded(RADIUS.indicatorSm)
    .border(RULE.hairline)
    .border_color(t.borderStrong);
}

type PictureProps = Pick<
  MiniProps,
  't' | 'width' | 'height' | 'box' | 'regions' | 'places' | 'ink' | 'alpha' | 'isPast' | 'away'
>;

function drawPicture(props: PictureProps) {
  const { t, width, height, box, regions, places, ink, alpha, isPast, away } = props;
  const plot = div().relative().w(width).h(height);
  for (const { host, path } of regions)
    plot.child(
      globalThis.window
        .paint_path(path, alpha(ink(host), away.has(host) ? AWAY_AREA : '52'))
        .absolute()
        .inset_0(),
    );
  if (box)
    plot.child(
      div()
        .absolute()
        .left(box.x)
        .top(box.y)
        .w(box.width)
        .h(box.height)
        .border(RULE.hairline)
        .border_color(isPast ? t.borderStrong : alpha(t.cyan, 'bf'))
        .bg(alpha(t.cyan, isPast ? '00' : '0d'))
        .rounded(RADIUS.dot),
    );
  return places === null ? plot : plot.child(places);
}

function placeName({ pin, mode }: NameProps): string {
  return pin?.site.name ?? (mode === 'tree' ? 'Tree' : 'Universe');
}

/** What the small map is called where nobody sees its picture: what it is, and where one is. */
function spokenPlace(props: NameProps): string {
  const isLast = props.isPast === true && props.pin !== undefined;
  return `Map, ${isLast ? 'last place ' : ''}${placeName(props)}`;
}

/**
 * One caller of each kind for a computer, at its place: who waits on the left, who failed on the
 * right, all of it within the strip. Where they would meet the ring, or what another computer has
 * there, they move up or down to the next free place.
 */
function stripCalls({ dots, marks, pin, width, height }: PlacesProps, pinSide: number): Dot[] {
  const computers = new Map<string, Dot>();
  const callers = new Map<string, Partial<Record<MapCall, Dot>>>();
  for (const dot of dots) {
    if (dot.site.target.kind === 'machine') computers.set(dot.host, dot);
    const mark = marks.get(dot.site.key);
    if (mark === 'needs' || mark === 'failed')
      callers.set(dot.host, { [mark]: dot, ...callers.get(dot.host) });
  }
  const side = MARK_SIDE / 2;
  const taken = pin ? [{ x: pin.x, y: pin.y, reach: pinSide / 2, half: pinSide / 2 }] : [];
  return [...callers].flatMap(([host, { needs, failed }]) => {
    const at = computers.get(host);
    if (!at) return [];
    const reach = needs && failed ? MARK_SIDE : side;
    const x = Math.max(reach, Math.min(width - reach, at.x));
    const isFree = (place: number) =>
      taken.every(
        (other) =>
          Math.abs(other.x - x) >= other.reach + reach ||
          Math.abs(other.y - place) >= other.half + side,
      );
    const y = nearest(at.y, side, height - side, isFree);
    taken.push({ x, y, reach, half: side });
    return [
      ...(needs ? [{ ...needs, x: x - reach + side, y }] : []),
      ...(failed ? [{ ...failed, x: x + reach - side, y }] : []),
    ];
  });
}

/** The place next to `wanted` that is free, or the wanted one where none is; above comes first. */
function nearest(wanted: number, least: number, most: number, isFree: (at: number) => boolean) {
  const start = Math.max(least, Math.min(most, wanted));
  for (let away = 0; away <= most - least; away++)
    for (const at of [start - away, start + away])
      if (at >= least && at <= most && isFree(at)) return at;
  return start;
}

/** Where one is, or was last. */
function drawPin({ t, pin, isPast, marks }: PlacesProps, side = PIN_SIDE): NativeElement | null {
  if (!pin) return null;
  // A mark at the same place takes the middle, and the ring goes around both.
  const isMarked = side === PIN_SIDE && marks.has(pin.site.key);
  const size = isMarked ? side + 6 : side;
  const ring = div()
    .absolute()
    .left(pin.x - size / 2)
    .top(pin.y - size / 2)
    .size(size)
    .rounded(RADIUS.indicatorSm)
    .border(RULE.strong)
    .border_color(isPast ? t.textDim : t.text)
    .bg(t.panelDenseBg);
  return isMarked
    ? ring
    : ring.p(SPACE.s2).child(
        div()
          .size_full()
          .rounded(RADIUS.swatch)
          .bg(isPast ? t.textDim : t.cyan),
      );
}
