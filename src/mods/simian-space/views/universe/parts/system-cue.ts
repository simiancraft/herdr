import { h_flex } from 'gpui-base';
import type { NativeElement } from 'gpui-kit';
import { ICONS } from '../../../model/assets.ts';
import { button } from '../../../ui/button.ts';
import { SPACE, type UiTokens } from '../../../ui/tokens.ts';
import type { UniverseCanvasProps } from '../types.ts';

const ROW_H = 32;

/**
 * The line between the chart and the cards: the small map's button, and the marks of the row.
 * Its height is the same with none of them; marks that do not fit take a further line.
 */
export function renderSystemButtons(opts: {
  t: UiTokens;
  padX: number;
  places: UniverseCanvasProps['places'];
  /** One mark per planet, beside the chart whose colors they share; `null` while all cards fit. */
  marksZone: NativeElement | null;
}): NativeElement {
  const row = h_flex()
    .id('system-buttons')
    .w_full()
    .min_h(ROW_H)
    .flex_none()
    .items_center()
    .gap(SPACE.s10)
    .px(opts.padX);
  if (opts.places !== undefined) {
    row.child(
      button(opts.t, {
        id: 'system-places',
        icon: ICONS.universe,
        label: 'Places',
        tooltip: 'Show the small map and its places',
        size: 'sm',
        disabled: opts.places.open,
        onClick: opts.places.show,
      }).flex_none(),
    );
  }
  if (opts.marksZone !== null) row.child(opts.marksZone);
  return row;
}
