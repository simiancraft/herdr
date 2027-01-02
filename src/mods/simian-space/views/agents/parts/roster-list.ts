import type { VirtualListScrollHandle } from 'gpui-base';
import { h_flex } from 'gpui-base';
import type { Context, NativeElement } from 'gpui-kit';
import { div } from 'gpui-kit';
import type { AgentPlace } from '../../../model/agent-places.ts';
import { type AgentRowLayout, agentRowHeight } from '../../../model/agent-row-space.ts';
import { AGENTS_UNSEEN_TOOLTIP, formatAgentsSummary } from '../../../model/format/fleet.ts';
import { usageSummary } from '../../../model/format/usage.ts';
import { isHostUnavailable } from '../../../model/select/availability.ts';
import type { SnapshotIndex } from '../../../model/select/snapshot-index.ts';
import { countAgentsSummary } from '../../../model/select/snapshot-index.ts';
import type { Body, SelectionTarget } from '../../../model/types.ts';
import type { UiTokens } from '../../../ui/tokens.ts';
import { SPACE, TEXT_SIZE } from '../../../ui/tokens.ts';
import { virtualList } from '../../../ui/virtual-list.ts';
import { AGENT_COL_WIDTH, renderAgentRow } from './agent-row.ts';
import { endedRow } from './ended-place.ts';
import type { PortraitSource } from './portrait.ts';

export const AGENTS_COMPACT_BREAKPOINT_W = 900;

export interface AgentsRosterListProps {
  flow?: ((body: Body, style: 'cell' | 'card') => NativeElement) | undefined;
  readonly t: UiTokens;
  readonly index: SnapshotIndex;
  readonly reducedMotion: boolean;
  readonly worlds?: PortraitSource;
  readonly sorted: readonly Body[];
  /** One row each: the agents of `sorted`, and those that ended since the order was set. */
  readonly places: readonly AgentPlace[];
  readonly selection: SelectionTarget;
  readonly focusedBodyId: string | null;
  readonly scrollHandle: VirtualListScrollHandle | null;
  readonly nowMs: number;
  readonly layout: AgentRowLayout;
  readonly showContextCol: boolean;
  readonly stacked?: boolean;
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
  const peak = index.usage === 'off' ? undefined : usageSummary(sorted);
  const rowHeight = agentRowHeight(layout, props.stacked === true, index.usage !== 'off');
  const pictures = props.worlds?.quiet?.() ?? props.worlds;

  return virtualList({
    id: 'agents-list',
    viewportId: 'agents-list-viewport',
    items: props.places,
    itemExtent: rowHeight,
    fill: true,
    handle: scrollHandle,
    getKey: (place) => place.id,
    onItemClick: (id, cx) => {
      if (index.bodyById.has(id)) onClickAgentRow(id, cx);
    },
    renderItem: (place) => {
      const { body } = place;
      if (body === null) {
        return endedRow(t, place.id, place.ended, layout, rowHeight, focusedBodyId === place.id);
      }
      return renderAgentRow({
        peak,
        usage: index.usage,
        flow: props.flow,
        t,
        body,
        reducedMotion: props.reducedMotion,
        world: pictures?.lookup(body, false, 32),
        moons: index.moonsByParent.get(body.id) ?? [],
        placedSystem: index.systemById.get(body.systemId) ?? null,
        hostUnavailable: isHostUnavailable(body, index),
        selection,
        focused: focusedBodyId === body.id,
        nowMs,
        layout,
        height: rowHeight,
        showContextCol,
        stacked: props.stacked === true,
      });
    },
  });
}

/** Wide-table column header strip aligned with the row cell widths in `agent-row.ts`. */
export function renderAgentsColumnHeader(
  t: UiTokens,
  showContextCol: boolean,
  flow = false,
): NativeElement {
  return h_flex()
    .w_full()
    .px(SPACE.s14)
    .py(SPACE.s8)
    .gap(SPACE.s12)
    .text_size(TEXT_SIZE.caption)
    .font_semibold()
    .text_color(t.textDim)
    .child(div().w(AGENT_COL_WIDTH.portrait).child('ORBIT'))
    .child(div().w(AGENT_COL_WIDTH.name).child('AGENT / TYPE'))
    .child(div().w(AGENT_COL_WIDTH.provider).child('PROVIDER / MODEL'))
    .when(!flow, (el) => el.child(div().w(AGENT_COL_WIDTH.location).child('LOCATION')))
    .child(div().w(AGENT_COL_WIDTH.status).child('STATUS'))
    .when(showContextCol, (hdr) =>
      hdr.child(div().w(AGENT_COL_WIDTH.context).child('CONTEXT · TOKENS/MIN VS TOP')),
    )
    .when(flow, (el) => el.child(div().w(186).child('FLOW')))
    .child(div().flex_1().child('NOW'));
}

/** Header count strip showing total, needs-you, unseen (with rule tooltip), and pinned counts. */
export function renderAgentsSummary(
  t: UiTokens,
  sorted: readonly Body[],
  showContextCol: boolean,
  compact: boolean,
  failures = 0,
): NativeElement {
  const summaryParts = formatAgentsSummary({
    ...countAgentsSummary(sorted),
    showContextCol,
    compact,
  });

  return h_flex()
    .id('agents-summary')
    .items_center()
    .min_w(SPACE.s0)
    .whitespace_nowrap()
    .gap(SPACE.s4)
    .text_size(TEXT_SIZE.caption)
    .text_color(t.textDim)
    .child(
      div()
        .min_w(SPACE.s0)
        .truncate()
        .child(failures ? `${summaryParts.leading} · ${failures} failed` : summaryParts.leading),
    )
    .child(div().child('·'))
    .child(
      div().id('agents-summary-unseen').tooltip(AGENTS_UNSEEN_TOOLTIP).child(summaryParts.unseen),
    )
    .child(div().child('·'))
    .child(div().child(summaryParts.trailing));
}
