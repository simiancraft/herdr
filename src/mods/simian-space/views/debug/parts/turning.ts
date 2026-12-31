/**
 * Turning planet tab for the Debug screen: drives true periodic planet rotation
 * from baked equirectangular textures and cached sphere maps with cooperative sliced
 * baking, configurable revolution period (60/20/6 s), pipeline depth (1/2/3), steady
 * glow behind the disc, and fixed-width telemetry readouts.
 */

import { h_flex, v_flex } from 'gpui-base';
import type { Context, NativeElement } from 'gpui-kit';
import { div, image } from 'gpui-kit';
import type { DebugAction, DebugScreenState } from '../../../model/body/debug-state.ts';
import { formatFps, formatMs } from '../../../model/body/spec.ts';
import {
  getSvgPlanetDefinition,
  SVG_PLANET_SIZES,
  SVG_PLANET_WORLDS,
  type SvgPlanetAssetEntry,
  type SvgPlanetSizePx,
  TURNING_PERIOD_OPTIONS,
  TURNING_PIPELINE_DEPTHS,
  type TurningTelemetry,
} from '../../../model/body/svg-planet-adapter.ts';
import { badge } from '../../../ui/badge.ts';
import { card } from '../../../ui/card.ts';
import { panel } from '../../../ui/panel.ts';
import { segmentedProgress } from '../../../ui/progress.ts';
import { toggleChip } from '../../../ui/toggle.ts';
import { RULE, SPACE, TEXT_SIZE, type UiTokens } from '../../../ui/tokens.ts';

const CONTROL_LABEL_W = 86;
const FRAME_MIN_W = 196;
const FRAME_MIN_H = 112;
const FRAME_PAD_PX = 24;
const STAT_BAKE_W = 252;
const STAT_SPHERE_W = 268;
const STAT_SCRIPT_W = 140;
const STAT_RATES_W = 416;
const STAT_WAIT_W = 356;
const STAT_DISK_W = 204;

const EMPTY_TURNING_TELEMETRY: TurningTelemetry = {
  bakeWallMs: 0,
  bakeLongestSliceMs: 0,
  bakeCached: false,
  bakeProgress: 0,
  baking: false,
  frameScriptMs: 0,
  filesOnDisk: 0,
  phase: 0,
  perSize: {
    256: { loadedHz: 0, displayedHz: 0, rasterWaitMs: 0, sphereMs: 0, sphereCached: false },
    96: { loadedHz: 0, displayedHz: 0, rasterWaitMs: 0, sphereMs: 0, sphereCached: false },
    32: { loadedHz: 0, displayedHz: 0, rasterWaitMs: 0, sphereMs: 0, sphereCached: false },
  },
};

export interface DebugTurningProps {
  readonly t: UiTokens;
  readonly state: DebugScreenState;
  readonly svgPlanets: Readonly<Record<SvgPlanetSizePx, SvgPlanetAssetEntry>> | null;
  readonly turningDisplayedPaths?: Readonly<Record<SvgPlanetSizePx, string | null>>;
  readonly turningPendingPaths?: Readonly<Record<SvgPlanetSizePx, readonly string[]>>;
  readonly turningTelemetry?: TurningTelemetry;
  readonly error: string | null;
  readonly reducedMotion: boolean;
  readonly onDispatch: (action: DebugAction, cx: Context) => void;
  readonly onPendingLoaded?: (size: SvgPlanetSizePx, path: string, cx: Context) => void;
}

