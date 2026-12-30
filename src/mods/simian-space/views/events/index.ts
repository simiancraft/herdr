import { h_flex, Scrollbar, v_flex, v_virtual_list } from 'gpui-base';
import type { Color, Context, NativeElement } from 'gpui-kit';
import { div } from 'gpui-kit';
import {
  EVENTS_COMPACT_BREAKPOINT_W,
  formatEventDisplay,
  formatEventRowHeader,
} from '../../model/format/event.ts';
import { formatEventRowTime } from '../../model/format/time.ts';
import type { EventBadgeTone, EventsModePresentation } from '../../model/mode.ts';
import {
  eventBadgePresentation,
  formatEventsCountLabel,
  matchesEventFilter,
} from '../../model/mode.ts';
import { EVENT_KIND_PRESENTATION, STATUS_PRESENTATION } from '../../model/presentation.ts';
import type { SnapshotIndex } from '../../model/select/snapshot-index.ts';
import type { EventFilter, SelectionTarget, TimelineEvent } from '../../model/types.ts';
import { sectionEyebrow } from '../../ui/eyebrow.ts';
import { toggleChip } from '../../ui/toggle-chip.ts';
import { toneColor, type UiTokens } from '../../ui/tokens.ts';

const EVENT_ROW_H = 74;

type EventRowLayout = 'card' | 'row';

interface EventsTabHandlers {
  onSelectEvent: (eventId: string, cx: Context) => void;
  onFilterEventKind: (kind: EventFilter, cx: Context) => void;
}

interface EventsTabProps {
  t: UiTokens;
  index: SnapshotIndex;
  selection: SelectionTarget;
  filterKind: EventFilter;
  presentation: EventsModePresentation;
  nowMs: number;
  handlers: EventsTabHandlers;
  canvasWidth: number;
  canvasHeight: number;
}

interface EventRowProps {
  t: UiTokens;
  event: TimelineEvent;
  index: SnapshotIndex;
  selection: SelectionTarget;
  nowMs: number;
  presentation: EventsModePresentation;
  layout: EventRowLayout;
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

function renderEventRow(props: EventRowProps): NativeElement {
  const { t, event: ev, index, selection, nowMs, presentation, layout } = props;
  const compact = layout === 'card';
  const selected = selection.kind === 'event' && selection.eventId === ev.id;
  const body = ev.bodyId !== null ? (index.bodyById.get(ev.bodyId) ?? null) : null;
  const placedSystem = ev.systemId !== null ? (index.systemById.get(ev.systemId) ?? null) : null;
  const bodyStatus = body?.status ?? null;
  const badge = eventBadgePresentation(ev, bodyStatus, presentation);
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
    .px(compact ? 10 : 14)
    .gap(5)
    .border_b(1)
    .border_color(t.hairline)
    .when(selected, (el) => el.bg(t.cyanFill).border_l(2).border_color(t.cyan))
    .when(!selected, (el) => el.border_l(2).border_color(t.transparent))
    .cursor_pointer()
    .tooltip(header.titleTooltip)
    .hover((s) => (selected ? s.bg(t.cyanFill) : s.bg(t.hoverBg)))
    .child(
      h_flex()
        .w_full()
        .items_center()
        .justify_between()
        .gap(compact ? 8 : 12)
        .child(
          h_flex()
            .items_center()
            .gap(compact ? 6 : 8)
            .min_w(0)
            .child(
              div()
                .flex_none()
                .px(6)
                .py(1)
                .border(1)
                .border_color(badgeColor)
                .text_size(10.5)
                .font_semibold()
                .text_color(badgeColor)
                .child(badge.label),
            )
            .when(header.shortTerminalId !== null, (el) =>
              el.child(
                div()
                  .id(`ev-term-${ev.id}`)
                  .flex_none()
                  .text_size(11.5)
                  .font_semibold()
                  .text_color(t.cyanMuted)
                  .child(header.shortTerminalId ?? ''),
              ),
            )
            .child(
              div()
                .text_size(compact ? 13.5 : 14)
                .font_semibold()
                .text_color(selected ? t.cyan : t.text)
                .truncate()
                .child(header.title),
            ),
        )
        .child(div().flex_none().text_size(12).text_color(t.textDim).child(timeText)),
    )
    .child(div().text_size(13).text_color(t.textMuted).truncate().child(eventText.detail));
}

/** Virtualized latest reported states list (or synthetic demo timeline in demo mode). */
export function renderEventsTab(props: EventsTabProps): NativeElement {
  const {
    t,
    index,
    selection,
    filterKind,
    presentation,
    nowMs,
    handlers,
    canvasWidth,
    canvasHeight,
  } = props;
  const layout: EventRowLayout = canvasWidth < EVENTS_COMPACT_BREAKPOINT_W ? 'card' : 'row';
  const compact = layout === 'card';
  const allEvents = index.eventsDesc;
  const effectiveFilter: EventFilter = presentation.filters.some((f) => f.id === filterKind)
    ? filterKind
    : 'all';
  const items = allEvents.filter((ev) => {
    const bodyStatus = ev.bodyId !== null ? (index.bodyById.get(ev.bodyId)?.status ?? null) : null;
    return matchesEventFilter(ev, bodyStatus, effectiveFilter, presentation);
  });
  const countLabel = formatEventsCountLabel(
    items.length,
    allEvents.length,
    effectiveFilter !== 'all',
    presentation,
  );
  const listHeight = Math.max(160, canvasHeight - 178);

  return v_flex()
    .w_full()
    .flex_1()
    .min_h(0)
    .px(compact ? 14 : 24)
    .py(20)
    .gap(12)
    .child(sectionEyebrow(t, presentation.heading, countLabel))
    .child(
      div()
        .w_full()
        .min_w(0)
        .whitespace_normal()
        .text_size(12)
        .text_color(t.textDim)
        .child(presentation.uncollectedNote),
    )
    .child(
      h_flex()
        .gap(6)
        .flex_wrap()
        .children(
          presentation.filters.map((f) =>
            toggleChip(t, {
              id: `ev-filter-${f.id}`,
              label: f.label,
              active: effectiveFilter === f.id,
              onClick: (cx) => handlers.onFilterEventKind(f.id, cx),
            }),
          ),
        ),
    )
    .child(
      v_flex()
        .w_full()
        .bg(t.panelDenseBg)
        .border(1)
        .border_color(t.hairline)
        .child(
          items.length > 0
            ? v_flex()
                .relative()
                .w_full()
                .h(listHeight)
                .child(
                  v_virtual_list(
                    'events-list',
                    items.length,
                    EVENT_ROW_H,
                    (idx) => items[idx]?.id ?? String(idx),
                    (range) =>
                      items.slice(range.start, range.end).map((ev) =>
                        renderEventRow({
                          t,
                          event: ev,
                          index,
                          selection,
                          nowMs,
                          presentation,
                          layout,
                        }),
                      ),
                  )
                    .size_full()
                    .on_item_click((eventId, cx) => handlers.onSelectEvent(eventId, cx)),
                )
                .child(Scrollbar.vertical('events-list').absolute().inset_0())
            : div().p(18).text_size(13.5).text_color(t.textDim).child(presentation.emptyListText),
        ),
    );
}
