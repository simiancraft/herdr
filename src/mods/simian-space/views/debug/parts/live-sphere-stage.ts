/**
 * Debug screen section "2. Live sphere": renders a live LUT-projected textured sphere side by side
 * with its mutable equirectangular diffuse map, plus target FPS, drawn size, map resolution,
 * 1 / 20 / 200 live turning stress grid, steady static glow toggle, playback controls,
 * and fixed-width jitter-free telemetry.
 */

import { h_flex, v_flex } from 'gpui-base';
import type { Context, NativeElement } from 'gpui-kit';
import { div, image } from 'gpui-kit';
import {
  DEBUG_STRESS_COUNTS,
  type DebugAction,
  type DebugScreenState,
} from '../../../model/body/debug-state.ts';
import { liveMapDimensions } from '../../../model/body/live-sphere.ts';
import { GENERATED_BIOME_PALETTES } from '../../../model/body/palettes.ts';
import {
  formatDegrees,
  formatFps,
  formatKb,
  formatMs,
  LIVE_MAP_RESOLUTIONS,
  LIVE_SPHERE_FPS_OPTIONS,
  LIVE_SPHERE_SIZES,
} from '../../../model/body/spec.ts';
import { badge } from '../../../ui/badge.ts';
import { panel } from '../../../ui/panel.ts';
import { sectionEyebrow } from '../../../ui/section.ts';
import { toggleChip } from '../../../ui/toggle.ts';
import { RADIUS, RULE, SPACE, TEXT_SIZE, type UiTokens } from '../../../ui/tokens.ts';

const STAGE_SLOT_SIZE = 260;
const STRESS_TILE_SIZE_PX = 32;
const PLANET_CARD_W = 296;
const FLAT_MAP_W = 384;
const FLAT_MAP_H = 192;
const FLAT_MAP_CARD_MIN_W = 416;
const CONTROL_LABEL_W = 88;
const STAT_SCRIPT_W = 256;
const STAT_FPS_W = 212;
const STAT_DISK_W = 424;
const STAT_MEM_W = 392;
const SPIN_LABEL_W = 148;

export interface LiveSphereGridSlot {
  readonly currPath: string | null;
  readonly prevPath: string | null;
  readonly glowPath: string | null;
}

export interface LiveSphereTelemetry {
  readonly scriptMs: number;
  readonly writeMs: number;
  readonly achievedFps: number;
  readonly bytesPerSec: number;
  readonly activePixels: number;
  readonly frameBytes: number;
  readonly mapBuildMs: number;
  readonly mapBytes: number;
  readonly mapVersion: number;
  readonly framesRendered: number;
  readonly displayAngleDeg: number;
}

export interface LiveSphereStageProps {
  readonly t: UiTokens;
  readonly state: DebugScreenState;
  readonly currFramePath: string | null;
  readonly prevFramePath: string | null;
  readonly glowOverlayPath: string | null;
  readonly flatMapPath: string | null;
  readonly stressSlots?: readonly LiveSphereGridSlot[];
  readonly telemetry: LiveSphereTelemetry;
  readonly mapBuilding: boolean;
  readonly reducedMotion: boolean;
  readonly onDispatch: (action: DebugAction, cx: Context) => void;
}

/** Renders the Live sphere Debug section: controls, fixed-width telemetry, and single or stress view. */
export function renderDebugLiveSphere(props: LiveSphereStageProps): NativeElement {
  const { t, state, reducedMotion } = props;
  const stageZone =
    state.liveSphereCount > 1
      ? renderLiveStressGridCard(props)
      : h_flex()
          .w_full()
          .gap(SPACE.s12)
          .items_start()
          .flex_wrap()
          .child(div().w(PLANET_CARD_W).flex_shrink_0().child(renderPlanetStageCard(props)))
          .child(div().flex_1().min_w(FLAT_MAP_CARD_MIN_W).child(renderFlatMapCard(props)));

  return v_flex()
    .w_full()
    .gap(SPACE.s12)
    .child(renderLiveSphereControls(props))
    .child(renderTelemetryStrip(props))
    .child(stageZone)
    .when(reducedMotion && state.liveSpherePlaying, (el) =>
      el.child(
        div()
          .text_size(TEXT_SIZE.caption)
          .text_color(t.textMuted)
          .child('Reduced motion is enabled on this system; continuous turning timer is paused.'),
      ),
    );
}

