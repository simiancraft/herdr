import { v_flex } from 'gpui-base';
import type { NativeElement } from 'gpui-kit';
import { div } from 'gpui-kit';
import { statusBadge } from '../../../marks/status-badge.ts';
import { ROLE_ICON } from '../../../model/presentation.ts';
import { isHostUnavailable } from '../../../model/select/availability.ts';
import type { Body, WorkstationItem } from '../../../model/types.ts';
import { emptyState } from '../../../ui/empty.ts';
import { iconWord } from '../../../ui/icon-word.ts';
import { labelValue } from '../../../ui/label-value.ts';
import { listItem } from '../../../ui/list-item.ts';
import { sectionEyebrow } from '../../../ui/section.ts';
import { separator } from '../../../ui/separator.ts';
import { tailLine } from '../../../ui/text.ts';
import { SPACE, TEXT_SIZE } from '../../../ui/tokens.ts';
import { inspectorFrame } from '../parts/inspector-header.ts';
import type { InspectorProps } from '../types.ts';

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
    .child(labelValue(t, { label: 'Machine', value: ws.machineName }))
    .child(
      labelValue(t, {
        label: 'Repository',
        value: ws.repository,
        truncate: 'start',
        id: `insp-ws-repo-${ws.id}`,
        tooltip: ws.repository,
      }),
    )
    .child(
      labelValue(t, {
        label: 'Path',
        value: ws.path,
        truncate: 'start',
        id: `insp-ws-path-${ws.id}`,
        tooltip: ws.path,
      }),
    )
    .child(
      labelValue(t, { label: 'Branch', value: ws.branch ?? 'detached', muted: ws.branch === null }),
    )
    .child(
      labelValue(t, {
        label: 'Revision',
        value: ws.revision ?? 'Unknown',
        muted: ws.revision === null,
      }),
    )
    .child(
      labelValue(t, {
        label: 'Changed files',
        value: ws.changedFiles !== null ? String(ws.changedFiles) : 'Unknown',
        muted: ws.changedFiles === null,
      }),
    )
    .child(
      labelValue(t, { label: 'Conflicts', value: conflictsLabel, muted: ws.hasConflicts === null }),
    );
}

function renderWorkstationProcesses(props: InspectorProps, ws: WorkstationItem): NativeElement {
  const { t } = props;
  return v_flex()
    .gap(SPACE.s6)
    .child(sectionEyebrow(t, 'Active Processes (Non-Agent)', String(ws.activeProcesses.length)))
    .children(
      ws.activeProcesses.length > 0
        ? ws.activeProcesses.map((proc) =>
            listItem(t, {
              kind: 'text',
              surface: 'card',
              fullWidth: false,
              titleZone: proc,
            }),
          )
        : [
            emptyState(t, {
              variant: 'inline',
              tone: 'dim',
              size: 'body',
              title: 'No background build processes observed',
            }),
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
        listItem(t, {
          id: `ws-agent-${peer.id}`,
          kind: 'compact',
          fullWidth: false,
          gap: null,
          onClick: (cx) => handlers.onSelectPlanet(peer.id, cx),
          titleZone: div()
            .text_size(TEXT_SIZE.bodyLg)
            .font_medium()
            .text_color(t.text)
            .child(iconWord({ ...ROLE_ICON[peer.role], word: peer.label, color: t.text })),
          metaZone: statusBadge(t, peer.status, {
            compact: true,
            lastKnown: isHostUnavailable(peer, index),
          }),
        }),
      ),
    );
}
