/**
 * Native pointer tooltip attachment helper.
 *
 * Attaches `.tooltip(text)` only when `text` contains visible characters,
 * returning the element untouched otherwise with zero extra host calls.
 */

import type { NativeElement } from 'gpui-kit';

/**
 * Attaches a pointer tooltip to `el` when `text` is a non-empty string.
 * Returns `el` unchanged when `text` is absent, null, or whitespace only.
 */
export function withTooltip<E extends NativeElement>(el: E, text: string | null | undefined): E {
  if (text === undefined || text === null || text.trim().length === 0) {
    return el;
  }
  return el.tooltip(text);
}
