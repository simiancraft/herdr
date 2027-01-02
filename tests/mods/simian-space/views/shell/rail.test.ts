import { afterEach, describe, expect, test } from 'bun:test';
import { findNodes } from '../../../../drawn-tree.ts';
import {
  findById,
  herdrMock,
  importMod,
  installKitStandin,
  lastCallArg,
  makeFakeContext,
  type RecordedNode,
  resetHerdrMock,
} from '../../kit-standin.ts';

await installKitStandin();
const { default: SimianSpace } = await importMod<{
  default: new () => {
    init(props: unknown, cx: unknown): void;
    render(): RecordedNode;
    close(cx: unknown): void;
  };
}>('main.ts');
const { BOTTOM_BAR_H, TOP_BAR_H } = await importMod<{ BOTTOM_BAR_H: number; TOP_BAR_H: number }>(
  'views/shell/layout.ts',
);

afterEach(resetHerdrMock);

type Listener = (event: unknown, cx: unknown) => void;

function open(width: number, height: number) {
  herdrMock.props = () => ({ demo: true });
  const ticks: ((cx: unknown) => void)[] = [];
  let stopped = 0;
  const cx = {
    ...makeFakeContext(),
    stop_propagation: () => {
      stopped += 1;
    },
    timer: {
      every(_ms: number, run: (cx: unknown) => void) {
        ticks.push(run);
        return { cancel: () => {} };
      },
    },
  };
  const view = new SimianSpace();
  view.init({}, cx);
  view.render().onSizeChange?.({ width, height }, cx);
  view.render();
  for (const run of ticks) run(cx);
  const cards = () => {
    const found = findById(view.render(), 'left-rail');
    if (found === null) throw new Error('Expected the cards');
    return found;
  };
  /** The cards and all that holds them, from the page inward. */
  const way = () => {
    const into = (node: RecordedNode): RecordedNode[] | null => {
      if (node.idName === 'left-rail') return [node];
      for (const child of node.childNodes) {
        const found = into(child);
        if (found) return [node, ...found];
      }
      return null;
    };
    const all = into(view.render()) ?? [];
    return all.slice(all.findLastIndex((node) => has(node, 'absolute')));
  };
  return { view, cx, cards, way, stops: () => stopped, close: () => view.close(cx) };
}
const has = (node: RecordedNode, method: string): boolean =>
  method === 'absolute' ? node.isAbsolute : node.calls.some((call) => call.method === method);
const tells = (node: RecordedNode, method: string): Listener =>
  lastCallArg(node, method) as Listener;
const size = (node: RecordedNode, height: number, cx: unknown) =>
  node.onSizeChange?.({ width: 0, height }, cx);

describe('the rail on the map', () => {
  test.each([480, 360])(
    'in a window %p px high the last row can be scrolled into view, above the lower edge',
    (height) => {
      const h = open(1180, height);
      try {
        const [rail, ...inner] = h.way();
        if (!rail) throw new Error('Expected the rail');
        const room = Math.max(240, height - TOP_BAR_H - BOTTOM_BAR_H);
        const at = (method: string) => Number(lastCallArg(rail, method) ?? 0);
        // Whatever gives the rail its height, it has to leave out what lies above and below it.
        const end = has(rail, 'h_full') ? at('top') + room : room - at('bottom');
        expect(at('top')).toBeGreaterThan(0);
        expect(end).toBeLessThanOrEqual(room - at('top'));
        // The cards take the height that is left, and no more of it than they have.
        const cards = inner.at(-1) as RecordedNode;
        expect(cards.idName).toBe('left-rail');
        expect(has(cards, 'max_h_full') && has(cards, 'overflow_y_scroll')).toBe(true);
        for (const node of inner.slice(0, -1))
          expect([has(node, 'flex_1'), lastCallArg(node, 'min_h')]).toEqual([true, 0]);
        // Beside them nothing else may shrink, or the cards would reach under it.
        for (const node of rail.childNodes.filter((child) => !inner.includes(child)))
          expect(has(node, 'flex_none') || has(node, 'absolute')).toBe(true);
      } finally {
        h.close();
      }
    },
  );

  test('a bar shows that the cards scroll, and only then', () => {
    const h = open(1180, 480);
    try {
      const measured = (cards: number, room: number) => {
        const way = h.way();
        size(way.at(-1) as RecordedNode, cards, h.cx);
        size(way.at(-2) as RecordedNode, room, h.cx);
        return findNodes(h.view.render(), (node) =>
          node.calls.some(({ method }) => method === 'viewport_from_layout'),
        ).length;
      };
      expect(measured(200, 380)).toBe(0);
      expect(measured(380, 380)).toBe(1);
      expect(measured(200, 380)).toBe(0);
    } finally {
      h.close();
    }
  });

  test('a press and the wheel on a card stay there, and the sky below belongs to the map', () => {
    const h = open(1180, 900);
    try {
      const [rail, ...inner] = h.way();
      const cards = h.cards();
      for (const act of [
        () => cards.mouseDown.get('left')?.({ button: 'left', position: { x: 9, y: 9 } }, h.cx),
        () => cards.scrollWheel?.({ delta: { x: 0, y: 9 } }, h.cx),
        () => tells(cards, 'on_pinch')({ delta: 0.1 }, h.cx),
      ]) {
        const before = h.stops();
        act();
        expect(h.stops()).toBe(before + 1);
      }
      for (const node of [rail as RecordedNode, ...inner.slice(0, -1)]) {
        expect([node.mouseDown.size, node.scrollWheel, node.onClick]).toEqual([0, null, null]);
        expect(has(node, 'occlude') || has(node, 'bg')).toBe(false);
      }
    } finally {
      h.close();
    }
  });
});
