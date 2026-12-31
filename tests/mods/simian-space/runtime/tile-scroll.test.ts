import { afterEach, expect, test } from 'bun:test';
import {
  clampOffset,
  revealedOffset,
} from '../../../../src/mods/simian-space/model/agent-tiles.ts';
import type { TileScroll as Scroll } from '../../../../src/mods/simian-space/runtime/tile-scroll.ts';
import { importMod, installKitStandin, resetHerdrMock, runInHostRender } from '../kit-standin.ts';

await installKitStandin();
const { TileScroll } = await importMod<{ TileScroll: typeof Scroll }>('runtime/tile-scroll.ts');
afterEach(resetHerdrMock);

const names = (count: number) => Array.from({ length: count }, (_, i) => `a${i}`);

/** Moves like the host: a request reveals one row by the smallest movement after layout. */
function area(count = 60, columns = 5, view = 840) {
  const asked: number[] = [];
  let y = 0;
  const size = { rows: { count: 0, stride: 316, gap: 8, view } };
  const handle = {
    offset: () => ({ x: 0, y }),
    viewport_size: () => ({ width: 1500, height: view }),
    scroll_to_item: (row: number) => {
      asked.push(row);
    },
    release: () => true,
  };
  const scroll = new TileScroll(handle as unknown as ConstructorParameters<typeof Scroll>[0]);
  const input = {
    ids: names(count),
    columns,
    stride: 316,
    gap: 8,
    height: 840,
    revision: 0,
    visit: 0,
    focused: null as string | null,
    selected: null as string | null,
    remembered: null as string | null,
  };
  return {
    scroll,
    input,
    asked,
    y: () => y,
    wheel(to: number) {
      y = clampOffset(size.rows, to);
    },
    frame(patch: Partial<typeof input> = {}) {
      Object.assign(input, patch);
      const before = asked.length;
      const drawn = runInHostRender(() => scroll.frame(input));
      size.rows = { ...size.rows, count: Math.ceil(input.ids.length / input.columns) };
      for (const row of asked.slice(before)) y = revealedOffset(size.rows, y, row);
      y = clampOffset(size.rows, y);
      return drawn;
    },
  };
}

const rowsInView = (y: number, view = 840) => [y / 316, (y + view) / 316] as const;

test('new numbers and changed places never move the area', () => {
  const a = area();
  expect(a.frame()).toEqual({ start: 0, end: 4 });
  a.wheel(1000);
  expect(a.frame()).toEqual({ start: 2, end: 7 });
  a.frame({ ids: [...names(60)].reverse() });
  a.frame({ ids: names(58) });
  expect(a.asked).toEqual([]);
  expect(a.y()).toBe(1000);
});

test('a selection from anywhere scrolls to its tile once', () => {
  const a = area();
  a.frame();
  expect(a.frame({ selected: 'a42' })).toEqual({ start: 5, end: 10 });
  expect(a.asked).toEqual([8]);
  const [top, bottom] = rowsInView(a.y());
  expect(top).toBeLessThanOrEqual(8);
  expect(bottom).toBeGreaterThanOrEqual(8 + 308 / 316);
  a.wheel(0);
  a.frame();
  a.frame({ selected: null });
  expect(a.asked).toEqual([8]);
  a.frame({ focused: 'a5' });
  a.frame();
  expect(a.asked).toEqual([8, 1]);
});

test('an agent that is selected before it arrives is revealed when it does', () => {
  const a = area(10);
  a.frame({ selected: 'a40' });
  expect(a.asked).toEqual([]);
  a.frame({ ids: names(60) });
  a.frame();
  expect(a.asked).toEqual([8]);
});

test('a new order starts at the top, unless an agent was chosen with it', () => {
  const a = area();
  a.frame({ selected: 'a30' });
  a.wheel(2000);
  expect(a.frame({ revision: 1 })).toEqual({ start: 0, end: 4 });
  expect(a.y()).toBe(0);
  a.frame({ revision: 2, focused: 'a42' });
  expect(a.asked.at(-1)).toBe(8);
});

