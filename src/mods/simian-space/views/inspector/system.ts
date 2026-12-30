import { h_flex, v_flex } from 'gpui-base';
import type { NativeElement } from 'gpui-kit';
import { div } from 'gpui-kit';
import { statusBadge } from '../../marks/status-badge.ts';
import { formatMachineNeedsYouRow } from '../../model/format/fleet.ts';
import { formatUnavailableLine } from '../../model/format/grammar.ts';
import {
  isHostUnavailable,
  summarizeSystemAttentionUnavailable,
} from '../../model/select/availability.ts';
import { sampleBodiesWithCap } from '../../model/select/sample.ts';
import { hasWaitingInSubtree } from '../../model/select/subtree.ts';
import type { System } from '../../model/types.ts';
import { actionButton } from '../../ui/action-button.ts';
import { sectionEyebrow } from '../../ui/eyebrow.ts';
import { kvRow } from '../../ui/key-value-row.ts';
import { kvTailRow } from '../../ui/key-value-tail-row.ts';
import { separator } from '../../ui/separator.ts';
import type { InspectorProps } from './layout.ts';
import { inspectorFrame, MAX_INSPECTOR_ROWS } from './layout.ts';

export function renderSystemInspector(props: InspectorProps, sys: System): NativeElement {
  const { t, index, handlers } = props;
  const peers = index.peersBySystem.get(sys.id) ?? [];

  const showAllSystemPeers = props.expandedLists.has('insp-system-peers');
  const selectedBodyId = props.selection.kind === 'body' ? props.selection.bodyId : null;
  const peersSample = showAllSystemPeers
    ? { shown: peers, remainder: 0 }
    : sampleBodiesWithCap(peers, MAX_INSPECTOR_ROWS, selectedBodyId, index);

  const absentMeta: string[] = [];
  if (sys.folder === null) absentMeta.push('folder');
  if (sys.branch === null) absentMeta.push('branch');
  const unavailableLine = formatUnavailableLine(absentMeta);
  const attentionSummary = summarizeSystemAttentionUnavailable(sys);
  const needsYouRow = formatMachineNeedsYouRow(sys.attentionCount, attentionSummary);

  const body: NativeElement[] = [
    v_flex()
      .gap(6)
      .child(kvRow(t, 'Machine', sys.machineName))
      .when(sys.folder !== null, (el) => {
        const trimmedFolder = sys.folder?.trim() ?? '';
        return trimmedFolder.length > 0
          ? el.child(
              kvTailRow(t, 'Folder', trimmedFolder, {
                id: `insp-sys-folder-${sys.id}`,
                tooltip: sys.folder ?? '',
              }),
            )
          : el;
      })
      .when(sys.branch !== null, (el) => el.child(kvRow(t, 'Branch', sys.branch ?? '')))
      .child(kvRow(t, 'Moons', String(sys.moonCount)))
      .child(
        kvRow(
          t,
          'Needs you',
          needsYouRow.value,
          false,
          needsYouRow.tooltip !== null
            ? { id: `insp-system-needs-${sys.id}`, tooltip: needsYouRow.tooltip }
            : undefined,
        ),
      )
      .when(unavailableLine !== null, (el) =>
        el.child(
          div()
            .text_size(11.5)
            .text_color(t.textDim)
            .child(unavailableLine ?? ''),
        ),
      ),
    separator(t),
    v_flex()
      .gap(6)
      .child(sectionEyebrow(t, 'Planets', String(peers.length)))
      .children(
        peersSample.shown.map((p) =>
          h_flex()
            .id(`insp-s-peer-${p.id}`)
            .px(8)
            .py(8)
            .justify_between()
            .items_center()
            .bg(t.cardBg)
            .when(hasWaitingInSubtree(p, index), (el) => el.border_l(2).border_color(t.blocked))
            .cursor_pointer()
            .hover((s) => s.bg(t.hoverBg))
            .on_click((_e, cx) => {
              cx.stop_propagation();
              handlers.onSelectPlanet(p.id, cx);
            })
            .child(
              v_flex()
                .min_w(0)
                .gap(2)
                .child(
                  div().text_size(13).font_semibold().text_color(t.text).truncate().child(p.label),
                )
                .child(div().text_size(11.5).text_color(t.textDim).truncate().child(p.address)),
            )
            .child(
              statusBadge(t, p.status, {
                compact: true,
                lastKnown: isHostUnavailable(p, index),
              }),
            ),
        ),
      )
      .when(
        peersSample.remainder > 0 || (showAllSystemPeers && peers.length > MAX_INSPECTOR_ROWS),
        (el) =>
          el.child(
            actionButton(t, {
              id: 'insp-peers-toggle',
              label:
                peersSample.remainder > 0
                  ? `+${peersSample.remainder} more · Show all ${peers.length} planets`
                  : `Show top ${MAX_INSPECTOR_ROWS} planets`,
              onClick: (cx) => handlers.onToggleExpandedList('insp-system-peers', cx),
            }),
          ),
      ),
  ];

  const footer = actionButton(t, {
    id: 'insp-zoom-sys',
    label: 'Open system',
    onClick: (cx) => handlers.onZoomSystem(sys.id, cx),
  });

  return inspectorFrame(props, sys.name, `System · ${sys.machineName}`, body, footer);
}
