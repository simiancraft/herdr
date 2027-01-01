import { describe, expect, setSystemTime, test } from 'bun:test';
import type { KitRenderContext } from '../../../../src/lib/simian-herdr-ui/adapter/render-part.ts';
import type { RecordedNode } from '../../../mods/simian-space/kit-standin.ts';
import { pressPart } from '../pointer.ts';
import { makeFakeContext, mountKit, setupKitTestEnv } from '../standin.ts';

await setupKitTestEnv();

const { div } = await import('gpui-kit');
const { onPressClick } = await import(
  '../../../../src/lib/simian-herdr-ui/adapter/click-gesture.ts'
);
const { cardRowZones, createCardRowController, renderCardRow } = await import(
  '../../../../src/lib/simian-herdr-ui/components/carousel/card-row.ts'
);
const { attrOfNode, collectNodeText, findNodeById, readLastCallArg } = await import(
  '../../../../src/lib/simian-herdr-ui/testing/tree.ts'
);

type RowOptions = Parameters<typeof renderCardRow>[1];
type View = ReturnType<typeof mountKit>;

const NO_MODIFIERS = { shift: false, control: false, alt: false, platform: false };

/** A row of cards of 100 pixels, 10 apart, in a view of 380: three fit, and a part of the next. */
function yard(count: number, more: Partial<RowOptions> = {}) {
  const controller = createCardRowController();
  const drawn: string[] = [];
  const pressed: string[] = [];
  let options: RowOptions = {
    id: 'yard',
    label: 'Cards of the yard',
    gap: 10,
    viewWidth: 380,
    controller,
    previousIcon: 'icons/back.svg',
    nextIcon: 'icons/on.svg',
    items: new Array(count).fill(0).map((_unused, at) => ({
      id: `c${at}`,
      width: 100,
      label: `Card ${at}`,
      mark: 'circle' as const,
      color: '#ffffff',
      quietColor: '#999999',
      cardZone: () => {
        drawn.push(`c${at}`);
        const card = div().id(`body-c${at}`);
        onPressClick(card, `body-c${at}`, () => pressed.push(`c${at}`));
        return card;
      },
    })),
    ...more,
  };
  const view = mountKit((ctx: KitRenderContext) => renderCardRow(ctx, options));
  return {
    view,
    drawn,
    pressed,
    offset: () => controller.current()?.offset(),
    change: (next: Partial<RowOptions>) => {
      options = { ...options, ...next };
      view.rerender();
    },
    items: () => options.items,
  };
}

function nodeOf(view: View, id: string): RecordedNode {
  const found = findNodeById(view.root(), id);
  if (found === null) throw new Error(`${id} is not drawn`);
  return found as unknown as RecordedNode;
}

function isDrawn(view: View, id: string): boolean {
  return findNodeById(view.root(), id) !== null;
}

const press = (view: View, id: string) => pressPart(view, id, nodeOf);

/** Sends the view's window handlers what a hand does, over a card in which the press begins. */
function dragOver(view: View, card: string, from: number, to: number, hasClick = true): void {
  const cx = makeFakeContext();
  const at = (x: number) => ({
    button: 'left',
    click_count: 1,
    position: { x, y: 50 },
    local_position: { x, y: 50 },
    modifiers: NO_MODIFIERS,
  });
  const viewport = () => nodeOf(view, 'yard-viewport');
  nodeOf(view, card).mouseDown.get('left')?.(at(from), cx);
  viewport().mouseDown.get('left')?.(at(from), cx);
  for (const part of [0.5, 1]) {
    const x = from + (to - from) * part;
    const moved = viewport().calls.find(({ method }) => method === 'on_window_mouse_move')?.args[0];
    if (typeof moved !== 'function') throw new Error('The view does not follow the pointer');
    moved({ ...at(x), pressed_button: 'left' }, cx);
    view.rerender();
  }
  const up = viewport().calls.find(({ method }) => method === 'on_window_mouse_up')?.args[1];
  if (typeof up !== 'function') throw new Error('The view does not notice the release');
  up(at(to), cx);
  view.rerender();
  // The card moved along, so the host still reports its click, and its release after that.
  if (isDrawn(view, card)) {
    // A redraw between press and release can cost the host its click; the release remains.
    if (hasClick) nodeOf(view, card).onClick?.({ click_count: 1, modifiers: NO_MODIFIERS }, cx);
    nodeOf(view, card).mouseUp.get('left')?.(at(to), cx);
  }
  view.rerender();
}

