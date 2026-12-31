/**
 * Debug screen tab "1. SVG planet": displays runtime-generated SVG filter-graph worlds
 * (Pelagos, Sirocco, Nacre, Vesper) with a separate steady outer glow layer, optional
 * periodic surface and cloud rotation, fixed-width averaged
 * readouts, and the still computed-pixel body comparison row.
 */

import { h_flex, v_flex } from 'gpui-base';
import type { Context, NativeElement } from 'gpui-kit';
import { div, image } from 'gpui-kit';
import { generatedBody } from '../../../bodies/generated-body.ts';
import type { DebugAction, DebugScreenState } from '../../../model/body/debug-state.ts';
import {
  formatFps,
  formatKb,
  formatMs,
  type GeneratedBodyBundle,
} from '../../../model/body/spec.ts';
import {
  computeSvgMotionKinematics,
  getSvgPlanetDefinition,
  SVG_PLANET_SIZES,
  SVG_PLANET_WORLDS,
  SVG_SEEDED_PAGE_SIZE,
  SVG_SEEDED_TILE_SIZE_PX,
  SVG_TURN_SECONDS,
  SVG_WEATHER_RATE_OPTIONS,
  SVG_WEATHER_SPEED_OPTIONS,
  type SvgPlanetAssetEntry,
  type SvgPlanetSizePx,
  type SvgSeededPageResult,
  type SvgWeatherTelemetry,
} from '../../../model/body/svg-planet-adapter.ts';
import { badge } from '../../../ui/badge.ts';
import { card } from '../../../ui/card.ts';
import { panel } from '../../../ui/panel.ts';
import { sectionEyebrow } from '../../../ui/section.ts';
import { numericStepper } from '../../../ui/stepper.ts';
import { toggleChip } from '../../../ui/toggle.ts';
import { RULE, SPACE, TEXT_SIZE, type UiTokens } from '../../../ui/tokens.ts';

const FRAME_PAD_PX = 12;
const FRAME_MIN_W = 196;
const FRAME_MIN_H = 72;
const SEEDED_TILE_BOX = 104;
const CONTROL_LABEL_W = 84;
const STAT_GEN_W = 248;
const STAT_RATES_W = 432;
const STAT_WAIT_W = 412;
const STAT_DISK_W = 244;

export interface DebugSvgPlanetProps {
  readonly t: UiTokens;
  readonly state: DebugScreenState;
  readonly svgPlanets: Readonly<Record<SvgPlanetSizePx, SvgPlanetAssetEntry>> | null;
  readonly svgSeededPage?: SvgSeededPageResult | null;
  readonly svgDisplayedPaths?: Readonly<Record<SvgPlanetSizePx, string | null>>;
  readonly svgPendingPaths?: Readonly<Record<SvgPlanetSizePx, readonly string[]>>;
  readonly svgTelemetry?: SvgWeatherTelemetry;
  readonly bundle: GeneratedBodyBundle | null;
  readonly error: string | null;
  readonly reducedMotion: boolean;
  readonly onDispatch: (action: DebugAction, cx: Context) => void;
  readonly onPendingLoaded?: (size: SvgPlanetSizePx, path: string, cx: Context) => void;
}

