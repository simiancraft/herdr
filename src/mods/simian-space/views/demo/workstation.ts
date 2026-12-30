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
import type { InspectorProps } from '../inspector/layout.ts';
import { inspectorFrame } from '../inspector/layout.ts';

export function renderWorkstationInspector(
  props: InspectorProps,
  ws: WorkstationItem,
): NativeElement {
  const { t, index, handlers } = props;
  const associated: Body[] = [];
  for (const id of ws.bodyIds) {
    const b = index.bodyById.get(id);
    if (b !== undefined) associated.push(b);
  }
  const conflictsLabel = ws.hasConflicts === null ? 'Unknown' : ws.hasConflicts ? 'Yes' : 'None';

  const body: NativeElement[] = [
    v_flex()
      .gap(6)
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
      .child(kvRow(t, 'Conflicts', conflictsLabel, ws.hasConflicts === null)),
    separator(t),
    v_flex()
      .gap(6)
      .child(sectionEyebrow(t, 'Active Processes (Non-Agent)', String(ws.activeProcesses.length)))
      .children(
        ws.activeProcesses.length > 0
          ? ws.activeProcesses.map((proc) =>
              div().px(8).py(6).bg(t.cardBg).text_size(12).text_color(t.textMuted).child(proc),
            )
          : [
              div()
                .text_size(12)
                .text_color(t.textDim)
                .child('No background build processes observed'),
            ],
      ),
    separator(t),
    v_flex()
      .gap(6)
      .child(sectionEyebrow(t, 'Associated Agents', String(associated.length)))
      .children(
        associated.map((p) =>
          h_flex()
            .id(`ws-agent-${p.id}`)
            .px(8)
            .py(7)
            .justify_between()
            .items_center()
            .bg(t.cardBg)
            .cursor_pointer()
            .hover((s) => s.bg(t.hoverBg))
            .on_click((_e, cx) => {
              cx.stop_propagation();
              handlers.onSelectPlanet(p.id, cx);
            })
            .child(div().text_size(12.5).font_medium().text_color(t.text).child(bodyLabel(p)))
            .child(
              statusBadge(t, p.status, {
                compact: true,
                lastKnown: isHostUnavailable(p, index),
              }),
            ),
        ),
      ),
  ];

  return inspectorFrame(
    props,
    tailLine(t, ws.repository, {
      id: `insp-ws-title-${ws.id}`,
      tooltip: ws.repository,
      size: 17,
      color: t.text,
    }).font_semibold(),
    `Workstation · ${ws.branch ?? 'detached'}`,
    body,
  );
}
