/**
 * Onion nested-sphere stage, 1/20/200 turning stress grid, and build-cost table for the Debug screen.
 *
 * Composes inside-out sphere layers:
 *   back orbital arc -> back moons (depth < 0) -> optional back ring ->
 *   surface sphere (cross-fading N frames) -> decal sphere (radius 1.015) ->
 *   cloud sphere (different axis & rate) -> optional front ring ->
 *   front moons (depth >= 0) -> front orbital arc.
 */

import { h_flex, v_flex } from 'gpui-base';
import type { Context, NativeElement } from 'gpui-kit';
import { div, image, PathBuilder } from 'gpui-kit';
import { generatedBody } from '../../../bodies/generated-body.ts';
import type { DebugAction, DebugScreenState } from '../../../model/body/debug-state.ts';
import {
  createMoonShellLayer,
  ONION_MOON_TILT_X,
  ONION_MOON_TILT_Z,
  type ProjectedSpherePoint,
  projectMoonShellRingPolylines,
  projectOnionLayer,
} from '../../../model/body/onion.ts';
import {
  cloudOpacities,
  effectiveDiameterPx,
  GENERATED_MOON_PROFILES,
  type GeneratedBodyBundle,
  type GeneratedBodySpec,
  type OnionBuildMeasurement,
  type OnionFrameSetBundle,
  RING_WIDTH_FRAC,
  SPHERE_RADIUS_FRAC,
} from '../../../model/body/spec.ts';
import { badge } from '../../../ui/badge.ts';
import { panel } from '../../../ui/panel.ts';
import { sectionEyebrow } from '../../../ui/section.ts';
import { OPACITY, RULE, SPACE, TEXT_SIZE, type UiTokens } from '../../../ui/tokens.ts';
import { renderOnionControls } from './onion-controls.ts';

const HERO_STAGE_MIN_W = 360;
const HERO_STAGE_MIN_H = 276;
const STRESS_TILE_SIZE = 54;
const STRESS_PLANET_SIZE = 32;
const MOON_ORBIT_RADIUS_RATIO = 2.35;
const RING_STROKE_W = 1.25;
const COL_SIZE_W = 92;
const COL_NUM_W = 96;

export interface DebugOnionProps {
  readonly t: UiTokens;
  readonly state: DebugScreenState;
  readonly bundle: GeneratedBodyBundle | null;
  readonly onionBundle: OnionFrameSetBundle | null;
  readonly onionStressBundle: OnionFrameSetBundle | null;
  readonly onionMeasurements: readonly OnionBuildMeasurement[];
  readonly onionLoading: boolean;
  readonly onionProgress: string | null;
  readonly error: string | null;
  readonly reducedMotion: boolean;
  readonly onDispatch: (action: DebugAction, cx: Context) => void;
}

/** Renders the complete Onion section: controls, hero nested spheres, stress grid, and build timings. */
export function renderDebugOnion(props: DebugOnionProps): NativeElement {
  const { t, state, onionMeasurements, onionLoading, onionProgress, reducedMotion, onDispatch } =
    props;

  return v_flex()
    .gap(SPACE.s12)
    .child(renderHeroOnionPanel(props))
    .child(
      renderOnionControls({
        t,
        state,
        onionLoading,
        onionProgress,
        reducedMotion,
        onDispatch,
      }),
    )
    .when(state.onionStressCount > 1, (el) => el.child(renderOnionStressPanel(props)))
    .child(renderMeasurementsPanel(t, onionMeasurements));
}

