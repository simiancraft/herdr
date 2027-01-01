/** The frame of a factory's card in Settings, the same in Demo and Live, and the rows the cards stand in. */

import { h_flex, v_flex } from 'gpui-base';
import { div, type NativeElement } from 'gpui-kit';
import { card as surface } from '../ui/card.ts';
import { RULE, SPACE, type UiTokens } from '../ui/tokens.ts';

/** A card with its head: the picture, and beside it the name over one line of text. */
export function factoryCardFrame(
  t: UiTokens,
  id: string,
  head: {
    readonly picture: NativeElement;
    readonly name: NativeElement;
    readonly line: NativeElement;
    readonly tooltip?: string;
  },
) {
  const text = v_flex().min_w(SPACE.s0).flex_1().items_start().gap(SPACE.s4);
  const row = h_flex()
    .w_full()
    .items_center()
    .gap(SPACE.s8)
    .child(head.picture)
    .child(text.child(head.name).child(head.line));
  return surface(t, {
    id: `registration-board-${id}`,
    surface: 'dense',
    padding: 'md',
    gap: 'sm',
    minWidth: SPACE.s0,
  })
    .flex_1()
    .child(head.tooltip ? row.tooltip(head.tooltip) : row);
}

/** Factory cards stand in two columns where the width allows it. */
export function factoryCardColumns(width: number): number {
  return width >= 2 * 360 + 3 * SPACE.s12 ? 2 : 1;
}

/** The cards in rows; an empty cell keeps a last single card as narrow as the others. */
export function factoryCardRows(
  t: UiTokens,
  cards: readonly NativeElement[],
  width: number,
): NativeElement[] {
  const columns = factoryCardColumns(width);
  const rows: NativeElement[] = [];
  for (let first = 0; first < cards.length; first += columns) {
    const row = h_flex().w_full().flex_none().items_start().gap(SPACE.s12);
    for (const card of cards.slice(first, first + columns)) row.child(card);
    if (first + columns > cards.length)
      row.child(div().flex_1().p(SPACE.s12).border(RULE.hairline).border_color(t.transparent));
    rows.push(row);
  }
  return rows;
}
