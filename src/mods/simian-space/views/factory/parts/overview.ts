import { h_flex, v_flex } from 'gpui-base';
import { type Color, type Context, div, image, type NativeElement } from 'gpui-kit';
import { overviewCounts } from '../../../model/factory/totals.ts';
import { formatAgeAgo } from '../../../model/format/time.ts';
import type { Factory } from '../../../model/types.ts';
import { listItem } from '../../../ui/list-item.ts';
import { scrollArea } from '../../../ui/scroll-area.ts';
import { RULE, SPACE, TEXT_SIZE, type UiTokens } from '../../../ui/tokens.ts';

export function renderFactoryOverview(
  t: UiTokens,
  factories: readonly Factory[],
  nowMs: number,
  width: number,
  focus: string | null,
  open: (id: string, cx: Context) => void,
  skies?: ReadonlyMap<string, string>,
): NativeElement {
  const compact = width < 760;
  const rows = factories.map((factory) => ({
    factory,
    ...(factory.summary ?? overviewCounts(factory)),
  }));
  const total = rows.reduce(
    (a, r) => ({
      open: a.open + r.open,
      review: a.review + r.review,
      unknown: a.unknown + r.unknown,
    }),
    { open: 0, review: 0, unknown: 0 },
  );
  const cached = rows.some((r) => r.factory.staleError !== null && r.factory.summary !== null);
  const text = (s: string, size: number, color: Color = t.textMuted) =>
    div().text_size(size).text_color(color).child(s);
  const summary = [
    `${factories.length} registered`,
    `${total.open} open`,
    `${total.review} need review`,
  ];
  if (total.unknown) summary.push(`${total.unknown} unknown`);
  const missing = rows.filter((r) => r.factory.summary === null).length;
  if (missing) summary.push(`Counts from ${rows.length - missing} boards`);
  if (cached) summary.push('Includes cached data');
  const items = [
    h_flex()
      .w_full()
      .flex_wrap()
      .gap(SPACE.s16)
      .p(SPACE.s12)
      .bg(t.panelDenseBg)
      .children(summary.map((s) => text(s, TEXT_SIZE.subhead, t.text))),
  ];
  const openWidth = 82;
  const reviewWidth = 108;
  const readWidth = 160;
  const actionWidth = 74;
  if (!compact)
    items.push(
      h_flex()
        .px(SPACE.s16)
        .gap(SPACE.s12)
        .py(SPACE.s8)
        .bg(t.panelDenseBg)
        .child(text('FACTORY', TEXT_SIZE.caption).flex_1())
        .child(text('OPEN', TEXT_SIZE.caption).w(openWidth))
        .child(text('TO REVIEW', TEXT_SIZE.caption).w(reviewWidth))
        .child(text('LAST READ', TEXT_SIZE.caption).w(readWidth))
        .child(div().w(actionWidth)),
    );
  for (const [index, row] of rows.entries()) {
    const f = row.factory;
    const id = `factory-open-${f.id}`;
    const stale = f.staleError !== null;
    const pending = f.summary === null;
    const count = (value: number) => (pending ? '…' : String(value));
    const age = pending ? 'Never read' : (formatAgeAgo(f.refreshedAtMs, nowMs) ?? 'Unknown');
    const status = pending
      ? stale
        ? 'Unavailable'
        : 'Waiting'
      : stale
        ? 'Unavailable · cached'
        : 'Up to date';
    const label = v_flex()
      .min_w(SPACE.s0)
      .flex_1()
      .gap(SPACE.s5)
      .child(text(f.name, TEXT_SIZE.title, t.text).truncate())
      .child(text(f.boardLabel, TEXT_SIZE.bodyLg).truncate());
    if (compact)
      label
        .child(
          text(
            `${count(row.open)} open   /   ${count(row.review)} to review`,
            TEXT_SIZE.bodyLg,
            t.text,
          ),
        )
        .child(text(`${age} · ${status}`, TEXT_SIZE.body, stale ? t.familyHighlight : t.textMuted));
    const cells = compact
      ? []
      : [
          text(count(row.open), TEXT_SIZE.displaySm, t.text).w(openWidth),
          text(
            count(row.review),
            TEXT_SIZE.displaySm,
            row.review ? t.familyHighlight : t.textMuted,
          ).w(reviewWidth),
          v_flex()
            .gap(SPACE.s5)
            .w(readWidth)
            .child(text(age, TEXT_SIZE.subhead, t.text))
            .child(text(status, TEXT_SIZE.body, stale ? t.familyHighlight : t.textMuted)),
        ];
    const path = skies?.get(f.id);
    const w = compact ? 64 : 104;
    const h = compact ? 36 : 59;
    const tile = div()
      .relative()
      .flex_none()
      .w(w)
      .h(h)
      .overflow_hidden()
      .border(RULE.hairline)
      .border_color(t.cyanMuted);
    if (path) {
      for (const asset of [path, 'mods/simian-space/sky-cinder-stars.svg']) {
        tile.child(image(asset).absolute().left(0).top(0).w(w).h(h));
      }
    } else
      tile
        .flex()
        .items_center()
        .justify_center()
        .child(text(String(index + 1).padStart(2, '0'), TEXT_SIZE.titleSm, t.cyan));
    const title = h_flex()
      .items_center()
      .gap(SPACE.s16)
      .min_w(SPACE.s0)
      .flex_1()
      .when(width >= 440, (el) => el.child(tile))
      .child(label);
    items.push(
      listItem(t, {
        id,
        kind: 'cells',
        surface: 'card',
        ariaRole: 'button',
        focused: focus === id,
        height: compact ? 126 : 108,
        paddingX: SPACE.s16,
        gap: SPACE.s12,
        titleZone: title,
        cellZones: [...cells, text('Open  ›', TEXT_SIZE.subhead, t.cyan).w(actionWidth)],
        tooltip: f.staleError ?? `Open ${f.name}`,
        onClick: (cx) => open(f.id, cx),
      })
        .flex_none()
        .border(RULE.hairline)
        .border_color(focus === id ? t.focusRing : t.borderStrong),
    );
  }
  return scrollArea({
    id: 'factory-overview',
    fill: true,
    padding: compact ? SPACE.s12 : SPACE.s24,
    gap: SPACE.s12,
    itemZones: items,
  });
}
