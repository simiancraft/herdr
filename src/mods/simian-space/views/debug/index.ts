import { HEADING_FONT } from '../../../../lib/simian-herdr-ui/skins/tokens.ts';
/**
 * Chassis for the Debug screen: owns flat branching on `state.section` and wires
 * named zones into `debugScreenLayout`.
 */

import { h_flex } from 'gpui-base';
import type { Context, NativeElement } from 'gpui-kit';
import { div } from 'gpui-kit';
import type { DebugAction, DebugScreenState } from '../../model/body/debug-state.ts';
import type { GeneratedBodyBundle } from '../../model/body/spec.ts';
import {
  getSvgPlanetDefinition,
  type SvgPlanetAssetEntry,
  type SvgPlanetLoadTestResult,
  type SvgPlanetSizePx,
  type SvgSeededPageResult,
  type SvgWeatherTelemetry,
} from '../../model/body/svg-planet-adapter.ts';
import { alert } from '../../ui/alert.ts';
import { SPACE, TEXT_SIZE, type UiTokens } from '../../ui/tokens.ts';
import { debugScreenLayout, FPS_HUD_CLEARANCE_PX } from './layout.ts';
import { renderDebugControls } from './parts/controls.ts';
import {
  type LiveSphereGridSlot,
  type LiveSphereTelemetry,
  renderDebugLiveSphere,
} from './parts/live-sphere-stage.ts';
import { renderDebugOrbitStage } from './parts/orbit-stage.ts';
import { renderDebugStress } from './parts/stress.ts';
import { renderDebugSvgPlanet } from './parts/svg-planet.ts';

const DEFAULT_LIVE_TELEMETRY: LiveSphereTelemetry = {
  scriptMs: 0,
  writeMs: 0,
  achievedFps: 0,
  bytesPerSec: 0,
  activePixels: 0,
  frameBytes: 0,
  mapBuildMs: 0,
  mapBytes: 0,
  mapVersion: 1,
  framesRendered: 0,
  displayAngleDeg: 0,
};

export interface DebugTabProps {
  readonly t: UiTokens;
  readonly state: DebugScreenState;
  readonly svgPlanets?: Readonly<Record<SvgPlanetSizePx, SvgPlanetAssetEntry>> | null;
  readonly svgSeededPage?: SvgSeededPageResult | null;
  readonly svgDisplayedPaths?: Readonly<Record<SvgPlanetSizePx, string | null>>;
  readonly svgPendingPaths?: Readonly<Record<SvgPlanetSizePx, string | null>>;
  readonly svgTelemetry?: SvgWeatherTelemetry;
  readonly svgLoadTest?: SvgPlanetLoadTestResult | null;
  readonly bundle: GeneratedBodyBundle | null;
  readonly stressSurfacePaths: readonly string[];
  readonly liveCurrFramePath?: string | null;
  readonly livePrevFramePath?: string | null;
  readonly liveGlowOverlayPath?: string | null;
  readonly liveFlatMapPath?: string | null;
  readonly liveStressSlots?: readonly LiveSphereGridSlot[];
  readonly liveTelemetry?: LiveSphereTelemetry;
  readonly liveMapBuilding?: boolean;
  readonly error: string | null;
  readonly reducedMotion: boolean;
  readonly fpsMonitorZone: NativeElement | null;
  readonly onDispatch: (action: DebugAction, cx: Context) => void;
  readonly onSvgPendingLoaded?: (size: SvgPlanetSizePx, path: string, cx: Context) => void;
}

/** Renders the pared-down Debug screen: SVG planet, Live sphere, Moons & Orbits, and Load test. */
export function renderDebugTab(props: DebugTabProps): NativeElement {
  const { t, state, error, fpsMonitorZone, onDispatch } = props;

  const headerZone = renderDebugHeader(t, state, fpsMonitorZone !== null);
  const errorZone =
    error !== null
      ? alert(t, {
          id: 'debug-error-alert',
          tone: 'danger',
          variant: 'card',
          contentZone: div()
            .w_full()
            .min_w(SPACE.s0)
            .whitespace_normal()
            .text_size(TEXT_SIZE.compact)
            .text_color(t.text)
            .child(error),
        })
      : null;

  const controlsZone = renderDebugControls({
    t,
    state,
    onDispatch,
  });

  const contentZone = renderDebugSection(props);

  return debugScreenLayout({
    t,
    headerZone,
    errorZone,
    controlsZone,
    contentZone,
    fpsMonitorZone,
  });
}

