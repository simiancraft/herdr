import { v_flex } from 'gpui-base';
import type { Context, NativeElement } from 'gpui-kit';
import { div } from 'gpui-kit';
import type { SelectionTarget, WorkstationItem } from '../../../../model/types.ts';
import { tailLine } from '../../../../ui/text.ts';
import type { UiTokens } from '../../../../ui/tokens.ts';
import { RULE, SPACE, TEXT_SIZE } from '../../../../ui/tokens.ts';
import { renderDockColumn } from './dock-column.ts';

const MAX_DOCK_WORKSTATIONS = 6;

interface WorkstationColumnProps {
  t: UiTokens;
  workstations: readonly WorkstationItem[];
  expanded: boolean;
  selection: SelectionTarget;
  onSelectWorkstation: (workstationId: string, cx: Context) => void;
  onToggleExpand: (cx: Context) => void;
}

/** Reported checkouts and workstations column for the system dock. */
export function renderWorkstationColumn(props: WorkstationColumnProps): NativeElement {
  const { t, workstations, expanded, selection, onSelectWorkstation, onToggleExpand } = props;
  const visible = expanded ? workstations : workstations.slice(0, MAX_DOCK_WORKSTATIONS);

  return renderDockColumn(t, {
    title: 'Workstations',
    totalCount: workstations.length,
    visibleLimit: MAX_DOCK_WORKSTATIONS,
    expanded,
    emptyText: 'No checkout data reported',
    toggleId: 'dock-ws-toggle',
    items: visible.map((ws) =>
      renderWorkstationCard(
        t,
        ws,
        selection.kind === 'workstation' && selection.workstationId === ws.id,
        onSelectWorkstation,
      ),
    ),
    onToggleExpand,
  });
}

function renderWorkstationCard(
  t: UiTokens,
  ws: WorkstationItem,
  selected: boolean,
  onSelectWorkstation: (workstationId: string, cx: Context) => void,
): NativeElement {
  return v_flex()
    .id(`dock-ws-${ws.id}`)
    .p(SPACE.s8)
    .gap(SPACE.s3)
    .bg(t.panelBg)
    .border(RULE.hairline)
    .border_color(selected ? t.cyan : t.hairline)
    .cursor_pointer()
    .tooltip(ws.path)
    .hover((s) => s.border_color(t.cyan).bg(t.panelDenseBg))
    .on_click((_e, cx) => {
      cx.stop_propagation();
      onSelectWorkstation(ws.id, cx);
    })
    .child(
      tailLine(t, ws.repository, {
        id: `dock-ws-repo-${ws.id}`,
        tooltip: ws.repository,
        size: TEXT_SIZE.compact,
        color: t.text,
      }).font_semibold(),
    )
    .when(ws.branch !== null && ws.branch.length > 0, (el) =>
      el.child(
        div()
          .id(`dock-ws-branch-${ws.id}`)
          .min_w(SPACE.s0)
          .text_size(TEXT_SIZE.caption)
          .text_color(t.cyanMuted)
          .truncate()
          .child(ws.branch ?? ''),
      ),
    )
    .child(tailLine(t, ws.path, { size: TEXT_SIZE.compact, color: t.textDim }))
    .when(ws.changedFiles !== null, (el) =>
      el.child(
        div()
          .text_size(TEXT_SIZE.caption)
          .text_color(t.textDim)
          .child(`${ws.changedFiles} changed`),
      ),
    );
}
