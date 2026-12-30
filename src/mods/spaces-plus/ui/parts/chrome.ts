import { h_flex } from 'gpui-base';
import type { NativeElement } from 'gpui-kit';
import { div } from 'gpui-kit';
import { messageLine } from '../../model/format/request.ts';
import type { UiTokens } from '../theme.ts';

/** 1px horizontal hairline divider. */
export function hairlineH(t: UiTokens): NativeElement {
  return div().w_full().h(1).flex_none().bg(t.hairline);
}

/** Uppercase section eyebrow used above square cards (Endless Space 2 external headings). */
export function sectionEyebrow(t: UiTokens, title: string, rightText?: string): NativeElement {
  return h_flex()
    .w_full()
    .items_center()
    .justify_between()
    .pb(4)
    .child(div().text_size(11).font_semibold().text_color(t.textMuted).child(title.toUpperCase()))
    .when(Boolean(rightText), (el) =>
      el.child(
        div()
          .text_size(11)
          .text_color(t.textDim)
          .child(rightText ?? ''),
      ),
    );
}

const KV_ROW_GAP = 12;
export const KV_ROW_FONT_PX = 12;

/**
 * Available horizontal pixel width for the value column of a `kvRow` inside `containerWidthPx`,
 * subtracting the row's gap and a conservative estimate of the label's natural width (`0.7 * fontSize`).
 */
export function kvValueWidthPx(containerWidthPx: number, label: string): number {
  const labelPx = Math.ceil(label.length * KV_ROW_FONT_PX * 0.7);
  return Math.max(0, containerWidthPx - KV_ROW_GAP - labelPx);
}

/** Aligned key/value metadata row; renders dim text when `muted` (e.g., unknown values). */
export function kvRow(
  t: UiTokens,
  label: string,
  value: string,
  muted = false,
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
    .child(
      div()
        .text_color(muted ? t.textDim : t.textMuted)
        .truncate()
        .child(value),
    );
}

/** Renders a nullable reported message with one consistent unknown/absent treatment. */
export function reportedMessage(
  t: UiTokens,
  value: string | null,
  fallback: string,
  options?: { size?: number; mutedTone?: 'muted' | 'dim' },
): NativeElement {
  const known = value !== null && value.trim().length > 0;
  const fallbackColor = options?.mutedTone === 'muted' ? t.textMuted : t.textDim;
  return div()
    .text_size(options?.size ?? 14)
    .text_color(known ? t.text : fallbackColor)
    .child(messageLine(value, fallback));
}
