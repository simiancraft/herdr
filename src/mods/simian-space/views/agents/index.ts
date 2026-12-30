import type { VirtualListScrollHandle } from 'gpui-base';
import { h_flex, Scrollbar, v_flex, v_virtual_list } from 'gpui-base';
import type { Context, NativeElement } from 'gpui-kit';
import { div, svg } from 'gpui-kit';
import { contextMeter } from '../../marks/context-meter.ts';
import { statusBadge } from '../../marks/status-badge.ts';
import { ICONS } from '../../model/assets.ts';
import {
  bodyLabel,
  describeBodyLocation,
  formatAgentCompactLocation,
  formatAgentNowCell,
  formatSoftwareLine,
  hasReportedContext,
} from '../../model/format/agent.ts';
import { AGENTS_UNSEEN_TOOLTIP, formatAgentsSummary } from '../../model/format/fleet.ts';
import { formatAgeLabel, formatShortAge } from '../../model/format/time.ts';
import { isHostUnavailable } from '../../model/select/availability.ts';
import type { SnapshotIndex } from '../../model/select/snapshot-index.ts';
import { countAgentsSummary } from '../../model/select/snapshot-index.ts';
import type { Body, SelectionTarget, System } from '../../model/types.ts';
import { applyKeyboardFocusMark } from '../../ui/focus.ts';
import { sectionEyebrow } from '../../ui/section.ts';
import { hairlineH } from '../../ui/separator.ts';
import type { UiTokens } from '../../ui/tokens.ts';

type AgentRowLayout = 'card' | 'row';

const AGENTS_COMPACT_BREAKPOINT_W = 900;
const AGENT_ROW_HEIGHT: Record<AgentRowLayout, number> = {
  card: 92,
  row: 66,
};

interface AgentsTabHandlers {
  onClickAgentRow: (bodyId: string, cx: Context) => void;
}

interface AgentsTabProps {
  t: UiTokens;
  index: SnapshotIndex;
  selection: SelectionTarget;
  focusedBodyId?: string | null;
  scrollHandle?: VirtualListScrollHandle | null;
  nowMs: number;
  handlers: AgentsTabHandlers;
  canvasWidth: number;
  canvasHeight: number;
}

interface AgentRowProps {
  t: UiTokens;
  body: Body;
  placedSystem: System | null;
  hostUnavailable: boolean;
  selection: SelectionTarget;
  focused: boolean;
  nowMs: number;
  layout: AgentRowLayout;
  showContextCol: boolean;
}

function renderAgentRow(props: AgentRowProps): NativeElement {
  const {
    t,
    body: p,
    placedSystem,
    hostUnavailable,
    selection,
    focused,
    nowMs,
    layout,
    showContextCol,
  } = props;
  const isCard = layout === 'card';
  const rowHeight = AGENT_ROW_HEIGHT[layout];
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
    .when(isCard, (el) => el.flex_1())
    .when(!isCard, (el) => el.w(210))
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
        .when(isCard, (el) => el.id(`agent-loc-compact-${p.id}`).tooltip(loc.inline))
        .text_size(11.5)
        .text_color(t.textDim)
        .truncate()
        .child(
          isCard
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
        lastKnown: hostUnavailable,
        ...(shortAge !== null ? { suffix: shortAge } : {}),
        ...(fullAge !== null ? { tooltip: `Needs you · ${fullAge}` } : {}),
      }),
    );

  const now = div()
    .when(!isCard, (el) => el.flex_1())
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

  if (isCard) {
    return applyKeyboardFocusMark(
      row.child(
        v_flex()
          .w_full()
          .gap(5)
          .child(h_flex().w_full().items_center().gap(8).child(name).child(badge))
          .child(now),
      ),
      t,
      focused,
      'row',
    );
  }

  return applyKeyboardFocusMark(
    row
      .child(name)
      .child(
        v_flex()
          .id(`agent-loc-wide-${p.id}`)
          .w(160)
          .min_w(0)
          .gap(2)
          .tooltip(loc.inline)
          .child(
            div().text_size(12.5).text_color(t.textMuted).truncate().child(loc.placedSystemName),
          )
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
      .child(now),
    t,
    focused,
    'row',
  );
}

/** Virtualized Agents priority table (pinned first, then blocked > error > working > unseen/unreported done > seen done/idle > unknown). */
export function renderAgentsTab(props: AgentsTabProps): NativeElement {
  const { t, index, selection, nowMs, handlers, canvasWidth } = props;
  const focusedBodyId = props.focusedBodyId ?? null;
  const scrollHandle = props.scrollHandle ?? null;
  const layout: AgentRowLayout = canvasWidth < AGENTS_COMPACT_BREAKPOINT_W ? 'card' : 'row';
  const compact = layout === 'card';
  const rowHeight = AGENT_ROW_HEIGHT[layout];
  const sorted = index.orderedBodies;
  const showContextCol = hasReportedContext(sorted);
  const counts = countAgentsSummary(sorted);

  const summaryParts = formatAgentsSummary({
    ...counts,
    showContextCol,
    compact,
  });
  const summaryRight = h_flex()
    .id('agents-summary')
    .items_center()
    .gap(4)
    .text_size(11)
    .text_color(t.textDim)
    .child(div().child(summaryParts.leading))
    .child(div().child('·'))
    .child(
      div().id('agents-summary-unseen').tooltip(AGENTS_UNSEEN_TOOLTIP).child(summaryParts.unseen),
    )
    .child(div().child('·'))
    .child(div().child(summaryParts.trailing));

  return v_flex()
    .w_full()
    .flex_1()
    .min_h(0)
    .px(24)
    .py(20)
    .gap(14)
    .child(sectionEyebrow(t, 'Agents', summaryRight))
    .child(
      (sorted.length > 0
        ? v_flex().id('agents-table-card').w_full().flex_1().min_h(0).overflow_hidden()
        : v_flex().id('agents-table-card').w_full()
      )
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
                .id('agents-list-viewport')
                .relative()
                .w_full()
                .flex_1()
                .min_h(0)
                .child(
                  (() => {
                    const list = v_virtual_list(
                      'agents-list',
                      sorted.length,
                      rowHeight,
                      (idx) => sorted[idx]?.id ?? String(idx),
                      (range) =>
                        sorted.slice(range.start, range.end).map((p) =>
                          renderAgentRow({
                            t,
                            body: p,
                            placedSystem: index.systemById.get(p.systemId) ?? null,
                            hostUnavailable: isHostUnavailable(p, index),
                            selection,
                            focused: focusedBodyId === p.id,
                            nowMs,
                            layout,
                            showContextCol,
                          }),
                        ),
                    )
                      .size_full()
                      .on_item_click((bodyId, cx) => handlers.onClickAgentRow(bodyId, cx));
                    if (scrollHandle !== null) {
                      list.track_scroll(scrollHandle);
                    }
                    return list;
                  })(),
                )
                .child(Scrollbar.vertical('agents-list').absolute().inset_0())
            : div().p(18).text_size(13.5).text_color(t.textMuted).child('No live agents detected.'),
        ),
    );
}