/** Renders the four generated worlds, steady glow layer, weather motion controls, and readouts. */
export function renderDebugSvgPlanet(props: DebugSvgPlanetProps): NativeElement {
  const { t, state, bundle, error, reducedMotion } = props;
  const worldDef = getSvgPlanetDefinition(state.svgWorld);

  return v_flex()
    .w_full()
    .gap(SPACE.s12)
    .child(renderSvgPlanetControls(props))
    .child(renderSvgReadoutStrip(props))
    .child(
      panel(t, {
        surface: 'dense',
        tone: 'neutral',
        padding: 'md',
        gap: 'compact',
        headerZone: sectionEyebrow(
          t,
          `Generated SVG planet: ${worldDef.label} (256, 96, 32 px)`,
          state.svgWeatherMoving && !reducedMotion
            ? props.svgDisplayedPaths?.[256] == null && props.svgTelemetry
              ? `Preparing rotation · texture bake ${Math.round(props.svgTelemetry.progress * 100)}% · holding preview`
              : `One turn every ${SVG_TURN_SECONDS / state.svgWeatherSpeed} s · low and high clouds turn twice and three times · steady light`
            : props.svgDisplayedPaths?.[256]
              ? 'Paused · last rotation frame held'
              : props.svgPlanets?.[256].path.includes('/still-')
                ? 'Cached rotating surface · phase zero'
                : 'Runtime generated via renderPlanet(host) · steady glow cached once per (world, size)',
        ),
        contentZone: h_flex()
          .gap(SPACE.s12)
          .items_end()
          .flex_wrap()
          .children(SVG_PLANET_SIZES.map((size) => renderSvgCard(props, size))),
      }),
    )
    .child(renderSeededWorldsPanel(props))
    .child(
      panel(t, {
        surface: 'dense',
        tone: 'neutral',
        padding: 'md',
        gap: 'compact',
        headerZone: sectionEyebrow(
          t,
          'Still computed body comparison (256, 96, 32 px)',
          'Script-rendered pixel body at the same sizes for direct visual comparison',
        ),
        contentZone: h_flex()
          .gap(SPACE.s12)
          .items_end()
          .flex_wrap()
          .children(
            SVG_PLANET_SIZES.map((size) => renderComputedCard(t, state.spec, bundle, error, size)),
          ),
      }),
    );
}

function renderSvgPlanetControls(props: DebugSvgPlanetProps): NativeElement {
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
      controlRow(t, 'World', [
        ...SVG_PLANET_WORLDS.map((def) =>
          chip(`svg-world-${def.world}`, def.label, state.svgWorld === def.world, {
            type: 'set-svg-world',
            world: def.world,
          }),
        ),
        div().w(SPACE.s10),
        chip(
          'svg-toggle-glow',
          state.svgGlowEnabled ? 'Glow: On' : 'Glow: Off',
          state.svgGlowEnabled,
          { type: 'toggle-svg-glow' },
          'Separate static outer atmosphere halo drawn once per (world, size) behind the planet disc',
        ),
        div().w(SPACE.s10),
        div().text_size(TEXT_SIZE.caption).font_medium().text_color(t.textMuted).child('Rotation'),
        chip('svg-weather-still', 'Still', !state.svgWeatherMoving, {
          type: 'set-svg-weather-moving',
          moving: false,
        }),
        chip(
          'svg-weather-moving',
          'Moving',
          state.svgWeatherMoving,
          { type: 'set-svg-weather-moving', moving: true },
          'Turn the surface and clouds together under fixed lighting',
        ),
      ]),
      controlRow(
        t,
        'Step rate',
        SVG_PLANET_SIZES.flatMap((size, idx) => [
          ...(idx > 0 ? [div().w(SPACE.s8)] : []),
          div()
            .text_size(TEXT_SIZE.caption)
            .font_medium()
            .text_color(t.textMuted)
            .child(`${size} px:`),
          ...SVG_WEATHER_RATE_OPTIONS[size].map((rateHz) =>
            chip(
              `svg-rate-${size}-${String(rateHz).replace('.', '_')}`,
              `${rateHz} Hz`,
              state.svgWeatherRates[size] === rateHz,
              { type: 'set-svg-weather-rate', size, rateHz },
              `Target ${rateHz} frames/sec at ${size} px`,
            ),
          ),
        ]),
      ),
      renderSpeedRow(props, chip),
    ],
  });
}

