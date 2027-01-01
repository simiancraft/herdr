/**
 * Pure geometry of a row of cards that is wider than its view. Cards may differ in width.
 *
 * Knows which cards stand in view, how far one page reaches, the smallest move that shows a
 * card, and an anchor that finds the same place again after cards came, went, or changed width.
 *
 * Pure TypeScript with zero host or UI-layer imports.
 */

export interface RowCard {
  readonly id: string;
  readonly width: number;
}

/** A row's cards with the pixels between them, and the view it is seen through. */
export interface CardRow {
  readonly cards: readonly RowCard[];
  readonly gap: number;
  readonly view: number;
}

/** A place in the row that outlives its cards: a card, and how far the view starts into it. */
export interface RowAnchor {
  readonly id: string;
  readonly at: number;
  readonly into: number;
}

export type PageDirection = 'back' | 'on';

/** The farthest the row can move; `0` where all cards fit. */
export function rowEnd(row: CardRow): number {
  return Math.max(0, startOf(row, row.cards.length) - row.gap - row.view);
}

export function clampToRow(row: CardRow, offset: number): number {
  return Number.isFinite(offset) ? Math.max(0, Math.min(rowEnd(row), offset)) : 0;
}

/**
 * The first and last card that stand wholly in view; the most visible one where none does.
 * `null` for an empty row.
 */
export function cardsInView(
  row: CardRow,
  offset: number,
): { readonly first: number; readonly last: number } | null {
  let first = -1;
  let last = -1;
  let widest = -1;
  let widestPx = 0;
  let start = 0;
  for (const [at, { width }] of row.cards.entries()) {
    const shown = Math.min(start + width, offset + row.view) - Math.max(start, offset);
    if (shown > widestPx || widest < 0) {
      widest = at;
      widestPx = shown;
    }
    if (shown >= width - ROUNDING_PX) {
      if (first < 0) first = at;
      last = at;
    }
    start += width + row.gap;
  }
  if (widest < 0) return null;
  return first < 0 ? { first: widest, last: widest } : { first, last };
}

/**
 * Where a press on an arrow takes the row: as many cards on as stand in view, less one, so
 * that one known card stays. The cards then stand with the same rest at both sides.
 */
export function pageOffset(row: CardRow, offset: number, direction: PageDirection): number {
  const shown = cardsInView(row, offset);
  if (shown === null) return 0;
  const step = Math.max(1, shown.last - shown.first);
  const first = direction === 'on' ? shown.first + step : shown.first - step;
  const target = first <= 0 ? 0 : clampToRow(row, startOf(row, first) - restBeside(row, first));
  // A card wider than the view, or a place between two cards, must not hold the row back.
  if (direction === 'on') return target > offset + ROUNDING_PX ? target : rowEnd(row);
  return target < offset - ROUNDING_PX ? target : 0;
}

/** The smallest move that brings one card wholly into view, with a part of its neighbor. */
export function offsetShowing(row: CardRow, at: number, offset: number): number {
  const card = row.cards[at];
  if (card === undefined) return clampToRow(row, offset);
  const start = startOf(row, at);
  const end = start + card.width;
  if (start >= offset - ROUNDING_PX && end <= offset + row.view + ROUNDING_PX) {
    return clampToRow(row, offset);
  }
  const rest = restBeside(row, at);
  return clampToRow(row, start < offset ? start - rest : end + rest - row.view);
}

/** The place nearest to `offset` at which a card stands at the start of the view, not cut by it. */
export function restOffset(row: CardRow, offset: number): number {
  let nearest = clampToRow(row, offset);
  let way = Number.POSITIVE_INFINITY;
  for (const at of row.cards.keys()) {
    const place = clampToRow(row, at === 0 ? 0 : startOf(row, at) - restBeside(row, at));
    if (Math.abs(place - offset) < way) {
      nearest = place;
      way = Math.abs(place - offset);
    }
  }
  return nearest;
}

/** The place of the view, held by the first card in it. */
export function anchorOf(row: CardRow, offset: number): RowAnchor | null {
  const shown = cardsInView(row, offset);
  const card = shown === null ? undefined : row.cards[shown.first];
  if (shown === null || card === undefined) return null;
  return { id: card.id, at: shown.first, into: offset - startOf(row, shown.first) };
}

/**
 * The same place in a changed row; where the card went, the one now in its position holds it.
 * With `resized`, a card that stood in from the edge gets the rest that the new sizes leave.
 */
export function offsetOfAnchor(row: CardRow, anchor: RowAnchor | null, resized = false): number {
  if (anchor === null || row.cards.length === 0) return 0;
  const found = row.cards.findIndex((card) => card.id === anchor.id);
  const at = found >= 0 ? found : Math.min(anchor.at, row.cards.length - 1);
  const into = resized && anchor.into < 0 ? 0 - restBeside(row, at) : anchor.into;
  return clampToRow(row, startOf(row, at) + into);
}

/** Which cards lie in the view or at most `ahead` pixels beside it. */
export function cardsNear(row: CardRow, offset: number, ahead: number): readonly boolean[] {
  let start = 0;
  return row.cards.map(({ width }) => {
    const near = start + width > offset - ahead && start < offset + row.view + ahead;
    start += width + row.gap;
    return near;
  });
}

/** `4 to 7 of 12`, or `4 of 12` where one card stands in view. */
export function rowPosition(row: CardRow, offset: number): string {
  const shown = cardsInView(row, offset);
  if (shown === null) return '0 of 0';
  const { length } = row.cards;
  return shown.first === shown.last
    ? `${shown.first + 1} of ${length}`
    : `${shown.first + 1} to ${shown.last + 1} of ${length}`;
}

/** Cards and views meet at whole pixels; a layout may still round one of them. */
const ROUNDING_PX = 0.5;

function startOf(row: CardRow, at: number): number {
  let start = 0;
  for (let i = 0; i < at; i += 1) start += (row.cards[i]?.width ?? 0) + row.gap;
  return start;
}

// Half of what stays empty beside as many cards as fit from this one on.
function restBeside(row: CardRow, at: number): number {
  let used = row.cards[at]?.width ?? 0;
  for (let i = at + 1; i < row.cards.length; i += 1) {
    const next = used + row.gap + (row.cards[i]?.width ?? 0);
    if (next > row.view) break;
    used = next;
  }
  return Math.max(0, (row.view - used) / 2);
}