/** Renders the Turning tab controls, bake progress bar, readouts, and 256 / 96 / 32 px turning discs. */
export function renderDebugTurning(props: DebugTurningProps): NativeElement {
  const { t, state } = props;
  const worldDef = getSvgPlanetDefinition(state.svgWorld);
  const telemetry = props.turningTelemetry ?? EMPTY_TURNING_TELEMETRY;
  const active = state.turningPlaying && !props.reducedMotion;
  const modeSummary = props.reducedMotion
    ? 'Reduced motion · paused'
    : telemetry.baking
      ? `Baking 256x128 textures (${Math.round(telemetry.bakeProgress * 100)}%) · still preview held`
      : active
        ? `True baked rotation · ${state.turningPeriodSec}s rev · depth ${state.turningPipelineDepth} · steady glow`
        : 'Paused · baked textures cached on disk';

  return v_flex()
    .gap(SPACE.s12)
    .child(renderTurningControlsPanel(props))
    .child(renderBakeProgressPanel(t, worldDef.label, telemetry))
    .child(renderTelemetryRow(t, state, telemetry, active))
    .child(
      panel(t, {
        surface: 'dense',
        tone: 'neutral',
        padding: 'md',
        gap: 'md',
        headerZone: h_flex()
          .w_full()
          .justify_between()
          .items_center()
          .gap(SPACE.s8)
          .flex_wrap()
          .child(
            div()
              .text_size(TEXT_SIZE.caption)
              .font_semibold()
              .text_color(t.text)
              .child(`TURNING PLANET: ${worldDef.label.toUpperCase()} (256, 96, 32 PX)`),
          )
          .child(div().text_size(TEXT_SIZE.tag).text_color(t.textMuted).child(modeSummary)),
        contentZone: h_flex()
          .gap(SPACE.s10)
          .items_end()
          .flex_wrap()
          .children(SVG_PLANET_SIZES.map((size) => renderTurningCard(props, size))),
      }),
    );
}

function renderTurningControlsPanel(props: DebugTurningProps): NativeElement {
  const { t, state, onDispatch } = props;
  return panel(t, {
    surface: 'dense',
    tone: 'neutral',
    padding: 'md',
    gap: 'compact',
    itemZones: [
      controlRow(t, 'World', [
        ...SVG_PLANET_WORLDS.map((w) =>
          toggleChip(t, {
            id: `turning-world-${w.world}`,
            label: w.label,
            active: state.svgWorld === w.world,
            compact: true,
            onClick: (cx) => onDispatch({ type: 'set-svg-world', world: w.world }, cx),
          }),
        ),
        div().w(SPACE.s10),
        toggleChip(t, {
          id: 'turning-glow-toggle',
          label: state.svgGlowEnabled ? 'Glow: On' : 'Glow: Off',
          active: state.svgGlowEnabled,
          compact: true,
          tooltip: 'Static outer atmosphere glow behind the turning planet disc',
          onClick: (cx) => onDispatch({ type: 'toggle-svg-glow' }, cx),
        }),
        div().w(SPACE.s10),
        toggleChip(t, {
          id: 'turning-play-toggle',
          label: state.turningPlaying ? 'Turn: On' : 'Turn: Off',
          active: state.turningPlaying,
          compact: true,
          tooltip:
            'Start or pause baked rotation (removes motion frames on Off; keeps baked textures)',
          onClick: (cx) => onDispatch({ type: 'toggle-turning-playing' }, cx),
        }),
      ]),
      controlRow(t, 'Period', [
        ...TURNING_PERIOD_OPTIONS.map((periodSec) =>
          toggleChip(t, {
            id: `turning-period-${periodSec}`,
            label: `${periodSec} s`,
            active: state.turningPeriodSec === periodSec,
            compact: true,
            tooltip: `One full surface revolution every ${periodSec} seconds (clouds turn twice)`,
            onClick: (cx) => onDispatch({ type: 'set-turning-period', periodSec }, cx),
          }),
        ),
        div().w(SPACE.s12),
        div().text_size(TEXT_SIZE.caption).font_medium().text_color(t.textMuted).child('Pipeline:'),
        ...TURNING_PIPELINE_DEPTHS.map((depth) =>
          toggleChip(t, {
            id: `turning-depth-${depth}`,
            label: `Depth ${depth}`,
            active: state.turningPipelineDepth === depth,
            compact: true,
            tooltip: `Keep up to ${depth} pending frame(s) decoding in flight and promote in FIFO order`,
            onClick: (cx) => onDispatch({ type: 'set-turning-pipeline-depth', depth }, cx),
          }),
        ),
      ]),
    ],
  });
}