function renderDebugHeader(
  t: UiTokens,
  state: DebugScreenState,
  reserveFpsClearance: boolean,
): NativeElement {
  const worldLabel = getSvgPlanetDefinition(state.svgWorld).label;
  const sectionNote =
    state.section === 'svg-planet'
      ? `${worldLabel} · ${state.svgWeatherMoving ? 'Weather moving (0-60s)' : 'Still'} · ${state.svgGlowEnabled ? 'Glow on' : 'Glow off'}`
      : state.section === 'live-sphere'
        ? state.liveSphereCount > 1
          ? `Live turning stress · ${state.liveSphereCount} bodies @ 32 px · ${state.liveSphereFps} fps`
          : `Live textured sphere · ${state.liveSphereSize} px · ${state.liveSphereFps} fps`
        : state.section === 'motion'
          ? `Host-stacked orbital layers · ${state.moonCount} moons`
          : `Load test · ${state.stressCount} bodies`;

  return h_flex()
    .justify_between()
    .items_center()
    .gap(SPACE.s8)
    .flex_wrap()
    .when(reserveFpsClearance, (el) => el.pr(FPS_HUD_CLEARANCE_PX))
    .child(
      div()
        .font_family(HEADING_FONT)
        .text_size(TEXT_SIZE.titleSm)
        .font_semibold()
        .text_color(t.text)
        .child('Planet Renderer Debug'),
    )
    .child(div().text_size(TEXT_SIZE.compact).text_color(t.textMuted).child(sectionNote));
}

function renderDebugSection(props: DebugTabProps): NativeElement {
  const { t, state, bundle, error, stressSurfacePaths, reducedMotion, onDispatch } = props;

  if (state.section === 'svg-planet') {
    return renderDebugSvgPlanet({
      t,
      state,
      svgPlanets: props.svgPlanets ?? null,
      ...(props.svgSeededPage !== undefined ? { svgSeededPage: props.svgSeededPage } : {}),
      ...(props.svgDisplayedPaths !== undefined
        ? { svgDisplayedPaths: props.svgDisplayedPaths }
        : {}),
      ...(props.svgPendingPaths !== undefined ? { svgPendingPaths: props.svgPendingPaths } : {}),
      ...(props.svgTelemetry !== undefined ? { svgTelemetry: props.svgTelemetry } : {}),
      bundle,
      error,
      reducedMotion,
      onDispatch,
      ...(props.onSvgPendingLoaded !== undefined
        ? { onPendingLoaded: props.onSvgPendingLoaded }
        : {}),
    });
  }
  if (state.section === 'live-sphere') {
    return renderDebugLiveSphere({
      t,
      state,
      currFramePath: props.liveCurrFramePath ?? null,
      prevFramePath: props.livePrevFramePath ?? null,
      glowOverlayPath: props.liveGlowOverlayPath ?? null,
      flatMapPath: props.liveFlatMapPath ?? null,
      ...(props.liveStressSlots !== undefined ? { stressSlots: props.liveStressSlots } : {}),
      telemetry: props.liveTelemetry ?? DEFAULT_LIVE_TELEMETRY,
      mapBuilding: props.liveMapBuilding ?? false,
      reducedMotion,
      onDispatch,
    });
  }
  if (state.section === 'motion') {
    return renderDebugOrbitStage({
      t,
      spec: state.spec,
      moonCount: state.moonCount,
      bundle,
      error,
      reducedMotion,
    });
  }
  return renderDebugStress({
    t,
    state,
    bundle,
    svgLoadTest: props.svgLoadTest ?? null,
    error,
    stressSurfacePaths,
    reducedMotion,
    onDispatch,
  });
}
