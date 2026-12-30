import { h_flex, v_flex } from 'gpui-base';
import type { Context, NativeElement } from 'gpui-kit';
import { div, svg } from 'gpui-kit';
import {
  bodyLabel,
  formatAgeAgo,
  formatAgeLabel,
  formatClock,
  formatSoftwareLine,
} from '../model/format.ts';
import type { SnapshotIndex } from '../model/select.ts';
import type { Body, EventFilter, SelectionTarget } from '../model/types.ts';
import { contextMeter, hairlineH, sectionEyebrow, statusBadge } from './components.ts';
import type { UiTokens } from './theme.ts';
import { ICONS } from './theme.ts';

export interface SecondaryTabsHandlers {
  onSelectPlanet: (bodyId: string, cx: Context) => void;
  onZoomPlanet: (bodyId: string, cx: Context) => void;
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

/** Agents priority table (pinned first, then blocked > error > done > working > idle). */
export function renderAgentsTab(
  t: UiTokens,
  index: SnapshotIndex,
  selection: SelectionTarget,
  nowMs: number,
  handlers: SecondaryTabsHandlers,
): NativeElement {
  const sorted = index.orderedBodies;
  let pinnedCount = 0;
  let blockedCount = 0;
  for (const p of sorted) {
    if (p.pinned === true) pinnedCount += 1;
    if (p.status === 'blocked') blockedCount += 1;
  }

  const rowNodes: NativeElement[] = [];
  for (const [idx, p] of sorted.entries()) {
    if (idx > 0) rowNodes.push(hairlineH(t));
    const selected = selection.kind === 'body' && selection.bodyId === p.id;
    const nowCell = formatAgentNowCell(p);

    rowNodes.push(
      h_flex()
        .id(`agents-row-${p.id}`)
        .w_full()
        .px(12)
        .py(11)
        .gap(12)
        .items_center()
        .when(selected, (el) => el.bg(t.cyanFill).border_l(2).border_color(t.cyan))
        .when(!selected && p.status === 'blocked', (el) => el.border_l(2).border_color(t.blocked))
        .when(!selected && p.status !== 'blocked', (el) => el.border_l(2).border_color('#00000000'))
        .cursor_pointer()
        .hover((s) => (selected ? s.bg(t.cyanFill) : s.bg(t.hoverBg)))
        .on_click((e, cx) => {
          if (e.click_count >= 2) {
            handlers.onZoomPlanet(p.id, cx);
          } else {
            handlers.onSelectPlanet(p.id, cx);
          }
        })
        .child(
          v_flex()
            .w(210)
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
                .child(`${p.address} · ${formatSoftwareLine(p)}`),
            ),
        )
        .child(
          v_flex()
            .w(160)
            .min_w(0)
            .gap(2)
            .child(div().text_size(12.5).text_color(t.textMuted).truncate().child(p.systemName))
            .child(div().text_size(11.5).text_color(t.textDim).truncate().child(p.machineName)),
        )
        .child(
          div()
            .w(130)
            .child(
              statusBadge(t, p.status, {
                compact: true,
                ...(p.status === 'blocked' && p.sinceMs !== null
                  ? { suffix: formatAgeLabel(p.sinceMs, nowMs, p.sinceSource) }
                  : {}),
              }),
            ),
        )
        .child(
          div()
            .w(130)
            .child(contextMeter(t, p.contextUsed, p.contextCapacity, true)),
        )
        .child(
          div()
            .flex_1()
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
            .child(nowCell.text),
        ),
    );
  }

