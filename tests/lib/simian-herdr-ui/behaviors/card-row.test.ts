import { describe, expect, test } from 'bun:test';
import {
  anchorOf,
  type CardRow,
  cardsInView,
  cardsNear,
  clampToRow,
  offsetOfAnchor,
  offsetShowing,
  pageOffset,
  restOffset,
  rowEnd,
  rowPosition,
} from '../../../../src/lib/simian-herdr-ui/behaviors/card-row.ts';

/** Cards of these widths, ten pixels apart. */
function rowOf(widths: readonly number[], view: number): CardRow {
  return { cards: widths.map((width, at) => ({ id: `card-${at}`, width })), gap: 10, view };
}

/** Twelve cards of 100 pixels; three fit wholly, with 60 pixels to spare. */
const TWELVE = rowOf(new Array(12).fill(100), 380);

describe('behaviors/card-row', () => {
  test('a row ends where its last card meets the edge, and not at all where all cards fit', () => {
    expect(rowEnd(TWELVE)).toBe(12 * 110 - 10 - 380);
    expect(rowEnd(rowOf([100, 100], 380))).toBe(0);
    expect(rowEnd(rowOf([], 380))).toBe(0);
    expect([-5, 40, 9999, Number.NaN].map((at) => clampToRow(TWELVE, at))).toEqual([0, 40, 930, 0]);
  });

  test('counts the cards that stand wholly in view, or the most visible one', () => {
    expect(cardsInView(TWELVE, 0)).toEqual({ first: 0, last: 2 });
    expect(cardsInView(TWELVE, 45)).toEqual({ first: 1, last: 2 });
    expect(cardsInView(rowOf([500, 500], 300), 400)).toEqual({ first: 1, last: 1 });
    expect(cardsInView(rowOf([], 300), 0)).toBeNull();
  });

  test('says the place in words', () => {
    expect(rowPosition(TWELVE, 0)).toBe('1 to 3 of 12');
    expect(rowPosition(TWELVE, rowEnd(TWELVE))).toBe('10 to 12 of 12');
    expect(rowPosition(rowOf([300, 300], 320), 0)).toBe('1 of 2');
  });

  test('a page moves on by the cards in view less one, and leaves a part of both neighbors', () => {
    const second = pageOffset(TWELVE, 0, 'on');
    expect(cardsInView(TWELVE, second)).toEqual({ first: 2, last: 4 });
    expect([220 - second, second + 380 - (4 * 110 + 100)]).toEqual([30, 30]);
    expect(pageOffset(TWELVE, second, 'back')).toBe(0);
  });

  test('pages reach every card and come back, also with cards of many widths', () => {
    const mixed = rowOf([100, 260, 90, 380, 120, 700, 80, 210], 400);
    for (const row of [TWELVE, mixed, rowOf([500, 500, 500], 300)]) {
      const seen = new Set<number>();
      const see = (place: number) => {
        const shown = cardsInView(row, place);
        for (let at = shown?.first ?? 0; at <= (shown?.last ?? -1); at += 1) seen.add(at);
      };
      let offset = 0;
      see(offset);
      for (let press = 0; press < 20 && offset < rowEnd(row); press += 1) {
        const next = pageOffset(row, offset, 'on');
        expect(next).toBeGreaterThan(offset);
        offset = next;
        see(offset);
      }
      expect(offset).toBe(rowEnd(row));
      expect([...seen].sort((a, b) => a - b)).toEqual([...row.cards.keys()]);
      for (let press = 0; press < 20 && offset > 0; press += 1) {
        const next = pageOffset(row, offset, 'back');
        expect(next).toBeLessThan(offset);
        offset = next;
      }
      expect(offset).toBe(0);
    }
  });

  test('shows a card with the smallest move, and does not move for one in view', () => {
    expect(offsetShowing(TWELVE, 1, 0)).toBe(0);
    const after = offsetShowing(TWELVE, 5, 0);
    expect(cardsInView(TWELVE, after)).toEqual({ first: 3, last: 5 });
    const before = offsetShowing(TWELVE, 1, 700);
    expect(cardsInView(TWELVE, before)?.first).toBe(1);
    expect(offsetShowing(TWELVE, 99, 40)).toBe(40);
  });

  test('comes to rest with a card at the start, at the nearest such place', () => {
    for (let offset = 0; offset <= rowEnd(TWELVE); offset += 7) {
      const rest = restOffset(TWELVE, offset);
      expect(Math.abs(rest - offset)).toBeLessThanOrEqual(80);
      expect(restOffset(TWELVE, rest)).toBe(rest);
      const shown = cardsInView(TWELVE, rest);
      expect((shown?.last ?? 0) - (shown?.first ?? 0)).toBe(2);
    }
    expect(restOffset(TWELVE, 20)).toBe(0);
    expect(restOffset(TWELVE, rowEnd(TWELVE) - 5)).toBe(rowEnd(TWELVE));
  });

  test('finds its place again after cards came, went, or changed their order', () => {
    const anchor = anchorOf(TWELVE, 435);
    expect(anchor).toEqual({ id: 'card-4', at: 4, into: -5 });
    const more = { ...TWELVE, cards: [{ id: 'new', width: 200 }, ...TWELVE.cards] };
    expect(offsetOfAnchor(more, anchor)).toBe(435 + 210);
    const without = { ...TWELVE, cards: TWELVE.cards.filter(({ id }) => id !== 'card-4') };
    expect(offsetOfAnchor(without, anchor)).toBe(435);
    expect(offsetOfAnchor(rowOf([], 380), anchor)).toBe(0);
    expect(offsetOfAnchor(TWELVE, null)).toBe(0);
  });

  test('keeps the first card, with an equal rest at both sides, when the view changes', () => {
    const anchor = anchorOf(TWELVE, pageOffset(TWELVE, 0, 'on'));
    const wider = { ...TWELVE, view: 480 };
    const offset = offsetOfAnchor(wider, anchor, true);
    expect(cardsInView(wider, offset)).toEqual({ first: 2, last: 5 });
    expect([220 - offset, offset + 480 - (5 * 110 + 100)]).toEqual([25, 25]);
  });

  test('tells which cards are worth drawing', () => {
    const near = cardsNear(TWELVE, 440, 50);
    expect(near.flatMap((isNear, at) => (isNear ? [at] : []))).toEqual([3, 4, 5, 6, 7]);
  });
});
