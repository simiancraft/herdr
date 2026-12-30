import { h_flex, v_flex } from 'gpui-base';
import type { Color, NativeElement } from 'gpui-kit';
import { div } from 'gpui-kit';
import { tailLine } from './text.ts';
import type { UiTokens } from './tokens.ts';

const KV_ROW_GAP = 12;
const KV_ROW_FONT_PX = 12;

function kvRowLayout(
  t: UiTokens,
  label: string,
  valueEl: NativeElement,
  options?: { id?: string; tooltip?: string },
): NativeElement {
  return h_flex()
    .when(Boolean(options?.id), (el) => el.id(options?.id ?? ''))
    .when(Boolean(options?.tooltip), (el) => el.tooltip(options?.tooltip ?? ''))
    .w_full()
    .justify_between()
    .gap(KV_ROW_GAP)
    .text_size(KV_ROW_FONT_PX)
    .child(div().flex_none().text_color(t.textDim).child(label))
    .child(valueEl);
}

/** Aligned key/value metadata row; renders dim text when `muted` (e.g., unknown values). */
export function kvRow(
  t: UiTokens,
  label: string,
  value: string,
  muted = false,
  options?: { id?: string; tooltip?: string },
): NativeElement {
  return kvRowLayout(
    t,
    label,
    div()
      .text_color(muted ? t.textDim : t.textMuted)
      .truncate()
      .child(value),
    options,
  );
}

/**
 * Aligned key/value metadata row whose value keeps its ending visible via `tailLine`:
 * the caller hands over the whole text, and the kit cuts the start.
 */
export function kvTailRow(
  t: UiTokens,
  label: string,
  value: string,
  options?: { id?: string; tooltip?: string },
): NativeElement {
  return kvRowLayout(t, label, tailLine(t, value, { color: t.textMuted }), options);
}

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
