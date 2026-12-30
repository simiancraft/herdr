import { h_flex } from 'gpui-base';
import type { NativeElement } from 'gpui-kit';
import { div } from 'gpui-kit';
import type { UiTokens } from './tokens.ts';

const KV_ROW_GAP = 12;
const KV_ROW_FONT_PX = 12;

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
