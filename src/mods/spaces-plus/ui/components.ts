import { h_flex, v_flex } from 'gpui-base';
import type { Color, Context, NativeElement } from 'gpui-kit';
import { div, image, svg } from 'gpui-kit';
import { ART, planetArtPath, planetThumbPath, stableHash } from '../model/assets.ts';
import { formatCardNumber, formatTokens } from '../model/format.ts';
import { contextBand } from '../model/select.ts';
import type { AgentStatus, Body, Card } from '../model/types.ts';
import { ISSUE_GLYPH_META, planetDiameter, STATUS_META } from './meta.ts';
import type { UiTokens } from './theme.ts';

/** 1px horizontal hairline divider. */
export function hairlineH(t: UiTokens): NativeElement {
  return div().w_full().h(1).flex_none().bg(t.hairline);
}

/** Uppercase section eyebrow used above square cards (Endless Space 2 external headings). */
export function sectionEyebrow(t: UiTokens, title: string, rightText?: string): NativeElement {
  return h_flex()
    .w_full()
    .items_center()
    .justify_between()
    .pb(4)
    .child(div().text_size(11).font_semibold().text_color(t.textMuted).child(title.toUpperCase()))
    .when(Boolean(rightText), (el) =>
      el.child(
        div()
          .text_size(11)
          .text_color(t.textDim)
          .child(rightText ?? ''),
      ),
    );
}

/** Status badge that always pairs color with a distinct glyph and text label. */
export function statusBadge(
  t: UiTokens,
  status: AgentStatus,
  options?: { compact?: boolean; suffix?: string },
): NativeElement {
  const meta = STATUS_META[status];
  const color = meta.color(t);
  const fill = meta.fill(t);
  const text = options?.suffix ? `${meta.label} · ${options.suffix}` : meta.label;
  return h_flex()
    .flex_none()
    .items_center()
    .gap(5)
    .px(options?.compact ? 5 : 7)
    .py(2)
    .bg(fill)
    .border(1)
    .border_color(color)
    .text_size(11.5)
    .font_semibold()
    .text_color(color)
    .child(meta.glyph)
    .child(text);
}

/** Compact aligned metric row (12px value + muted label). */
export function metricPill(
  t: UiTokens,
  glyph: string,
  value: string,
  label: string,
  accent?: Color,
): NativeElement {
  return h_flex()
    .items_center()
    .gap(4)
    .text_size(12)
    .child(
      div()
        .text_color(accent ?? t.textDim)
        .child(glyph),
    )
    .child(
      div()
        .font_semibold()
        .text_color(accent ?? t.text)
        .child(value),
    )
    .child(div().text_size(11).text_color(t.textDim).child(label));
}

/** Segmented context capacity indicator; explicitly renders open/unknown when capacity is missing. */
export function contextMeter(
  t: UiTokens,
  used: number | null,
  capacity: number | null,
  compact = false,
): NativeElement {
  const band = contextBand(used, capacity);
  const known = band !== 'unknown' && used !== null && capacity !== null;
  const ratio = known ? Math.min(1, Math.max(0, used / capacity)) : 0;
  const segments = compact ? 6 : 10;
  const filled = known ? Math.round(ratio * segments) : 0;
  const barColor: Color =
    band === 'unknown'
      ? t.textDim
      : band === 'full'
        ? t.blocked
        : band === 'warm'
          ? t.cyan
          : t.working;
  const label = known ? `${formatTokens(used)} / ${formatTokens(capacity)}` : 'unknown';

  const segNodes: NativeElement[] = [];
  for (let i = 0; i < segments; i += 1) {
    const active = known && i < filled;
    segNodes.push(
      div()
        .h(compact ? 4 : 5)
        .flex_1()
        .border(1)
        .border_color(active ? barColor : t.hairline)
        .when(active, (el) => el.bg(barColor)),
    );
  }

  return v_flex()
    .w_full()
    .gap(3)
    .child(
      h_flex()
        .w_full()
        .justify_between()
        .text_size(11)
        .child(div().text_color(t.textDim).child('CTX'))
        .child(
          div()
            .font_medium()
            .text_color(known ? t.textMuted : t.textDim)
            .child(label),
        ),
    )
    .child(h_flex().w_full().gap(2).children(segNodes));
}