function renderSpeedRow(
  props: DebugSvgPlanetProps,
  chip: (
    id: string,
    label: string,
    active: boolean,
    action: DebugAction,
    tip?: string,
  ) => NativeElement,
): NativeElement {
  const { t, state, reducedMotion } = props;
  const telemetry = props.svgTelemetry;
  const moving = state.svgWeatherMoving && !reducedMotion;

  const summaryParts = SVG_PLANET_SIZES.map((size) => {
    const sizeStats = telemetry?.perSize[size];
    const effectiveHz =
      moving && (sizeStats?.displayedHz ?? 0) > 0
        ? (sizeStats?.displayedHz ?? 0)
        : state.svgWeatherRates[size];
    const kin = computeSvgMotionKinematics(size, state.svgWeatherSpeed, effectiveHz);
    return `${size}: ${formatPx(kin.pxPerSec)} px/s (${formatPx(kin.pxPerStep)} px/step)`;
  });

  return controlRow(t, 'Speed', [
    ...SVG_WEATHER_SPEED_OPTIONS.map((speed) =>
      chip(
        `svg-speed-${speed}`,
        `x${speed}`,
        state.svgWeatherSpeed === speed,
        { type: 'set-svg-weather-speed', speed },
        `One revolution every ${SVG_TURN_SECONDS / speed} seconds`,
      ),
    ),
    div().w(SPACE.s8),
    div()
      .id('svg-speed-kinematics')
      .text_size(TEXT_SIZE.tag)
      .text_color(t.textMuted)
      .child(summaryParts.join(' · ')),
  ]);
}

function formatPx(value: number): string {
  return value.toFixed(1).padStart(4, ' ');
}

function renderSvgReadoutStrip(props: DebugSvgPlanetProps): NativeElement {
  const { t, state, reducedMotion } = props;
  const telemetry = props.svgTelemetry;
  const moving = state.svgWeatherMoving && !reducedMotion;
  const r256 = telemetry?.perSize[256];
  const r96 = telemetry?.perSize[96];
  const r32 = telemetry?.perSize[32];

  const ratesLabel = moving
    ? `Actual / target Hz · ${SVG_PLANET_SIZES.map((size) => `${size}: ${formatFps(telemetry?.perSize[size].displayedHz ?? 0).trim()}/${state.svgWeatherRates[size]}`).join(' · ')}`
    : `Still · targets ${formatFps(state.svgWeatherRates[256])} / ${formatFps(state.svgWeatherRates[96])} / ${formatFps(state.svgWeatherRates[32])} Hz`;

  const waitLabel = moving
    ? `Raster wait 256: ${formatMs(r256?.rasterWaitMs ?? 0)} · 96: ${formatMs(r96?.rasterWaitMs ?? 0)} · 32: ${formatMs(r32?.rasterWaitMs ?? 0)}`
    : 'Raster wait: idle (measured write -> on_size_change when moving)';

  const phase = Math.floor((telemetry?.phase ?? 0) * 360);
  const filesStr = `${String(telemetry?.filesOnDisk ?? 0).padStart(2, ' ')} files`;

  return h_flex()
    .w_full()
    .gap(SPACE.s8)
    .items_center()
    .flex_wrap()
    .child(
      badge(t, {
        id: 'svg-stat-gen',
        tone: moving ? 'success' : 'neutral',
        label: `Gen ${formatMs(telemetry?.genMs ?? 0)} · Write ${formatMs(telemetry?.writeMs ?? 0)}`,
      })
        .w(STAT_GEN_W)
        .flex_shrink_0(),
    )
    .child(
      badge(t, {
        id: 'svg-stat-rates',
        tone: moving ? 'cyan' : 'idle',
        label: ratesLabel,
      })
        .w(STAT_RATES_W)
        .flex_shrink_0(),
    )
    .child(
      badge(t, {
        id: 'svg-stat-wait',
        tone: moving ? 'warning' : 'neutral',
        label: waitLabel,
      })
        .w(STAT_WAIT_W)
        .flex_shrink_0(),
    )
    .child(
      badge(t, {
        id: 'svg-stat-disk',
        tone: 'neutral',
        label: `Disk ${filesStr} · ${phase}° (x${state.svgWeatherSpeed})`,
      })
        .w(STAT_DISK_W)
        .flex_shrink_0(),
    );
}

