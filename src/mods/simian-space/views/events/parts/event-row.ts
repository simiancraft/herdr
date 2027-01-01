import { h_flex, v_flex } from 'gpui-base';
import type { NativeElement } from 'gpui-kit';
import { div } from 'gpui-kit';
import { HEADING_FONT } from '../../../../../lib/simian-herdr-ui/skins/tokens.ts';
import {
  formatEventDisplay,
  formatEventRequest,
  formatEventRowHeader,
  formatEventRowSubtitle,
} from '../../../model/format/event.ts';
import { formatEventRowTime } from '../../../model/format/time.ts';
import type { EventBadgeTone, EventsModePresentation } from '../../../model/mode.ts';
import { eventBadgePresentation } from '../../../model/mode.ts';
import type { SnapshotIndex } from '../../../model/select/snapshot-index.ts';
import type { SelectionTarget, TimelineEvent } from '../../../model/types.ts';
import { type BadgeTone, badge } from '../../../ui/badge.ts';
import { listItem } from '../../../ui/list-item.ts';
import { SPACE, TEXT_SIZE, type UiTokens } from '../../../ui/tokens.ts';

/** `stacked` puts the time on a line of its own. */
export type EventRowLayout = 'stacked' | 'card' | 'row';

export const EVENT_ROW_H: Readonly<Record<EventRowLayout, number>> = {
  stacked: 96,
  card: 74,
  row: 74,
};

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
  const compact = layout !== 'row';
  const isStacked = layout === 'stacked';
  const selected = selection.kind === 'event' && selection.eventId === ev.id;
  const body = ev.bodyId !== null ? (index.bodyById.get(ev.bodyId) ?? null) : null;
  const attentionItem =
    ev.bodyId !== null ? (index.attentionByBodyId.get(ev.bodyId) ?? null) : null;
  const placedSystem = ev.systemId !== null ? (index.systemById.get(ev.systemId) ?? null) : null;
  const badgeInfo = eventBadgePresentation(ev, body?.status ?? null, presentation);
  const timeText = formatEventRowTime(ev.atMs, nowMs, presentation.timePrefix);
  const eventText = formatEventDisplay(ev, body, placedSystem);
  const request = formatEventRequest(ev, body, attentionItem);
  const subtitle = formatEventRowSubtitle(eventText.detail, request);
  const header = formatEventRowHeader(ev, body?.address ?? null, compact);

  const timeLine = div()
    .flex_none()
    .text_size(TEXT_SIZE.body)
    .text_color(t.textDim)
    .child(timeText);

  const headerRow = h_flex()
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
          badge(t, {
            variant: 'outline',
            size: 'xs',
            tone: eventBadgeTone(badgeInfo.tone),
            borderTone: 'tone',
            flexNone: true,
            icon: badgeInfo.icon ?? undefined,
            label: badgeInfo.label,
          }),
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
    );
  if (!isStacked) headerRow.child(timeLine);

  const detailLine = div()
    .font_family(HEADING_FONT)
    .text_size(TEXT_SIZE.lead)
    .text_color(request.isReportedText ? t.text : t.textMuted)
    .truncate()
    .child(subtitle);
  if (request.text !== null) {
    detailLine.tooltip(subtitle);
  }

  return listItem(t, {
    id: `ev-row-${ev.id}`,
    kind: 'stacked',
    surface: 'plain',
    accentBar: 'reserve',
    divider: true,
    height: EVENT_ROW_H[layout],
    paddingX: compact ? SPACE.s10 : SPACE.s14,
    gap: SPACE.s5,
    selected,
    interactive: true,
    tooltip: header.titleTooltip,
    titleZone: headerRow,
    subtitleZone: isStacked ? v_flex().gap(SPACE.s5).child(detailLine).child(timeLine) : detailLine,
  });
}

function eventBadgeTone(tone: EventBadgeTone): BadgeTone {
  switch (tone) {
    case 'working':
      return 'success';
    case 'blocked':
    case 'attention':
      return 'warning';
    case 'done':
    case 'completion':
      return 'info';
    case 'idle':
      return 'idle';
    case 'error':
    case 'gap':
      return 'danger';
    case 'unknown':
      return 'dim';
    case 'exchange':
      return 'link';
    case 'transition':
      return 'muted';
  }
}