function renderLiveSphereControls(props: LiveSphereStageProps): NativeElement {
  const { t, state, onDispatch } = props;
  const chip = (id: string, label: string, active: boolean, action: DebugAction, tip?: string) =>
    toggleChip(t, {
      id,
      label,
      active,
      compact: true,
      ...(tip !== undefined ? { tooltip: tip } : {}),
      onClick: (cx) => onDispatch(action, cx),
    });

  return panel(t, {
    surface: 'dense',
    tone: 'neutral',
    padding: 'md',
    gap: 'compact',
    itemZones: [
      controlRow(t, 'Frame rate', [
        ...LIVE_SPHERE_FPS_OPTIONS.map((fps) =>
          chip(
            `live-fps-${fps}`,
            `${fps} fps`,
            state.liveSphereFps === fps,
            { type: 'set-live-fps', fps },
            `Target ${fps} live frames per second`,
          ),
        ),
        div().w(SPACE.s8),
        chip(
          'live-toggle-play',
          state.liveSpherePlaying ? 'Turning' : 'Stopped (0 cost)',
          state.liveSpherePlaying,
          { type: 'toggle-live-play' },
          'Stop the timer completely when idle (zero script work and zero disk writes)',
        ),
        chip(
          'live-toggle-glow',
          state.liveGlowEnabled ? 'Glow: On' : 'Glow: Off',
          state.liveGlowEnabled,
          { type: 'toggle-live-glow' },
          'Toggle static atmospheric rim and outer glow overlay (drawn once per size, never rewritten per frame)',
        ),
      ]),
      controlRow(t, 'Drawn size', [
        ...LIVE_SPHERE_SIZES.map((size) =>
          chip(
            `live-size-${size}`,
            `${size} px`,
            state.liveSphereSize === size,
            { type: 'set-live-size', size },
            `Project into a ${size}x${size} live frame`,
          ),
        ),
        div().w(SPACE.s12),
        div()
          .text_size(TEXT_SIZE.caption)
          .font_medium()
          .text_color(t.textMuted)
          .child('Diffuse map:'),
        ...LIVE_MAP_RESOLUTIONS.map((res) =>
          chip(
            `live-map-res-${res}`,
            res,
            state.liveMapResolution === res,
            { type: 'set-live-map-res', resolution: res },
            `Equirectangular diffuse bitmap resolution (${res})`,
          ),
        ),
      ]),
      controlRow(t, 'Stress grid', [
        ...DEBUG_STRESS_COUNTS.map((count) =>
          chip(
            `live-count-${count}`,
            `${count} ${count === 1 ? 'body' : 'bodies'}`,
            state.liveSphereCount === count,
            { type: 'set-live-count', count },
            count === 1
              ? 'Single hero sphere at Drawn size beside its flat diffuse map'
              : `Render ${count} distinct turning 32 px spheres each tick`,
          ),
        ),
      ]),
    ],
  });
}

function renderTelemetryStrip(props: LiveSphereStageProps): NativeElement {
  const { t, state, telemetry } = props;
  const active = state.liveSpherePlaying && !props.reducedMotion;
  const writeRateLabel = active ? `${formatKb(telemetry.bytesPerSec)}/s` : `${formatKb(0)}/s`;
  const targetFpsLabel = formatFps(state.liveSphereFps);

  return h_flex()
    .w_full()
    .gap(SPACE.s8)
    .items_center()
    .flex_wrap()
    .child(
      badge(t, {
        id: 'live-stat-script',
        tone: telemetry.scriptMs <= 8 ? 'success' : telemetry.scriptMs <= 16 ? 'warning' : 'danger',
        label: `Script ${formatMs(telemetry.scriptMs)} · Write ${formatMs(telemetry.writeMs)}`,
      })
        .w(STAT_SCRIPT_W)
        .flex_shrink_0(),
    )
    .child(
      badge(t, {
        id: 'live-stat-fps',
        tone: active ? 'cyan' : 'idle',
        label: active
          ? `Achieved ${formatFps(telemetry.achievedFps)} / ${targetFpsLabel} fps`
          : `Idle ${formatFps(0)} fps (no timer)`,
      })
        .w(STAT_FPS_W)
        .flex_shrink_0(),
    )
    .child(
      badge(t, {
        id: 'live-stat-bytes',
        tone: 'neutral',
        label: `Disk ${writeRateLabel} · ${formatKb(telemetry.frameBytes)}/frame (PAM P7)`,
      })
        .w(STAT_DISK_W)
        .flex_shrink_0(),
    )
    .child(
      badge(t, {
        id: 'live-stat-memory',
        tone: 'info',
        label: 'Host memory: live in FPS HUD (cap 128 imgs / 128 MiB)',
      })
        .w(STAT_MEM_W)
        .flex_shrink_0(),
    );
}

