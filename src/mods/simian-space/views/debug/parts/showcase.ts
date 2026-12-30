/**
 * Computed-pixel body showcase across 16, 32, 96, and 256 px plus a dedicated row for
 * designed "Not reported" states (context and model size).
 */

import { h_flex, v_flex } from 'gpui-base';
import type { NativeElement } from 'gpui-kit';
import { div } from 'gpui-kit';
import { generatedBody } from '../../../bodies/generated-body.ts';
import {
  GENERATED_BODY_SIZES,
  type GeneratedBodyBundle,
  type GeneratedBodySizePx,
  type GeneratedBodySpec,
} from '../../../model/body/spec.ts';
import { card } from '../../../ui/card.ts';
import { panel } from '../../../ui/panel.ts';
import { sectionEyebrow } from '../../../ui/section.ts';
import { RULE, SPACE, TEXT_SIZE, type UiTokens } from '../../../ui/tokens.ts';

const SIZE_FRAME_PAD = 12;
const SIZE_FRAME_MIN_W = 88;
const SIZE_FRAME_MIN_H = 72;
const NOT_REPORTED_SIZE: GeneratedBodySizePx = 96;
const NOT_REPORTED_CARD_MIN_W = 162;
const NOT_REPORTED_FRAME_W = 112;
const NOT_REPORTED_FRAME_H = 104;

export interface DebugShowcaseProps {
  readonly t: UiTokens;
  readonly spec: GeneratedBodySpec;
  readonly bundle: GeneratedBodyBundle | null;
  readonly error: string | null;
}

interface NotReportedCase {
  readonly id: string;
  readonly title: string;
  readonly detail: string;
  readonly spec: GeneratedBodySpec;
}

/** Renders the 4-size computed-pixel strip and the 5-card "Not reported" showcase row. */
export function renderDebugShowcase(props: DebugShowcaseProps): NativeElement {
  const { t, spec, bundle, error } = props;
  const sizeCards = [...GENERATED_BODY_SIZES]
    .reverse()
    .map((size) => renderSizeCard(t, spec, bundle, error, size));
  const notReportedCards = buildNotReportedCases(spec).map((item) =>
    renderNotReportedCard(t, item, bundle, error),
  );

  return v_flex()
    .gap(SPACE.s12)
    .child(
      panel(t, {
        surface: 'dense',
        tone: 'neutral',
        padding: 'md',
        gap: 'compact',
        headerZone: sectionEyebrow(
          t,
          'Computed-pixel body (16, 32, 96, 256 px)',
          'Fixed upper-left light · separate cloud PNGs',
        ),
        contentZone: h_flex().gap(SPACE.s10).items_end().flex_wrap().children(sizeCards),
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
          "Designed 'Not reported' states (96 px)",
          'Missing data stays distinct from healthy defaults',
        ),
        contentZone: h_flex().gap(SPACE.s10).flex_wrap().children(notReportedCards),
      }),
    );
}

function renderSizeCard(
  t: UiTokens,
  spec: GeneratedBodySpec,
  bundle: GeneratedBodyBundle | null,
  error: string | null,
  size: GeneratedBodySizePx,
): NativeElement {
  const timing = bundle?.timings.find((entry) => entry.size === size) ?? null;
  const costText =
    error !== null
      ? 'failed'
      : timing !== null
        ? `surf ${formatMs(timing.surfaceMs)} · cld ${formatMs(timing.cloudMs)} · ${formatKb(timing.totalBytes)}`
        : 'generating...';

  return card(t, {
    id: `debug-size-${size}`,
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
      .w(Math.max(size + SIZE_FRAME_PAD, SIZE_FRAME_MIN_W))
      .h(Math.max(size + SIZE_FRAME_PAD, SIZE_FRAME_MIN_H))
      .bg(t.canvasBg)
      .border(RULE.hairline)
      .border_color(t.hairline)
      .child(
        generatedBody(
          t,
          { ...spec, size },
          {
            pixels: bundle?.pixels[size] ?? null,
            failureReason: error,
            animateClouds: true,
          },
        ),
      ),
  });
}

function renderNotReportedCard(
  t: UiTokens,
  item: NotReportedCase,
  bundle: GeneratedBodyBundle | null,
  error: string | null,
): NativeElement {
  return card(t, {
    id: item.id,
    surface: 'panel',
    tone: 'neutral',
    fullWidth: false,
    align: 'center',
    minWidth: NOT_REPORTED_CARD_MIN_W,
    padding: 'sm',
    gap: 'tight',
    headerZone: div()
      .text_size(TEXT_SIZE.compact)
      .font_semibold()
      .text_color(t.text)
      .child(item.title),
    contentZone: div()
      .flex()
      .items_center()
      .justify_center()
      .w(NOT_REPORTED_FRAME_W)
      .h(NOT_REPORTED_FRAME_H)
      .bg(t.canvasBg)
      .border(RULE.hairline)
      .border_color(t.hairline)
      .child(
        generatedBody(t, item.spec, {
          pixels: bundle?.pixels[NOT_REPORTED_SIZE] ?? null,
          failureReason: error,
        }),
      ),
    footerZone: div().text_size(TEXT_SIZE.tag).text_color(t.textDim).child(item.detail),
  });
}

function buildNotReportedCases(spec: GeneratedBodySpec): readonly NotReportedCase[] {
  return [
    {
      id: 'debug-nr-baseline',
      title: 'Reported baseline',
      detail: 'Context 40% · Large model',
      spec: { ...spec, size: NOT_REPORTED_SIZE, contextShare: 0.4, modelSize: 'large' },
    },
    {
      id: 'debug-nr-clear',
      title: 'Context 0% (clear)',
      detail: 'Clear sky, no telemetry band',
      spec: { ...spec, size: NOT_REPORTED_SIZE, contextShare: 0, modelSize: 'large' },
    },
    {
      id: 'debug-nr-context',
      title: 'Context: Not reported',
      detail: 'Dashed equatorial band',
      spec: { ...spec, size: NOT_REPORTED_SIZE, contextShare: null, modelSize: 'large' },
    },
    {
      id: 'debug-nr-model',
      title: 'Model size: Not reported',
      detail: 'Neutral size + dashed caliper',
      spec: { ...spec, size: NOT_REPORTED_SIZE, contextShare: 0.4, modelSize: null },
    },
    {
      id: 'debug-nr-both',
      title: 'Context + Model: Not reported',
      detail: 'Both cues legible together',
      spec: { ...spec, size: NOT_REPORTED_SIZE, contextShare: null, modelSize: null },
    },
  ];
}

function formatMs(ms: number): string {
  return `${ms.toFixed(ms >= 10 ? 1 : 2)} ms`;
}

function formatKb(bytes: number): string {
  return `${(bytes / 1024).toFixed(1)} KB`;
}