function renderSvgCard(props: DebugSvgPlanetProps, size: SvgPlanetSizePx): NativeElement {
  const { t, state, svgPlanets, svgDisplayedPaths, svgPendingPaths, error, onPendingLoaded } =
    props;
  const entry = svgPlanets?.[size] ?? null;
  const displayedPath = svgDisplayedPaths?.[size] ?? entry?.path ?? null;
  const pending = svgPendingPaths?.[size] ?? [];
  const glowPath = entry?.glowPath ?? null;
  const stated = size / 2;
  const telemetry = props.svgTelemetry;
  const sizeRates = telemetry?.perSize[size];

  const moving = state.svgWeatherMoving && !props.reducedMotion;
  const effectiveHz =
    moving && (sizeRates?.displayedHz ?? 0) > 0
      ? (sizeRates?.displayedHz ?? 0)
      : state.svgWeatherRates[size];
  const kin = computeSvgMotionKinematics(size, state.svgWeatherSpeed, effectiveHz);

  const statsLine = props.svgDisplayedPaths?.[size]
    ? 'Periodic surface and cloud layers'
    : entry !== null
      ? `gen ${formatMs(entry.generateMs)} · ${formatKb(entry.bytes)}`
      : error !== null
        ? 'failed'
        : 'generating...';

  const statusLine = moving
    ? `${formatFps(sizeRates?.displayedHz ?? 0).trim()} actual · ${state.svgWeatherRates[size]} target Hz`
    : 'raster to screen: not observable';

  const motionLine = `Peak ${formatPx(kin.pxPerSec)} px/s · ${formatPx(kin.pxPerStep)} px/step`;

  return card(t, {
    id: `debug-svg-planet-${size}`,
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
              .id(`svg-planet-stack-${size}`)
              .relative()
              .w(size)
              .h(size)
              .when(state.svgGlowEnabled && glowPath !== null, (el) =>
                el.child(
                  image(glowPath ?? '')
                    .id(`svg-planet-glow-${size}`)
                    .absolute()
                    .top(SPACE.s0)
                    .left(SPACE.s0)
                    .w(size)
                    .h(size),
                ),
              )
              .children(
                pending
                  .filter((path) => path !== displayedPath)
                  .map((pendingPath) =>
                    div()
                      .id(`svg-planet-preload-${size}-${pendingPath}`)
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
                  .id(`svg-planet-disc-${size}`)
                  .absolute()
                  .top(SPACE.s0)
                  .left(SPACE.s0)
                  .w(size)
                  .h(size),
              )
          : div()
              .text_size(TEXT_SIZE.tag)
              .text_color(t.textDim)
              .child(error !== null ? 'generation failed' : 'generating...'),
      ),
    footerZone: v_flex()
      .w_full()
      .gap(SPACE.s2)
      .child(div().text_size(TEXT_SIZE.tag).text_color(t.textMuted).child(statsLine))
      .child(div().text_size(TEXT_SIZE.mini).text_color(t.textDim).child(statusLine))
      .child(div().text_size(TEXT_SIZE.mini).text_color(t.textDim).child(motionLine)),
  });
}

