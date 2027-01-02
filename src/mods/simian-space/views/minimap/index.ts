import { h_flex, v_flex } from 'gpui-base';
import {
  type Color,
  type Context,
  div,
  type Entity,
  type NativeElement,
  type Path,
  svg,
} from 'gpui-kit';
import { onPressClick } from '../../../../lib/simian-herdr-ui/adapter/click-gesture.ts';
import { ICONS } from '../../model/assets.ts';
import { button } from '../../ui/button.ts';
import { iconWord } from '../../ui/icon-word.ts';
import { scrollArea } from '../../ui/scroll-area.ts';
import type { UiTokens } from '../../ui/tokens.ts';
import { ICON_SIZE, OPACITY, RADIUS, RULE, SPACE, TEXT_SIZE } from '../../ui/tokens.ts';

const HIDDEN = 0;
interface Dot {
  x: number;
  y: number;
  host: string;
  site: { key: string; name: string; target: { kind: string } };
  parent: { name: string } | undefined;
}
export interface PlacesProps {
  t: UiTokens;
  width: number;
  dots: Iterable<Dot>;
  pin: Dot | undefined;
  focused: Dot | undefined;
  /** The keys of the agents that answer the question asked of the map. */
  answers: readonly string[];
  ink: (host: string) => Color;
  alpha: (color: Color, a: string) => Color;
  jump: (key: string, cx: Context) => void;
}
interface MiniProps extends PlacesProps {
  height: number;
  bottom: number;
  right: number;
  mode: 'tree' | 'atlas' | 'cards';
  box: { x: number; y: number; width: number; height: number };
  /** What `drawPlaces` makes of the same dots, or the view that shows it. */
  places: NativeElement | Entity;
  regions: readonly { host: string; path: Path }[];
  focus: string | null;
  fit: (tab: 'tree' | 'universe', cx: Context) => void;
  open: boolean;
  toggle: (cx: Context) => void;
}
/** The places and the marks on them; the frame of the window's own view lies beneath. */
export function drawPlaces(props: PlacesProps) {
  const { t, width, dots, pin, focused, answers, ink, alpha, jump } = props;
  const plot = div().absolute().inset_0();
  const hits: ReturnType<typeof div>[] = [];
  for (const dot of dots) {
    const { x, y, site, parent, host } = dot;
    const kind = site.target.kind;
    const size =
      kind === 'machine' ? 9 : kind === 'system' ? 6 : answers.includes(site.key) ? 7 : 3;
    plot.child(
      div()
        .absolute()
        .left(x - size / 2)
        .top(y - size / 2)
        .size(size)
        .rounded(kind === 'machine' ? 2 : size)
        .bg(kind === 'body' ? t.text : ink(host)),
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
          .accessibility_label(label)
          .opacity(HIDDEN)
          .hover((s) => s.opacity(OPACITY.full).bg(alpha(ink(host), '60')))
          .child(
            div()
              .absolute()
              .top(hit / 2 - y - 28)
              .left(hit / 2 - x - 5)
              .w(width + 10)
              .bg(t.panelDenseBg)
              .rounded(RADIUS.swatch)
              .p(SPACE.s4)
              .text_color(t.text)
              .text_size(TEXT_SIZE.caption)
              .truncate()
              .child(label),
          ),
        id,
        (_, cx) => jump(site.key, cx),
        { stopMouseDown: true },
      ),
    );
  }
  if (pin)
    plot.child(
      div()
        .absolute()
        .left(pin.x - 7)
        .top(pin.y - 7)
        .size(14)
        .rounded(RADIUS.indicatorSm)
        .border(RULE.strong)
        .border_color(t.text)
        .bg(t.panelDenseBg)
        .p(SPACE.s2)
        .child(div().size_full().rounded(RADIUS.swatch).bg(t.cyan)),
    );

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
export function drawMinimap({
  t,
  width,
  height,
  bottom,
  right,
  mode,
  box,
  dots,
  places,
  regions,
  pin,
  focused,
  focus,
  ink,
  alpha,
  fit,
  jump,
  open,
  toggle,
}: MiniProps) {
  const plot = div().relative().w(width).h(height);
  for (const { host, path } of regions)
    plot.child(
      globalThis.window
        .paint_path(path, alpha(ink(host), '52'))
        .absolute()
        .inset_0(),
    );
  plot.child(
    div()
      .absolute()
      .left(box.x)
      .top(box.y)
      .w(box.width)
      .h(box.height)
      .border(RULE.hairline)
      .border_color(alpha(t.cyan, 'bf'))
      .bg(alpha(t.cyan, '0d'))
      .rounded(RADIUS.dot),
  );

  plot.child(places);
  const bar = h_flex().items_center().gap(SPACE.s4).w_full();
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
  const caption = focused?.site.name ?? pin?.site.name ?? (mode === 'tree' ? 'Tree' : 'Universe');
  const choose = 'mini-places';
  const trigger = h_flex()
    .id(choose)
    .flex_1()
    .min_w(0)
    .h(26)
    .items_center()
    .cursor_pointer()
    .text_color(t.text)
    .text_size(TEXT_SIZE.caption)
    .hover((s) => s.bg(t.hoverBg))
    .tooltip('Choose a place')
    .child(div().flex_1().min_w(0).truncate().child(caption))
    .child(
      svg(open ? ICONS.chevronDown : ICONS.chevronUp)
        .size(ICON_SIZE.sm)
        .flex_none()
        .text_color(t.text),
    );
  bar.child(onPressClick(trigger, choose, (_, cx) => toggle(cx), { stopMouseDown: true }));
  const panel = v_flex()
    .absolute()
    .bottom(open ? 0 : bottom)
    .right(open ? 0 : right)
    .w(width + 14)
    .p(SPACE.s6)
    .gap(SPACE.s4)
    .bg(open ? alpha(t.panelDenseBg, 'ff') : t.panelDenseBg)
    .rounded(RADIUS.indicatorSm)
    .border(RULE.hairline)
    .border_color(t.borderStrong)
    .child(plot)
    .child(bar);

  if (open) {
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
          .h(28)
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
        { stopMouseDown: true },
      );
    });
    const listHeight = Math.min(6, rows.length) * 28;
    return div()
      .absolute()
      .right(right)
      .bottom(bottom)
      .w(210)
      .h(height + 48 + listHeight)
      .on_mouse_down_out((_, cx) => toggle(cx))
      .child(panel)
      .child(
        div()
          .absolute()
          .bottom(height + 46)
          .right(0)
          .bg(alpha(t.panelDenseBg, 'ff'))
          .border(RULE.hairline)
          .border_color(t.borderStrong)
          .child(
            scrollArea({
              id: 'mini-places-list',
              width: 208,
              height: listHeight,
              itemZones: rows,
            }),
          ),
      );
  }
  return panel;
}