function renderCrossfadePair(params: {
  readonly idPrefix: string;
  readonly frames: readonly string[];
  readonly step: number;
  readonly turning: boolean;
  readonly durationMs: number;
  readonly diameter: number;
  readonly left: number;
  readonly top: number;
  readonly targetOpacity: number;
}): NativeElement[] {
  const { frames, step, turning, durationMs, diameter, left, top, targetOpacity, idPrefix } =
    params;
  if (frames.length === 0 || targetOpacity <= 0.005) return [];

  const n = frames.length;
  const curIdx = ((step % n) + n) % n;
  const curPath = frames[curIdx];
  if (curPath === undefined) return [];

  if (!turning || n < 2) {
    return [
      image(curPath)
        .id(`${idPrefix}-static`)
        .w(diameter)
        .h(diameter)
        .absolute()
        .left(left)
        .top(top)
        .opacity(targetOpacity),
    ];
  }

  const prevIdx = (curIdx - 1 + n) % n;
  const prevPath = frames[prevIdx] ?? curPath;
  const even = step % 2 === 0;
  const pathA = even ? curPath : prevPath;
  const pathB = even ? prevPath : curPath;
  const opacityA = even ? targetOpacity : 0;
  const opacityB = even ? 0 : targetOpacity;

  return [
    image(pathA)
      .id(`${idPrefix}-a`)
      .w(diameter)
      .h(diameter)
      .absolute()
      .left(left)
      .top(top)
      .opacity(opacityA)
      .transition('opacity', { duration: durationMs, easing: 'linear' }),
    image(pathB)
      .id(`${idPrefix}-b`)
      .w(diameter)
      .h(diameter)
      .absolute()
      .left(left)
      .top(top)
      .opacity(opacityB)
      .transition('opacity', { duration: durationMs, easing: 'linear' }),
  ];
}

function buildPolylinePath(points: readonly { readonly x: number; readonly y: number }[]) {
  const builder = PathBuilder.stroke(RING_STROKE_W);
  const first = points[0];
  if (first === undefined) return builder.build();
  builder.move_to(first.x, first.y);
  for (let i = 1; i < points.length; i += 1) {
    const pt = points[i];
    if (pt !== undefined) builder.line_to(pt.x, pt.y);
  }
  return builder.build();
}

