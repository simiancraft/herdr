/**
 * Debug screen tab "1. SVG planet": displays the shipped host-corrected SVG filter-graph
 * reference planet at 256, 96, and 32 px beside the still computed-pixel body at the same sizes.
 * Kept intentionally thin so the procedural SVG planet generator can replace the shipped files.
 */

import { h_flex, v_flex } from 'gpui-base';
import type { NativeElement } from 'gpui-kit';
import { div, image } from 'gpui-kit';
import { generatedBody } from '../../../bodies/generated-body.ts';
import { SVG_PLANET_ASSETS } from '../../../model/assets.ts';
import {
  formatKb,
  formatMs,
  type GeneratedBodyBundle,
  type GeneratedBodySpec,
} from '../../../model/body/spec.ts';
import { card } from '../../../ui/card.ts';
import { panel } from '../../../ui/panel.ts';
import { sectionEyebrow } from '../../../ui/section.ts';
import { RULE, SPACE, TEXT_SIZE, type UiTokens } from '../../../ui/tokens.ts';

type SvgPlanetSizePx = 256 | 96 | 32;

const SVG_PLANET_SIZES: readonly SvgPlanetSizePx[] = [256, 96, 32];
const FRAME_PAD_PX = 12;
const FRAME_MIN_W = 88;
const FRAME_MIN_H = 72;

export interface DebugSvgPlanetProps {
  readonly t: UiTokens;
  readonly spec: GeneratedBodySpec;
  readonly bundle: GeneratedBodyBundle | null;
  readonly error: string | null;
}

/** Renders the SVG planet reference at 256, 96, and 32 px beside the still computed body. */
export function renderDebugSvgPlanet(props: DebugSvgPlanetProps): NativeElement {
  const { t, spec, bundle, error } = props;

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
          'SVG filter-graph planet (256, 96, 32 px)',
          'Shipped reference assets · sqrt displacement scale · 1:1 host raster (stated size = drawn / 2)',
        ),
        contentZone: h_flex()
          .gap(SPACE.s12)
          .items_end()
          .flex_wrap()
          .children(SVG_PLANET_SIZES.map((size) => renderSvgCard(t, size))),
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
          'Current script-rendered pixel body at the same sizes for direct visual comparison',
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

function renderSvgCard(t: UiTokens, size: SvgPlanetSizePx): NativeElement {
  const stated = size / 2;
  const assetPath = SVG_PLANET_ASSETS[size];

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
      .child(image(assetPath).w(size).h(size)),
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