  return v_flex()
    .w_full()
    .flex_1()
    .min_h(0)
    .overflow_y_scrollbar()
    .px(24)
    .py(20)
    .gap(14)
    .child(
      sectionEyebrow(
        t,
        'Agents Priority Table (All Machines)',
        `${sorted.length} total · ${blockedCount} needs you · ${pinnedCount} pinned`,
      ),
    )
    .child(
      v_flex()
        .w_full()
        .bg(t.panelDenseBg)
        .border(1)
        .border_color(t.hairline)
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
            .child(div().w(130).child('STATUS'))
            .child(div().w(130).child('CONTEXT'))
            .child(div().flex_1().child('NOW')),
        )
        .child(hairlineH(t))
        .children(
          rowNodes.length > 0
            ? rowNodes
            : [
                div()
                  .p(18)
                  .text_size(13.5)
                  .text_color(t.textMuted)
                  .child('No live agents detected.'),
              ],
        ),
    );
}

/** Tasks and Events filtered strip: "What changed while I was away?" */
export function renderEventsTab(
  t: UiTokens,
  index: SnapshotIndex,
  selection: SelectionTarget,
  filterKind: EventFilter,
  nowMs: number,
  handlers: SecondaryTabsHandlers,
): NativeElement {
  const filters: readonly { id: EventFilter; label: string }[] = [
    { id: 'all', label: 'All' },
    { id: 'attention', label: 'Needs you' },
    { id: 'completion', label: 'Completions' },
    { id: 'exchange', label: 'Exchanges' },
    { id: 'transition', label: 'Transitions' },
    { id: 'gap', label: 'Gaps' },
  ];

  const allEvents = index.eventsDesc;
  const items = filterKind === 'all' ? allEvents : allEvents.filter((ev) => ev.kind === filterKind);

  const eventRows: NativeElement[] = [];
  for (const [idx, ev] of items.entries()) {
    if (idx > 0) eventRows.push(hairlineH(t));
    const selected = selection.kind === 'event' && selection.eventId === ev.id;
    const badgeColor =
      ev.kind === 'attention'
        ? t.blocked
        : ev.kind === 'completion'
          ? t.done
          : ev.kind === 'gap'
            ? t.error
            : t.textMuted;
    const ago = formatAgeAgo(ev.atMs, nowMs);
    const timeText = ago !== null ? `${formatClock(ev.atMs)} · ${ago}` : formatClock(ev.atMs);

    eventRows.push(
      v_flex()
        .id(`event-card-${ev.id}`)
        .w_full()
        .px(14)
        .py(12)
        .gap(5)
        .when(selected, (el) => el.bg(t.cyanFill).border_l(2).border_color(t.cyan))
        .when(!selected, (el) => el.border_l(2).border_color('#00000000'))
        .cursor_pointer()
        .hover((s) => (selected ? s.bg(t.cyanFill) : s.bg(t.hoverBg)))
        .on_click((_e, cx) => handlers.onSelectEvent(ev.id, cx))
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
                    .child(ev.kind.toUpperCase()),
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
        .child(div().text_size(13).text_color(t.textMuted).child(ev.detail)),
    );
  }

  return v_flex()
    .w_full()
    .flex_1()
    .min_h(0)
    .overflow_y_scrollbar()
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
          filters.map((f) => {
            const active = filterKind === f.id;
            return div()
              .id(`ev-filter-${f.id}`)
              .px(10)
              .py(5)
              .bg(active ? t.cyanFill : t.panelBg)
              .border(1)
              .border_color(active ? t.cyan : t.hairline)
              .text_size(12)
              .font_medium()
              .text_color(active ? t.cyan : t.textMuted)
              .cursor_pointer()
              .hover((s) =>
                active
                  ? s.bg(t.cyanFill)
                  : s.bg(t.hoverBg).border_color(t.borderStrong).text_color(t.text),
              )
              .on_click((_e, cx) => handlers.onFilterEventKind(f.id, cx))
              .child(f.label);
          }),
        ),
    )
    .child(
      v_flex()
        .w_full()
        .bg(t.panelDenseBg)
        .border(1)
        .border_color(t.hairline)
        .children(
          eventRows.length > 0
            ? eventRows
            : [
                div()
                  .p(18)
                  .text_size(13.5)
                  .text_color(t.textDim)
                  .child('No events matching this filter.'),
              ],
        ),
    );
}