function renderHeroOnionPanel(props: DebugOnionProps): NativeElement {
  const { t, state, bundle, onionBundle, error, reducedMotion } = props;
  const slot = state.onionSize;
  const stageW = Math.max(HERO_STAGE_MIN_W, Math.round(slot * 2.15));
  const stageH = Math.max(HERO_STAGE_MIN_H, Math.round(slot * 1.25));
  const cx = stageW * 0.5;
  const cy = stageH * 0.5;
  const diameter = effectiveDiameterPx({ ...state.spec, size: slot, role: 'planet' });
  const baseRadiusPx = diameter * SPHERE_RADIUS_FRAC;
  const insetLeft = Math.round(cx - diameter * 0.5);
  const insetTop = Math.round(cy - diameter * 0.5);
  const ringW = Math.round(diameter * RING_WIDTH_FRAC);
  const ringLeft = Math.round(cx - ringW * 0.5);

  const surfaceTurning = state.onionMotion === 'all' && !reducedMotion;
  const moonsTurning = state.onionMotion !== 'stopped' && !reducedMotion;
  const stepMs = Math.max(60, Math.round(1000 / state.onionTickRateHz));
  const surfaceStep = state.onionTick;
  // Clouds advance at half surface rate on their own tilted axis so both drift smoothly.
  const cloudStep = Math.floor(state.onionTick / 2);
  const moonAngleRad = moonsTurning
    ? (state.onionTick / Math.max(1, state.onionFrameCount)) * Math.PI * 2
    : 0;

  const moonLayer = createMoonShellLayer(
    state.onionShowMoons ? state.moonCount : 0,
    MOON_ORBIT_RADIUS_RATIO,
    ONION_MOON_TILT_X,
    ONION_MOON_TILT_Z,
    moonAngleRad,
  );
  const moonProj = projectOnionLayer(moonLayer, {
    size: slot,
    centerX: cx,
    centerY: cy,
    baseRadiusPx,
  });
  const projectedMoons: readonly ProjectedSpherePoint[] =
    moonProj.kind === 'points' ? moonProj.points : [];
  const polylines = state.onionShowMoons
    ? projectMoonShellRingPolylines(moonLayer, {
        size: slot,
        centerX: cx,
        centerY: cy,
        baseRadiusPx,
      })
    : { back: [], front: [] };

  const paint = globalThis.window.paint_path.bind(globalThis.window);
  const backLayers: NativeElement[] = polylines.back
    .filter((seg) => seg.length >= 2)
    .map((seg) =>
      paint(buildPolylinePath(seg), t.cyan).absolute().inset_0().opacity(OPACITY.disabledText),
    );
  const frontLayers: NativeElement[] = polylines.front
    .filter((seg) => seg.length >= 2)
    .map((seg) =>
      paint(buildPolylinePath(seg), t.cyan).absolute().inset_0().opacity(OPACITY.ringFront),
    );

  const sortedMoons = [...projectedMoons].sort((a, b) => a.depth - b.depth);
  for (let i = 0; i < sortedMoons.length; i += 1) {
    const pt = sortedMoons[i];
    if (pt === undefined) continue;
    const profileIdx = GENERATED_MOON_PROFILES.findIndex((p) => p.id === pt.id);
    const profile = GENERATED_MOON_PROFILES[Math.max(0, profileIdx)];
    if (profile === undefined) continue;
    const moonAsset = bundle?.moons[Math.max(0, profileIdx) % (bundle.moons.length || 1)] ?? null;
    const moonSize = Math.max(14, Math.round(profile.slotSize * pt.scale));
    const moonSpec: GeneratedBodySpec = {
      seed: state.spec.seed + profile.seedOffset,
      size: moonSize,
      biome: profile.biome,
      rings: false,
      role: 'moon',
      modelSize: profile.modelSize,
      contextShare: profile.contextShare,
      tokenRate: state.spec.tokenRate,
    };
    const moonEl = div()
      .absolute()
      .left(Math.round(pt.x - moonSize * 0.5))
      .top(Math.round(pt.y - moonSize * 0.5))
      .w(moonSize)
      .h(moonSize)
      .child(
        generatedBody(t, moonSpec, {
          pixels: moonAsset?.pixels ?? bundle?.pixels[32] ?? null,
          failureReason: error,
        }),
      );
    if (pt.inFront) {
      frontLayers.push(moonEl);
    } else {
      backLayers.push(moonEl);
    }
  }

  const bodyLayers: NativeElement[] = [];
  const staticPx = bundle?.pixels[slot] ?? null;

  if (state.spec.rings && staticPx?.ringBack !== null && staticPx?.ringBack !== undefined) {
    bodyLayers.push(
      image(staticPx.ringBack).w(ringW).h(diameter).absolute().left(ringLeft).top(insetTop),
    );
  }

  if (error !== null || onionBundle === null) {
    bodyLayers.push(
      div()
        .absolute()
        .left(Math.round(cx - slot * 0.5))
        .top(Math.round(cy - slot * 0.5))
        .child(
          generatedBody(
            t,
            { ...state.spec, size: slot },
            {
              pixels: error !== null ? null : staticPx,
              failureReason: error,
            },
          ),
        ),
    );
  } else {
    const clouds = cloudOpacities(state.spec.contextShare);
    if (state.onionShowSurface) {
      bodyLayers.push(
        ...renderCrossfadePair({
          idPrefix: 'onion-surf',
          frames: onionBundle.surfaceFrames,
          step: surfaceStep,
          turning: surfaceTurning,
          durationMs: stepMs,
          diameter,
          left: insetLeft,
          top: insetTop,
          targetOpacity: OPACITY.full,
        }),
      );
    }
    if (state.onionShowDecal) {
      bodyLayers.push(
        ...renderCrossfadePair({
          idPrefix: 'onion-decal',
          frames: onionBundle.decalFrames,
          step: surfaceStep,
          turning: surfaceTurning,
          durationMs: stepMs,
          diameter,
          left: insetLeft,
          top: insetTop,
          targetOpacity: OPACITY.full,
        }),
      );
    }
    if (state.onionShowClouds) {
      bodyLayers.push(
        ...renderCrossfadePair({
          idPrefix: 'onion-cum',
          frames: onionBundle.cumulusFrames,
          step: cloudStep,
          turning: surfaceTurning,
          durationMs: stepMs * 2,
          diameter,
          left: insetLeft,
          top: insetTop,
          targetOpacity: clouds.cumulusOpacity,
        }),
      );
      bodyLayers.push(
        ...renderCrossfadePair({
          idPrefix: 'onion-over',
          frames: onionBundle.overcastFrames,
          step: cloudStep,
          turning: surfaceTurning,
          durationMs: stepMs * 2,
          diameter,
          left: insetLeft,
          top: insetTop,
          targetOpacity: clouds.overcastOpacity,
        }),
      );
    }
  }

  if (state.spec.rings && staticPx?.ringFront !== null && staticPx?.ringFront !== undefined) {
    bodyLayers.push(
      image(staticPx.ringFront).w(ringW).h(diameter).absolute().left(ringLeft).top(insetTop),
    );
  }

  const stage = div()
    .id('debug-onion-stage')
    .relative()
    .w(stageW)
    .h(stageH)
    .bg(t.canvasBg)
    .border(RULE.hairline)
    .border_color(t.hairline)
    .overflow_hidden()
    .children(backLayers)
    .children(bodyLayers)
    .children(frontLayers);

  const nFrames = onionBundle?.frameCount ?? state.onionFrameCount;
  const surfIdx = surfaceStep % nFrames;
  const cloudIdx = cloudStep % nFrames;
  const layerChips: NativeElement[] = [
    badge(t, {
      label: `1. Surface r=1.00 · f${surfIdx}/${nFrames} · tilt +11 deg`,
      variant: 'chip',
      size: 'xs',
      tone: state.onionShowSurface ? 'cyan' : 'neutral',
    }),
    badge(t, {
      label: `2. Decal r=1.015 · f${surfIdx}/${nFrames} · wraps limb & hides on far side`,
      variant: 'chip',
      size: 'xs',
      tone: state.onionShowDecal ? 'success' : 'neutral',
    }),
    badge(t, {
      label: `3. Clouds r=1.02 · f${cloudIdx}/${nFrames} · 0.5x rate, cross-tilted axis`,
      variant: 'chip',
      size: 'xs',
      tone: state.onionShowClouds ? 'link' : 'neutral',
    }),
    badge(t, {
      label: `4. Moon shell r=${MOON_ORBIT_RADIUS_RATIO.toFixed(2)} · ${projectedMoons.length} points · depth-ordered`,
      variant: 'chip',
      size: 'xs',
      tone: state.onionShowMoons ? 'info' : 'neutral',
    }),
    ...sortedMoons.map((pt) =>
      badge(t, {
        label: `${pt.id.toUpperCase()} z=${pt.depth.toFixed(2)} (${pt.inFront ? 'front' : 'back'})`,
        variant: 'chip',
        size: 'xs',
        tone: pt.inFront ? 'cyan' : 'neutral',
      }),
    ),
  ];

  return panel(t, {
    surface: 'dense',
    tone: 'neutral',
    padding: 'md',
    gap: 'md',
    headerZone: sectionEyebrow(
      t,
      'Onion: nested rotating spheres',
      'Fixed upper-left view light · inside-out layers · depth-sorted moon shell',
    ),
    contentZone: h_flex()
      .gap(SPACE.s14)
      .items_start()
      .flex_wrap()
      .child(stage)
      .child(v_flex().gap(SPACE.s6).flex_1().children(layerChips)),
  });
}

