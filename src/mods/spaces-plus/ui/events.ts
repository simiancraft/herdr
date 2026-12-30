import { h_flex, Scrollbar, v_flex, v_virtual_list } from 'gpui-base';
import type { Color, Context, NativeElement } from 'gpui-kit';
import { div } from 'gpui-kit';
import { formatAgeAgo, formatClock } from '../model/format.ts';
import type { EventBadgeTone, EventsModePresentation } from '../model/mode.ts';
import {
  eventBadgePresentation,
  formatEventsCountLabel,
  matchesEventFilter,
} from '../model/mode.ts';
import type { SnapshotIndex } from '../model/select.ts';
import type { EventFilter, SelectionTarget, TimelineEvent } from '../model/types.ts';
import { EVENT_KIND_META, STATUS_META } from './meta.ts';
import { toggleChip } from './parts/button.ts';
import { sectionEyebrow } from './parts/chrome.ts';
import type { UiTokens } from './theme.ts';

const EVENT_ROW_H = 74;

interface EventsTabHandlers {
  onSelectEvent: (eventId: string, cx: Context) => void;
  onFilterEventKind: (kind: EventFilter, cx: Context) => void;
}

function toneColor(t: UiTokens, tone: EventBadgeTone): Color {
  switch (tone) {
    case 'working':
    case 'blocked':
    case 'done':
    case 'idle':
    case 'error':
      return STATUS_META[tone].color(t);
    case 'attention':
    case 'completion':
    case 'exchange':
    case 'transition':
    case 'gap':
      return EVENT_KIND_META[tone].color(t);
    case 'unknown':
      return t.textDim;
  }
}

function renderEventRow(
  t: UiTokens,
  ev: TimelineEvent,
  index: SnapshotIndex,
  selection: SelectionTarget,
  nowMs: number,
  presentation: EventsModePresentation,
): NativeElement {
  const selected = selection.kind === 'event' && selection.eventId === ev.id;
  const bodyStatus = ev.bodyId !== null ? (index.bodyById.get(ev.bodyId)?.status ?? null) : null;
  const badge = eventBadgePresentation(ev, bodyStatus, presentation);
  const badgeColor = toneColor(t, badge.tone);
  const ago = formatAgeAgo(ev.atMs, nowMs);
  const timeText =
    ago !== null
      ? `${presentation.timePrefix} ${formatClock(ev.atMs)} · ${ago}`
      : `${presentation.timePrefix} ${formatClock(ev.atMs)}`;

  return v_flex()
    .w_full()
    .h(EVENT_ROW_H)
    .flex_none()
    .justify_center()
    .px(14)
    .gap(5)
    .border_b(1)
    .border_color(t.hairline)
    .when(selected, (el) => el.bg(t.cyanFill).border_l(2).border_color(t.cyan))
    .when(!selected, (el) => el.border_l(2).border_color(t.transparent))
    .cursor_pointer()
    .hover((s) => (selected ? s.bg(t.cyanFill) : s.bg(t.hoverBg)))
    .child(
      h_flex()
        .w_full()
        .items_center()
        .justify_between()
        .gap(12)
        .child(
          h_flex()
            .items_center()
            .gap(8)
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
            .child(
              div()
                .text_size(14)
                .font_semibold()
                .text_color(selected ? t.cyan : t.text)
                .truncate()
                .child(ev.title),
            ),
        )
        .child(div().flex_none().text_size(12).text_color(t.textDim).child(timeText)),
    )
    .child(div().text_size(13).text_color(t.textMuted).truncate().child(ev.detail));
}

/** Virtualized latest reported states list (or synthetic demo timeline in demo mode). */
export function renderEventsTab(
  t: UiTokens,
  index: SnapshotIndex,
  selection: SelectionTarget,
  filterKind: EventFilter,
  presentation: EventsModePresentation,
  nowMs: number,
  handlers: EventsTabHandlers,
  canvasHeight: number,
): NativeElement {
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
    .px(24)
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
                      items
                        .slice(range.start, range.end)
                        .map((ev) => renderEventRow(t, ev, index, selection, nowMs, presentation)),
                  )
                    .size_full()
                    .on_item_click((eventId, cx) => handlers.onSelectEvent(eventId, cx)),
                )
                .child(Scrollbar.vertical('events-list').absolute().inset_0())
            : div().p(18).text_size(13.5).text_color(t.textDim).child(presentation.emptyListText),
        ),
    );
}
