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
  type GeneratedBodySpec,
} from '../../../model/body/spec.ts';
import { sectionEyebrow } from '../../../ui/section.ts';
import { RULE, SPACE, TEXT_SIZE, type UiTokens } from '../../../ui/tokens.ts';

function formatMs(ms: number): string {
  return `${ms.toFixed(ms >= 10 ? 1 : 2)} ms`;
}

function formatKb(bytes: number): string {
  return `${(bytes / 1024).toFixed(1)} KB`;
}

export interface DebugShowcaseProps {
  readonly t: UiTokens;
  readonly spec: GeneratedBodySpec;
  readonly bundle: GeneratedBodyBundle | null;
}

/** Renders the 4-size computed-pixel strip and the 5-card "Not reported" showcase row. */
export function renderDebugShowcase(props: DebugShowcaseProps): NativeElement {
  const { t, spec, bundle } = props;

  const sizeCards = [...GENERATED_BODY_SIZES].reverse().map((size) => {
    const timing = bundle?.timings.find((entry) => entry.size === size) ?? null;
    const costText =
      timing !== null
        ? `surf ${formatMs(timing.surfaceMs)} · cld ${formatMs(timing.cloudMs)} · ${formatKb(timing.totalBytes)}`
        : 'generating...';

    return v_flex()
      .id(`debug-size-${size}`)
      .items_center()
      .gap(SPACE.s6)
      .p(SPACE.s10)
      .bg(t.panelBg)
      .border(RULE.hairline)
      .border_color(t.hairline)
      .child(
        h_flex()
          .w_full()
          .justify_between()
          .gap(SPACE.s8)
          .child(
            div().text_size(TEXT_SIZE.body).font_semibold().text_color(t.text).child(`${size} px`),
          )
          .child(div().text_size(TEXT_SIZE.tag).text_color(t.textDim).child(costText)),
      )
      .child(
        div()
          .flex()
          .items_center()
          .justify_center()
          .w(Math.max(size + 12, 88))
          .h(Math.max(size + 12, 72))
          .bg(t.canvasBg)
          .border(RULE.hairline)
          .border_color(t.hairline)
          .child(
            generatedBody(
              t,
              { ...spec, size },
              {
                pixels: bundle?.pixels[size] ?? null,
                animateClouds: true,
              },
            ),
          ),
      );
  });

  const notReportedCases: readonly {
    readonly id: string;
    readonly title: string;
    readonly detail: string;
    readonly spec: GeneratedBodySpec;
  }[] = [
    {
      id: 'debug-nr-baseline',
      title: 'Reported baseline',
      detail: 'Context 40% · Large model',
      spec: { ...spec, size: 96, contextShare: 0.4, modelSize: 'large' },
    },
    {
      id: 'debug-nr-clear',
      title: 'Context 0% (clear)',
      detail: 'Clear sky, no telemetry band',
      spec: { ...spec, size: 96, contextShare: 0, modelSize: 'large' },
    },
    {
      id: 'debug-nr-context',
      title: 'Context: Not reported',
      detail: 'Dashed equatorial band',
      spec: { ...spec, size: 96, contextShare: null, modelSize: 'large' },
    },
    {
      id: 'debug-nr-model',
      title: 'Model size: Not reported',
      detail: 'Neutral size + dashed caliper',
      spec: { ...spec, size: 96, contextShare: 0.4, modelSize: null },
    },
    {
      id: 'debug-nr-both',
      title: 'Context + Model: Not reported',
      detail: 'Both cues legible together',
      spec: { ...spec, size: 96, contextShare: null, modelSize: null },
    },
  ];

  return v_flex()
    .gap(SPACE.s12)
    .child(
      v_flex()
        .gap(SPACE.s8)
        .p(SPACE.s12)
        .bg(t.panelDenseBg)
        .border(RULE.hairline)
        .border_color(t.hairline)
        .child(
          sectionEyebrow(
            t,
            'Computed-pixel body (16, 32, 96, 256 px)',
            'Fixed upper-left light · separate cloud PNGs',
          ),
        )
        .child(h_flex().gap(SPACE.s10).items_end().flex_wrap().children(sizeCards)),
    )
    .child(
      v_flex()
        .gap(SPACE.s8)
        .p(SPACE.s12)
        .bg(t.panelDenseBg)
        .border(RULE.hairline)
        .border_color(t.hairline)
        .child(
          sectionEyebrow(
            t,
            "Designed 'Not reported' states (96 px)",
            'Missing data stays distinct from healthy defaults',
          ),
        )
        .child(
          h_flex()
            .gap(SPACE.s10)
            .flex_wrap()
            .children(
              notReportedCases.map((item) =>
                v_flex()
                  .id(item.id)
                  .items_center()
                  .gap(SPACE.s5)
                  .p(SPACE.s8)
                  .min_w(162)
                  .bg(t.panelBg)
                  .border(RULE.hairline)
                  .border_color(t.hairline)
                  .child(
                    div()
                      .text_size(TEXT_SIZE.compact)
                      .font_semibold()
                      .text_color(t.text)
                      .child(item.title),
                  )
                  .child(
                    div()
                      .flex()
                      .items_center()
                      .justify_center()
                      .w(112)
                      .h(104)
                      .bg(t.canvasBg)
                      .border(RULE.hairline)
                      .border_color(t.hairline)
                      .child(
                        generatedBody(t, item.spec, {
                          pixels: bundle?.pixels[96] ?? null,
                        }),
                      ),
                  )
                  .child(div().text_size(TEXT_SIZE.tag).text_color(t.textDim).child(item.detail)),
              ),
            ),
        ),
    );
}