/** Fixed-slot square action button that never shifts under the pointer. */
export function actionButton(
  t: UiTokens,
  options: {
    id: string;
    label: string;
    active?: boolean;
    danger?: boolean;
    disabled?: boolean;
    tooltip?: string;
    onClick: (cx: Context) => void;
  },
): NativeElement {
  const disabled = options.disabled ?? false;
  const active = options.active ?? false;
  const borderColor = disabled
    ? t.hairline
    : active
      ? t.cyan
      : options.danger
        ? t.blocked
        : t.borderStrong;
  const textColor = disabled ? t.textDim : active ? t.cyan : options.danger ? t.blocked : t.text;
  const bgColor = disabled ? t.panelBg : active ? t.cyanFill : t.cardBg;

  return h_flex()
    .id(options.id)
    .flex_1()
    .h(30)
    .px(8)
    .gap(5)
    .items_center()
    .justify_center()
    .bg(bgColor)
    .border(1)
    .border_color(borderColor)
    .text_size(12)
    .font_medium()
    .text_color(textColor)
    .when(Boolean(options.tooltip), (el) => el.tooltip(options.tooltip ?? ''))
    .when(!disabled, (el) =>
      el
        .cursor_pointer()
        .hover((s) => s.bg(active ? t.cyanFill : t.hoverBg).border_color(t.cyan))
        .on_click((_e, cx) => {
          cx.stop_propagation();
          options.onClick(cx);
        }),
    )
    .when(disabled, (el) => el.opacity(0.55))
    .child(options.label);
}

/** A stable surface, weather, and ring system. Only the orbital markers encode live state. */
export function planetVisual(
  t: UiTokens,
  planet: Body,
  options: {
    scale: 'card' | 'zoom';
    selected: boolean;
    reducedMotion: boolean;
    blockedMoons: readonly Body[];
    moons?: readonly Body[];
    totalMoons: number;
    frameSize?: number;
    onSelectMoon?: (moonId: string, cx: Context) => void;
  },
): NativeElement {
  const zoom = options.scale === 'zoom';
  const ratio = planetDiameter(planet.sizeBand) / 88;
  const frame = options.frameSize ?? (zoom ? 520 : 192);
  const size = Math.round(frame * (zoom ? 0.83 : 0.71) * Math.sqrt(ratio));
  const seed = stableHash(planet.id);
  const cloud = (seed >>> 8) % 4;
  const rings = (seed >>> 11) % 5;
  const cloudArt = cloud !== 0 ? ART.clouds[cloud - 1] : undefined;
  const ringArt = rings === 0 ? ART.rings[0] : rings === 4 ? ART.rings[1] : undefined;
  const alert = planet.status === 'blocked' || planet.status === 'error';
  const accent = STATUS_META[planet.status].color(t);
  const track = Math.round(size * 1.13);
  const satellites = options.moons ?? options.blockedMoons;
  const visible = satellites.slice(0, zoom ? 10 : 5);
  const blocked = options.blockedMoons[0];
  const art = (path: string, width: number) =>
    image(path)
      .size(width)
      .absolute()
      .top((frame - width) / 2)
      .left((frame - width) / 2);
  const group = div()
    .relative()
    .size(frame)
    .flex_none()
    .child(art(planetArtPath(planet.id), size))
    .when(cloudArt !== undefined, (el) => (cloudArt ? el.child(art(cloudArt, size)) : el))
    .when(ringArt !== undefined, (el) => (ringArt ? el.child(art(ringArt, size * 1.8)) : el))
    .child(
      svg(ART.orbit)
        .size(track)
        .absolute()
        .left((frame - track) / 2)
        .top((frame - track) / 2)
        .text_color(
          alert || planet.status === 'working' || planet.unreadCompletion === true
            ? accent
            : options.selected
              ? t.cyan
              : t.textMuted,
        )
        .opacity(alert ? 1 : 0.65)
        .when(!options.reducedMotion && planet.status === 'working', (el) =>
          el.loop('opacity', { from: 0.45, to: 1, period: 2600 }),
        ),
    )
    .when(alert || planet.unreadCompletion === true, (el) =>
      el.child(
        div()
          .absolute()
          .top(5)
          .left(5)
          .size(alert ? 22 : 9)
          .rounded(12)
          .bg(accent)
          .flex()
          .items_center()
          .justify_center()
          .text_size(14)
          .font_bold()
          .text_color(t.canvasBg)
          .child(alert ? '!' : ''),
      ),
    );
  for (const [index, moon] of visible.entries()) {
    const theta = -0.66 + (index * 2 * Math.PI) / visible.length;
    const diameter = zoom ? 46 : 26;
    const radius = (frame - diameter) / 2;
    const ready = moon.status === 'blocked' || moon.status === 'error';
    group.child(
      div()
        .id(`satellite-${planet.id}-${moon.id}`)
        .absolute()
        .left(Math.round(radius * (1 + Math.cos(theta))))
        .top(Math.round(radius * (1 + Math.sin(theta))))
        .size(diameter)
        .rounded(diameter / 2)
        .bg(t.canvasBg)
        .border(ready ? 2 : 1)
        .border_color(STATUS_META[moon.status].color(t))
        .cursor_pointer()
        .hover((s) => s.border_color(t.cyan).bg(t.hoverBg))
        .tooltip(`${moon.label} · ${STATUS_META[moon.status].label}`)
        .on_click((_, cx) => {
          cx.stop_propagation();
          options.onSelectMoon?.(moon.id, cx);
        })
        .child(image(planetThumbPath(moon.id)).size(diameter - (ready ? 4 : 2)))
        .when(ready, (el) =>
          el.child(
            div()
              .absolute()
              .right(-4)
              .top(-4)
              .size(14)
              .rounded(7)
              .bg(STATUS_META[moon.status].color(t))
              .text_color(t.canvasBg)
              .flex()
              .items_center()
              .justify_center()
              .text_size(11)
              .font_bold()
              .child('!'),
          ),
        ),
    );
  }
  if (options.totalMoons) {
    group.child(
      h_flex()
        .absolute()
        .bottom(0)
        .right(0)
        .px(5)
        .h(21)
        .bg(t.panelDenseBg)
        .items_center()
        .text_size(11)
        .text_color(blocked ? t.blocked : t.textMuted)
        .child(`${options.totalMoons} ${options.totalMoons === 1 ? 'moon' : 'moons'}`)
        .when(Boolean(blocked), (el) =>
          el
            .id(`moon-request-${planet.id}`)
            .gap(4)
            .child(`! ${options.blockedMoons.length}`)
            .cursor_pointer()
            .hover((s) => s.bg(t.hoverBg))
            .on_click((_, cx) => {
              cx.stop_propagation();
              if (blocked) options.onSelectMoon?.(blocked.id, cx);
            }),
        ),
    );
  }
  return group;
}

