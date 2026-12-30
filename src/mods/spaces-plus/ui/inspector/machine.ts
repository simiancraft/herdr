import { h_flex, v_flex } from 'gpui-base';
import type { NativeElement } from 'gpui-kit';
import { div } from 'gpui-kit';
import { bodyLabel } from '../../model/format/agent.ts';
import {
  formatConnection,
  formatMachineNeedsYouRow,
  formatMachineSummary,
  formatMachineWorkingValue,
  formatSystemActivityLine,
} from '../../model/format/fleet.ts';
import { formatUnavailableLine } from '../../model/format/grammar.ts';
import {
  hasWaitingInSubtree,
  isHostUnavailable,
  isSystemAttentionLastKnown,
  sampleWithPriority,
  summarizeMachineAttentionUnavailable,
  summarizeWorkingBodies,
} from '../../model/select/fleet.ts';
import type { Machine } from '../../model/types.ts';
import { statusBadge } from '../parts/badge.ts';
import { actionButton } from '../parts/button.ts';
import { hairlineH, kvRow, sectionEyebrow } from '../parts/chrome.ts';
import type { InspectorProps } from './layout.ts';
import { inspectorFrame, MAX_INSPECTOR_ROWS } from './layout.ts';

export function renderMachineInspector(props: InspectorProps, machine: Machine): NativeElement {
  const { t, snapshot, index, nowMs, handlers } = props;
  const systems = index.systemsByMachine.get(machine.id) ?? [];
  const remoteHelpers = index.remoteHelpersByMachine.get(machine.id) ?? [];
  const connLabel = formatConnection(machine.connection, machine.lastSeenMs, nowMs);
  const connMuted = machine.connection !== 'connected';
  const workingValue = formatMachineWorkingValue(machine.workingCount, machine.connection);
  const attentionSummary = summarizeMachineAttentionUnavailable(
    machine,
    snapshot.attentionQueue,
    index,
  );
  const needsYouRow = formatMachineNeedsYouRow(machine.attentionCount, attentionSummary);

  const showAllSystems = props.expandedLists.has('insp-machine-systems');
  const selectedSystemId = props.selection.kind === 'system' ? props.selection.systemId : null;
  const systemsSample = showAllSystems
    ? { shown: systems, remainder: 0 }
    : sampleWithPriority(systems, MAX_INSPECTOR_ROWS, (sys) => sys.attentionCount > 0, {
        isSelected: (sys) => selectedSystemId !== null && sys.id === selectedSystemId,
      });

  const gpuAbsentLine = machine.gpuUtilization === null ? formatUnavailableLine(['GPU']) : null;

  const body: NativeElement[] = [
    v_flex()
      .gap(6)
      .child(kvRow(t, 'Connection', connLabel, connMuted))
      .child(kvRow(t, 'Working agents', workingValue))
      .child(
        kvRow(
          t,
          'Needs you',
          needsYouRow.value,
          false,
          needsYouRow.tooltip !== null
            ? { id: `insp-machine-needs-${machine.id}`, tooltip: needsYouRow.tooltip }
            : undefined,
        ),
      )
      .when(machine.gpuUtilization !== null, (el) =>
        el.child(kvRow(t, 'GPU', machine.gpuUtilization ?? '')),
      )
      .when(gpuAbsentLine !== null, (el) =>
        el.child(
          div()
            .text_size(11.5)
            .text_color(t.textDim)
            .child(gpuAbsentLine ?? ''),
        ),
      ),
    hairlineH(t),
    v_flex()
      .gap(6)
      .child(sectionEyebrow(t, 'Systems on Machine', String(systems.length)))
      .children(
        systemsSample.shown.map((sys) =>
          h_flex()
            .id(`insp-m-sys-${sys.id}`)
            .px(8)
            .py(8)
            .justify_between()
            .items_center()
            .bg(t.cardBg)
            .when(sys.attentionCount > 0, (el) => el.border_l(2).border_color(t.blocked))
            .cursor_pointer()
            .hover((s) => s.bg(t.hoverBg))
            .on_click((_e, cx) => {
              cx.stop_propagation();
              handlers.onZoomSystem(sys.id, cx);
            })
            .child(
              v_flex()
                .min_w(0)
                .gap(2)
                .child(
                  div().text_size(13).font_semibold().text_color(t.text).truncate().child(sys.name),
                )
                .child(
                  div()
                    .text_size(11.5)
                    .text_color(t.textDim)
                    .truncate()
                    .child(
                      sys.recentActivity ??
                        formatSystemActivityLine({
                          attentionCount: sys.attentionCount,
                          attentionLastKnown: isSystemAttentionLastKnown(
                            sys,
                            snapshot.attentionQueue,
                            index,
                          ),
                          working: summarizeWorkingBodies(
                            index.bodiesBySystem.get(sys.id) ?? [],
                            index,
                          ),
                          bodyCount: (index.bodiesBySystem.get(sys.id) ?? []).length,
                        }),
                    ),
                ),
            )
            .child(div().flex_none().text_size(12).text_color(t.textMuted).child('Open')),
        ),
      )
      .when(
        systemsSample.remainder > 0 || (showAllSystems && systems.length > MAX_INSPECTOR_ROWS),
        (el) =>
          el.child(
            actionButton(t, {
              id: 'insp-systems-toggle',
              label:
                systemsSample.remainder > 0
                  ? `+${systemsSample.remainder} more · Show all ${systems.length} systems`
                  : `Show top ${MAX_INSPECTOR_ROWS} systems`,
              onClick: (cx) => handlers.onToggleExpandedList('insp-machine-systems', cx),
            }),
          ),
      ),
  ];

  if (remoteHelpers.length > 0) {
    body.push(
      hairlineH(t),
      v_flex()
        .gap(6)
        .child(sectionEyebrow(t, 'Hosted here, shown elsewhere', String(remoteHelpers.length)))
        .children(
          remoteHelpers.map(({ helper, planet, system }) => {
            const placedMachineName = system?.machineName ?? planet.machineName;
            const targetSummary =
              helper.role === 'moon'
                ? `Planet: ${planet.label} (${placedMachineName})`
                : `System: ${system?.name ?? helper.systemName} (${placedMachineName})`;
            return v_flex()
              .id(`insp-m-remote-${helper.id}`)
              .px(8)
              .py(7)
              .gap(4)
              .bg(t.cardBg)
              .when(hasWaitingInSubtree(helper, index), (el) =>
                el.border_l(2).border_color(t.blocked),
              )
              .cursor_pointer()
              .hover((s) => s.bg(t.hoverBg))
              .on_click((_e, cx) => {
                cx.stop_propagation();
                handlers.onZoomPlanet(planet.id, cx);
              })
              .child(
                h_flex()
                  .w_full()
                  .justify_between()
                  .items_center()
                  .gap(6)
                  .child(
                    div()
                      .min_w(0)
                      .text_size(12.5)
                      .font_semibold()
                      .text_color(t.text)
                      .truncate()
                      .child(bodyLabel(helper)),
                  )
                  .child(
                    statusBadge(t, helper.status, {
                      compact: true,
                      lastKnown: isHostUnavailable(helper, index),
                    }),
                  ),
              )
              .child(
                h_flex()
                  .w_full()
                  .justify_between()
                  .items_center()
                  .gap(6)
                  .child(
                    div()
                      .min_w(0)
                      .text_size(11.5)
                      .text_color(t.textDim)
                      .truncate()
                      .child(targetSummary),
                  )
                  .child(div().flex_none().text_size(11.5).text_color(t.link).child('Open planet')),
              );
          }),
        ),
    );
  }

  const footer = actionButton(t, {
    id: 'insp-zoom-machine',
    label: 'View machine',
    onClick: (cx) => handlers.onZoomMachine(machine.id, cx),
  });

  return inspectorFrame(
    props,
    machine.displayName,
    `Machine · ${formatMachineSummary(systems.length, remoteHelpers.length)}`,
    body,
    footer,
  );
}