function renderPlanetStageCard(props: LiveSphereStageProps): NativeElement {
  const { t, state, currFramePath, prevFramePath, glowOverlayPath, telemetry, mapBuilding } = props;
  const size = state.liveSphereSize;
  const biomeLabel = GENERATED_BIOME_PALETTES[state.spec.biome].label;

  return panel(t, {
    surface: 'card',
    tone: 'neutral',
    padding: 'md',
    gap: 'compact',
    itemZones: [
      h_flex()
        .justify_between()
        .items_center()
        .gap(SPACE.s8)
        .child(
          div()
            .text_size(TEXT_SIZE.body)
            .font_semibold()
            .text_color(t.text)
            .child('Live Textured Sphere'),
        )
        .child(
          div()
            .w(SPIN_LABEL_W)
            .flex_shrink_0()
            .text_size(TEXT_SIZE.caption)
            .text_color(t.textMuted)
            .child(
              `${String(size).padStart(3, ' ')} px · spin ${formatDegrees(telemetry.displayAngleDeg)}`,
            ),
        ),
      div()
        .id('live-sphere-stage-plate')
        .w(STAGE_SLOT_SIZE)
        .h(STAGE_SLOT_SIZE)
        .rounded(RADIUS.none)
        .bg(t.canvasBg)
        .border(RULE.hairline)
        .border_color(t.hairline)
        .flex()
        .items_center()
        .justify_center()
        .child(
          mapBuilding || currFramePath === null
            ? div()
                .text_size(TEXT_SIZE.caption)
                .text_color(t.textDim)
                .child(mapBuilding ? 'Generating diffuse map...' : 'Waiting for first frame...')
            : div()
                .id('live-sphere-frame-box')
                .relative()
                .w(size)
                .h(size)
                .when(prevFramePath !== null && prevFramePath !== currFramePath, (el) =>
                  el.child(
                    image(prevFramePath ?? currFramePath)
                      .absolute()
                      .top(SPACE.s0)
                      .left(SPACE.s0)
                      .w(size)
                      .h(size),
                  ),
                )
                .child(image(currFramePath).absolute().top(SPACE.s0).left(SPACE.s0).w(size).h(size))
                .when(state.liveGlowEnabled && glowOverlayPath !== null, (el) =>
                  el.child(
                    image(glowOverlayPath ?? '')
                      .id('live-sphere-glow-overlay')
                      .absolute()
                      .top(SPACE.s0)
                      .left(SPACE.s0)
                      .w(size)
                      .h(size),
                  ),
                ),
        ),
      div()
        .text_size(TEXT_SIZE.caption)
        .text_color(t.textMuted)
        .child(
          `${biomeLabel} #${state.spec.seed} · ${telemetry.activePixels} disc px · ${String(telemetry.framesRendered).padStart(5, ' ')} live frames`,
        ),
    ],
  });
}

