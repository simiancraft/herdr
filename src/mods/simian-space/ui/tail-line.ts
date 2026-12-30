import type { Color, NativeElement } from 'gpui-kit';
import { div } from 'gpui-kit';
import type { UiTokens } from './tokens.ts';
import { SPACE } from './tokens.ts';

export interface TailLineOptions {
  id?: string | undefined;
  tooltip?: string | undefined;
  size?: number | undefined;
  color?: Color | undefined;
}

/**
 * Renders a single line that keeps its ending visible (filesystem path, `owner/name` repository,
 * or branch name): the caller hands over the whole text, and GPUI cuts the start using real
 * shaped glyph widths via `text_ellipsis_start()`.
 */
export function tailLine(t: UiTokens, text: string, options?: TailLineOptions): NativeElement {
  let el = div()
    .min_w(SPACE.s0)
    .overflow_hidden()
    .whitespace_nowrap()
    .text_ellipsis_start()
    .text_color(options?.color ?? t.textMuted);
  if (options?.id) el = el.id(options.id);
  if (options?.tooltip) el = el.tooltip(options.tooltip);
  if (options?.size !== undefined) el = el.text_size(options.size);
  return el.child(text);
}
