import { h_flex, v_flex } from 'gpui-base';
import type { Context, NativeElement } from 'gpui-kit';
import { div } from 'gpui-kit';
import { HEADING_FONT } from '../../../../../lib/simian-herdr-ui/skins/tokens.ts';
import { galaxyBody } from '../../../bodies/galaxy.ts';
import { ART, ICONS } from '../../../model/assets.ts';
import {
  attentionWords,
  formatConnection,
  formatMachineNeedsYouRow,
} from '../../../model/format/fleet.ts';
import {
  summarizeMachineAttentionUnavailable,
  summarizeSystemAttentionUnavailable,
} from '../../../model/select/availability.ts';
import { sampleWithPriority } from '../../../model/select/sample.ts';
import type { Machine, System } from '../../../model/types.ts';
import { card } from '../../../ui/card.ts';
import { disclosureToggle } from '../../../ui/disclosure.ts';
import { iconWord } from '../../../ui/icon-word.ts';
import { labelValue } from '../../../ui/label-value.ts';
import { listItem } from '../../../ui/list-item.ts';
import { CONTROL, OPACITY, RULE, SPACE, TEXT_SIZE, type UiTokens } from '../../../ui/tokens.ts';
import type { UniverseCanvasProps, UniverseViewHandlers } from '../types.ts';
import { drillButton, requestMark } from './action-controls.ts';

const MAX_MACHINE_COLUMNS = 4;
const PREVIEW_SYSTEM_LIMIT = 3;
const MACHINE_CANVAS_GUTTER_PX = 42;
const MACHINE_CARD_CHROME_PX = 54;
const MACHINE_DISC_MIN_AVAIL_PX = 176;
const MACHINE_DISC_MAX_PX = 350;
const MACHINE_DISC_FALLBACK_PX = 240;
const MACHINE_CARD_EXTRA_W_PX = 38;
const MACHINE_CAPTION_MIN_H_PX = 24;
const MACHINE_PREVIEW_LIST_H_PX = 90;

/** Renders one machine overview card with its galaxy disc, metrics, system preview, and drill footer. */
export function renderMachineCard(
  props: UniverseCanvasProps,
  machine: Machine,
  systems: readonly System[],
  index: number,
): NativeElement {
  const { t, selection, handlers, scan, nowMs } = props;
  const remoteHelpers = props.index.remoteHelpersByMachine.get(machine.id) ?? [];
  const active = selection.kind === 'machine' && selection.machineId === machine.id;
  const unavailable = machine.connection === 'unavailable';
  const { byMachine, bySystem } = props.index.attention;
  const failed = byMachine.get(machine.id) ?? 0;
  const attentionSummary = summarizeMachineAttentionUnavailable(
    machine,
    props.snapshot.attentionQueue,
    props.index,
  );
  const attentionTooltip = formatMachineNeedsYouRow(
    machine.attentionCount,
    attentionSummary,
  ).tooltip;
  const zoom = (cx: Context) => handlers.onZoomMachine(machine.id, cx);
  const caption = formatConnection(machine.connection, machine.lastSeenMs, nowMs);
  const previewSystems = sampleWithPriority(
    systems,
    PREVIEW_SYSTEM_LIMIT,
    (sys) => sys.attentionCount > 0 || bySystem.has(sys.id) || sys.active,
  ).shown.slice(0, PREVIEW_SYSTEM_LIMIT);
  const columns = Math.min(MAX_MACHINE_COLUMNS, Math.max(1, props.snapshot.machines.length));
  const available =
    Math.floor((props.canvasWidth - MACHINE_CANVAS_GUTTER_PX) / columns) - MACHINE_CARD_CHROME_PX;
  const side =
    available >= MACHINE_DISC_MIN_AVAIL_PX
      ? Math.min(MACHINE_DISC_MAX_PX, available)
      : MACHINE_DISC_FALLBACK_PX;

  return card(t, {
    id: `machine-card-${machine.id}`,
    surface: 'ghost',
    tone: 'transparent',
    width: side + MACHINE_CARD_EXTRA_W_PX,
    fullWidth: false,
    flexNone: true,
    align: 'center',
    padding: 'compact',
    gap: 'tight',
    selected: active,
    fade: {
      active: scan === 'attention' && machine.attentionCount === 0 && !failed,
      opacity: OPACITY.quietTile,
    },
    onClick: (cx, event) => handlers.onClickMachine(machine.id, event.click_count, cx),
    itemZones: [
      div()
        .max_w(side)
        .truncate()
        .font_family(HEADING_FONT)
        .text_size(TEXT_SIZE.display)
        .text_color(t.text)
        .child(machine.displayName),
      renderMachineCaptionRow(
        t,
        machine,
        caption,
        attentionSummary.allUnavailable,
        attentionTooltip,
        failed,
      ),
      galaxyBody(t, {
        diameter: side,
        discSrc:
          ART.galaxyVariants[
            (props.machineSlots?.get(machine.id) ?? index) % ART.galaxyVariants.length
          ] ?? ART.galaxy,
        orbitSrc: ART.orbit,
        selected: active,
        dimmed: unavailable,
      }),
      renderMachineMetricsRow(t, machine, systems.length, unavailable),
      renderMachinePreviewList(
        t,
        machine,
        previewSystems,
        bySystem,
        remoteHelpers.length,
        zoom,
        handlers,
      ),
      renderMachineFooter(t, machine, systems.length, zoom),
    ],
  });
}

