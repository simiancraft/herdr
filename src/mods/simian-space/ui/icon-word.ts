import { h_flex } from 'gpui-base';
import type { Color, NativeElement } from 'gpui-kit';
import { div, svg } from 'gpui-kit';
import { ICON_SIZE, SPACE } from './tokens.ts';

interface IconWordOptions {
  /** A path from `ICONS`; `null` draws the word alone, for a thing without an icon. */
  readonly icon: string | null;
  /** What the icon says where the word does not say it, for a screen reader. */
  readonly spoken?: string | undefined;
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
  const { icon, spoken, word, color, size = ICON_SIZE.sm, gap = SPACE.s4 } = options;
  const text =
    typeof word === 'string'
      ? div().min_w(SPACE.s0).truncate().text_color(color).child(word)
      : word;
  if (icon === null) return text;
  const mark = svg(icon).size(size).flex_none().text_color(color);
  if (spoken !== undefined) mark.accessibility_label(spoken);
  return h_flex().min_w(SPACE.s0).items_center().gap(gap).child(mark).child(text);
}
