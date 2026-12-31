import { HEADING_FONT } from '../../../../lib/simian-herdr-ui/skins/tokens.ts';
/**
 * Chassis for the Debug screen: owns flat branching on `state.section` and wires
 * named zones into `debugScreenLayout`.
 */

import { h_flex } from 'gpui-base';
import type { Context, NativeElement } from 'gpui-kit';
import { div } from 'gpui-kit';
import type { DebugAction, DebugScreenState } from '../../model/body/debug-state.ts';
import { GENERATED_BIOME_PALETTES } from '../../model/body/palettes.ts';
import {
  formatContextShare,
  formatModelSize,
  formatTokenRate,
  type GeneratedBodyBundle,
} from '../../model/body/spec.ts';
import { alert } from '../../ui/alert.ts';
import { SPACE, TEXT_SIZE, type UiTokens } from '../../ui/tokens.ts';
import { debugScreenLayout, FPS_HUD_CLEARANCE_PX } from './layout.ts';
import { renderDebugControls } from './parts/controls.ts';
import { type LiveSphereTelemetry, renderDebugLiveSphere } from './parts/live-sphere-stage.ts';
import { renderDebugOrbitStage } from './parts/orbit-stage.ts';
import { renderDebugShowcase } from './parts/showcase.ts';
import { renderDebugStress } from './parts/stress.ts';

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
  readonly bundle: GeneratedBodyBundle | null;
  readonly stressSurfacePaths: readonly string[];
  readonly liveCurrFramePath?: string | null;
  readonly livePrevFramePath?: string | null;
  readonly liveGlowOverlayPath?: string | null;
  readonly liveFlatMapPath?: string | null;
  readonly liveTelemetry?: LiveSphereTelemetry;
  readonly liveMapBuilding?: boolean;
  readonly loading: boolean;
  readonly error: string | null;
  readonly encoderSummary: string;
  readonly surfaceGenCount: number;
  readonly reducedMotion: boolean;
  readonly fpsMonitorZone: NativeElement | null;
  readonly onDispatch: (action: DebugAction, cx: Context) => void;
}

/** Renders the Debug screen: computed-pixel bodies, moons on orbit, stress, and live sphere. */
export function renderDebugTab(props: DebugTabProps): NativeElement {
  const { t, state, loading, error, encoderSummary, surfaceGenCount, fpsMonitorZone, onDispatch } =
    props;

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
    loading,
    encoderSummary,
    surfaceGenCount,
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
  const { spec } = state;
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
        .child('Body Renderer Debug'),
    )
    .child(
      div()
        .text_size(TEXT_SIZE.compact)
        .text_color(t.textMuted)
        .child(
          `seed #${spec.seed} · ${GENERATED_BIOME_PALETTES[spec.biome].label} · ctx ${formatContextShare(spec.contextShare)} · model ${formatModelSize(spec.modelSize)} · rate ${formatTokenRate(spec.tokenRate)} · rings ${spec.rings ? 'on' : 'off'}`,
        ),
    );
}

function renderDebugSection(props: DebugTabProps): NativeElement {
  const { t, state, bundle, error, stressSurfacePaths, reducedMotion, onDispatch } = props;

  if (state.section === 'bodies') {
    return renderDebugShowcase({ t, spec: state.spec, bundle, error });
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
  if (state.section === 'live-sphere') {
    return renderDebugLiveSphere({
      t,
      state,
      currFramePath: props.liveCurrFramePath ?? null,
      prevFramePath: props.livePrevFramePath ?? null,
      glowOverlayPath: props.liveGlowOverlayPath ?? null,
      flatMapPath: props.liveFlatMapPath ?? null,
      telemetry: props.liveTelemetry ?? DEFAULT_LIVE_TELEMETRY,
      mapBuilding: props.liveMapBuilding ?? false,
      reducedMotion,
      onDispatch,
    });
  }
  return renderDebugStress({
    t,
    state,
    bundle,
    error,
    stressSurfacePaths,
    reducedMotion,
    onDispatch,
  });
}
