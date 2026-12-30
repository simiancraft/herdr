/**
 * Stress benchmark and real-host generation timings view for the Debug screen
 * (1, 20, or 200 computed-pixel bodies on screen alongside the native FPS HUD).
 */

import { h_flex, v_flex } from 'gpui-base';
import type { Context, NativeElement } from 'gpui-kit';
import { div } from 'gpui-kit';
import { generatedBody } from '../../../bodies/generated-body.ts';
import {
  DEBUG_STRESS_COUNTS,
  type DebugAction,
  type DebugScreenState,
} from '../../../model/body/debug-state.ts';
import {
  GENERATED_BIOMES,
  type GeneratedBodyBundle,
  type GeneratedBodySizePx,
  type GeneratedBodySpec,
} from '../../../model/body/spec.ts';
import { sectionEyebrow } from '../../../ui/section.ts';
import { toggleChip } from '../../../ui/toggle.ts';
import { RULE, SPACE, TEXT_SIZE, type UiTokens } from '../../../ui/tokens.ts';

export interface DebugStressProps {
  readonly t: UiTokens;
  readonly state: DebugScreenState;
  readonly bundle: GeneratedBodyBundle | null;
  readonly stressSurfacePaths: readonly string[];
  readonly reducedMotion: boolean;
  readonly onDispatch: (action: DebugAction, cx: Context) => void;
}

function formatMs(ms: number): string {
  return `${ms.toFixed(ms >= 10 ? 1 : 2)} ms`;
}

function formatKb(bytes: number): string {
  return `${(bytes / 1024).toFixed(1)} KB`;
}

/** Renders the real-host timings table and the 1 / 20 / 200 computed-pixel stress grid. */
export function renderDebugStress(props: DebugStressProps): NativeElement {
  const { t, state, bundle, stressSurfacePaths, reducedMotion, onDispatch } = props;
  const itemSize: GeneratedBodySizePx = state.stressCount === 1 ? 96 : 32;
  const items: NativeElement[] = [];

  for (let i = 0; i < state.stressCount; i += 1) {
    const biome = GENERATED_BIOMES[i % GENERATED_BIOMES.length] ?? 'verdant';
    const itemSpec: GeneratedBodySpec = {
      ...state.spec,
      seed: state.spec.seed + (i % 10) * 19,
      size: itemSize,
      biome,
      rings: i % 5 === 0 ? state.spec.rings : false,
      contextShare:
        state.spec.contextShare === null ? null : (state.spec.contextShare + i * 0.13) % 1,
    };

    const basePixels = bundle?.pixels[itemSize] ?? null;
    const pixels =
      basePixels !== null && itemSize === 32 && stressSurfacePaths.length > 0
        ? {
            ...basePixels,
            surface: stressSurfacePaths[i % stressSurfacePaths.length] ?? basePixels.surface,
          }
        : basePixels;

    items.push(
      generatedBody(t, itemSpec, {
        pixels,
      }),
    );
  }

  const timingRows =
    bundle === null
      ? [
          div()
            .text_size(TEXT_SIZE.compact)
            .text_color(t.textDim)
            .child('Measuring real-host timings...'),
        ]
      : bundle.timings.map((row) =>
          h_flex()
            .gap(SPACE.s14)
            .py(SPACE.s4)
            .border_b(RULE.hairline)
            .border_color(t.hairline)
            .text_size(TEXT_SIZE.compact)
            .text_color(t.textMuted)
            .child(div().w(48).font_semibold().text_color(t.text).child(`${row.size} px`))
            .child(
              div()
                .w(120)
                .child(`Surface: ${formatMs(row.surfaceMs)}`),
            )
            .child(
              div()
                .w(120)
                .child(`Clouds: ${formatMs(row.cloudMs)}`),
            )
            .child(
              div()
                .w(110)
                .child(`Disk I/O: ${formatMs(row.writeMs)}`),
            )
            .child(
              div()
                .w(90)
                .child(`Size: ${formatKb(row.totalBytes)}`),
            ),
        );

  const pulseActive = state.stressPulse && !reducedMotion;

  return v_flex()
    .gap(SPACE.s12)
    .child(
      v_flex()
        .gap(SPACE.s6)
        .p(SPACE.s12)
        .bg(t.panelDenseBg)
        .border(RULE.hairline)
        .border_color(t.hairline)
        .child(sectionEyebrow(t, 'Host generation timings (computed pixels)'))
        .children(timingRows),
    )
    .child(
      v_flex()
        .gap(SPACE.s10)
        .p(SPACE.s12)
        .bg(t.panelDenseBg)
        .border(RULE.hairline)
        .border_color(t.hairline)
        .child(
          h_flex()
            .justify_between()
            .items_center()
            .gap(SPACE.s8)
            .flex_wrap()
            .child(
              h_flex()
                .items_center()
                .gap(SPACE.s8)
                .child(
                  div()
                    .w(8)
                    .h(8)
                    .rounded_full()
                    .bg(pulseActive ? t.cyan : t.idle)
                    .when(pulseActive, (el) =>
                      el.loop('opacity', {
                        from: 0.25,
                        to: 1,
                        period: 1200,
                        easing: 'ease-in-out',
                      }),
                    ),
                )
                .child(
                  div()
                    .text_size(TEXT_SIZE.bodyLg)
                    .font_semibold()
                    .text_color(t.text)
                    .child(`On-screen body benchmark (${state.stressCount} bodies)`),
                ),
            )
            .child(
              h_flex()
                .gap(SPACE.s6)
                .children(
                  DEBUG_STRESS_COUNTS.map((count) =>
                    toggleChip(t, {
                      id: `debug-stress-${count}`,
                      label: `${count} ${count === 1 ? 'body' : 'bodies'}`,
                      active: state.stressCount === count,
                      compact: true,
                      onClick: (cx) => onDispatch({ type: 'set-stress-count', count }, cx),
                    }),
                  ),
                )
                .child(
                  toggleChip(t, {
                    id: 'debug-stress-pulse',
                    label: state.stressPulse ? 'Drive 30fps: On' : 'Drive 30fps: Off',
                    active: state.stressPulse,
                    compact: true,
                    onClick: (cx) => onDispatch({ type: 'toggle-stress-pulse' }, cx),
                  }),
                ),
            ),
        )
        .child(
          h_flex()
            .id('debug-stress-grid')
            .gap(SPACE.s6)
            .flex_wrap()
            .p(SPACE.s8)
            .bg(t.canvasBg)
            .border(RULE.hairline)
            .border_color(t.hairline)
            .children(items),
        ),
    );
}