function renderBakeProgressPanel(
  t: UiTokens,
  worldLabel: string,
  telemetry: TurningTelemetry,
): NativeElement {
  const pct = Math.round(Math.max(0, Math.min(1, telemetry.bakeProgress)) * 100);
  const label = telemetry.baking
    ? `Baking ${worldLabel} textures in 5 ms slices...`
    : telemetry.bakeCached
      ? `${worldLabel} baked textures reused from disk`
      : telemetry.bakeWallMs > 0
        ? `${worldLabel} baked textures ready`
        : `${worldLabel} bake queued`;
  const valueLabel = telemetry.baking
    ? `${pct}% · ${formatMs(telemetry.bakeWallMs)} · max slice ${formatMs(telemetry.bakeLongestSliceMs)}`
    : telemetry.bakeCached
      ? '100% · disk cache hit (0 ms)'
      : telemetry.bakeWallMs > 0
        ? `100% · wall ${formatMs(telemetry.bakeWallMs)} · max slice ${formatMs(telemetry.bakeLongestSliceMs)}`
        : 'waiting';

  return panel(t, {
    surface: 'dense',
    tone: 'neutral',
    padding: 'sm',
    gap: 'compact',
    contentZone: segmentedProgress(t, {
      id: 'turning-bake-progress',
      segments: 20,
      filled: Math.round(Math.max(0, Math.min(1, telemetry.bakeProgress)) * 20),
      tone: telemetry.baking ? 'cyan' : 'success',
      size: 'sm',
      label,
      valueLabel,
    }),
  });
}

function renderTelemetryRow(
  t: UiTokens,
  state: DebugScreenState,
  telemetry: TurningTelemetry,
  active: boolean,
): NativeElement {
  const p256 = telemetry.perSize[256];
  const p96 = telemetry.perSize[96];
  const p32 = telemetry.perSize[32];

  const bakeLabel = telemetry.bakeCached
    ? 'Bake: disk cache (0.0 ms)'
    : `Bake ${formatMs(telemetry.bakeWallMs).padStart(7)} · slice ${formatMs(telemetry.bakeLongestSliceMs).padStart(5)}`;

  const sphereAllCached = p256.sphereCached && p96.sphereCached && p32.sphereCached;
  const sphereLabel = sphereAllCached
    ? 'Sphere: disk cache (0.0 ms)'
    : `Sphere ${formatMs(p256.sphereMs).padStart(6)} / ${formatMs(p96.sphereMs).padStart(5)} / ${formatMs(p32.sphereMs).padStart(5)}`;

  const scriptLabel = `Script ${formatMs(telemetry.frameScriptMs).padStart(5)}`;

  const ratesLabel = `Load/Disp 256:${formatFps(p256.loadedHz)}/${formatFps(p256.displayedHz)} · 96:${formatFps(p96.loadedHz)}/${formatFps(p96.displayedHz)} · 32:${formatFps(p32.loadedHz)}/${formatFps(p32.displayedHz)} Hz`;
  const waitLabel = `Wait 256:${formatMs(p256.rasterWaitMs).padStart(6)} · 96:${formatMs(p96.rasterWaitMs).padStart(6)} · 32:${formatMs(p32.rasterWaitMs).padStart(6)}`;
  const phasePct = `${Math.round(telemetry.phase * 100)}%`.padStart(4);
  const diskLabel = `Disk ${String(telemetry.filesOnDisk).padStart(3)} files · φ=${phasePct}`;

  return h_flex()
    .gap(SPACE.s6)
    .flex_wrap()
    .child(
      badge(t, {
        id: 'turning-stat-bake',
        tone: telemetry.baking ? 'warning' : 'neutral',
        label: bakeLabel,
      })
        .w(STAT_BAKE_W)
        .flex_shrink_0(),
    )
    .child(
      badge(t, {
        id: 'turning-stat-sphere',
        tone: 'neutral',
        label: sphereLabel,
      })
        .w(STAT_SPHERE_W)
        .flex_shrink_0(),
    )
    .child(
      badge(t, {
        id: 'turning-stat-script',
        tone: 'neutral',
        label: scriptLabel,
      })
        .w(STAT_SCRIPT_W)
        .flex_shrink_0(),
    )
    .child(
      badge(t, {
        id: 'turning-stat-rates',
        tone: active ? 'cyan' : 'idle',
        label: ratesLabel,
      })
        .w(STAT_RATES_W)
        .flex_shrink_0(),
    )
    .child(
      badge(t, {
        id: 'turning-stat-wait',
        tone: active ? 'warning' : 'neutral',
        label: waitLabel,
      })
        .w(STAT_WAIT_W)
        .flex_shrink_0(),
    )
    .child(
      badge(t, {
        id: 'turning-stat-disk',
        tone: 'neutral',
        label: `${diskLabel} · d${state.turningPipelineDepth}`,
      })
        .w(STAT_DISK_W)
        .flex_shrink_0(),
    );
}

