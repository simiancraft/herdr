import type { Color, NativeElement } from 'gpui-kit';
import { svg } from 'gpui-kit';
import { ICON_SIZE } from './tokens.ts';

/**
 * The mark of something that folds, in the color of its label. A section points down while it is
 * open and right while it is closed; a list that grows below its control points to where it goes.
 */
export function chevron(
  direction: 'up' | 'down' | 'right',
  color: Color,
  size: number = ICON_SIZE.sm,
): NativeElement {
  return svg(`mods/simian-space/chevron-${direction}.svg`).size(size).flex_none().text_color(color);
}
