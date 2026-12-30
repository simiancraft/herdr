import { h_flex, v_flex } from 'gpui-base';
import type { Color, NativeElement } from 'gpui-kit';
import { div } from 'gpui-kit';
import type { UiTokens } from './tokens.ts';

/** Compact aligned metric row (12px value + muted label, optional second-line qualifier). */
export function metricPill(
  t: UiTokens,
  glyph: string,
  value: string,
  label: string,
  accent?: Color,
  options?: { id?: string; tooltip?: string; secondary?: string | null },
): NativeElement {
  const row = h_flex()
    .items_center()
    .gap(4)
    .text_size(12)
    .child(
      div()
        .text_color(accent ?? t.textDim)
        .child(glyph),
    )
    .child(
      div()
        .font_semibold()
        .text_color(accent ?? t.text)
        .child(value),
    )
    .child(div().text_size(11).text_color(t.textDim).child(label));

  const secondary = options?.secondary ?? null;
  if (secondary !== null) {
    return v_flex()
      .when(Boolean(options?.id), (el) => el.id(options?.id ?? ''))
      .when(Boolean(options?.tooltip), (el) => el.tooltip(options?.tooltip ?? ''))
      .gap(1)
      .child(row)
      .child(div().text_size(10).text_color(t.textDim).child(secondary));
  }

  return row
    .when(Boolean(options?.id), (el) => el.id(options?.id ?? ''))
    .when(Boolean(options?.tooltip), (el) => el.tooltip(options?.tooltip ?? ''));
}