function renderSeededWorldsPanel(props: DebugSvgPlanetProps): NativeElement {
  const { t, state, svgSeededPage, onDispatch } = props;
  const start = state.svgSeedPageStart;
  const end = start + SVG_SEEDED_PAGE_SIZE - 1;
  const summary =
    svgSeededPage !== null && svgSeededPage !== undefined && svgSeededPage.startSeed === start
      ? `gen ${formatMs(svgSeededPage.totalGenerateMs)} · ${formatKb(svgSeededPage.totalBytes)} · still pictures via worldFor(seed)`
      : 'Generating 12 seeded worlds at 96 px...';

  const tiles =
    svgSeededPage !== null && svgSeededPage !== undefined && svgSeededPage.startSeed === start
      ? svgSeededPage.entries.map((entry) => renderSeededTile(t, entry, state.svgGlowEnabled))
      : [
          div()
            .text_size(TEXT_SIZE.compact)
            .text_color(t.textDim)
            .child('Generating 12 seeded worlds at 96 px...'),
        ];

  return panel(t, {
    surface: 'dense',
    tone: 'neutral',
    padding: 'md',
    gap: 'compact',
    headerZone: h_flex()
      .w_full()
      .justify_between()
      .items_center()
      .gap(SPACE.s8)
      .flex_wrap()
      .child(
        v_flex()
          .gap(SPACE.s2)
          .child(
            div()
              .text_size(TEXT_SIZE.caption)
              .font_semibold()
              .text_color(t.text)
              .child(`SEEDED WORLDS (SEEDS #${start}..#${end} @ ${SVG_SEEDED_TILE_SIZE_PX} PX)`),
          )
          .child(div().text_size(TEXT_SIZE.tag).text_color(t.textMuted).child(summary)),
      )
      .child(
        numericStepper(t, {
          id: 'svg-seeded-stepper',
          decId: 'svg-seeded-prev',
          incId: 'svg-seeded-next',
          valueId: 'svg-seeded-range',
          valueLabel: `#${start}..#${end}`,
          decrementLabel: '-12',
          incrementLabel: '+12',
          size: 'sm',
          tone: 'neutral',
          onDecrement: (cx) => onDispatch({ type: 'step-svg-seed-page', delta: -12 }, cx),
          onIncrement: (cx) => onDispatch({ type: 'step-svg-seed-page', delta: 12 }, cx),
        }),
      ),
    contentZone: h_flex().id('debug-svg-seeded-grid').gap(SPACE.s8).flex_wrap().children(tiles),
  });
}

function renderSeededTile(
  t: UiTokens,
  entry: SvgPlanetAssetEntry,
  glowEnabled: boolean,
): NativeElement {
  return v_flex()
    .id(`svg-seeded-tile-${entry.key}`)
    .items_center()
    .gap(SPACE.s4)
    .p(SPACE.s6)
    .bg(t.cardBg)
    .border(RULE.hairline)
    .border_color(t.hairline)
    .child(
      div()
        .w(SEEDED_TILE_BOX)
        .h(SEEDED_TILE_BOX)
        .bg(t.canvasBg)
        .flex()
        .items_center()
        .justify_center()
        .child(
          div()
            .relative()
            .w(SVG_SEEDED_TILE_SIZE_PX)
            .h(SVG_SEEDED_TILE_SIZE_PX)
            .when(glowEnabled && entry.glowPath.length > 0, (el) =>
              el.child(
                image(entry.glowPath)
                  .absolute()
                  .top(SPACE.s0)
                  .left(SPACE.s0)
                  .w(SVG_SEEDED_TILE_SIZE_PX)
                  .h(SVG_SEEDED_TILE_SIZE_PX),
              ),
            )
            .child(
              image(entry.path)
                .absolute()
                .top(SPACE.s0)
                .left(SPACE.s0)
                .w(SVG_SEEDED_TILE_SIZE_PX)
                .h(SVG_SEEDED_TILE_SIZE_PX),
            ),
        ),
    )
    .child(
      div()
        .text_size(TEXT_SIZE.mini)
        .text_color(t.textMuted)
        .whitespace_nowrap()
        .child(entry.label),
    );
}

function renderComputedCard(
  t: UiTokens,
  spec: DebugScreenState['spec'],
  bundle: GeneratedBodyBundle | null,
  error: string | null,
  size: SvgPlanetSizePx,
): NativeElement {
  const timing = bundle?.timings.find((entry) => entry.size === size) ?? null;
  const costText =
    error !== null
      ? 'failed'
      : timing !== null
        ? `surf ${formatMs(timing.surfaceMs)} · cld ${formatMs(timing.cloudMs)} · ${formatKb(timing.totalBytes)}`
        : 'generating...';

  return card(t, {
    id: `debug-computed-compare-${size}`,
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
      .child(div().text_size(TEXT_SIZE.tag).text_color(t.textDim).child(costText)),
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
        generatedBody(
          t,
          { ...spec, size, role: 'planet' },
          {
            pixels: bundle?.pixels[size] ?? null,
            failureReason: error,
          },
        ),
      ),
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
