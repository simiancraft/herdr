import { h_flex, v_flex } from 'gpui-base';
import type { Color, NativeElement } from 'gpui-kit';
import { div } from 'gpui-kit';
import type { UiTokens } from './tokens.ts';
import { SPACE, TEXT_SIZE } from './tokens.ts';

type MetricPillTone =
  'neutral' | 'muted' | 'cyan' | 'working' | 'blocked' | 'done' | 'error' | 'decision';

export interface MetricPillOptions {
  glyph: string;
  value: string;
  label: string;
  tone?: MetricPillTone | undefined;
  accent?: Color | undefined;
  secondary?: string | null | undefined;
  id?: string | undefined;
  tooltip?: string | undefined;
}

const METRIC_TONE_COLORS: Record<MetricPillTone, (t: UiTokens) => { glyph: Color; value: Color }> =
  {
    neutral: (t) => ({ glyph: t.textDim, value: t.text }),
    muted: (t) => ({ glyph: t.textDim, value: t.textDim }),
    cyan: (t) => ({ glyph: t.cyan, value: t.cyan }),
    working: (t) => ({ glyph: t.working, value: t.working }),
    blocked: (t) => ({ glyph: t.blocked, value: t.blocked }),
    done: (t) => ({ glyph: t.done, value: t.done }),
    error: (t) => ({ glyph: t.error, value: t.error }),
    decision: (t) => ({ glyph: t.decision, value: t.decision }),
  };

/** Compact aligned metric readout with closed tone lookup, optional accent token, and optional secondary line. */
export function metricPill(t: UiTokens, options: MetricPillOptions): NativeElement {
  const toneColors = METRIC_TONE_COLORS[options.tone ?? 'neutral'](t);
  const glyphColor = options.accent ?? toneColors.glyph;
  const valueColor = options.accent ?? toneColors.value;

  const row = h_flex()
    .items_center()
    .gap(SPACE.s4)
    .text_size(TEXT_SIZE.body)
    .child(div().text_color(glyphColor).child(options.glyph))
    .child(div().font_semibold().text_color(valueColor).child(options.value))
    .child(div().text_size(TEXT_SIZE.caption).text_color(t.textDim).child(options.label));

  const secondary = options.secondary ?? null;
  if (secondary !== null) {
    return v_flex()
      .when(Boolean(options.id), (el) => el.id(options.id ?? ''))
      .when(Boolean(options.tooltip), (el) => el.tooltip(options.tooltip ?? ''))
      .gap(SPACE.s1)
      .child(row)
      .child(div().text_size(TEXT_SIZE.mini).text_color(t.textDim).child(secondary));
  }

  return row
    .when(Boolean(options.id), (el) => el.id(options.id ?? ''))
    .when(Boolean(options.tooltip), (el) => el.tooltip(options.tooltip ?? ''));
}
