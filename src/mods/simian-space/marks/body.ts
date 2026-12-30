import type { Context, NativeElement } from 'gpui-kit';
import { type MoonAlertKind, type MoonTone, moonBody } from '../bodies/moon.ts';
import type { OrbitalOverflowProps, OrbitalSlot, OrbitalTone } from '../bodies/orbital.ts';
import { type PlanetAlertMark, type PlanetTone, planetBody } from '../bodies/planet.ts';
import { ART, planetArtPath, planetThumbPath, stableHash } from '../model/assets.ts';
import { formatHelperSubtreeTooltip, formatMoonSatelliteTooltip } from '../model/format/agent.ts';
import { formatAttentionBadge } from '../model/format/fleet.ts';
import { formatCountNoun } from '../model/format/grammar.ts';
import { layoutPlanetMoons, selectOrbitalMoons } from '../model/geometry.ts';
import { planetDiameter, STATUS_PRESENTATION } from '../model/presentation.ts';
import type { AgentStatus, Body } from '../model/types.ts';
import type { UiTokens } from '../ui/tokens.ts';

export interface PlanetVisualOptions {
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
}

const STATUS_TO_BODY_TONE: Record<AgentStatus, PlanetTone> = {
  working: 'working',
  blocked: 'blocked',
  done: 'done',
  idle: 'idle',
  error: 'error',
  unknown: 'muted',
};

const BASE_PLANET_DIAMETER_PX = 88;
const DEFAULT_CARD_FRAME_PX = 192;
const DEFAULT_ZOOM_FRAME_PX = 520;
const CARD_BODY_SCALE = 0.71;
const ZOOM_BODY_SCALE = 0.83;
const ORBIT_TRACK_MULTIPLIER = 1.13;
const DASHED_ORBIT_MIN_TRACK_PX = 80;
const SELECTION_RIM_OUTSET_PX = 12;

/** A stable surface, weather, and ring system. Only the orbital markers encode live state. */
export function planetVisual(
  t: UiTokens,
  planet: Body,
  options: PlanetVisualOptions,
): NativeElement {
  const zoom = options.scale === 'zoom';
  const ratio = planetDiameter(planet.sizeBand) / BASE_PLANET_DIAMETER_PX;
  const frame = options.frameSize ?? (zoom ? DEFAULT_ZOOM_FRAME_PX : DEFAULT_CARD_FRAME_PX);
  const size = Math.round(frame * (zoom ? ZOOM_BODY_SCALE : CARD_BODY_SCALE) * Math.sqrt(ratio));
  const seed = stableHash(planet.id);
  const cloud = (seed >>> 8) % 4;
  const rings = (seed >>> 11) % 5;
  const cloudSrc = cloud !== 0 ? ART.clouds[cloud - 1] : undefined;
  const ringSrc = rings === 0 ? ART.rings[0] : rings === 4 ? ART.rings[1] : undefined;

  const isError = planet.status === 'error';
  const alert = planet.status === 'blocked' || isError;
  const tone = STATUS_TO_BODY_TONE[planet.status];
  const alertMark: PlanetAlertMark = isError
    ? 'error'
    : planet.status === 'blocked'
      ? 'attention'
      : planet.unreadCompletion === true
        ? 'unread'
        : 'none';

  const track = Math.round(size * ORBIT_TRACK_MULTIPLIER);
  const orbitSrc = isError && track >= DASHED_ORBIT_MIN_TRACK_PX ? ART.orbitDashed : ART.orbit;
  const orbitTone: OrbitalTone =
    alert || planet.status === 'working' || planet.unreadCompletion === true ? tone : 'muted';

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

  const slots = buildOrbitalMoonSlots(t, planet.id, visible, moonLayout, options);
  const overflow = buildMoonOverflowPill(planet.id, options);

  return planetBody(t, {
    frameSize: frame,
    diameter: size,
    surfaceSrc: planetArtPath(planet.id),
    cloudSrc,
    ringSrc,
    selectionRimDiameter: zoom ? track + SELECTION_RIM_OUTSET_PX : undefined,
    selected: options.selected,
    alertMark,
    tone,
    orbital: {
      trackDiameter: track,
      orbitSrc,
      tone: orbitTone,
      emphasized: alert,
      pulsing: planet.status === 'working',
      reducedMotion: options.reducedMotion,
      capacity: moonLayout.positions.length,
      slots,
      overflow,
    },
  });
}

function buildOrbitalMoonSlots(
  t: UiTokens,
  planetId: string,
  visibleMoons: readonly Body[],
  moonLayout: ReturnType<typeof layoutPlanetMoons>,
  options: PlanetVisualOptions,
): OrbitalSlot[] {
  const slots: OrbitalSlot[] = [];
  for (let index = 0; index < visibleMoons.length; index += 1) {
    const moon = visibleMoons[index];
    const pos = moonLayout.positions[index];
    if (!(moon && pos)) continue;
    const moonWaiting = options.isMoonWaiting(moon);
    const moonError = moon.status === 'error';
    const moonTone: MoonTone = moonError
      ? 'error'
      : moonWaiting
        ? 'blocked'
        : STATUS_TO_BODY_TONE[moon.status];
    const alertKind: MoonAlertKind = moonError ? 'error' : moonWaiting ? 'attention' : 'none';
    const moonSelected =
      options.selectedMoonId !== null &&
      options.selectedMoonId !== undefined &&
      options.selectedMoonId === moon.id;

    slots.push({
      moonZone: moonBody(t, {
        id: `satellite-${planetId}-${moon.id}`,
        thumbSrc: planetThumbPath(moon.id),
        diameter: moonLayout.diameter,
        tone: moonTone,
        alertKind,
        selected: moonSelected,
        left: pos.left,
        top: pos.top,
        tooltip: formatMoonSatelliteTooltip(
          moon.label,
          STATUS_PRESENTATION[moon.status].label,
          options.moonWaitingCount?.(moon) ?? 0,
        ),
        onClick: (cx) => options.onSelectMoon?.(moon.id, cx),
      }),
    });
  }
  return slots;
}

function buildMoonOverflowPill(
  planetId: string,
  options: PlanetVisualOptions,
): OrbitalOverflowProps | undefined {
  if (options.totalMoons <= 0) return undefined;
  const blocked = options.blockedMoons[0];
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
  const hasBlockedClick = Boolean(blocked) && blockedBadge !== null;

  return {
    id: `moon-request-${planetId}`,
    label: formatCountNoun(options.totalMoons, 'moon', 'moons'),
    badgeText: hasBlockedClick ? (blockedBadge ?? undefined) : undefined,
    tone: blocked ? 'blocked' : 'muted',
    tooltip: pillTip,
    onClick: hasBlockedClick
      ? (cx) => {
          if (blocked) options.onSelectMoon?.(blocked.id, cx);
        }
      : undefined,
  };
}
