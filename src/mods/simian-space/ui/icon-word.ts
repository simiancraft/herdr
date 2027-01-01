import { h_flex } from 'gpui-base';
import type { Color, NativeElement } from 'gpui-kit';
import { div, svg } from 'gpui-kit';
import { ICON_SIZE, SPACE } from './tokens.ts';

interface IconWordOptions {
  /** A path from `ICONS`. */
  readonly icon: string;
  /** The text alone, without a mark in it. A zone carries its own color and truncation. */
  readonly word: string | NativeElement;
  /** The color of the word, and so of the icon. */
  readonly color: Color;
  /** 14 px beside body text; larger only beside a heading. */
  readonly size?: number | undefined;
  readonly gap?: number | undefined;
}

/**
 * An icon before its word, in the color of the word. The icon keeps its size where the word is cut.
 * Buttons, tabs, toggles, and badges draw their own `icon`; this is for plain text.
 */
export function iconWord(options: IconWordOptions): NativeElement {
  const { icon, word, color, size = ICON_SIZE.sm, gap = SPACE.s4 } = options;
  const row = h_flex()
    .items_center()
    .gap(gap)
    .child(svg(icon).size(size).flex_none().text_color(color));
  if (typeof word !== 'string') return row.child(word);
  return row.min_w(SPACE.s0).text_color(color).child(div().min_w(SPACE.s0).truncate().child(word));
}
