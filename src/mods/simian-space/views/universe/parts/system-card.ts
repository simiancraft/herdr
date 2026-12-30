import { h_flex, v_flex } from 'gpui-base';
import type { Context, NativeElement } from 'gpui-kit';
import { div, image } from 'gpui-kit';
import { type OrbitalSlot, orbitalRing } from '../../../bodies/orbital.ts';
import { statusBadge } from '../../../marks/status-badge.ts';
import { ART, planetThumbPath } from '../../../model/assets.ts';
import { bodyLabel } from '../../../model/format/agent.ts';
import { formatMachineNeedsYouRow, formatSystemWorkingPill } from '../../../model/format/fleet.ts';
import {
  isHostUnavailable,
  summarizeSystemAttentionUnavailable,
} from '../../../model/select/availability.ts';
import { sampleBodiesWithCap } from '../../../model/select/sample.ts';
import { hasWaitingInSubtree } from '../../../model/select/subtree.ts';
import type { Body, System } from '../../../model/types.ts';
import { metricPill } from '../../../ui/metric-pill.ts';
import { tailLine } from '../../../ui/tail-line.ts';
import {
  CONTROL,
  OPACITY,
  RADIUS,
  RULE,
  SPACE,
  TEXT_SIZE,
  type UiTokens,
} from '../../../ui/tokens.ts';
import type { UniverseCanvasProps } from '../types.ts';
import { drillButton, requestMark } from './action-controls.ts';

const SYSTEM_CARD_W = 264;
const SYSTEM_ORBIT_FRAME_PX = 118;
const SYSTEM_ORBIT_TRACK_PX = 86;
const SYSTEM_ORBIT_CENTER_OFFSET_PX = 50;
const SYSTEM_ORBIT_RADIUS_PX = 43;
const SYSTEM_ORBIT_BASE_ANGLE = -0.64;
const SYSTEM_ORBIT_SAMPLE_CAP = 9;

/** Renders a Galaxy-scale system summary card with its orbital star disc and planet counts. */
export function renderSystemSummaryCard(props: UniverseCanvasProps, sys: System): NativeElement {
  const { selection, handlers, t, scan, index } = props;
  const selected = selection.kind === 'system' && selection.systemId === sys.id;
  const sysAttentionSummary = summarizeSystemAttentionUnavailable(sys);
  const sysAttentionTooltip = formatMachineNeedsYouRow(
    sys.attentionCount,
    sysAttentionSummary,
  ).tooltip;
  const workingPill = formatSystemWorkingPill({
    live: sys.liveWorkingCount,
    lastKnown: sys.lastKnownWorkingCount,
  });
  const zoom = (cx: Context) => handlers.onZoomSystem(sys.id, cx);
  const peers = index.peersBySystem.get(sys.id) ?? [];
  const selectedBodyId = selection.kind === 'body' ? selection.bodyId : null;
  const { shown: orbitSample } = sampleBodiesWithCap(
    peers,
    SYSTEM_ORBIT_SAMPLE_CAP,
    selectedBodyId,
    index,
  );

  return v_flex()
    .id(`system-card-${sys.id}`)
    .w(SYSTEM_CARD_W)
    .flex_none()
    .p(SPACE.s10)
    .gap(SPACE.s6)
    .border(RULE.hairline)
    .border_color(selected ? t.cyan : t.hairline)
    .bg(selected ? t.cyanFill : t.scrimCard)
    .cursor_pointer()
    .when(scan === 'attention' && !sys.attentionCount, (el) => el.opacity(OPACITY.quietCard))
    .hover((s) => s.border_color(t.cyan).bg(t.scrimCardHover))
    .on_click((e, cx) => {
      handlers.onClickSystem(sys.id, e.click_count, cx);
    })
    .child(div().text_size(TEXT_SIZE.title).text_color(t.text).truncate().child(sys.name))
    .child(renderSystemCardSubline(t, sys))
    .child(
      h_flex()
        .items_center()
        .gap(SPACE.s8)
        .child(renderSystemOrbitDisc(t, orbitSample, index))
        .child(renderSystemMetricsColumn(t, peers.length, sys.moonCount, workingPill)),
    )
    .child(
      h_flex()
        .items_center()
        .justify_between()
        .w_full()
        .border_t(RULE.hairline)
        .border_color(t.hairline)
        .child(
          sys.attentionCount
            ? requestMark(
                t,
                sys.attentionCount,
                sysAttentionSummary.allUnavailable,
                sysAttentionTooltip !== null
                  ? { id: `sys-req-${sys.id}`, tooltip: sysAttentionTooltip }
                  : undefined,
              )
            : div(),
        )
        .child(drillButton(t, `zoom-${sys.id}`, 'Open system', zoom)),
    );
}

