import { h_flex, v_flex } from 'gpui-base';
import type { Color, NativeElement } from 'gpui-kit';
import { div } from 'gpui-kit';
import { formatEventDisplay, formatEventRowHeader } from '../../../model/format/event.ts';
import { formatEventRowTime } from '../../../model/format/time.ts';
import type { EventBadgeTone, EventsModePresentation } from '../../../model/mode.ts';
import { eventBadgePresentation } from '../../../model/mode.ts';
import { EVENT_KIND_PRESENTATION, STATUS_PRESENTATION } from '../../../model/presentation.ts';
import type { SnapshotIndex } from '../../../model/select/snapshot-index.ts';
import type { SelectionTarget, TimelineEvent } from '../../../model/types.ts';
import { RULE, SPACE, TEXT_SIZE, toneColor, type UiTokens } from '../../../ui/tokens.ts';

export const EVENT_ROW_H = 74;

export type EventRowLayout = 'card' | 'row';

export interface EventRowProps {
  t: UiTokens;
  event: TimelineEvent;
  index: SnapshotIndex;
  selection: SelectionTarget;
  nowMs: number;
  presentation: EventsModePresentation;
  layout: EventRowLayout;
}

/** Renders one fixed-height row in the virtualized Events list. */
export function renderEventRow(props: EventRowProps): NativeElement {
  const { t, event: ev, index, selection, nowMs, presentation, layout } = props;
  const compact = layout === 'card';
  const selected = selection.kind === 'event' && selection.eventId === ev.id;
  const body = ev.bodyId !== null ? (index.bodyById.get(ev.bodyId) ?? null) : null;
  const placedSystem = ev.systemId !== null ? (index.systemById.get(ev.systemId) ?? null) : null;
  const badge = eventBadgePresentation(ev, body?.status ?? null, presentation);
  const badgeColor = eventBadgeColor(t, badge.tone);
  const timeText = formatEventRowTime(ev.atMs, nowMs, presentation.timePrefix);
  const eventText = formatEventDisplay(ev, body, placedSystem);
  const header = formatEventRowHeader(ev, body?.address ?? null, compact);

  return v_flex()
    .id(`ev-row-${ev.id}`)
    .w_full()
    .h(EVENT_ROW_H)
    .flex_none()
    .justify_center()
    .px(compact ? SPACE.s10 : SPACE.s14)
    .gap(SPACE.s5)
    .border_b(RULE.hairline)
    .border_color(t.hairline)
    .when(selected, (el) => el.bg(t.cyanFill).border_l(RULE.accent).border_color(t.cyan))
    .when(!selected, (el) => el.border_l(RULE.accent).border_color(t.transparent))
    .cursor_pointer()
    .tooltip(header.titleTooltip)
    .hover((s) => (selected ? s.bg(t.cyanFill) : s.bg(t.hoverBg)))
    .child(
      h_flex()
        .w_full()
        .items_center()
        .justify_between()
        .gap(compact ? SPACE.s8 : SPACE.s12)
        .child(
          h_flex()
            .items_center()
            .gap(compact ? SPACE.s6 : SPACE.s8)
            .min_w(SPACE.s0)
            .child(
              div()
                .flex_none()
                .px(SPACE.s6)
                .py(SPACE.s1)
                .border(RULE.hairline)
                .border_color(badgeColor)
                .text_size(TEXT_SIZE.tag)
                .font_semibold()
                .text_color(badgeColor)
                .child(badge.label),
            )
            .when(header.shortTerminalId !== null, (el) =>
              el.child(
                div()
                  .id(`ev-term-${ev.id}`)
                  .flex_none()
                  .text_size(TEXT_SIZE.compact)
                  .font_semibold()
                  .text_color(t.cyanMuted)
                  .child(header.shortTerminalId ?? ''),
              ),
            )
            .child(
              div()
                .text_size(compact ? TEXT_SIZE.leadLg : TEXT_SIZE.subhead)
                .font_semibold()
                .text_color(selected ? t.cyan : t.text)
                .truncate()
                .child(header.title),
            ),
        )
        .child(div().flex_none().text_size(TEXT_SIZE.body).text_color(t.textDim).child(timeText)),
    )
    .child(
      div().text_size(TEXT_SIZE.lead).text_color(t.textMuted).truncate().child(eventText.detail),
    );
}

function eventBadgeColor(t: UiTokens, tone: EventBadgeTone): Color {
  switch (tone) {
    case 'working':
    case 'blocked':
    case 'done':
    case 'idle':
    case 'error':
    case 'unknown':
      return toneColor(t, STATUS_PRESENTATION[tone].tone);
    case 'attention':
    case 'completion':
    case 'exchange':
    case 'transition':
    case 'gap':
      return toneColor(t, EVENT_KIND_PRESENTATION[tone].tone);
  }
}