function turnWheel(view: View, x: number, y: number, shift = false): boolean {
  let stopped = false;
  const cx = { ...makeFakeContext(), stop_propagation: () => (stopped = true) };
  nodeOf(view, 'yard-viewport').scrollWheel?.(
    {
      delta: { x, y },
      position: { x: 50, y: 50 },
      local_position: { x: 50, y: 50 },
      modifiers: { ...NO_MODIFIERS, shift },
    },
    cx,
  );
  view.rerender();
  return stopped;
}

describe('components/carousel card row', () => {
  test('tells each card whether more of it than its edge is in view', () => {
    const seen = new Map<string, boolean>();
    const cards = yard(6).items();
    const items = cards.map((item) => ({
      ...item,
      cardZone: (isSeen: boolean) => {
        seen.set(item.id, isSeen);
        return div();
      },
    }));
    const row = yard(6, { items });
    // The fourth card shows 50 of its 100 pixels; the fifth begins 60 beside the view.
    expect([...seen]).toEqual([
      ['c0', true],
      ['c1', true],
      ['c2', true],
      ['c3', true],
    ]);
    row.change({ cardEdge: 49 });
    expect(seen.get('c3')).toBe(true);
    row.change({ cardEdge: 50 });
    expect([...seen.values()]).toEqual([true, true, true, false]);
  });

  test('shows an arrow only where more cards follow', () => {
    const { view, offset } = yard(6);
    expect([isDrawn(view, 'yard-previous'), isDrawn(view, 'yard-next')]).toEqual([false, true]);
    press(view, 'yard-next');
    expect(offset()).toBe(190);
    expect([isDrawn(view, 'yard-previous'), isDrawn(view, 'yard-next')]).toEqual([true, true]);
    press(view, 'yard-next');
    expect(offset()).toBe(270);
    expect([isDrawn(view, 'yard-previous'), isDrawn(view, 'yard-next')]).toEqual([true, false]);
    view.dispose();
  });

  test('has neither arrows nor marks while all cards fit', () => {
    const { view } = yard(3);
    expect(['yard-previous', 'yard-next', 'yard-marks'].map((id) => isDrawn(view, id))).toEqual([
      false,
      false,
      false,
    ]);
    dragOver(view, 'body-c1', 300, 100);
    expect(turnWheel(view, -60, 0)).toBe(false);
    view.dispose();
  });

  test('an arrow keeps its press from the card behind it', () => {
    const { view } = yard(6);
    let reached = 0;
    nodeOf(view, 'yard-next').mouseDown.get('left')?.(
      { button: 'left', click_count: 1, position: { x: 1, y: 1 }, modifiers: NO_MODIFIERS },
      { ...makeFakeContext(), stop_propagation: () => (reached += 1) },
    );
    expect(reached).toBe(1);
    view.dispose();
  });

  test('an arrow shows its focus mark for the keyboard, and none for the pointer', () => {
    const { view } = yard(20);
    press(view, 'yard-next');
    expect(isDrawn(view, 'yard-next-focus-ring')).toBe(false);
    press(view, 'yard-mark-c3');
    expect(isDrawn(view, 'yard-mark-c3-focus-ring')).toBe(false);
    view.pressKey('ArrowRight');
    expect(isDrawn(view, 'yard-mark-c4-focus-ring')).toBe(true);
    view.pressKey('ArrowLeft');
    expect(isDrawn(view, 'yard-mark-c3-focus-ring')).toBe(true);

    press(view, 'yard-next');
    view.tab();
    view.shiftTab();
    expect(view.focusedId()).toBe('yard-next');
    expect(isDrawn(view, 'yard-next-focus-ring')).toBe(true);
    view.dispose();
  });

  test('marks say what stands in view, and a press on one brings its card there', () => {
    const marked: string[] = [];
    const { view, offset } = yard(12, { onMarkPress: (id) => marked.push(id) });
    const active = () =>
      new Array(12)
        .fill(0)
        .flatMap((_unused, at) =>
          attrOfNode(nodeOf(view, `yard-mark-c${at}`), 'data-state') === 'active' ? [at] : [],
        );
    expect(active()).toEqual([0, 1, 2]);
    expect(collectNodeText(nodeOf(view, 'yard-position'))).toEqual(['1 to 3 of 12']);
    press(view, 'yard-mark-c7');
    expect(marked).toEqual(['c7']);
    expect(active()).toEqual([5, 6, 7]);
    expect(collectNodeText(nodeOf(view, 'yard-position'))).toEqual(['6 to 8 of 12']);
    const before = offset();
    press(view, 'yard-mark-c6');
    expect(offset()).toBe(before);
    expect(marked).toEqual(['c7', 'c6']);
    view.dispose();
  });

  test('every mark keeps an area of 24 pixels, however many there are', () => {
    const { view } = yard(40);
    for (let at = 0; at < 40; at += 1) {
      const mark = nodeOf(view, `yard-mark-c${at}`);
      expect([readLastCallArg(mark, 'w'), readLastCallArg(mark, 'h')]).toEqual([24, 24]);
      expect(mark.tooltipText).toBe(`Card ${at}`);
    }
    expect(nodeOf(view, 'yard-marks').calls.some(({ method }) => method === 'flex_wrap')).toBe(
      true,
    );
    view.dispose();
  });

  test('a drag moves the row, comes to rest at a card, and presses nothing', () => {
    const { view, offset, pressed } = yard(12);
    dragOver(view, 'body-c2', 300, 180);
    expect(offset()).toBe(80);
    expect(pressed).toEqual([]);
    expect(readLastCallArg(nodeOf(view, 'yard-track'), 'left')).toBe(-80);
    press(view, 'body-c2');
    expect(pressed).toEqual(['c2']);
    view.dispose();
  });

  test('a press that hardly moves is a press, also when the host loses its click', () => {
    const { view, offset, pressed } = yard(12);
    dragOver(view, 'body-c1', 200, 198);
    expect(pressed).toEqual(['c1']);
    dragOver(view, 'body-c1', 200, 198, false);
    expect(pressed).toEqual(['c1', 'c1']);
    expect(offset()).toBe(0);
    view.dispose();
  });

  test('takes a sideways wheel and Shift with the wheel, and leaves the plain one to the page', () => {
    const { view, offset } = yard(12);
    expect(turnWheel(view, -60, 0)).toBe(true);
    expect(offset()).toBe(60);
    expect(turnWheel(view, 0, -40, true)).toBe(true);
    expect(offset()).toBe(100);
    expect(turnWheel(view, 0, -60)).toBe(false);
    expect(offset()).toBe(100);
    view.dispose();
  });

  test('keeps its place when cards come or go, and carries a request out once', () => {
    const { view, offset, change, items } = yard(12);
    press(view, 'yard-next');
    expect(offset()).toBe(190);
    const [first, ...rest] = items();
    if (first === undefined) throw new Error('The row has cards');
    change({ items: [{ ...first, id: 'new', label: 'New' }, first, ...rest] });
    expect(offset()).toBe(300);
    change({ items: [first, ...rest] });
    expect(offset()).toBe(190);

    change({ reveal: { id: 'c9', turn: 1 } });
    const shown = offset();
    expect(shown).toBe(740);
    press(view, 'yard-previous');
    const moved = offset();
    expect(moved).not.toBe(shown);
    change({ items: [...items()] });
    expect(offset()).toBe(moved);
    change({ reveal: { id: 'c9', turn: 2, glide: false } });
    expect(offset()).not.toBe(moved);
    view.dispose();
  });

  test('draws only the cards near the view, and those a glide passes until it is over', () => {
    const { view, drawn, change } = yard(40, { drawAhead: 50 });
    const now = Date.UTC(2026, 0, 15, 12);
    const drawnNow = () => {
      drawn.length = 0;
      change({});
      return [...new Set(drawn)];
    };
    setSystemTime(now);
    try {
      expect(drawnNow()).toEqual(['c0', 'c1', 'c2', 'c3']);
      press(view, 'yard-next');
      expect(drawnNow()).toEqual(['c0', 'c1', 'c2', 'c3', 'c4', 'c5']);
      setSystemTime(now + 5000);
      expect(drawnNow()).toEqual(['c1', 'c2', 'c3', 'c4', 'c5']);
      press(view, 'yard-mark-c39');
      expect(drawnNow()).toEqual(['c36', 'c37', 'c38', 'c39']);
    } finally {
      setSystemTime();
      view.dispose();
    }
  });

  test('an arrow names the flagged cards that lie its way, and tells how many more there are', () => {
    const flag = { icon: 'icons/sign.svg', color: '#ff0000' as const, label: 'needs you' };
    const { view, change, items } = yard(12);
    const tooltips = () =>
      ['yard-previous', 'yard-next'].map((id) =>
        isDrawn(view, id) ? nodeOf(view, id).tooltipText : null,
      );
    const flagged = (...at: number[]) =>
      change({
        items: items().map((item, i) => ({ ...item, flag: at.includes(i) ? flag : undefined })),
      });
    expect(tooltips()).toEqual([null, 'Next cards']);
    flagged(1, 3, 6);
    expect(tooltips()).toEqual([null, 'Next cards. Needs you: Card 3, Card 6']);
    flagged(3, 5, 6, 7, 8);
    expect(tooltips()).toEqual([null, 'Next cards. Needs you: Card 3, Card 5, Card 6, 2 more']);
    press(view, 'yard-next');
    expect(tooltips()).toEqual([
      'Previous cards',
      'Next cards. Needs you: Card 5, Card 6, Card 7, 1 more',
    ]);
    press(view, 'yard-mark-c8');
    expect(tooltips()).toEqual(['Previous cards. Needs you: Card 5, Card 3', 'Next cards']);
    expect(nodeOf(view, 'yard-mark-c8').tooltipText).toBe('Card 8, needs you');
    view.dispose();
  });

  test('a screen can place the marks apart from the row', () => {
    const { items, view: other } = yard(12);
    const view = mountKit((ctx: KitRenderContext) => {
      const { rowZone, marksZone } = cardRowZones(ctx, {
        id: 'yard',
        label: 'Cards of the yard',
        gap: 10,
        viewWidth: 380,
        marksVariant: 'line',
        items: items(),
      });
      const screen = div().child(
        div()
          .id('line')
          .children(marksZone === null ? [] : [marksZone]),
      );
      return screen.child(div().id('page').child(rowZone));
    });
    expect(findNodeById(nodeOf(view, 'line'), 'yard-mark-c5')).not.toBeNull();
    expect(findNodeById(nodeOf(view, 'page'), 'yard-marks')).toBeNull();
    view.dispose();
    other.dispose();
  });

  test('stands as wide as it is told, so that an arrow at its end is never beside the view', () => {
    const stageOf = (view: View) => nodeOf(view, 'yard').childNodes[0] as RecordedNode;
    expect(readLastCallArg(stageOf(yard(8, { viewWidth: 216 }).view), 'w')).toBe(216);
    expect(readLastCallArg(stageOf(yard(8, { viewWidth: undefined }).view), 'w')).toBeUndefined();
  });
});