function renderMachineCaptionRow(
  t: UiTokens,
  machine: Machine,
  caption: string,
  allUnavailable: boolean,
  attentionTooltip: string | null,
  failed: number,
): NativeElement {
  return h_flex()
    .w_full()
    .min_h(MACHINE_CAPTION_MIN_H_PX)
    .flex_wrap()
    .justify_center()
    .items_center()
    .gap(SPACE.s6)
    .text_size(TEXT_SIZE.body)
    .text_color(t.textMuted)
    .child(caption)
    .when(machine.attentionCount > 0 || failed > 0, (el) =>
      el.child(
        requestMark(t, machine.attentionCount, allUnavailable, {
          failed,
          ...(attentionTooltip !== null
            ? { id: `machine-req-${machine.id}`, tooltip: attentionTooltip }
            : {}),
        }),
      ),
    );
}

function renderMachineMetricsRow(
  t: UiTokens,
  machine: Machine,
  systemCount: number,
  unavailable: boolean,
): NativeElement {
  return h_flex()
    .w_full()
    .flex_wrap()
    .justify_center()
    .items_center()
    .gap(SPACE.s10)
    .child(
      labelValue(t, {
        variant: 'metric',
        icon: ICONS.solarSystem,
        value: String(systemCount),
        label: systemCount === 1 ? 'system' : 'systems',
        accent: t.textMuted,
      }),
    )
    .child(
      labelValue(t, {
        variant: 'metric',
        icon: ICONS.agents,
        value: String(machine.totalAgents),
        label: machine.totalAgents === 1 ? 'agent' : 'agents',
        accent: t.text,
      }),
    )
    .when(!unavailable, (el) =>
      el.child(
        labelValue(t, {
          variant: 'metric',
          icon: ICONS.working,
          value: String(machine.liveWorkingCount),
          label: 'working',
          accent: t.working,
        }),
      ),
    );
}

function renderMachinePreviewList(
  t: UiTokens,
  machine: Machine,
  previewSystems: readonly System[],
  failures: ReadonlyMap<string, number>,
  remoteHelperCount: number,
  zoom: (cx: Context) => void,
  handlers: UniverseViewHandlers,
): NativeElement {
  return v_flex()
    .w_full()
    .h(MACHINE_PREVIEW_LIST_H_PX)
    .gap(SPACE.s1)
    .mt(SPACE.s8)
    .children(
      previewSystems.length > 0
        ? previewSystems.map((sys) =>
            renderSystemPreviewRow(t, sys, handlers, failures.get(sys.id) ?? 0),
          )
        : remoteHelperCount > 0
          ? [renderRemotePreviewRow(t, machine.id, remoteHelperCount, zoom)]
          : [],
    );
}

function renderRemotePreviewRow(
  t: UiTokens,
  machineId: string,
  count: number,
  zoom: (cx: Context) => void,
): NativeElement {
  return listItem(t, {
    id: `m-remote-${machineId}`,
    kind: 'strip',
    surface: 'panel',
    height: CONTROL.rowCompactH,
    textSize: TEXT_SIZE.bodyLg,
    textTone: 'muted',
    hoverTextTone: 'accent',
    onClick: zoom,
    titleZone: div().flex_1().min_w(SPACE.s0).truncate().child('Hosted here, shown elsewhere'),
    cellZones: [div().text_color(t.textMuted).child(String(count))],
  });
}

function renderSystemPreviewRow(
  t: UiTokens,
  sys: System,
  handlers: UniverseViewHandlers,
  failed: number,
): NativeElement {
  const attentionSummary = summarizeSystemAttentionUnavailable(sys);
  const attentionTooltip = formatMachineNeedsYouRow(sys.attentionCount, attentionSummary).tooltip;
  const attention = attentionWords(sys.attentionCount, attentionSummary.allUnavailable, {
    compact: true,
    failed,
  });
  let attentionBadge: NativeElement | null = null;
  if (attention !== null) {
    attentionBadge = div()
      .flex_none()
      .text_size(TEXT_SIZE.body)
      .child(
        iconWord({
          icon: attention.icon,
          word: attention.text,
          color: sys.attentionCount ? t.blocked : t.error,
        }),
      );
    if (attentionTooltip !== null) {
      attentionBadge.id(`m-sys-req-${sys.id}`).tooltip(attentionTooltip);
    }
  }

  return listItem(t, {
    id: `m-sys-${sys.id}`,
    kind: 'strip',
    surface: 'panel',
    height: CONTROL.rowCompactH,
    textSize: TEXT_SIZE.lead,
    textTone: 'primary',
    hoverTextTone: 'accent',
    onClick: (cx) => handlers.onZoomSystem(sys.id, cx),
    titleZone: div().flex_1().min_w(SPACE.s0).truncate().child(sys.name),
    metaZone: attentionBadge,
    cellZones: [div().flex_none().text_color(t.textMuted).child(String(sys.planetIds.length))],
  });
}

function renderMachineFooter(
  t: UiTokens,
  machine: Machine,
  systemCount: number,
  zoom: (cx: Context) => void,
): NativeElement {
  return h_flex()
    .w_full()
    .h(CONTROL.actionButtonIconH)
    .justify_between()
    .items_center()
    .border_t(RULE.hairline)
    .border_color(t.hairline)
    .child(
      systemCount > PREVIEW_SYSTEM_LIMIT
        ? disclosureToggle(t, {
            id: `machine-more-${machine.id}`,
            label: `+${systemCount - PREVIEW_SYSTEM_LIMIT} more`,
            expanded: false,
            variant: 'inline',
            tone: 'link',
            onToggle: zoom,
          })
        : div()
            .text_size(TEXT_SIZE.body)
            .text_color(t.textMuted)
            .child(machine.gpuUtilization ?? ''),
    )
    .child(drillButton(t, `zoom-${machine.id}`, 'Machine', 'View machine', zoom));
}
