import { h_flex, v_flex } from 'gpui-base';
import type { NativeElement } from 'gpui-kit';
import { div } from 'gpui-kit';
import { statusBadge } from '../../marks/status-badge.ts';
import { bodyLabel } from '../../model/format/agent.ts';
import { isHostUnavailable } from '../../model/select/availability.ts';
import type { Body, WorkstationItem } from '../../model/types.ts';
import { sectionEyebrow } from '../../ui/eyebrow.ts';
import { kvRow } from '../../ui/key-value-row.ts';
import { kvTailRow } from '../../ui/key-value-tail-row.ts';
import { separator } from '../../ui/separator.ts';
import { tailLine } from '../../ui/tail-line.ts';
import { SPACE, TEXT_SIZE } from '../../ui/tokens.ts';
import type { InspectorProps } from '../inspector/layout.ts';
import { inspectorFrame } from '../inspector/layout.ts';

/** Renders the inspector panel for a workstation checkout and its associated agents. */
export function renderWorkstationInspector(
  props: InspectorProps,
  ws: WorkstationItem,
): NativeElement {
  const { t, index } = props;
  const associated = resolveAssociatedBodies(ws, index);

  const body: NativeElement[] = [
    renderWorkstationMetadata(props, ws),
    separator(t),
    renderWorkstationProcesses(props, ws),
    separator(t),
    renderWorkstationAgents(props, associated),
  ];

  return inspectorFrame(
    props,
    tailLine(t, ws.repository, {
      id: `insp-ws-title-${ws.id}`,
      tooltip: ws.repository,
      size: TEXT_SIZE.title,
      color: t.text,
    }).font_semibold(),
    `Workstation · ${ws.branch ?? 'detached'}`,
    body,
  );
}

function resolveAssociatedBodies(ws: WorkstationItem, index: InspectorProps['index']): Body[] {
  const associated: Body[] = [];
  for (const id of ws.bodyIds) {
    const body = index.bodyById.get(id);
    if (body !== undefined) associated.push(body);
  }
  return associated;
}

function renderWorkstationMetadata(props: InspectorProps, ws: WorkstationItem): NativeElement {
  const { t } = props;
  const conflictsLabel = ws.hasConflicts === null ? 'Unknown' : ws.hasConflicts ? 'Yes' : 'None';

  return v_flex()
    .gap(SPACE.s6)
    .child(kvRow(t, 'Machine', ws.machineName))
    .child(
      kvTailRow(t, 'Repository', ws.repository, {
        id: `insp-ws-repo-${ws.id}`,
        tooltip: ws.repository,
      }),
    )
    .child(
      kvTailRow(t, 'Path', ws.path, {
        id: `insp-ws-path-${ws.id}`,
        tooltip: ws.path,
      }),
    )
    .child(kvRow(t, 'Branch', ws.branch ?? 'detached', ws.branch === null))
    .child(kvRow(t, 'Revision', ws.revision ?? 'Unknown', ws.revision === null))
    .child(
      kvRow(
        t,
        'Changed files',
        ws.changedFiles !== null ? String(ws.changedFiles) : 'Unknown',
        ws.changedFiles === null,
      ),
    )
    .child(kvRow(t, 'Conflicts', conflictsLabel, ws.hasConflicts === null));
}

function renderWorkstationProcesses(props: InspectorProps, ws: WorkstationItem): NativeElement {
  const { t } = props;
  return v_flex()
    .gap(SPACE.s6)
    .child(sectionEyebrow(t, 'Active Processes (Non-Agent)', String(ws.activeProcesses.length)))
    .children(
      ws.activeProcesses.length > 0
        ? ws.activeProcesses.map((proc) =>
            div()
              .px(SPACE.s8)
              .py(SPACE.s6)
              .bg(t.cardBg)
              .text_size(TEXT_SIZE.body)
              .text_color(t.textMuted)
              .child(proc),
          )
        : [
            div()
              .text_size(TEXT_SIZE.body)
              .text_color(t.textDim)
              .child('No background build processes observed'),
          ],
    );
}

function renderWorkstationAgents(
  props: InspectorProps,
  associated: readonly Body[],
): NativeElement {
  const { t, index, handlers } = props;
  return v_flex()
    .gap(SPACE.s6)
    .child(sectionEyebrow(t, 'Associated Agents', String(associated.length)))
    .children(
      associated.map((peer) =>
        h_flex()
          .id(`ws-agent-${peer.id}`)
          .px(SPACE.s8)
          .py(SPACE.s7)
          .justify_between()
          .items_center()
          .bg(t.cardBg)
          .cursor_pointer()
          .hover((s) => s.bg(t.hoverBg))
          .on_click((_e, cx) => {
            cx.stop_propagation();
            handlers.onSelectPlanet(peer.id, cx);
          })
          .child(
            div()
              .text_size(TEXT_SIZE.bodyLg)
              .font_medium()
              .text_color(t.text)
              .child(bodyLabel(peer)),
          )
          .child(
            statusBadge(t, peer.status, {
              compact: true,
              lastKnown: isHostUnavailable(peer, index),
            }),
          ),
      ),
    );
}
