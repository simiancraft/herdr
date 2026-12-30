import { h_flex } from 'gpui-base';
import type { NativeElement } from 'gpui-kit';
import { div } from 'gpui-kit';
import { tailLine } from './tail-line.ts';
import type { UiTokens } from './tokens.ts';

const KV_ROW_GAP = 12;
const KV_ROW_FONT_PX = 12;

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
  return h_flex()
    .when(Boolean(options?.id), (el) => el.id(options?.id ?? ''))
    .when(Boolean(options?.tooltip), (el) => el.tooltip(options?.tooltip ?? ''))
    .w_full()
    .justify_between()
    .gap(KV_ROW_GAP)
    .text_size(KV_ROW_FONT_PX)
    .child(div().flex_none().text_color(t.textDim).child(label))
    .child(tailLine(t, value, { color: t.textMuted }));
}
