import { h_flex, v_flex } from 'gpui-base';
import type { Context, NativeElement } from 'gpui-kit';
import { div } from 'gpui-kit';
import { formatCardNumber } from '../../../../model/format/card.ts';
import type { Body } from '../../../../model/types.ts';
import type { UiTokens } from '../../../../ui/tokens.ts';
import { RULE, SPACE, TEXT_SIZE } from '../../../../ui/tokens.ts';
import { renderDockColumn } from './dock-column.ts';

const MAX_DOCK_ASSIGNMENTS = 6;

interface AssignmentColumnProps {
  t: UiTokens;
  assignedPeers: readonly Body[];
  expanded: boolean;
  onJumpToIssue: (factoryId: string, cardKey: string, cx: Context) => void;
  onToggleExpand: (cx: Context) => void;
}

/** Linked factory assignments column for the system dock. */
export function renderAssignmentColumn(props: AssignmentColumnProps): NativeElement {
  const { t, assignedPeers, expanded, onJumpToIssue, onToggleExpand } = props;
  const visible = expanded ? assignedPeers : assignedPeers.slice(0, MAX_DOCK_ASSIGNMENTS);

  return renderDockColumn(t, {
    title: 'Assignments',
    totalCount: assignedPeers.length,
    visibleLimit: MAX_DOCK_ASSIGNMENTS,
    expanded,
    emptyText: 'No linked factory assignments',
    toggleId: 'dock-asgn-toggle',
    items: visible.map((peer) => renderAssignmentCard(t, peer, onJumpToIssue)),
    onToggleExpand,
  });
}

function renderAssignmentCard(
  t: UiTokens,
  peer: Body,
  onJumpToIssue: (factoryId: string, cardKey: string, cx: Context) => void,
): NativeElement {
  return v_flex()
    .id(`dock-asgn-${peer.id}`)
    .p(SPACE.s8)
    .gap(SPACE.s3)
    .bg(t.panelBg)
    .border(RULE.hairline)
    .border_color(t.hairline)
    .cursor_pointer()
    .hover((s) => s.border_color(t.cyan).bg(t.panelDenseBg))
    .on_click((_e, cx) => {
      cx.stop_propagation();
      if (peer.factoryId && peer.cardKey !== null) {
        onJumpToIssue(peer.factoryId, peer.cardKey, cx);
      }
    })
    .child(
      h_flex()
        .justify_between()
        .text_size(TEXT_SIZE.compact)
        .child(div().font_semibold().text_color(t.link).child(formatCardNumber(peer.cardNumber)))
        .child(div().text_color(t.textDim).child(peer.label)),
    )
    .child(
      div()
        .text_size(TEXT_SIZE.body)
        .text_color(t.textMuted)
        .truncate()
        .child(peer.cardTitle ?? 'Assigned card'),
    );
}
