import { h_flex, Scrollbar, v_flex, v_virtual_list } from 'gpui-base';
import type { Context, NativeElement } from 'gpui-kit';
import { div, svg } from 'gpui-kit';
import { ICONS } from '../model/assets.ts';
import {
  bodyLabel,
  cleanDisplayMessage,
  describeBodyLocation,
  formatAgeLabel,
  formatAgentCompactLocation,
  formatNeedsYouCount,
  formatShortAge,
  formatSoftwareLine,
  hasReportedContext,
} from '../model/format.ts';
import type { SnapshotIndex } from '../model/select.ts';
import type { Body, SelectionTarget, System } from '../model/types.ts';
import { contextMeter, statusBadge } from './parts/badge.ts';
import { hairlineH, sectionEyebrow } from './parts/chrome.ts';
import type { UiTokens } from './theme.ts';

const AGENTS_COMPACT_BREAKPOINT_W = 900;
const AGENT_ROW_COMPACT_H = 92;
const AGENT_ROW_WIDE_H = 66;

interface AgentsTabHandlers {
  onClickAgentRow: (bodyId: string, cx: Context) => void;
}

function formatAgentNowCell(body: Body): { text: string; muted: boolean } {
  if (body.status === 'blocked') {
    const kindPrefix = body.blockedKind !== null ? `[${body.blockedKind}] ` : '';
    const cleanedRequest = cleanDisplayMessage(body.blockedRequest)?.trim() ?? '';
    if (cleanedRequest.length > 0) {
      return { text: `${kindPrefix}${cleanedRequest}`, muted: false };
    }
    return { text: `${kindPrefix}No message reported`, muted: true };
  }
  const cleanedTask = cleanDisplayMessage(body.currentTask)?.trim() ?? '';
  if (cleanedTask.length > 0) {
    return { text: cleanedTask, muted: false };
  }
  if (body.title !== null) {
    return { text: `Title: ${body.title}`, muted: true };
  }
  return { text: 'No status reported', muted: true };
}

function renderAgentRow(
  t: UiTokens,
  p: Body,
  placedSystem: System | null,
  selection: SelectionTarget,
  nowMs: number,
  compact: boolean,
  showContextCol: boolean,
  rowHeight: number,
): NativeElement {
  const selected = selection.kind === 'body' && selection.bodyId === p.id;
  const nowCell = formatAgentNowCell(p);
  const loc = describeBodyLocation(p, placedSystem);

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
        .when(compact, (el) => el.id(`agent-loc-compact-${p.id}`).tooltip(loc.inline))
        .text_size(11.5)
        .text_color(t.textDim)
        .truncate()
        .child(
          compact
            ? formatAgentCompactLocation(p.address, loc)
            : `${p.address} · ${formatSoftwareLine(p)}`,
        ),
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
        .id(`agent-loc-wide-${p.id}`)
        .w(160)
        .min_w(0)
        .gap(2)
        .tooltip(loc.inline)
        .child(div().text_size(12.5).text_color(t.textMuted).truncate().child(loc.placedSystemName))
        .child(
          div()
            .text_size(11.5)
            .text_color(t.textDim)
            .truncate()
            .child(
              loc.separateHostMachine !== null
                ? `${loc.placedMachineName} · host: ${loc.separateHostMachine}`
                : loc.placedMachineName,
            ),
        ),
    )
    .child(badge)
    .when(showContextCol, (el) =>
      el.child(
        div()
          .w(130)
          .child(contextMeter(t, p.contextUsed, p.contextCapacity, true)),
      ),
    )
    .child(now);
}

/** Virtualized Agents priority table (pinned first, then blocked > error > done > working > idle). */
export function renderAgentsTab(
  t: UiTokens,
  index: SnapshotIndex,
  selection: SelectionTarget,
  nowMs: number,
  handlers: AgentsTabHandlers,
  canvasWidth: number,
  canvasHeight: number,
): NativeElement {
  const compact = canvasWidth < AGENTS_COMPACT_BREAKPOINT_W;
  const rowHeight = compact ? AGENT_ROW_COMPACT_H : AGENT_ROW_WIDE_H;
  const sorted = index.orderedBodies;
  const showContextCol = hasReportedContext(sorted);
  let pinnedCount = 0;
  let blockedCount = 0;
  for (const p of sorted) {
    if (p.pinned === true) pinnedCount += 1;
    if (p.status === 'blocked') blockedCount += 1;
  }

  const listHeight = Math.max(200, canvasHeight - (compact ? 96 : 132));
  const summaryRight = `${sorted.length} total · ${formatNeedsYouCount(blockedCount)} · ${pinnedCount} pinned${
    !showContextCol && sorted.length > 0 ? ' · Context not reported' : ''
  }`;

  return v_flex()
    .w_full()
    .flex_1()
    .min_h(0)
    .px(24)
    .py(20)
    .gap(14)
    .child(sectionEyebrow(t, 'Agents', summaryRight))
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
                .when(showContextCol, (hdr) => hdr.child(div().w(130).child('CONTEXT')))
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
                        .map((p) =>
                          renderAgentRow(
                            t,
                            p,
                            index.systemById.get(p.systemId) ?? null,
                            selection,
                            nowMs,
                            compact,
                            showContextCol,
                            rowHeight,
                          ),
                        ),
                  )
                    .size_full()
                    .on_item_click((bodyId, cx) => handlers.onClickAgentRow(bodyId, cx)),
                )
                .child(Scrollbar.vertical('agents-list').absolute().inset_0())
            : div().p(18).text_size(13.5).text_color(t.textMuted).child('No live agents detected.'),
        ),
    );
}