function renderFlatMapCard(props: LiveSphereStageProps): NativeElement {
  const { t, state, flatMapPath, telemetry, mapBuilding } = props;
  const dims = liveMapDimensions(state.liveMapResolution);

  return panel(t, {
    surface: 'card',
    tone: 'neutral',
    padding: 'md',
    gap: 'compact',
    itemZones: [
      h_flex()
        .justify_between()
        .items_center()
        .gap(SPACE.s8)
        .child(
          div()
            .text_size(TEXT_SIZE.body)
            .font_semibold()
            .text_color(t.text)
            .child('Flat Equirectangular Diffuse Map'),
        )
        .child(
          div()
            .text_size(TEXT_SIZE.caption)
            .text_color(t.textMuted)
            .child(`${dims.width}x${dims.height} · v${telemetry.mapVersion}`),
        ),
      div()
        .id('live-flat-map-plate')
        .w(FLAT_MAP_W)
        .h(FLAT_MAP_H)
        .rounded(RADIUS.none)
        .bg(t.canvasBg)
        .border(RULE.hairline)
        .border_color(t.hairline)
        .overflow_hidden()
        .flex()
        .items_center()
        .justify_center()
        .child(
          mapBuilding || flatMapPath === null
            ? div()
                .text_size(TEXT_SIZE.caption)
                .text_color(t.textDim)
                .child(mapBuilding ? 'Sampling sphere noise...' : 'No diffuse map yet')
            : image(flatMapPath).w(FLAT_MAP_W).h(FLAT_MAP_H),
        ),
      div()
        .text_size(TEXT_SIZE.caption)
        .text_color(t.textMuted)
        .child(
          `Built once in ${formatMs(telemetry.mapBuildMs)} · ${formatKb(telemetry.mapBytes)} · seamless lon wrap, fixed view-space light`,
        ),
      div()
        .text_size(TEXT_SIZE.tag)
        .text_color(t.textDim)
        .child(
          'Per-frame sphere pixels are 100% opaque inside the disc; outer glow is a static still layer drawn once per size.',
        ),
    ],
  });
}

function renderLiveStressGridCard(props: LiveSphereStageProps): NativeElement {
  const { t, state, stressSlots, telemetry } = props;
  const count = state.liveSphereCount;
  const slots = stressSlots ?? [];
  const tiles: NativeElement[] = [];

  for (let i = 0; i < count; i += 1) {
    const slot = slots[i];
    const curr = slot?.currPath ?? null;
    const prev = slot?.prevPath ?? null;
    const glow = slot?.glowPath ?? null;
    tiles.push(
      div()
        .relative()
        .w(STRESS_TILE_SIZE_PX)
        .h(STRESS_TILE_SIZE_PX)
        .when(curr !== null && prev !== null && prev !== curr, (el) =>
          el.child(
            image(prev ?? '')
              .absolute()
              .top(SPACE.s0)
              .left(SPACE.s0)
              .w(STRESS_TILE_SIZE_PX)
              .h(STRESS_TILE_SIZE_PX),
          ),
        )
        .when(curr !== null, (el) =>
          el.child(
            image(curr ?? '')
              .absolute()
              .top(SPACE.s0)
              .left(SPACE.s0)
              .w(STRESS_TILE_SIZE_PX)
              .h(STRESS_TILE_SIZE_PX),
          ),
        )
        .when(state.liveGlowEnabled && glow !== null, (el) =>
          el.child(
            image(glow ?? '')
              .absolute()
              .top(SPACE.s0)
              .left(SPACE.s0)
              .w(STRESS_TILE_SIZE_PX)
              .h(STRESS_TILE_SIZE_PX),
          ),
        ),
    );
  }

  return panel(t, {
    surface: 'card',
    tone: 'neutral',
    padding: 'md',
    gap: 'compact',
    headerZone: sectionEyebrow(
      t,
      `Live turning stress grid (${count} distinct 32 px spheres)`,
      `${String(telemetry.framesRendered).padStart(5, ' ')} ticks · ${formatKb(telemetry.frameBytes)}/tick · 5 biome diffuse maps`,
    ),
    contentZone: h_flex()
      .id('live-sphere-stress-grid')
      .gap(SPACE.s6)
      .flex_wrap()
      .p(SPACE.s8)
      .bg(t.canvasBg)
      .border(RULE.hairline)
      .border_color(t.hairline)
      .children(tiles),
  });
}

function controlRow(t: UiTokens, title: string, items: NativeElement[]): NativeElement {
  return h_flex()
    .items_center()
    .gap(SPACE.s6)
    .flex_wrap()
    .child(
      div()
        .w(CONTROL_LABEL_W)
        .text_size(TEXT_SIZE.caption)
        .font_medium()
        .text_color(t.textMuted)
        .child(title),
    )
    .children(items);
}
