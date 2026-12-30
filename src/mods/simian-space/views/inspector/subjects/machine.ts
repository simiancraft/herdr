import { h_flex, v_flex } from 'gpui-base';
import type { NativeElement } from 'gpui-kit';
import { div } from 'gpui-kit';
import { statusBadge } from '../../../marks/status-badge.ts';
import { bodyLabel } from '../../../model/format/agent.ts';
import {
  formatConnection,
  formatMachineNeedsYouRow,
  formatMachineSummary,
  formatMachineWorkingValue,
  formatSystemActivityLine,
} from '../../../model/format/fleet.ts';
import { formatUnavailableLine } from '../../../model/format/grammar.ts';
import {
  isHostUnavailable,
  isSystemAttentionLastKnown,
  summarizeMachineAttentionUnavailable,
} from '../../../model/select/availability.ts';
import { sampleWithPriority } from '../../../model/select/sample.ts';
import { hasWaitingInSubtree } from '../../../model/select/subtree.ts';
import type { Body, Machine, System } from '../../../model/types.ts';
import { actionButton } from '../../../ui/action-button.ts';
import { emptyState } from '../../../ui/empty.ts';
import { sectionEyebrow } from '../../../ui/eyebrow.ts';
import { labelValue } from '../../../ui/label-value.ts';
import { separator } from '../../../ui/separator.ts';
import { RULE, SPACE, TEXT_SIZE } from '../../../ui/tokens.ts';
import type { InspectorProps } from '../layout.ts';
import { inspectorFrame, MAX_INSPECTOR_ROWS } from '../layout.ts';

interface RemoteHelperEntry {
  helper: Body;
  planet: Body;
  system: System | null;
}

