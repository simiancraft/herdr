import { h_flex, Scrollbar, v_flex, v_virtual_list } from 'gpui-base';
import type { Context, NativeElement } from 'gpui-kit';
import { div, svg } from 'gpui-kit';
import { ICONS } from '../model/assets.ts';
import {
  bodyLabel,
  formatAgeAgo,
  formatAgeLabel,
  formatClock,
  formatShortAge,
  formatSoftwareLine,
} from '../model/format.ts';
import type { SnapshotIndex } from '../model/select.ts';
import type { Body, EventFilter, SelectionTarget, TimelineEvent } from '../model/types.ts';
import { EVENT_FILTERS, EVENT_KIND_META } from './meta.ts';
import { contextMeter, statusBadge } from './parts/badge.ts';
import { toggleChip } from './parts/button.ts';
import { hairlineH, sectionEyebrow } from './parts/chrome.ts';
import type { UiTokens } from './theme.ts';

const AGENTS_COMPACT_BREAKPOINT_W = 900;
const AGENT_ROW_COMPACT_H = 92;
const AGENT_ROW_WIDE_H = 66;
const EVENT_ROW_H = 74;

export interface SecondaryTabsHandlers {
  onClickAgentRow: (bodyId: string, cx: Context) => void;
  onSelectEvent: (eventId: string, cx: Context) => void;
  onFilterEventKind: (kind: EventFilter, cx: Context) => void;
}

function formatAgentNowCell(body: Body): { text: string; muted: boolean } {
  if (body.status === 'blocked') {
    const kindPrefix = body.blockedKind !== null ? `[${body.blockedKind}] ` : '';
    if (body.blockedRequest !== null) {
      return { text: `${kindPrefix}${body.blockedRequest}`, muted: false };
    }
    return { text: `${kindPrefix}No message reported`, muted: true };
  }
  if (body.currentTask !== null) {
    return { text: body.currentTask, muted: false };
  }
  if (body.title !== null) {
    return { text: `Title: ${body.title}`, muted: true };
  }
  return { text: 'No status reported', muted: true };
}

function renderAgentRow(
  t: UiTokens,
  p: Body,
  selection: SelectionTarget,
  nowMs: number,
  compact: boolean,
  rowHeight: number,
): NativeElement {
  const selected = selection.kind === 'body' && selection.bodyId === p.id;
  const nowCell = formatAgentNowCell(p);

  const row = h_flex()
    .w_full()
    .h(rowHeight)
    .flex_none()
    .px(12)
    .gap(12)
    .items_center()
    .border_b(1)
    .border_color(t.hairline)
    .when(selected, (el) => el.bg(t.cyanFill).border_l(2).border_color(t.cyan))
    .when(!selected && p.status === 'blocked', (el) => el.border_l(2).border_color(t.blocked))
    .when(!selected && p.status !== 'blocked', (el) => el.border_l(2).border_color(t.transparent))
    .cursor_pointer()
    .hover((s) => (selected ? s.bg(t.cyanFill) : s.bg(t.hoverBg)));

  const name = v_flex()
    .when(compact, (el) => el.flex_1())
    .when(!compact, (el) => el.w(210))
    .min_w(0)
    .gap(2)
    .child(
      h_flex()
        .items_center()
        .gap(6)
        .when(p.pinned === true, (el) =>
          el.child(svg(ICONS.pin).size(13).flex_none().text_color(t.cyan)),
        )
        .child(
          div()
            .text_size(13.5)
            .font_semibold()
            .text_color(selected ? t.cyan : t.text)
            .truncate()
            .child(bodyLabel(p)),
        ),
    )
    .child(
      div()
        .text_size(11.5)
        .text_color(t.textDim)
        .truncate()
        .child(`${p.address} · ${compact ? p.systemName : formatSoftwareLine(p)}`),
    );

  const shortAge = p.status === 'blocked' ? formatShortAge(p.sinceMs, nowMs, p.sinceSource) : null;
  const fullAge =
    p.status === 'blocked' && p.sinceMs !== null
      ? formatAgeLabel(p.sinceMs, nowMs, p.sinceSource)
      : null;

  const badge = div()
    .flex_none()
    .w(140)
    .overflow_hidden()
    .child(
      statusBadge(t, p.status, {
        compact: true,
        ...(shortAge !== null ? { suffix: shortAge } : {}),
        ...(fullAge !== null ? { tooltip: `Needs you · ${fullAge}` } : {}),
      }),
    );

  const now = div()
    .when(!compact, (el) => el.flex_1())
    .min_w(0)
    .text_size(13)
    .text_color(
      p.status === 'blocked'
        ? nowCell.muted
          ? t.textMuted
          : t.blocked
        : nowCell.muted
          ? t.textDim
          : t.textMuted,
    )
    .truncate()
    .child(nowCell.text);

  if (compact) {
    return row.child(
      v_flex()
        .w_full()
        .gap(5)
        .child(h_flex().w_full().items_center().gap(8).child(name).child(badge))
        .child(now),
    );
  }

  return row
    .child(name)
    .child(
      v_flex()
        .w(160)
        .min_w(0)
        .gap(2)
        .child(div().text_size(12.5).text_color(t.textMuted).truncate().child(p.systemName))
        .child(div().text_size(11.5).text_color(t.textDim).truncate().child(p.machineName)),
    )
    .child(badge)
    .child(
      div()
        .w(130)
        .child(contextMeter(t, p.contextUsed, p.contextCapacity, true)),
    )
    .child(now);
}