function renderOnionStressPanel(props: DebugOnionProps): NativeElement {
  const { t, state, bundle, onionBundle, onionStressBundle, error, reducedMotion } = props;
  const activeSet = onionStressBundle ?? (onionBundle?.size === 32 ? onionBundle : null);
  const surfaceTurning = state.onionMotion === 'all' && !reducedMotion;
  const moonsTurning = state.onionMotion !== 'stopped' && !reducedMotion;
  const stepMs = Math.max(60, Math.round(1000 / state.onionTickRateHz));
  const clouds = cloudOpacities(state.spec.contextShare);
  const items: NativeElement[] = [];

  for (let i = 0; i < state.onionStressCount; i += 1) {
    const phase = i % Math.max(1, state.onionFrameCount);
    const surfStep = state.onionTick + phase;
    const cloudStep = Math.floor((state.onionTick + phase) / 2);
    const center = STRESS_TILE_SIZE * 0.5;
    const inset = Math.round(center - STRESS_PLANET_SIZE * 0.5);
    const moonAngle = moonsTurning
      ? ((state.onionTick + phase) / Math.max(1, state.onionFrameCount)) * Math.PI * 2
      : phase;
    const mLayer = createMoonShellLayer(
      state.onionShowMoons ? Math.min(2, Math.max(1, state.moonCount)) : 0,
      1.95,
      ONION_MOON_TILT_X,
      ONION_MOON_TILT_Z,
      moonAngle,
    );
    const mProj = projectOnionLayer(mLayer, {
      size: STRESS_TILE_SIZE,
      centerX: center,
      centerY: center,
      baseRadiusPx: STRESS_PLANET_SIZE * SPHERE_RADIUS_FRAC,
    });
    const mPts = mProj.kind === 'points' ? mProj.points : [];
    const backMoons: NativeElement[] = [];
    const frontMoons: NativeElement[] = [];
    const moonImg = bundle?.moons[i % (bundle.moons.length || 1)]?.pixels.surface ?? null;

    for (const pt of mPts) {
      const mEl =
        moonImg !== null
          ? image(moonImg)
              .w(SPACE.s10)
              .h(SPACE.s10)
              .absolute()
              .left(Math.round(pt.x - SPACE.s5))
              .top(Math.round(pt.y - SPACE.s5))
          : div()
              .w(SPACE.s6)
              .h(SPACE.s6)
              .rounded_full()
              .bg(t.cyan)
              .absolute()
              .left(Math.round(pt.x - SPACE.s3))
              .top(Math.round(pt.y - SPACE.s3));
      if (pt.inFront) {
        frontMoons.push(mEl);
      } else {
        backMoons.push(mEl);
      }
    }

    const coreLayers: NativeElement[] = [];
    if (error !== null || activeSet === null) {
      coreLayers.push(
        div()
          .absolute()
          .left(inset)
          .top(inset)
          .child(
            generatedBody(
              t,
              { ...state.spec, size: STRESS_PLANET_SIZE },
              {
                pixels: error !== null ? null : (bundle?.pixels[32] ?? null),
                failureReason: error,
              },
            ),
          ),
      );
    } else {
      if (state.onionShowSurface) {
        coreLayers.push(
          ...renderCrossfadePair({
            idPrefix: `os-${i}-s`,
            frames: activeSet.surfaceFrames,
            step: surfStep,
            turning: surfaceTurning,
            durationMs: stepMs,
            diameter: STRESS_PLANET_SIZE,
            left: inset,
            top: inset,
            targetOpacity: OPACITY.full,
          }),
        );
      }
      if (state.onionShowDecal) {
        coreLayers.push(
          ...renderCrossfadePair({
            idPrefix: `os-${i}-d`,
            frames: activeSet.decalFrames,
            step: surfStep,
            turning: surfaceTurning,
            durationMs: stepMs,
            diameter: STRESS_PLANET_SIZE,
            left: inset,
            top: inset,
            targetOpacity: OPACITY.full,
          }),
        );
      }
      if (state.onionShowClouds && clouds.cumulusOpacity > 0.005) {
        coreLayers.push(
          ...renderCrossfadePair({
            idPrefix: `os-${i}-c`,
            frames: activeSet.cumulusFrames,
            step: cloudStep,
            turning: surfaceTurning,
            durationMs: stepMs * 2,
            diameter: STRESS_PLANET_SIZE,
            left: inset,
            top: inset,
            targetOpacity: clouds.cumulusOpacity,
          }),
        );
      }
    }

    items.push(
      div()
        .relative()
        .w(STRESS_TILE_SIZE)
        .h(STRESS_TILE_SIZE)
        .children(backMoons)
        .children(coreLayers)
        .children(frontMoons),
    );
  }

  return panel(t, {
    surface: 'dense',
    tone: 'neutral',
    padding: 'md',
    gap: 'sm',
    headerZone: sectionEyebrow(
      t,
      `Onion stress grid (${state.onionStressCount} bodies @ ${state.onionTickRateHz} Hz)`,
      state.onionMotion === 'moons-only'
        ? 'Moons turning only (static surfaces)'
        : state.onionMotion === 'stopped'
          ? 'Stopped (zero script ticks)'
          : 'All nested layers turning with native cross-fade',
    ),
    contentZone: h_flex()
      .id('debug-onion-stress-grid')
      .gap(SPACE.s4)
      .flex_wrap()
      .p(SPACE.s8)
      .bg(t.canvasBg)
      .border(RULE.hairline)
      .border_color(t.hairline)
      .children(items),
  });
}

