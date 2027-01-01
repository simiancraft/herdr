import { h_flex, v_flex } from 'gpui-base';
import type { Context, NativeElement } from 'gpui-kit';
import { div, image } from 'gpui-kit';
import { HEADING_FONT } from '../../../../../lib/simian-herdr-ui/skins/tokens.ts';
import { type OrbitalSlot, orbitalRing } from '../../../bodies/orbital.ts';
import { statusBadge } from '../../../marks/status-badge.ts';
import { ART, ICONS, planetThumbPath } from '../../../model/assets.ts';
import { formatMachineNeedsYouRow, formatSystemWorkingPill } from '../../../model/format/fleet.ts';
import { breakName, charsPerLine } from '../../../model/format/lines.ts';
import { ROLE_ICON } from '../../../model/presentation.ts';
import {
  isHostUnavailable,
  summarizeSystemAttentionUnavailable,
} from '../../../model/select/availability.ts';
import { sampleBodiesWithCap } from '../../../model/select/sample.ts';
import { hasWaitingInSubtree } from '../../../model/select/subtree.ts';
import type { Body, System } from '../../../model/types.ts';
import { card } from '../../../ui/card.ts';
import { iconWord } from '../../../ui/icon-word.ts';
import { labelValue } from '../../../ui/label-value.ts';
import { panel } from '../../../ui/panel.ts';
import { tailLine } from '../../../ui/text.ts';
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
import { drillButton, drillButtonRoom, requestMark } from './action-controls.ts';

const SYSTEM_CARD_W = 264;
const SYSTEM_CARD_ROOM_PX = SYSTEM_CARD_W - 2 * SPACE.s10 - 2 * RULE.hairline;
const SYSTEM_NAME_LINES = 2;
const SYSTEM_NAME_LINE_H = 27;
const SYSTEM_ORBIT_FRAME_PX = 118;
const SYSTEM_ORBIT_TRACK_PX = 86;
const SYSTEM_ORBIT_CENTER_OFFSET_PX = 50;
const SYSTEM_ORBIT_RADIUS_PX = 43;
const SYSTEM_ORBIT_BASE_ANGLE = -0.64;
const SYSTEM_ORBIT_SAMPLE_CAP = 9;

/** Lines that the longest of the names takes, so that all cards of a page are equally high. */
export function systemNameLines(systems: readonly System[]): number {
  return Math.max(1, ...systems.map((sys) => nameOnCard(sys.name).split('\n').length));
}

/** Renders a Galaxy-scale system summary card with its orbital star disc and planet counts. */
export function renderSystemSummaryCard(
  props: UniverseCanvasProps,
  sys: System,
  nameLines = 1,
): NativeElement {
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
  const name = nameOnCard(sys.name);
  const what = 'System';
  const peers = index.peersBySystem.get(sys.id) ?? [];
  const selectedBodyId = selection.kind === 'body' ? selection.bodyId : null;
  const { shown: orbitSample } = sampleBodiesWithCap(
    peers,
    SYSTEM_ORBIT_SAMPLE_CAP,
    selectedBodyId,
    index,
  );

  return card(t, {
    id: `system-card-${sys.id}`,
    surface: 'scrim',
    width: SYSTEM_CARD_W,
    fullWidth: false,
    flexNone: true,
    padding: 'compact',
    gap: 'sm',
    selected,
    fade: { active: scan === 'attention' && !sys.attentionCount, opacity: OPACITY.quietCard },
    onClick: (cx, e) => handlers.onClickSystem(sys.id, e.click_count, cx),
    itemZones: [
      div()
        .font_family(HEADING_FONT)
        .text_size(TEXT_SIZE.title)
        .text_color(t.text)
        .when(nameLines > 1, (el) =>
          el.line_height(`${SYSTEM_NAME_LINE_H}px`).h(nameLines * SYSTEM_NAME_LINE_H),
        )
        .when(name.includes('…'), (el) => el.tooltip(sys.name))
        .child(name),
      renderSystemCardSubline(t, sys),
      h_flex()
        .items_center()
        .gap(SPACE.s8)
        .child(renderSystemOrbitDisc(t, orbitSample, index))
        .child(renderSystemMetricsColumn(t, peers.length, sys.moonCount, workingPill)),
      h_flex()
        .items_center()
        .justify_between()
        .w_full()
        .border_t(RULE.hairline)
        .border_color(t.hairline)
        .child(
          sys.attentionCount
            ? div()
                .py(SPACE.s3)
                .child(
                  requestMark(t, sys.attentionCount, sysAttentionSummary.allUnavailable, {
                    room: SYSTEM_CARD_ROOM_PX - drillButtonRoom(what),
                    ...(sysAttentionTooltip !== null
                      ? { id: `sys-req-${sys.id}`, tooltip: sysAttentionTooltip }
                      : {}),
                  }),
                )
            : div(),
        )
        .child(drillButton(t, `zoom-${sys.id}`, what, 'Open system', zoom)),
    ],
  });
}

/** Renders the Galaxy-scale card listing agents hosted on this machine that appear in systems elsewhere. */
export function renderRemoteHelpersCard(
  props: UniverseCanvasProps,
  remoteHelpers: readonly { helper: Body; planet: Body; system: System | null }[],
): NativeElement {
  const { t, handlers } = props;
  return panel(t, {
    id: 'galaxy-remote-helpers',
    surface: 'scrim',
    width: SYSTEM_CARD_W,
    fullWidth: false,
    flexNone: true,
    padding: 'compact',
    gap: 'compact',
    itemZones: [
      div()
        .font_family(HEADING_FONT)
        .text_size(TEXT_SIZE.titleXs)
        .font_semibold()
        .text_color(t.text)
        .child('Hosted here, shown elsewhere'),
      div()
        .text_size(TEXT_SIZE.compact)
        .text_color(t.textDim)
        .child('These agents run here. Their systems show who needs you.'),
      v_flex()
        .gap(SPACE.s5)
        .children(
          remoteHelpers.map(({ helper, planet, system }) =>
            renderRemoteHelperRow(props, helper, planet, system, handlers.onZoomPlanet),
          ),
        ),
    ],
  });
}

function nameOnCard(name: string): string {
  return breakName(name, charsPerLine(SYSTEM_CARD_ROOM_PX, TEXT_SIZE.title), SYSTEM_NAME_LINES);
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
      labelValue(t, {
        variant: 'metric',
        icon: ICONS.planet,
        value: String(peerCount),
        label: peerCount === 1 ? 'planet' : 'planets',
        accent: t.text,
      }),
    )
    .child(
      labelValue(t, {
        variant: 'metric',
        icon: ICONS.working,
        value: workingPill.value,
        label: workingPill.label,
        accent: t.working,
        secondary: workingPill.secondary,
      }),
    )
    .child(
      labelValue(t, {
        variant: 'metric',
        icon: ICONS.moon,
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

  return card(t, {
    id: `galaxy-remote-${helper.id}`,
    surface: 'panel',
    tone: hasWaitingInSubtree(helper, index) ? 'warning' : 'neutral',
    accentBar: true,
    padding: 'xs',
    gap: 'xs',
    onClick: (cx) => onZoomPlanet(planet.id, cx),
    headerZone: h_flex()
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
    contentZone: h_flex()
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
  });
}
