/**
 * Debug screen tab "1. SVG planet": displays runtime-generated SVG filter-graph planets
 * at 256, 96, and 32 px beside the still computed-pixel body at the same sizes.
 */

import { h_flex, v_flex } from 'gpui-base';
import type { NativeElement } from 'gpui-kit';
import { div, image } from 'gpui-kit';
import { generatedBody } from '../../../bodies/generated-body.ts';
import {
  formatKb,
  formatMs,
  type GeneratedBodyBundle,
  type GeneratedBodySpec,
} from '../../../model/body/spec.ts';
import {
  SVG_PLANET_SIZES,
  type SvgPlanetAssetEntry,
  type SvgPlanetSizePx,
} from '../../../model/body/svg-planet-adapter.ts';
import { card } from '../../../ui/card.ts';
import { panel } from '../../../ui/panel.ts';
import { sectionEyebrow } from '../../../ui/section.ts';
import { RULE, SPACE, TEXT_SIZE, type UiTokens } from '../../../ui/tokens.ts';

const FRAME_PAD_PX = 12;
const FRAME_MIN_W = 148;
const FRAME_MIN_H = 72;

export interface DebugSvgPlanetProps {
  readonly t: UiTokens;
  readonly spec: GeneratedBodySpec;
  readonly svgPlanets: Readonly<Record<SvgPlanetSizePx, SvgPlanetAssetEntry>> | null;
  readonly bundle: GeneratedBodyBundle | null;
  readonly error: string | null;
}

/** Renders runtime-generated SVG planets at 256, 96, and 32 px beside still computed bodies. */
export function renderDebugSvgPlanet(props: DebugSvgPlanetProps): NativeElement {
  const { t, spec, svgPlanets, bundle, error } = props;

  return v_flex()
    .w_full()
    .gap(SPACE.s12)
    .child(
      panel(t, {
        surface: 'dense',
        tone: 'neutral',
        padding: 'md',
        gap: 'compact',
        headerZone: sectionEyebrow(
          t,
          'Generated SVG filter-graph planet (256, 96, 32 px)',
          'Runtime generated via renderPlanet(host) · written once per (definition, size) under data/',
        ),
        contentZone: h_flex()
          .gap(SPACE.s12)
          .items_end()
          .flex_wrap()
          .children(
            SVG_PLANET_SIZES.map((size) =>
              renderSvgCard(t, svgPlanets?.[size] ?? null, size, error),
            ),
          ),
      }),
    )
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
            SVG_PLANET_SIZES.map((size) => renderComputedCard(t, spec, bundle, error, size)),
          ),
      }),
    );
}

function renderSvgCard(
  t: UiTokens,
  entry: SvgPlanetAssetEntry | null,
  size: SvgPlanetSizePx,
  error: string | null,
): NativeElement {
  const stated = size / 2;
  const statsLine =
    entry !== null
      ? `gen ${formatMs(entry.generateMs)} · ${formatKb(entry.bytes)}`
      : error !== null
        ? 'failed'
        : 'generating...';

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
        entry !== null
          ? image(entry.path).w(size).h(size)
          : div()
              .text_size(TEXT_SIZE.tag)
              .text_color(t.textDim)
              .child(error !== null ? 'generation failed' : 'generating...'),
      ),
    footerZone: v_flex()
      .w_full()
      .gap(SPACE.s2)
      .child(div().text_size(TEXT_SIZE.tag).text_color(t.textMuted).child(statsLine))
      .child(
        div()
          .text_size(TEXT_SIZE.mini)
          .text_color(t.textDim)
          .child('raster to screen: not observable'),
      ),
  });
}

function renderComputedCard(
  t: UiTokens,
  spec: GeneratedBodySpec,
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
