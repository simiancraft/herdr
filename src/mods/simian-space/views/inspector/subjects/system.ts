import { v_flex } from 'gpui-base';
import type { NativeElement } from 'gpui-kit';
import { div } from 'gpui-kit';
import { HEADING_FONT } from '../../../../../lib/simian-herdr-ui/skins/tokens.ts';
import { statusBadge } from '../../../marks/status-badge.ts';
import { ICONS } from '../../../model/assets.ts';
import { formatMachineNeedsYouRow } from '../../../model/format/fleet.ts';
import { formatUnavailableLine } from '../../../model/format/grammar.ts';
import {
  isHostUnavailable,
  summarizeSystemAttentionUnavailable,
} from '../../../model/select/availability.ts';
import { sampleBodiesWithCap } from '../../../model/select/sample.ts';
import { hasWaitingInSubtree } from '../../../model/select/subtree.ts';
import type { Body, System } from '../../../model/types.ts';
import { button } from '../../../ui/button.ts';
import { disclosureToggle } from '../../../ui/disclosure.ts';
import { emptyState } from '../../../ui/empty.ts';
import { labelValue } from '../../../ui/label-value.ts';
import { listItem } from '../../../ui/list-item.ts';
import { sectionEyebrow } from '../../../ui/section.ts';
import { separator } from '../../../ui/separator.ts';
import { SPACE, TEXT_SIZE } from '../../../ui/tokens.ts';
import { inspectorFrame } from '../parts/inspector-header.ts';
import type { InspectorProps } from '../types.ts';
import { MAX_INSPECTOR_ROWS } from '../types.ts';

export function renderSystemInspector(props: InspectorProps, sys: System): NativeElement {
  const { t, index, handlers } = props;
  const peers = index.peersBySystem.get(sys.id) ?? [];

  const body: NativeElement[] = [
    renderSystemMetadataSection(props, sys),
    separator(t),
    renderSystemPlanetsSection(props, peers),
  ];

  const footer = button(t, {
    variant: 'action',
    id: 'insp-zoom-sys',
    icon: ICONS.zoom,
    label: 'System',
    tooltip: 'Open system',
    onClick: (cx) => handlers.onZoomSystem(sys.id, cx),
  });

  return inspectorFrame(props, sys.name, `System · ${sys.machineName}`, body, footer);
}

function renderSystemMetadataSection(props: InspectorProps, sys: System): NativeElement {
  const { t } = props;
  const absentMeta: string[] = [];
  if (sys.folder === null) absentMeta.push('folder');
  if (sys.branch === null) absentMeta.push('branch');
  const unavailableLine = formatUnavailableLine(absentMeta);
  const attentionSummary = summarizeSystemAttentionUnavailable(sys);
  const needsYouRow = formatMachineNeedsYouRow(sys.attentionCount, attentionSummary);

  return v_flex()
    .gap(SPACE.s6)
    .child(labelValue(t, { label: 'Machine', value: sys.machineName }))
    .when(sys.folder !== null, (el) => {
      const trimmedFolder = sys.folder?.trim() ?? '';
      return trimmedFolder.length > 0
        ? el.child(
            labelValue(t, {
              label: 'Folder',
              value: trimmedFolder,
              truncate: 'start',
              id: `insp-sys-folder-${sys.id}`,
              tooltip: sys.folder ?? '',
            }),
          )
        : el;
    })
    .when(sys.branch !== null, (el) =>
      el.child(labelValue(t, { label: 'Branch', value: sys.branch ?? '' })),
    )
    .child(labelValue(t, { label: 'Moons', value: String(sys.moonCount) }))
    .child(
      labelValue(t, {
        label: 'Needs you',
        value: needsYouRow.value,
        muted: false,
        ...(needsYouRow.tooltip !== null
          ? { id: `insp-system-needs-${sys.id}`, tooltip: needsYouRow.tooltip }
          : {}),
      }),
    )
    .when(unavailableLine !== null, (el) =>
      el.child(
        emptyState(t, {
          variant: 'inline',
          tone: 'dim',
          size: 'sm',
          description: unavailableLine ?? '',
        }),
      ),
    );
}

function renderSystemPlanetsSection(props: InspectorProps, peers: readonly Body[]): NativeElement {
  const { t, index, handlers } = props;
  const showAllSystemPeers = props.expandedLists.has('insp-system-peers');
  const selectedBodyId = props.selection.kind === 'body' ? props.selection.bodyId : null;
  const peersSample = showAllSystemPeers
    ? { shown: peers, remainder: 0 }
    : sampleBodiesWithCap(peers, MAX_INSPECTOR_ROWS, selectedBodyId, index);

  return v_flex()
    .gap(SPACE.s6)
    .child(sectionEyebrow(t, 'Planets', String(peers.length)))
    .children(peersSample.shown.map((p) => renderSystemPlanetRow(props, p)))
    .when(
      peersSample.remainder > 0 || (showAllSystemPeers && peers.length > MAX_INSPECTOR_ROWS),
      (el) =>
        el.child(
          disclosureToggle(t, {
            id: 'insp-peers-toggle',
            variant: 'action',
            tone: 'primary',
            expanded: showAllSystemPeers,
            label:
              peersSample.remainder > 0
                ? `+${peersSample.remainder} more · Show all ${peers.length} planets`
                : `Show top ${MAX_INSPECTOR_ROWS} planets`,
            onToggle: (cx) => handlers.onToggleExpandedList('insp-system-peers', cx),
          }),
        ),
    );
}

function renderSystemPlanetRow(props: InspectorProps, planet: Body): NativeElement {
  const { t, index, handlers } = props;
  return listItem(t, {
    id: `insp-s-peer-${planet.id}`,
    kind: 'row',
    fullWidth: false,
    tone: 'warning',
    accentBar: hasWaitingInSubtree(planet, index),
    onClick: (cx) => handlers.onSelectPlanet(planet.id, cx),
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
          .child(planet.label),
      )
      .child(
        div().text_size(TEXT_SIZE.compact).text_color(t.textDim).truncate().child(planet.address),
      ),
    metaZone: statusBadge(t, planet.status, {
      compact: true,
      lastKnown: isHostUnavailable(planet, index),
    }),
  });
}