function renderTurningCard(props: DebugTurningProps, size: SvgPlanetSizePx): NativeElement {
  const {
    t,
    state,
    svgPlanets,
    turningDisplayedPaths,
    turningPendingPaths,
    error,
    onPendingLoaded,
  } = props;
  const stillEntry = svgPlanets?.[size] ?? null;
  const displayedPath = turningDisplayedPaths?.[size] ?? stillEntry?.path ?? null;
  const pendingList = turningPendingPaths?.[size] ?? [];
  const glowPath = stillEntry?.glowPath ?? null;
  const stated = size / 2;
  const telemetry = props.turningTelemetry ?? EMPTY_TURNING_TELEMETRY;
  const st = telemetry.perSize[size];

  const sphereNote = st.sphereCached
    ? 'sphere: disk cache'
    : st.sphereMs > 0
      ? `sphere sliced: ${formatMs(st.sphereMs)}`
      : 'sphere: pending';
  const rateNote = `load ${formatFps(st.loadedHz)} · disp ${formatFps(st.displayedHz)} Hz · wait ${formatMs(st.rasterWaitMs)}`;

  return card(t, {
    id: `debug-turning-planet-${size}`,
    surface: 'panel',
    tone: 'neutral',
    fullWidth: false,
    align: 'center',
    padding: 'compact',
    gap: 'sm',
    headerZone: h_flex()
      .w_full()
      .justify_between()
      .gap(SPACE.s8)
      .child(div().text_size(TEXT_SIZE.body).font_semibold().text_color(t.text).child(`${size} px`))
      .child(
        div().text_size(TEXT_SIZE.tag).text_color(t.textDim).child(`stated ${stated}x${stated}`),
      ),
    contentZone: div()
      .flex()
      .items_center()
      .justify_center()
      .w(Math.max(size + FRAME_PAD_PX, FRAME_MIN_W))
      .h(Math.max(size + FRAME_PAD_PX, FRAME_MIN_H))
      .bg(t.canvasBg)
      .border(RULE.hairline)
      .border_color(t.hairline)
      .child(
        displayedPath !== null
          ? div()
              .id(`turning-planet-stack-${size}`)
              .relative()
              .w(size)
              .h(size)
              .when(state.svgGlowEnabled && glowPath !== null, (el) =>
                el.child(
                  image(glowPath ?? '')
                    .id(`turning-planet-glow-${size}`)
                    .absolute()
                    .top(SPACE.s0)
                    .left(SPACE.s0)
                    .w(size)
                    .h(size),
                ),
              )
              .children(
                pendingList
                  .filter((p) => p !== displayedPath)
                  .map((pendingPath) =>
                    div()
                      .id(`turning-planet-preload-${size}-${pendingPath}`)
                      .absolute()
                      .top(size / 4)
                      .left(size / 4)
                      .on_size_change((sz, cx) => {
                        if (sz.width > 0) {
                          onPendingLoaded?.(size, pendingPath, cx);
                        }
                      })
                      .child(image(pendingPath)),
                  ),
              )
              .child(
                image(displayedPath)
                  .id(`turning-planet-disc-${size}`)
                  .absolute()
                  .top(SPACE.s0)
                  .left(SPACE.s0)
                  .w(size)
                  .h(size),
              )
          : div()
              .text_size(TEXT_SIZE.tag)
              .text_color(t.textDim)
              .child(error !== null ? 'bake failed' : 'preparing preview...'),
      ),
    footerZone: v_flex()
      .w_full()
      .gap(SPACE.s2)
      .child(div().text_size(TEXT_SIZE.mini).text_color(t.textMuted).child(rateNote))
      .child(div().text_size(TEXT_SIZE.mini).text_color(t.textDim).child(sphereNote)),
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