test('on a new visit another order shows the selected agent at once, else the top; an equal one stays', () => {
  const turned = [...names(60)].reverse();
  const a = area();
  a.frame({ selected: 'a30' });
  a.wheel(2500);
  a.frame({ visit: 1 });
  expect(a.y()).toBe(2500);
  // a30 now stands at 29, in row 5; the rows drawn first are already those around it.
  const drawn = a.frame({ visit: 2, ids: turned });
  expect(a.asked.at(-1)).toBe(5);
  const [top, bottom] = rowsInView(a.y());
  expect(top).toBeLessThanOrEqual(5);
  expect(drawn.start).toBeLessThanOrEqual(5);
  expect(drawn.end).toBeGreaterThanOrEqual(bottom);
  const { length } = a.asked;
  a.frame();
  expect(a.asked.length).toBe(length);

  a.frame({ selected: null });
  a.wheel(2500);
  expect(a.frame({ visit: 3, ids: names(60) })).toEqual({ start: 0, end: 4 });
  expect(a.y()).toBe(0);
});

test('names the offset the host still moves to, and asks for the next drawing until it stands', () => {
  const a = area();
  let asked = 0;
  const cx = { notify: () => (asked += 1) };
  a.frame();
  expect(a.scroll.coming).toBeNull();
  a.wheel(2500);
  a.frame();
  expect(a.scroll.coming).toBeNull();
  a.scroll.watch(cx);
  expect(asked).toBe(0);

  a.frame({ visit: 1, ids: [...names(60)].reverse() });
  expect(a.scroll.coming).toBe(0);
  a.scroll.watch(cx);
  expect(asked).toBe(1);
  a.frame();
  expect(a.scroll.coming).toBeNull();
  a.scroll.watch(cx);
  expect(asked).toBe(1);

  a.frame({ selected: 'a0' });
  expect(a.scroll.coming).toBe(a.y());
  expect(a.y()).toBeGreaterThan(0);
  a.frame();
  // Already in view: nothing moves, so nothing is drawn apart from its row.
  a.frame({ selected: 'a1' });
  expect(a.scroll.coming).toBeNull();
});

test('the clicked tile stays in view when the detail column takes a column away and gives it back', () => {
  const a = area();
  a.frame();
  for (const [offset, id, at] of [
    [1580, 'a27', 27],
    [1580, 'a34', 34],
    [3000, 'a59', 59],
    [0, 'a1', 1],
  ] as const) {
    a.wheel(offset);
    a.frame();
    a.scroll.press(id);
    for (const columns of [4, 5]) {
      a.frame({ columns, selected: columns === 4 ? id : null });
      const [top, bottom] = rowsInView(a.y());
      const row = Math.floor(at / columns);
      expect(top).toBeLessThanOrEqual(row);
      expect(bottom).toBeGreaterThanOrEqual(row + 308 / 316);
    }
  }
});

test('without an agent in view, the first full row keeps its place in a resize', () => {
  const a = area();
  a.frame();
  a.wheel(1580);
  a.frame();
  a.frame({ columns: 3 });
  const [top, bottom] = rowsInView(a.y());
  expect(top).toBeLessThanOrEqual(8);
  expect(bottom).toBeGreaterThan(8);
});

test('draws again only when other rows came into view', () => {
  const a = area();
  let drawn = 0;
  const cx = { notify: () => (drawn += 1) } as unknown as Parameters<Scroll['watch']>[0];
  a.scroll.watch(cx);
  a.frame();
  a.wheel(150);
  a.scroll.watch(cx);
  expect(drawn).toBe(1);
  a.frame();
  a.wheel(180);
  a.scroll.watch(cx);
  expect(drawn).toBe(1);
  a.scroll.release();
  a.wheel(1000);
  a.scroll.watch(cx);
  expect(drawn).toBe(1);
});

test('moon stacks borrow handles in a render and make new ones only outside it', () => {
  const a = area();
  const cx = { notify() {} } as unknown as Parameters<Scroll['watch']>[0];
  a.frame();
  const lent = runInHostRender(() => names(9).map((id) => a.scroll.stack(id)));
  expect(lent.filter(Boolean).length).toBe(8);
  expect(new Set(lent.filter(Boolean)).size).toBe(8);
  a.scroll.watch(cx);
  expect(runInHostRender(() => a.scroll.stack('a8'))).toBeDefined();
  expect(a.scroll.stack('a0')).toBe(lent[0]);
  a.frame({ ids: names(60).slice(1) });
  a.scroll.watch(cx);
  expect(a.scroll.stack('a0')).not.toBe(lent[0]);
  a.scroll.release();
  expect(a.scroll.stack('a1')).toBeUndefined();
});