function renderMeasurementsPanel(
  t: UiTokens,
  measurements: readonly OnionBuildMeasurement[],
): NativeElement {
  const rows: NativeElement[] =
    measurements.length === 0
      ? [
          div()
            .text_size(TEXT_SIZE.compact)
            .text_color(t.textDim)
            .child('Select 32, 96, or 256 px above to measure one-off build time and disk use.'),
        ]
      : measurements.map((row) =>
          h_flex()
            .gap(SPACE.s10)
            .py(SPACE.s4)
            .border_b(RULE.hairline)
            .border_color(t.hairline)
            .text_size(TEXT_SIZE.compact)
            .text_color(t.textMuted)
            .flex_wrap()
            .child(
              div()
                .w(COL_SIZE_W)
                .font_semibold()
                .text_color(t.text)
                .child(`${row.size} px × ${row.frameCount}f`),
            )
            .child(
              div()
                .w(COL_NUM_W)
                .child(`Surf: ${formatMs(row.surfaceMs)}`),
            )
            .child(
              div()
                .w(COL_NUM_W)
                .child(`Decal: ${formatMs(row.decalMs)}`),
            )
            .child(
              div()
                .w(COL_NUM_W)
                .child(`Clouds: ${formatMs(row.cloudMs)}`),
            )
            .child(
              div()
                .w(COL_NUM_W)
                .child(`I/O: ${formatMs(row.writeMs)}`),
            )
            .child(
              div()
                .w(COL_NUM_W)
                .child(`Total: ${formatMs(row.totalMs)}`),
            )
            .child(
              div()
                .w(COL_NUM_W)
                .text_color(t.text)
                .child(`Disk: ${formatBytes(row.totalBytes)}`),
            ),
        );

  return panel(t, {
    surface: 'dense',
    tone: 'neutral',
    padding: 'md',
    gap: 'sm',
    headerZone: sectionEyebrow(
      t,
      'One-off frame-set build cost and disk use',
      '4 PNGs per frame (surface, decal, cumulus, overcast)',
    ),
    itemZones: rows,
  });
}

function formatMs(ms: number): string {
  return `${ms.toFixed(ms >= 10 ? 1 : 2)} ms`;
}

function formatBytes(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  return `${(bytes / 1024).toFixed(1)} KB`;
}