/** Renders the Galaxy-scale card listing agents hosted on this machine that appear in systems elsewhere. */
export function renderRemoteHelpersCard(
  props: UniverseCanvasProps,
  remoteHelpers: readonly { helper: Body; planet: Body; system: System | null }[],
): NativeElement {
  const { t, handlers } = props;
  return v_flex()
    .id('galaxy-remote-helpers')
    .w(SYSTEM_CARD_W)
    .flex_none()
    .p(SPACE.s10)
    .gap(SPACE.s8)
    .border(RULE.hairline)
    .border_color(t.hairline)
    .bg(t.scrimCard)
    .child(
      div()
        .text_size(TEXT_SIZE.titleXs)
        .font_semibold()
        .text_color(t.text)
        .child('Hosted here, shown elsewhere'),
    )
    .child(
      div()
        .text_size(TEXT_SIZE.compact)
        .text_color(t.textDim)
        .child('These agents run here. Their systems show who needs you.'),
    )
    .child(
      v_flex()
        .gap(SPACE.s5)
        .children(
          remoteHelpers.map(({ helper, planet, system }) =>
            renderRemoteHelperRow(props, helper, planet, system, handlers.onZoomPlanet),
          ),
        ),
    );
}

function renderSystemCardSubline(t: UiTokens, sys: System): NativeElement {
  if (sys.branch === null && sys.folder !== null && sys.folder.trim().length > 0) {
    return tailLine(t, sys.folder.trim(), {
      id: `sys-folder-sub-${sys.id}`,
      tooltip: sys.folder,
      size: TEXT_SIZE.body,
      color: t.textMuted,
    });
  }
  return div()
    .text_size(TEXT_SIZE.body)
    .text_color(t.textMuted)
    .truncate()
    .child(sys.branch ?? sys.machineName);
}

function renderSystemOrbitDisc(
  t: UiTokens,
  orbitSample: readonly Body[],
  index: UniverseCanvasProps['index'],
): NativeElement {
  const slots: OrbitalSlot[] = orbitSample.map((planet, i) => {
    const angle = (i * 2 * Math.PI) / orbitSample.length + SYSTEM_ORBIT_BASE_ANGLE;
    const borderColor = hasWaitingInSubtree(planet, index)
      ? t.blocked
      : planet.status === 'error'
        ? t.error
        : t.borderStrong;
    return {
      moonZone: div()
        .absolute()
        .left(SYSTEM_ORBIT_CENTER_OFFSET_PX + SYSTEM_ORBIT_RADIUS_PX * Math.cos(angle))
        .top(SYSTEM_ORBIT_CENTER_OFFSET_PX + SYSTEM_ORBIT_RADIUS_PX * Math.sin(angle))
        .size(CONTROL.glyphSlotH)
        .rounded(RADIUS.thumb)
        .border(RULE.hairline)
        .border_color(borderColor)
        .child(image(planetThumbPath(planet.id)).size(CONTROL.glyphSlotW)),
    };
  });

  return orbitalRing(t, {
    frameSize: SYSTEM_ORBIT_FRAME_PX,
    trackDiameter: SYSTEM_ORBIT_TRACK_PX,
    tone: 'subtle',
    centerZone: image(ART.system).size(SYSTEM_ORBIT_FRAME_PX),
    slots,
  });
}

function renderSystemMetricsColumn(
  t: UiTokens,
  peerCount: number,
  moonCount: number,
  workingPill: ReturnType<typeof formatSystemWorkingPill>,
): NativeElement {
  return v_flex()
    .gap(SPACE.s7)
    .child(
      metricPill(t, {
        glyph: '●',
        value: String(peerCount),
        label: peerCount === 1 ? 'planet' : 'planets',
        accent: t.text,
      }),
    )
    .child(
      metricPill(t, {
        glyph: '◈',
        value: workingPill.value,
        label: workingPill.label,
        accent: t.working,
        secondary: workingPill.secondary,
      }),
    )
    .child(
      metricPill(t, {
        glyph: '☾',
        value: String(moonCount),
        label: moonCount === 1 ? 'moon' : 'moons',
        accent: t.textMuted,
      }),
    );
}

function renderRemoteHelperRow(
  props: UniverseCanvasProps,
  helper: Body,
  planet: Body,
  system: System | null,
  onZoomPlanet: (planetId: string, cx: Context) => void,
): NativeElement {
  const { t, index } = props;
  const placedMachineName = system?.machineName ?? planet.machineName;
  const targetSummary =
    helper.role === 'moon'
      ? `${planet.label} (${placedMachineName})`
      : `${system?.name ?? helper.systemName} (${placedMachineName})`;

  return v_flex()
    .id(`galaxy-remote-${helper.id}`)
    .px(SPACE.s8)
    .py(SPACE.s6)
    .gap(SPACE.s4)
    .bg(t.panelBg)
    .border_l(RULE.accent)
    .border_color(hasWaitingInSubtree(helper, index) ? t.blocked : t.hairline)
    .cursor_pointer()
    .hover((s) => s.bg(t.hoverBg))
    .on_click((_e, cx) => {
      cx.stop_propagation();
      onZoomPlanet(planet.id, cx);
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
            .text_size(TEXT_SIZE.caption)
            .text_color(t.textDim)
            .truncate()
            .child(targetSummary),
        )
        .child(
          div().flex_none().text_size(TEXT_SIZE.caption).text_color(t.link).child('Open planet'),
        ),
    );
}
