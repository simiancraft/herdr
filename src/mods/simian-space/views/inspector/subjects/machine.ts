import { h_flex, v_flex } from 'gpui-base';
import type { NativeElement } from 'gpui-kit';
import { div } from 'gpui-kit';
import { HEADING_FONT } from '../../../../../lib/simian-herdr-ui/skins/tokens.ts';
import { statusBadge } from '../../../marks/status-badge.ts';
import {
  formatConnection,
  formatMachineNeedsYouRow,
  formatMachineSummary,
  formatMachineWorkingValue,
  formatSystemActivityLine,
} from '../../../model/format/fleet.ts';
import { formatUnavailableLine } from '../../../model/format/grammar.ts';
import { DOORS } from '../../../model/nav/way-in.ts';
import { ROLE_ICON } from '../../../model/presentation.ts';
import {
  isHostUnavailable,
  isSystemAttentionLastKnown,
  summarizeMachineAttentionUnavailable,
} from '../../../model/select/availability.ts';
import { sampleWithPriority } from '../../../model/select/sample.ts';
import { hasWaitingInSubtree } from '../../../model/select/subtree.ts';
import type { Body, Machine, System } from '../../../model/types.ts';
import { button } from '../../../ui/button.ts';
import { disclosureToggle } from '../../../ui/disclosure.ts';
import { emptyState } from '../../../ui/empty.ts';
import { iconWord } from '../../../ui/icon-word.ts';
import { labelValue } from '../../../ui/label-value.ts';
import { listItem } from '../../../ui/list-item.ts';
import { sectionEyebrow } from '../../../ui/section.ts';
import { separator } from '../../../ui/separator.ts';
import { SPACE, TEXT_SIZE } from '../../../ui/tokens.ts';
import { inspectorFrame } from '../parts/inspector-header.ts';
import { openWord } from '../parts/open-word.ts';
import type { InspectorProps } from '../types.ts';
import { MAX_INSPECTOR_ROWS } from '../types.ts';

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
    button(t, {
      size: 'compact',
      tone: 'accent',
      id: 'insp-zoom-machine',
      ...DOORS.machine,
      onClick: (cx) => handlers.onZoomMachine(machine.id, cx),
    }),
    renderMachineMetadataSection(props, machine),
    separator(t),
    renderMachineSystemsSection(props, machine, systems),
  ];

  if (remoteHelpers.length > 0) {
    body.push(separator(t), renderMachineRemoteHelpersSection(props, remoteHelpers));
  }

  return inspectorFrame(
    props,
    machine.displayName,
    `Machine · ${formatMachineSummary(systems.length, remoteHelpers.length)}`,
    body,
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
          disclosureToggle(t, {
            id: 'insp-systems-toggle',
            variant: 'action',
            tone: 'primary',
            expanded: showAllSystems,
            label:
              systemsSample.remainder > 0
                ? `+${systemsSample.remainder} more · Show all ${systems.length} systems`
                : `Show top ${MAX_INSPECTOR_ROWS} systems`,
            onToggle: (cx) => handlers.onToggleExpandedList('insp-machine-systems', cx),
          }),
        ),
    );
}

function renderMachineSystemRow(
  props: InspectorProps,
  machine: Machine,
  sys: System,
): NativeElement {
  const { t, handlers, index } = props;
  return listItem(t, {
    id: `insp-m-sys-${sys.id}`,
    kind: 'row',
    fullWidth: false,
    tone: 'warning',
    accentBar: sys.attentionCount > 0,
    onClick: (cx) => handlers.onZoomSystem(sys.id, cx),
    titleZone: v_flex()
      .min_w(SPACE.s0)
      .gap(SPACE.s2)
      .child(
        div()
          .font_family(HEADING_FONT)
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
              failed: index.attention.bySystem.get(sys.id) ?? 0,
              working: {
                live: sys.liveWorkingCount,
                lastKnown: sys.lastKnownWorkingCount,
              },
              rest: index.restBySystem.get(sys.id),
              machineConnection: machine.connection,
            }),
          ),
      ),
    metaZone: openWord(DOORS.system.icon, t.textMuted),
  });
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

  return listItem(t, {
    id: `insp-m-remote-${helper.id}`,
    kind: 'stacked',
    fullWidth: false,
    tone: 'warning',
    accentBar: hasWaitingInSubtree(helper, index),
    onClick: (cx) => handlers.onZoomPlanet(planet.id, cx),
    titleZone: h_flex()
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
          .child(iconWord({ ...ROLE_ICON[helper.role], word: helper.label, color: t.text })),
      )
      .child(
        statusBadge(t, helper.status, {
          compact: true,
          lastKnown: isHostUnavailable(helper, index),
        }),
      ),
    subtitleZone: h_flex()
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
  });
}