/** Card glyph chip for Factory stations (shape = kind, branch mark = parent, ! = urgent). */
export function issueGlyphChip(
  t: UiTokens,
  issue: Card,
  options: {
    highlighted: boolean;
    dimmed: boolean;
    selected: boolean;
    onClick: (cx: Context) => void;
  },
): NativeElement {
  const meta = ISSUE_GLYPH_META[issue.kind];
  const color = options.selected ? t.cyan : options.highlighted ? t.familyHighlight : meta.color(t);
  const bg = options.selected ? t.cyanFill : options.highlighted ? t.familyFill : t.cardBg;
  const border = options.selected
    ? t.cyan
    : options.highlighted
      ? t.familyHighlight
      : issue.urgent
        ? t.urgent
        : t.hairline;

  return h_flex()
    .id(`glyph-${issue.id}`)
    .h(20)
    .px(5)
    .gap(3)
    .items_center()
    .bg(bg)
    .border(1)
    .border_color(border)
    .text_size(11)
    .text_color(color)
    .cursor_pointer()
    .when(options.dimmed, (el) => el.opacity(0.28))
    .hover((s) => s.border_color(t.cyan).bg(t.hoverBg))
    .tooltip(
      `${formatCardNumber(issue.number)} ${issue.title} (${meta.label}${issue.kindSource !== null ? ` · ${issue.kindSource}` : ''})`,
    )
    .on_click((_e, cx) => {
      cx.stop_propagation();
      options.onClick(cx);
    })
    .child(meta.glyph)
    .when(issue.isParent, (el) => el.child(div().text_size(9.5).text_color(t.link).child('⑂')))
    .when(issue.urgent, (el) =>
      el.child(div().text_size(10).font_bold().text_color(t.urgent).child('!')),
    );
}