/** Virtualized Agents priority table (pinned first, then blocked > error > done > working > idle). */
export function renderAgentsTab(
  t: UiTokens,
  index: SnapshotIndex,
  selection: SelectionTarget,
  nowMs: number,
  handlers: SecondaryTabsHandlers,
  canvasWidth: number,
  canvasHeight: number,
): NativeElement {
  const compact = canvasWidth < AGENTS_COMPACT_BREAKPOINT_W;
  const rowHeight = compact ? AGENT_ROW_COMPACT_H : AGENT_ROW_WIDE_H;
  const sorted = index.orderedBodies;
  let pinnedCount = 0;
  let blockedCount = 0;
  for (const p of sorted) {
    if (p.pinned === true) pinnedCount += 1;
    if (p.status === 'blocked') blockedCount += 1;
  }

  const listHeight = Math.max(200, canvasHeight - (compact ? 96 : 132));

  return v_flex()
    .w_full()
    .flex_1()
    .min_h(0)
    .px(24)
    .py(20)
    .gap(14)
    .child(
      sectionEyebrow(
        t,
        'Agents',
        `${sorted.length} total · ${blockedCount} needs you · ${pinnedCount} pinned`,
      ),
    )
    .child(
      v_flex()
        .w_full()
        .bg(t.panelDenseBg)
        .border(1)
        .border_color(t.hairline)
        .when(!compact, (el) =>
          el
            .child(
              h_flex()
                .w_full()
                .px(14)
                .py(8)
                .gap(12)
                .text_size(11)
                .font_semibold()
                .text_color(t.textDim)
                .child(div().w(210).child('AGENT / ADDRESS'))
                .child(div().w(160).child('LOCATION'))
                .child(div().w(140).child('STATUS'))
                .child(div().w(130).child('CONTEXT'))
                .child(div().flex_1().child('NOW')),
            )
            .child(hairlineH(t)),
        )
        .child(
          sorted.length > 0
            ? v_flex()
                .relative()
                .w_full()
                .h(listHeight)
                .child(
                  v_virtual_list(
                    'agents-list',
                    sorted.length,
                    rowHeight,
                    (idx) => sorted[idx]?.id ?? String(idx),
                    (range) =>
                      sorted
                        .slice(range.start, range.end)
                        .map((p) => renderAgentRow(t, p, selection, nowMs, compact, rowHeight)),
                  )
                    .size_full()
                    .on_item_click((bodyId, cx) => handlers.onClickAgentRow(bodyId, cx)),
                )
                .child(Scrollbar.vertical('agents-list').absolute().inset_0())
            : div().p(18).text_size(13.5).text_color(t.textMuted).child('No live agents detected.'),
        ),
    );
}

function renderEventRow(
  t: UiTokens,
  ev: TimelineEvent,
  selection: SelectionTarget,
  nowMs: number,
): NativeElement {
  const selected = selection.kind === 'event' && selection.eventId === ev.id;
  const evMeta = EVENT_KIND_META[ev.kind];
  const badgeColor = evMeta.color(t);
  const ago = formatAgeAgo(ev.atMs, nowMs);
  const timeText = ago !== null ? `${formatClock(ev.atMs)} · ${ago}` : formatClock(ev.atMs);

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
                .child(evMeta.label),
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

/** Virtualized Tasks and Events filtered strip: "What changed while I was away?" */
export function renderEventsTab(
  t: UiTokens,
  index: SnapshotIndex,
  selection: SelectionTarget,
  filterKind: EventFilter,
  nowMs: number,
  handlers: SecondaryTabsHandlers,
  canvasHeight: number,
): NativeElement {
  const allEvents = index.eventsDesc;
  const items = filterKind === 'all' ? allEvents : allEvents.filter((ev) => ev.kind === filterKind);
  const listHeight = Math.max(200, canvasHeight - 144);

  return v_flex()
    .w_full()
    .flex_1()
    .min_h(0)
    .px(24)
    .py(20)
    .gap(14)
    .child(
      sectionEyebrow(
        t,
        'Tasks & Events (What Changed While Away)',
        `${items.length} of ${allEvents.length} observed`,
      ),
    )
    .child(
      h_flex()
        .gap(6)
        .flex_wrap()
        .children(
          EVENT_FILTERS.map((f) =>
            toggleChip(t, {
              id: `ev-filter-${f.id}`,
              label: f.label,
              active: filterKind === f.id,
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
                        .map((ev) => renderEventRow(t, ev, selection, nowMs)),
                  )
                    .size_full()
                    .on_item_click((eventId, cx) => handlers.onSelectEvent(eventId, cx)),
                )
                .child(Scrollbar.vertical('events-list').absolute().inset_0())
            : div()
                .p(18)
                .text_size(13.5)
                .text_color(t.textDim)
                .child('No events matching this filter.'),
        ),
    );
}
