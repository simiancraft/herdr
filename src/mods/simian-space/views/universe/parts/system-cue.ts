import { h_flex } from 'gpui-base';
import type { NativeElement } from 'gpui-kit';
import { div } from 'gpui-kit';
import { ICONS } from '../../../model/assets.ts';
import { firstOnes } from '../../../model/held-order.ts';
import type { SnapshotIndex } from '../../../model/select/snapshot-index.ts';
import { hasWaitingInSubtree, needsPerson } from '../../../model/select/subtree.ts';
import type { Body, SelectionTarget } from '../../../model/types.ts';
import { button } from '../../../ui/button.ts';
import { SPACE, TEXT_SIZE, textWidth, type UiTokens } from '../../../ui/tokens.ts';
import type { UniverseCanvasProps, UniverseViewHandlers } from '../types.ts';

const JUMP_CAP = 3;
const ROW_H = 32;
/** The width of the small map's button with the gap after it. */
const PLACES_W = 90;
/** The arrow before the names and the count after them. */
const SIDE_REST_W = 40;
/** A name's button besides its text, with the gap after it. */
const NAME_REST_W = 22;

/** A planet of the row with the pixels its card takes. */
export interface RowPlanet {
  readonly body: Body;
  readonly width: number;
}

/**
 * The buttons above the cards: the small map's, and at either side the planets whose cards lie
 * outside the view. Its height is the same with none of them.
 */
export function renderSystemButtons(opts: {
  t: UiTokens;
  padX: number;
  places: UniverseCanvasProps['places'];
  planets: readonly RowPlanet[];
  gap: number;
  offset: number;
  viewWidth: number;
  selection: SelectionTarget;
  index: SnapshotIndex;
  handlers: UniverseViewHandlers;
  onReveal: (at: number) => void;
}): NativeElement {
  const before: number[] = [];
  const after: number[] = [];
  let start = 0;
  for (const [at, planet] of opts.planets.entries()) {
    const middle = start + planet.width / 2;
    if (middle < opts.offset) before.push(at);
    else if (middle > opts.offset + opts.viewWidth) after.push(at);
    start += planet.width + opts.gap;
  }
  const row = h_flex()
    .id('system-buttons')
    .w_full()
    .h(ROW_H)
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
  const sides = before.length > 0 && after.length > 0 ? 2 : 1;
  const room = (opts.viewWidth - (opts.places === undefined ? 0 : PLACES_W)) / sides - SIDE_REST_W;
  // The left side also keeps the right one at the edge.
  if (before.length + after.length > 0)
    row.child(renderSide(opts, 'left', before.reverse(), room).flex_1());
  if (after.length > 0) row.child(renderSide(opts, 'right', after, room));
  return row;
}

// Waiting and failed ones first, then the nearest, as many as fit; the rest are counted.
function renderSide(
  opts: Parameters<typeof renderSystemButtons>[0],
  side: 'left' | 'right',
  nearest: readonly number[],
  room: number,
): NativeElement {
  const { t, selection, index, handlers } = opts;
  const row = h_flex()
    .id(`system-outside-${side}`)
    .min_w(SPACE.s0)
    .overflow_hidden()
    .items_center()
    .gap(SPACE.s4);
  if (nearest.length === 0) return row;
  const hidden = firstOnes(nearest, (at) => {
    const planet = opts.planets[at]?.body;
    return planet !== undefined && needsPerson(planet, index);
  });
  row.child(
    div()
      .text_size(TEXT_SIZE.body)
      .text_color(t.textMuted)
      .child(side === 'left' ? '‹' : '›'),
  );
  let named = 0;
  let used = 0;
  for (const at of hidden.slice(0, JUMP_CAP)) {
    const planet = opts.planets[at]?.body;
    if (planet === undefined) continue;
    used += textWidth(planet.label, TEXT_SIZE.caption) + NAME_REST_W;
    if (named > 0 && used > room) break;
    named += 1;
    row.child(
      button(t, {
        variant: 'chip',
        id: `system-jump-${planet.id}`,
        label: planet.label,
        tone: hasWaitingInSubtree(planet, index) ? 'attention' : 'default',
        size: 'sm',
        selected: selection.kind === 'body' && selection.bodyId === planet.id,
        onClick: (cx) => {
          opts.onReveal(at);
          handlers.onSelectPlanet(planet.id, cx);
        },
      }),
    );
  }
  if (hidden.length > named) {
    row.child(
      div()
        .text_size(TEXT_SIZE.caption)
        .text_color(t.textDim)
        .child(`+${hidden.length - named}`),
    );
  }
  return row;
}
