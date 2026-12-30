import { h_flex } from 'gpui-base';
import type { Context, NativeElement } from 'gpui-kit';
import { div, image, svg } from 'gpui-kit';
import { ART, planetArtPath, planetThumbPath, stableHash } from '../model/assets.ts';
import { formatHelperSubtreeTooltip, formatMoonSatelliteTooltip } from '../model/format/agent.ts';
import { formatAttentionBadge } from '../model/format/fleet.ts';
import { formatCountNoun } from '../model/format/grammar.ts';
import { HELPER_PILL_HEIGHT_PX, layoutPlanetMoons, selectOrbitalMoons } from '../model/geometry.ts';
import { planetDiameter, STATUS_PRESENTATION } from '../model/presentation.ts';
import type { Body } from '../model/types.ts';
import { toneColor, type UiTokens } from '../ui/tokens.ts';

/** A stable surface, weather, and ring system. Only the orbital markers encode live state. */
export function planetVisual(
  t: UiTokens,
  planet: Body,
  options: {
    scale: 'card' | 'zoom';
    selected: boolean;
    reducedMotion: boolean;
    blockedMoons: readonly Body[];
    blockedMoonsLastKnown?: boolean;
    isMoonWaiting: (moon: Body) => boolean;
    moonWaitingCount?: (moon: Body) => number;
    moons?: readonly Body[];
    totalMoons: number;
    directMoons?: number;
    selectedMoonId?: string | null;
    frameSize?: number;
    onSelectMoon?: (moonId: string, cx: Context) => void;
  },
): NativeElement {
  const zoom = options.scale === 'zoom';
  const ratio = planetDiameter(planet.sizeBand) / 88;
  const frame = options.frameSize ?? (zoom ? 520 : 192);
  const size = Math.round(frame * (zoom ? 0.83 : 0.71) * Math.sqrt(ratio));
  const seed = stableHash(planet.id);
  const cloud = (seed >>> 8) % 4;
  const rings = (seed >>> 11) % 5;
  const cloudArt = cloud !== 0 ? ART.clouds[cloud - 1] : undefined;
  const ringArt = rings === 0 ? ART.rings[0] : rings === 4 ? ART.rings[1] : undefined;
  const isError = planet.status === 'error';
  const alert = planet.status === 'blocked' || isError;
  const accent = toneColor(t, STATUS_PRESENTATION[planet.status].tone);
  const track = Math.round(size * 1.13);
  const orbitAsset = isError && track >= 80 ? ART.orbitDashed : ART.orbit;
  const satellites = options.moons ?? options.blockedMoons;
  const moonLayout = layoutPlanetMoons({
    frameSize: frame,
    scale: options.scale,
    moonCount: satellites.length,
    hasHelperPill: options.totalMoons > 0,
  });
  const visible = selectOrbitalMoons(
    satellites,
    moonLayout.positions.length,
    (moon) => options.isMoonWaiting(moon) || moon.status === 'error',
    (moon) => options.selectedMoonId !== null && options.selectedMoonId === moon.id,
  );
  const blocked = options.blockedMoons[0];
  const art = (path: string, width: number) =>
    image(path)
      .size(width)
      .absolute()
      .top((frame - width) / 2)
      .left((frame - width) / 2);
  const orbitColor =
    alert || planet.status === 'working' || planet.unreadCompletion === true ? accent : t.textMuted;
  const selectionRim = track + 12;
  const group = div()
    .relative()
    .size(frame)
    .flex_none()
    .child(art(planetArtPath(planet.id), size))
    .when(cloudArt !== undefined, (el) => (cloudArt ? el.child(art(cloudArt, size)) : el))
    .when(ringArt !== undefined, (el) => (ringArt ? el.child(art(ringArt, size * 1.8)) : el))
    .when(zoom, (el) =>
      el.child(
        div()
          .absolute()
          .left((frame - selectionRim) / 2)
          .top((frame - selectionRim) / 2)
          .size(selectionRim)
          .rounded(selectionRim / 2)
          .border(2)
          .border_color(options.selected ? t.cyan : t.transparent),
      ),
    )
    .child(
      svg(orbitAsset)
        .size(track)
        .absolute()
        .left((frame - track) / 2)
        .top((frame - track) / 2)
        .text_color(orbitColor)
        .opacity(alert ? 1 : 0.65)
        .when(!options.reducedMotion && planet.status === 'working', (el) =>
          el.loop('opacity', { from: 0.45, to: 1, period: 2600 }),
        ),
    )
    .when(alert || planet.unreadCompletion === true, (el) =>
      el.child(
        div()
          .absolute()
          .top(5)
          .left(5)
          .size(alert ? 22 : 9)
          .rounded(12)
          .bg(accent)
          .flex()
          .items_center()
          .justify_center()
          .text_size(14)
          .font_bold()
          .text_color(t.canvasBg)
          .child(isError ? '×' : alert ? '!' : ''),
      ),
    );
  for (let index = 0; index < visible.length; index += 1) {
    const moon = visible[index];
    const pos = moonLayout.positions[index];
    if (!(moon && pos)) continue;
    const diameter = moonLayout.diameter;
    const moonWaiting = options.isMoonWaiting(moon);
    const moonError = moon.status === 'error';
    const ready = moonWaiting || moonError;
    const moonSelected =
      options.selectedMoonId !== null &&
      options.selectedMoonId !== undefined &&
      options.selectedMoonId === moon.id;
    const satelliteColor = moonError
      ? t.error
      : moonWaiting
        ? t.blocked
        : toneColor(t, STATUS_PRESENTATION[moon.status].tone);
    const innerDiameter = diameter - 6;
    const statusBorderWidth = ready ? 2 : 1;
    group.child(
      div()
        .id(`satellite-${planet.id}-${moon.id}`)
        .absolute()
        .left(pos.left)
        .top(pos.top)
        .size(diameter)
        .rounded(diameter / 2)
        .p(1)
        .border(2)
        .border_color(moonSelected ? t.cyan : t.transparent)
        .cursor_pointer()
        .hover((s) => s.border_color(t.cyan).bg(t.hoverBg))
        .tooltip(
          formatMoonSatelliteTooltip(
            moon.label,
            STATUS_PRESENTATION[moon.status].label,
            options.moonWaitingCount?.(moon) ?? 0,
          ),
        )
        .on_click((_, cx) => {
          cx.stop_propagation();
          options.onSelectMoon?.(moon.id, cx);
        })
        .child(
          div()
            .size(innerDiameter)
            .rounded(innerDiameter / 2)
            .bg(t.canvasBg)
            .border(statusBorderWidth)
            .border_color(satelliteColor)
            .child(image(planetThumbPath(moon.id)).size(innerDiameter - statusBorderWidth * 2)),
        )
        .when(ready, (el) =>
          el.child(
            div()
              .absolute()
              .right(-4)
              .top(-4)
              .size(14)
              .rounded(7)
              .bg(satelliteColor)
              .text_color(t.canvasBg)
              .flex()
              .items_center()
              .justify_center()
              .text_size(11)
              .font_bold()
              .child(moonError ? '×' : '!'),
          ),
        ),
    );
  }
  if (options.totalMoons > 0) {
    const directCount = options.directMoons ?? options.moons?.length ?? options.totalMoons;
    const blockedLastKnown = options.blockedMoonsLastKnown === true;
    const pillTip = formatHelperSubtreeTooltip(
      options.totalMoons,
      directCount,
      options.blockedMoons.length,
      blockedLastKnown,
    );
    const blockedBadge = formatAttentionBadge(options.blockedMoons.length, blockedLastKnown, {
      compact: true,
    });
    group.child(
      h_flex()
        .id(`moon-request-${planet.id}`)
        .absolute()
        .bottom(0)
        .right(0)
        .px(5)
        .h(HELPER_PILL_HEIGHT_PX)
        .bg(t.panelDenseBg)
        .items_center()
        .gap(4)
        .text_size(11)
        .text_color(blocked ? t.blocked : t.textMuted)
        .tooltip(pillTip)
        .child(formatCountNoun(options.totalMoons, 'moon', 'moons'))
        .when(Boolean(blocked) && blockedBadge !== null, (el) =>
          el
            .child(blockedBadge ?? '')
            .cursor_pointer()
            .hover((s) => s.bg(t.hoverBg))
            .on_click((_, cx) => {
              cx.stop_propagation();
              if (blocked) options.onSelectMoon?.(blocked.id, cx);
            }),
        ),
    );
  }
  return group;
}
