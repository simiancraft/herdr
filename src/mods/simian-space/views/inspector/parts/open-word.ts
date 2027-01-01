import { h_flex } from 'gpui-base';
import type { Color, NativeElement } from 'gpui-kit';
import { svg } from 'gpui-kit';
import { ICON_SIZE, SPACE, TEXT_SIZE } from '../../../ui/tokens.ts';

/** "Open" at the end of a row, after the icon of the thing that a press on the row opens. */
export function openWord(icon: string, color: Color, size: number = TEXT_SIZE.body): NativeElement {
  return h_flex()
    .flex_none()
    .gap(SPACE.s4)
    .text_size(size)
    .text_color(color)
    .child(svg(icon).size(ICON_SIZE.sm).text_color(color))
    .child('Open');
}