export function renderMachineInspector(props: InspectorProps, machine: Machine): NativeElement {
  const { t, index, handlers } = props;
  const systems = index.systemsByMachine.get(machine.id) ?? [];
  const remoteHelpers = index.remoteHelpersByMachine.get(machine.id) ?? [];

  const body: NativeElement[] = [
    renderMachineMetadataSection(props, machine),
    separator(t),
    renderMachineSystemsSection(props, machine, systems),
  ];

  if (remoteHelpers.length > 0) {
    body.push(separator(t), renderMachineRemoteHelpersSection(props, remoteHelpers));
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

function renderMachineMetadataSection(props: InspectorProps, machine: Machine): NativeElement {
  const { t, snapshot, index, nowMs } = props;
  const connLabel = formatConnection(machine.connection, machine.lastSeenMs, nowMs);
  const connMuted = machine.connection !== 'connected';
  const workingValue = formatMachineWorkingValue(machine);
  const attentionSummary = summarizeMachineAttentionUnavailable(
    machine,
    snapshot.attentionQueue,
    index,
  );
  const needsYouRow = formatMachineNeedsYouRow(machine.attentionCount, attentionSummary);
  const gpuAbsentLine = machine.gpuUtilization === null ? formatUnavailableLine(['GPU']) : null;

  return v_flex()
    .gap(SPACE.s6)
    .child(labelValue(t, { label: 'Connection', value: connLabel, muted: connMuted }))
    .child(labelValue(t, { label: 'Working agents', value: workingValue }))
    .child(
      labelValue(t, {
        label: 'Needs you',
        value: needsYouRow.value,
        muted: false,
        ...(needsYouRow.tooltip !== null
          ? { id: `insp-machine-needs-${machine.id}`, tooltip: needsYouRow.tooltip }
          : {}),
      }),
    )
    .when(machine.gpuUtilization !== null, (el) =>
      el.child(labelValue(t, { label: 'GPU', value: machine.gpuUtilization ?? '' })),
    )
    .when(gpuAbsentLine !== null, (el) =>
      el.child(
        emptyState(t, {
          variant: 'inline',
          tone: 'dim',
          size: 'sm',
          description: gpuAbsentLine ?? '',
        }),
      ),
    );
}

function renderMachineSystemsSection(
  props: InspectorProps,
  machine: Machine,
  systems: readonly System[],
): NativeElement {
  const { t, handlers } = props;
  const showAllSystems = props.expandedLists.has('insp-machine-systems');
  const selectedSystemId = props.selection.kind === 'system' ? props.selection.systemId : null;
  const systemsSample = showAllSystems
    ? { shown: systems, remainder: 0 }
    : sampleWithPriority(systems, MAX_INSPECTOR_ROWS, (sys) => sys.attentionCount > 0, {
        isSelected: (sys) => selectedSystemId !== null && sys.id === selectedSystemId,
      });

  return v_flex()
    .gap(SPACE.s6)
    .child(sectionEyebrow(t, 'Systems on Machine', String(systems.length)))
    .children(systemsSample.shown.map((sys) => renderMachineSystemRow(props, machine, sys)))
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
    );
}

function renderMachineSystemRow(
  props: InspectorProps,
  machine: Machine,
  sys: System,
): NativeElement {
  const { t, handlers } = props;
  return h_flex()
    .id(`insp-m-sys-${sys.id}`)
    .px(SPACE.s8)
    .py(SPACE.s8)
    .justify_between()
    .items_center()
    .bg(t.cardBg)
    .when(sys.attentionCount > 0, (el) => el.border_l(RULE.accent).border_color(t.blocked))
    .cursor_pointer()
    .hover((s) => s.bg(t.hoverBg))
    .on_click((_e, cx) => {
      cx.stop_propagation();
      handlers.onZoomSystem(sys.id, cx);
    })
    .child(
      v_flex()
        .min_w(SPACE.s0)
        .gap(SPACE.s2)
        .child(
          div()
            .text_size(TEXT_SIZE.lead)
            .font_semibold()
            .text_color(t.text)
            .truncate()
            .child(sys.name),
        )
        .child(
          div()
            .text_size(TEXT_SIZE.compact)
            .text_color(t.textDim)
            .truncate()
            .child(
              formatSystemActivityLine({
                attentionCount: sys.attentionCount,
                attentionLastKnown: isSystemAttentionLastKnown(sys),
                working: {
                  live: sys.liveWorkingCount,
                  lastKnown: sys.lastKnownWorkingCount,
                },
                bodyCount: sys.planetIds.length + sys.moonCount,
                machineConnection: machine.connection,
              }),
            ),
        ),
    )
    .child(div().flex_none().text_size(TEXT_SIZE.body).text_color(t.textMuted).child('Open'));
}

function renderMachineRemoteHelpersSection(
  props: InspectorProps,
  remoteHelpers: readonly RemoteHelperEntry[],
): NativeElement {
  const { t } = props;
  return v_flex()
    .gap(SPACE.s6)
    .child(sectionEyebrow(t, 'Hosted here, shown elsewhere', String(remoteHelpers.length)))
    .children(remoteHelpers.map((entry) => renderMachineRemoteHelperRow(props, entry)));
}

function renderMachineRemoteHelperRow(
  props: InspectorProps,
  entry: RemoteHelperEntry,
): NativeElement {
  const { t, index, handlers } = props;
  const { helper, planet, system } = entry;
  const placedMachineName = system?.machineName ?? planet.machineName;
  const targetSummary =
    helper.role === 'moon'
      ? `Planet: ${planet.label} (${placedMachineName})`
      : `System: ${system?.name ?? helper.systemName} (${placedMachineName})`;

  return v_flex()
    .id(`insp-m-remote-${helper.id}`)
    .px(SPACE.s8)
    .py(SPACE.s7)
    .gap(SPACE.s4)
    .bg(t.cardBg)
    .when(hasWaitingInSubtree(helper, index), (el) =>
      el.border_l(RULE.accent).border_color(t.blocked),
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
        .gap(SPACE.s6)
        .child(
          div()
            .min_w(SPACE.s0)
            .text_size(TEXT_SIZE.bodyLg)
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
        .gap(SPACE.s6)
        .child(
          div()
            .min_w(SPACE.s0)
            .text_size(TEXT_SIZE.compact)
            .text_color(t.textDim)
            .truncate()
            .child(targetSummary),
        )
        .child(
          div().flex_none().text_size(TEXT_SIZE.compact).text_color(t.link).child('Open planet'),
        ),
    );
}
