import type { VirtualListScrollHandle } from 'gpui-base';
import { h_flex, Scrollbar, v_flex, v_virtual_list } from 'gpui-base';
import type { Context, NativeElement } from 'gpui-kit';
import { div } from 'gpui-kit';
import { AGENTS_UNSEEN_TOOLTIP, formatAgentsSummary } from '../../../model/format/fleet.ts';
import { isHostUnavailable } from '../../../model/select/availability.ts';
import type { SnapshotIndex } from '../../../model/select/snapshot-index.ts';
import { countAgentsSummary } from '../../../model/select/snapshot-index.ts';
import type { Body, SelectionTarget } from '../../../model/types.ts';
import type { UiTokens } from '../../../ui/tokens.ts';
import { SPACE, TEXT_SIZE } from '../../../ui/tokens.ts';
import type { AgentRowLayout } from './agent-row.ts';
import { AGENT_COL_WIDTH, AGENT_ROW_HEIGHT, renderAgentRow } from './agent-row.ts';

export const AGENTS_COMPACT_BREAKPOINT_W = 900;

export interface AgentsRosterListProps {
  readonly t: UiTokens;
  readonly index: SnapshotIndex;
  readonly sorted: readonly Body[];
  readonly selection: SelectionTarget;
  readonly focusedBodyId: string | null;
  readonly scrollHandle: VirtualListScrollHandle | null;
  readonly nowMs: number;
  readonly layout: AgentRowLayout;
  readonly showContextCol: boolean;
  readonly onClickAgentRow: (bodyId: string, cx: Context) => void;
}

/** Collection part owning the virtualized Agents roster list and its paired vertical scrollbar. */
export function renderAgentsRosterList(props: AgentsRosterListProps): NativeElement {
  const {
    t,
    index,
    sorted,
    selection,
    focusedBodyId,
    scrollHandle,
    nowMs,
    layout,
    showContextCol,
    onClickAgentRow,
  } = props;
  const rowHeight = AGENT_ROW_HEIGHT[layout];

  const list = v_virtual_list(
    'agents-list',
    sorted.length,
    rowHeight,
    (idx) => sorted[idx]?.id ?? String(idx),
    (range) =>
      sorted.slice(range.start, range.end).map((body) =>
        renderAgentRow({
          t,
          body,
          placedSystem: index.systemById.get(body.systemId) ?? null,
          hostUnavailable: isHostUnavailable(body, index),
          selection,
          focused: focusedBodyId === body.id,
          nowMs,
          layout,
          showContextCol,
        }),
      ),
  )
    .size_full()
    .on_item_click((bodyId, cx) => onClickAgentRow(bodyId, cx));

  if (scrollHandle !== null) {
    list.track_scroll(scrollHandle);
  }

  return v_flex()
    .id('agents-list-viewport')
    .relative()
    .w_full()
    .flex_1()
    .min_h(SPACE.s0)
    .child(list)
    .child(Scrollbar.vertical('agents-list').absolute().inset_0());
}

/** Wide-table column header strip aligned with the row cell widths in `agent-row.ts`. */
export function renderAgentsColumnHeader(t: UiTokens, showContextCol: boolean): NativeElement {
  return h_flex()
    .w_full()
    .px(SPACE.s14)
    .py(SPACE.s8)
    .gap(SPACE.s12)
    .text_size(TEXT_SIZE.caption)
    .font_semibold()
    .text_color(t.textDim)
    .child(div().w(AGENT_COL_WIDTH.name).child('AGENT / ADDRESS'))
    .child(div().w(AGENT_COL_WIDTH.location).child('LOCATION'))
    .child(div().w(AGENT_COL_WIDTH.status).child('STATUS'))
    .when(showContextCol, (hdr) => hdr.child(div().w(AGENT_COL_WIDTH.context).child('CONTEXT')))
    .child(div().flex_1().child('NOW'));
}

/** Header count strip showing total, needs-you, unseen (with rule tooltip), and pinned counts. */
export function renderAgentsSummary(
  t: UiTokens,
  sorted: readonly Body[],
  showContextCol: boolean,
  compact: boolean,
): NativeElement {
  const summaryParts = formatAgentsSummary({
    ...countAgentsSummary(sorted),
    showContextCol,
    compact,
  });

  return h_flex()
    .id('agents-summary')
    .items_center()
    .gap(SPACE.s4)
    .text_size(TEXT_SIZE.caption)
    .text_color(t.textDim)
    .child(div().child(summaryParts.leading))
    .child(div().child('·'))
    .child(
      div().id('agents-summary-unseen').tooltip(AGENTS_UNSEEN_TOOLTIP).child(summaryParts.unseen),
    )
    .child(div().child('·'))
    .child(div().child(summaryParts.trailing));
}
