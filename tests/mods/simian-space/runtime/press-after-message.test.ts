/**
 * A message on the map shows its text while the pointer is on it. When something opens in the
 * meantime, Herdr never says that the pointer has left, and the map must go on all the same.
 */

import { afterEach, expect, setSystemTime, test } from 'bun:test';
import { clearClickGesture } from '../../../../src/lib/simian-herdr-ui/adapter/click-gesture.ts';
import { findNodes } from '../../../drawn-tree.ts';
import {
  findById,
  herdrMock,
  importMod,
  installKitStandin,
  lastCallArg,
  makeFakeContext,
  type RecordedNode,
  resetHerdrMock,
} from '../kit-standin.ts';

await installKitStandin();
const { default: SimianSpace } = await importMod<{
  default: new () => {
    init(props: unknown, cx: unknown): void;
    close(cx: unknown): void;
    render(): RecordedNode;
    nav: { selection: { kind: string }; camera: unknown };
    explorer: {
      chosenKey: string;
      mode: string;
      movingMap: boolean;
      mapRail: {
        over: boolean;
        onHover(part: string, over: boolean, cx: unknown): void;
        onCards(bottom: number, cx: unknown): void;
      };
      cameras: {
        atlas: {
          x: number;
          y: number;
          zoom: number;
          set(x: number, y: number, zoom: number): void;
        };
      };
    };
  };
}>('main.ts');

type Heard = (event: object, cx: unknown) => void;
function lastCall(node: RecordedNode, method: string): Heard {
  const args = node.calls.findLast((call) => call.method === method)?.args;
  if (!args) throw new Error(`Expected ${method}`);
  return args[args.length - 1] as Heard;
}
interface Point {
  readonly x: number;
  readonly y: number;
}
const PLACES = ['galaxy/mach-orbital', 'star/sys-nav', 'world/planet-arch', 'world/moon-schema'];
const SIZES = [
  { width: 360, height: 900 },
  { width: 870, height: 760 },
  { width: 1440, height: 1000 },
];
/** Within the map, where nothing is drawn. */
const SKY = { x: 6, y: 480 };

afterEach(() => {
  setSystemTime();
  resetHerdrMock();
  clearClickGesture();
});

/** The map of Demo in a window with a pointer, which tells every part the press in Herdr's order. */
function open(size: { readonly width: number; readonly height: number }) {
  herdrMock.props = () => ({ demo: true, overlay: 'ov-test' });
  const timers = new Set<(cx: unknown) => void>();
  let now = 1_760_000_000_000;
  setSystemTime(now);
  let asked = 0;
  let askedByRelease = 0;
  const cx = {
    ...makeFakeContext(),
    notify: () => {
      asked += 1;
    },
    timer: {
      every(_ms: number, fn: (cx: unknown) => void) {
        timers.add(fn);
        return { cancel: () => timers.delete(fn) };
      },
    },
  };
  const view = new SimianSpace();
  view.init({}, cx);
  view.render().onSizeChange?.(size, cx);
  const draw = () => view.render();
  const wait = (ms: number) => {
    now += ms;
    setSystemTime(now);
    for (const fn of [...timers]) fn(cx);
    draw();
  };
  const rail = size.width < 900 ? 52 : 232;
  const boxOf = (node: RecordedNode) => {
    const at = (method: string) => Number(lastCallArg(node, method) ?? lastCallArg(node, 'size'));
    return { left: at('left'), top: at('top'), w: at('w'), h: at('h') };
  };
  const parts = (root: RecordedNode) =>
    findNodes(root, ({ idName }) =>
      /^(atlas-(point|area|label|door)|traffic-|tree-)/.test(idName ?? ''),
    );
  /** The topmost first. */
  const under = (root: RecordedNode, { x, y }: Point) =>
    parts(root)
      .filter((node) => {
        const { left, top, w, h } = boxOf(node);
        return x >= left && x < left + w && y >= top && y < top + h;
      })
      .reverse();
  const middle = (id: string): Point => {
    const node = findById(draw(), id);
    if (!node) throw new Error(`Expected ${id} on the map`);
    const { left, top, w, h } = boxOf(node);
    return { x: left + w / 2, y: top + h / 2 };
  };
  const topAt = (at: Point) => under(draw(), at)[0]?.idName;
  const isOnTop = (id: string) => {
    const at = middle(id);
    return at.x > 0 && at.x < size.width - rail && topAt(at) === id;
  };
  let clickCount = 1;
  const event = ({ x, y }: Point, node?: RecordedNode) => {
    const { left, top } = node ? boxOf(node) : { left: 0, top: 0 };
    return {
      button: 'left',
      click_count: clickCount,
      position: { x: x + 500, y: y + 100 },
      local_position: { x: x - left, y: y - top },
    };
  };
  const stageOf = (root: RecordedNode) => {
    const stage = findById(root, `spatial-surface-${view.explorer.mode}`);
    if (!stage) throw new Error('The map is not open');
    return stage;
  };
  /** Every listener of the window hears of a step; Herdr itself never says that a part was left. */
  const move = (at: Point) => {
    const root = draw();
    const moved = event(at);
    lastCall(stageOf(root), 'on_window_mouse_move')(moved, cx);
    for (const node of parts(root)) {
      if (!node.calls.some(({ method }) => method === 'on_window_mouse_move')) continue;
      const { left, top, w: width, h: height } = boxOf(node);
      const bounds = { x: left, y: top, width, height };
      lastCall(node, 'on_window_mouse_move')({ ...event(at, node), bounds }, cx);
    }
  };
  const press = (at: Point, { isResting = false } = {}) => {
    if (!isResting) move(at);
    const root = draw();
    for (const node of under(root, at)) node.mouseDown.get('left')?.(event(at, node), cx);
    stageOf(root).mouseDown.get('left')?.(event(at), cx);
    root.mouseDown.get('left')?.(event(at), cx);
    const next = draw();
    let isStopped = false;
    const stopping = { ...cx, stop_propagation: () => (isStopped = true) };
    for (const node of under(next, at))
      if (!isStopped) node.mouseUp.get('left')?.(event(at, node), stopping);
    const release = lastCall(stageOf(next), 'on_window_mouse_up');
    const before = asked;
    release(event(at), cx);
    askedByRelease = asked - before;
    draw();
  };
  /**
   * The second press of a double click. Nobody knows who hears of its release first, the window or
   * the button, and Herdr may report a click of its own, also long after the press.
   */
  const pressAgain = (at: Point, { isWindowFirst = false, heldMs = 0, on = '' } = {}) => {
    clickCount = 2;
    const pressed = on === '' ? under(draw(), at) : [findById(draw(), on) as RecordedNode];
    for (const node of pressed) node.mouseDown.get('left')?.(event(at, node), cx);
    stageOf(draw()).mouseDown.get('left')?.(event(at), cx);
    draw().mouseDown.get('left')?.(event(at), cx);
    if (heldMs > 0) wait(heldMs);
    const release = () => {
      const stage = findById(draw(), `spatial-surface-${view.explorer.mode}`);
      // The press may have opened another page already.
      if (stage) lastCall(stage, 'on_window_mouse_up')(event(at), cx);
    };
    if (isWindowFirst) release();
    for (const node of pressed) {
      node.mouseUp.get('left')?.(event(at, node), cx);
      node.onClick?.({ click_count: 2 }, cx);
    }
    if (!isWindowFirst) release();
    clickCount = 1;
    draw();
  };
  /** Rests on a message that lies below a place of this kind, and shows its text there. */
  const restBelow = (place: string) => {
    for (const zoom of [0.12, 0.2, 0.3, 0.45, 0.65, 0.9])
      for (let step = 0; step < 40; step += 1) {
        const { atlas } = view.explorer.cameras;
        atlas.set(size.width / 2 - 100, size.height / 2, zoom);
        wait(150);
        for (const node of messages()) {
          const { left, top } = boxOf(node);
          for (const x of [3, 8, 12, 16, 21])
            for (const y of [3, 8, 12, 16, 21]) {
              const at = { x: left + x, y: top + y };
              if (!(topAt(at)?.startsWith(place) && at.x > 0 && at.y > 0)) continue;
              hover(node.idName ?? '', true);
              move(at);
              if (rings() === 2 && topAt(at)?.startsWith(place)) return at;
            }
        }
      }
    throw new Error(`Expected a message below ${place}`);
  };
  const messages = () => parts(draw()).filter(({ idName }) => idName?.startsWith('traffic-'));
  const hover = (id: string, isOver: boolean) => {
    const heard = lastCallArg(findById(draw(), id) as RecordedNode, 'on_hover');
    (heard as (over: boolean, cx: unknown) => void)(isOver, cx);
    draw();
  };
  /** The places with the ring of a sender or a receiver. */
  const rings = () =>
    parts(draw()).filter(
      (node) =>
        node.idName?.startsWith('atlas-point-world/') &&
        node.childNodes.some(({ calls }) => {
          const has = (method: string) => calls.some((call) => call.method === method);
          return has('inset_0') && has('rounded_full') && has('border');
        }),
    ).length;
  const act = (action: string) => {
    draw().onActions.get(`simian-space:${action}`)?.({ action: `simian-space:${action}` }, cx);
    wait(400);
  };
  const key = (name: string) => {
    draw().onKeyDown?.({ key: name, is_held: false }, cx);
    draw().onKeyUp?.({ key: name }, cx);
    wait(400);
  };
  const click = (id: string, ms = 400) => {
    const node = findById(draw(), id);
    if (!node?.onClick) throw new Error(`Expected to press ${id}`);
    // The button hears of the press first, which begins anew.
    clearClickGesture();
    node.onClick({ click_count: 1 }, cx);
    wait(ms);
  };
  /** Brings a place away from the edges, from the names, and from what lies over the map. */
  const bring = (id: string, to: Point) => {
    const { atlas } = view.explorer.cameras;
    draw();
    // In steps, because the way from a planet to its moon does not grow with the zoom alone.
    for (let step = 0; step < 24; step += 1) {
      const at = middle(id);
      const next = Math.min(1, atlas.zoom * 1.15);
      const times = next / atlas.zoom;
      const x = to.x - (at.x - atlas.x) * times;
      atlas.set(x, to.y - (at.y - atlas.y) * times, next);
      draw();
    }
  };
  /** Puts the pointer on a message of the map. */
  const rest = () => {
    const inView = messages().filter((node) => {
      const at = boxOf(node);
      const top = under(draw(), { x: at.left + 12, y: at.top + 12 })[0];
      return at.left > 0 && at.top > 0 && top?.idName === node.idName;
    });
    const id = inView[0]?.idName;
    if (!id) throw new Error('Expected a message in view');
    const at = middle(id);
    move(at);
    hover(id, true);
    move(at);
    expect(rings()).toBe(2);
    return { id, at };
  };
  /** Presses it, so that its column opens. */
  const choose = () => {
    const { id, at } = rest();
    press(at);
    expect(view.nav.selection.kind).toBe('exchange');
    wait(400);
    expect(rings()).toBe(2);
    return { id, at };
  };
  wait(400);
  return {
    view,
    draw,
    /** How often the last release of a press asked the window for a new drawing. */
    askedByRelease: () => askedByRelease,
    wait,
    move,
    press,
    pressAgain,
    restBelow,
    messages,
    isOnTop,
    topAt,
    middle,
    rings,
    hover,
    act,
    key,
    click,
    bring,
    rest,
    choose,
  };
}
type Window = ReturnType<typeof open>;

const ENDS: Record<string, (w: Window) => void> = {
  Escape: (w) => w.act('escape'),
  'its X': (w) => w.click('inspector-close'),
  'a press on the sky': (w) => w.press(SKY),
  'the tree and back': (w) => {
    w.key('2');
    expect(w.view.explorer.mode).toBe('tree');
    w.key('1');
  },
  'the agents and back': (w) => {
    w.key('4');
    w.key('1');
  },
  'Escape, and then Fit': (w) => {
    w.act('escape');
    w.click('spatial-fit');
  },
};

for (const size of SIZES)
  test.each(Object.keys(ENDS))(
    `at ${size.width} px the map chooses again after a message and %s`,
    (end) => {
      for (const place of PLACES) {
        const w = open(size);
        w.choose();
        ENDS[end]?.(w);
        expect(w.view.nav.selection.kind, place).toBe('none');
        expect(w.view.explorer.chosenKey, place).toBe('');
        expect(w.rings(), place).toBe(0);
        const id = `atlas-point-${place}`;
        if (!w.isOnTop(id)) w.bring(id, { x: 150, y: 300 });
        w.press(w.middle(id));
        expect(w.view.explorer.chosenKey, place).toBe(place);
        w.view.close(null);
      }
    },
  );

const LOST: Record<string, (w: Window) => void> = {
  'a line of hints came': (w) => w.key('tab'),
  'another page was open': (w) => {
    w.key('2');
    w.key('1');
  },
  'nothing happened at all': () => undefined,
};
test.each(Object.keys(LOST))('a message is left by a step of the pointer alone, when %s', (way) => {
  for (const size of SIZES) {
    const w = open(size);
    const { at } = w.rest();
    LOST[way]?.(w);
    w.move({ x: at.x + 60, y: at.y });
    expect(w.rings()).toBe(0);
    const id = 'atlas-point-star/sys-nav';
    w.bring(id, { x: 150, y: 300 });
    w.press(w.middle(id));
    expect(w.view.explorer.chosenKey).toBe('star/sys-nav');
    w.view.close(null);
  }
});

test('a message keeps showing its text while the pointer moves on it', () => {
  const w = open(SIZES[1] as (typeof SIZES)[number]);
  const { at } = w.rest();
  for (const step of [4, 9, -8]) {
    w.move({ x: at.x + step, y: at.y });
    expect(w.rings()).toBe(2);
  }
  w.view.close(null);
});

test('a tile of the tree lets go of the pointer although Herdr does not say so', () => {
  const w = open(SIZES[2] as (typeof SIZES)[number]);
  w.key('2');
  const id = 'tree-body-planet-arch';
  const isPointedAt = () => findById(w.draw(), `${id}-view`) !== null;
  const { x, y } = w.middle(id);
  expect(isPointedAt()).toBe(false);
  w.hover(id, true);
  w.move({ x, y });
  expect(isPointedAt()).toBe(true);
  w.move({ x, y: y + 300 });
  expect(isPointedAt()).toBe(false);
  w.view.close(null);
});

test('the rail lets go of the pointer, and messages show their text again', () => {
  const w = open(SIZES[1] as (typeof SIZES)[number]);
  const cx = makeFakeContext();
  const bounds = { x: 0, y: 0, width: 44, height: 300 };
  const step = (x: number) => ({ local_position: { x, y: 20 }, bounds });
  const listening = () =>
    findNodes(w.draw(), ({ idName, calls }) => {
      const isMessage = idName?.startsWith('traffic-') === true;
      return !isMessage && calls.some(({ method }) => method === 'on_hover');
    });
  w.click('mini-open');
  const count = listening().length;
  // The cards, the small map, and what it opened beside the rail.
  expect(count).toBe(3);
  for (let part = 0; part < count; part += 1) {
    const now = () => listening()[part] as RecordedNode;
    lastCall(now(), 'on_hover')(true as unknown as object, cx);
    expect(() => w.rest()).toThrow();
    lastCall(now(), 'on_window_mouse_move')(step(20), cx);
    expect(() => w.rest()).toThrow();
    lastCall(now(), 'on_window_mouse_move')(step(90), cx);
    const { at } = w.rest();
    w.move({ x: at.x + 60, y: at.y });
  }
  w.view.close(null);
});

test('a press that did not become a click lets go of the message as well', () => {
  const w = open(SIZES[1] as (typeof SIZES)[number]);
  w.rest();
  // Nothing is under this press, as when the message has gone on meanwhile.
  w.press(SKY, { isResting: true });
  expect(w.rings()).toBe(0);
  // Without a new drawing the rings would stay until the next step of the map.
  expect(w.askedByRelease()).toBe(1);
  w.press(SKY, { isResting: true });
  expect(w.askedByRelease()).toBe(0);
  w.view.close(null);
});

const GONE: Record<string, (w: Window) => void> = {
  'went on under it': (w) => {
    const { atlas } = w.view.explorer.cameras;
    atlas.set(atlas.x, atlas.y + 2000, atlas.zoom);
    w.draw();
    atlas.set(atlas.x, atlas.y - 2000, atlas.zoom);
  },
  'ran out': (w) => w.wait(3 * 3_600_000),
  'is still there': () => undefined,
};
test.each(Object.keys(GONE))(
  'a pointer that rests where a message %s presses what is there now',
  (way) => {
    for (const size of SIZES)
      for (const place of PLACES) {
        const w = open(size);
        const { at } = w.rest();
        GONE[way]?.(w);
        const id = `atlas-point-${place}`;
        w.bring(id, at);
        // No step between: Herdr tells of an exit only with the next one.
        expect(w.isOnTop(id), place).toBe(true);
        w.press(w.middle(id), { isResting: true });
        expect(w.view.explorer.chosenKey, place).toBe(place);
        // A chosen planet has a ring of its own.
        expect(w.rings(), place).toBe(place.startsWith('world/') ? 1 : 0);
        w.view.close(null);
      }
  },
);

test('a message does not wait for the pointer after another page, or after its column closed', () => {
  const w = open(SIZES[2] as (typeof SIZES)[number]);
  w.rest();
  w.key('4');
  w.key('backspace');
  expect(w.view.explorer.mode).toBe('atlas');
  expect(w.rings()).toBe(0);
  const { id } = w.choose();
  // The pointer comes back to it beside the open column, and Herdr never says that it left.
  w.hover(id, true);
  w.act('escape');
  expect(w.rings()).toBe(0);
  w.view.close(null);
});

test('a press beside a sun means the sun, not the message that was pressed before', () => {
  const w = open(SIZES[1] as (typeof SIZES)[number]);
  w.choose();
  w.act('escape');
  const sun = w.middle('atlas-point-star/sys-nav');
  const around = Array.from({ length: 32 }, (_, n) => {
    const angle = (n / 16) * Math.PI;
    return { x: sun.x + 15 * Math.cos(angle), y: sun.y + 15 * Math.sin(angle) };
  });
  const beside = around.find((at) => w.topAt(at) === 'atlas-area-star/sys-nav');
  if (!beside) throw new Error('Expected room beside the sun');
  w.press(beside);
  expect(w.view.nav.selection.kind).toBe('none');
  expect(w.view.explorer.chosenKey).toBe('star/sys-nav');
  w.view.close(null);
});

const ABOVE = [
  'atlas-point-world/planet',
  'atlas-point-world/moon',
  'atlas-point-star/',
  'atlas-label-',
];
test.each(ABOVE)(
  'a double click on a message below %s opens the message and nothing else',
  (place) => {
    for (const isWindowFirst of [false, true])
      for (const way of Object.keys(GONE)) {
        const w = open(SIZES[1] as (typeof SIZES)[number]);
        const at = w.restBelow(place);
        const before = JSON.stringify(w.view.nav.camera);
        w.press(at);
        const opened = { ...w.view.nav.selection };
        expect(opened.kind, way).toBe('exchange');
        w.wait(120);
        GONE[way]?.(w);
        w.pressAgain(at, { isWindowFirst });
        w.pressAgain(at, { isWindowFirst, heldMs: 1500 });
        expect(w.view.nav.selection, way).toEqual(opened);
        expect(JSON.stringify(w.view.nav.camera), way).toBe(before);
        expect(w.view.explorer.chosenKey, way).toBe('');
        w.view.close(null);
      }
  },
);

test('the second press of it does not press the column that has opened under the pointer', () => {
  const w = open(SIZES[1] as (typeof SIZES)[number]);
  const { at } = w.choose();
  w.pressAgain(at, { on: 'inspector-close' });
  expect(w.view.nav.selection.kind).toBe('exchange');
  // A press of its own closes it.
  w.press(at);
  w.click('inspector-close');
  expect(w.view.nav.selection.kind).toBe('none');
  w.view.close(null);
});

test.each(['star/sys-nav', 'world/planet-arch'])(
  'a double click on %s opens its page, also where a message was opened before',
  (place) => {
    for (const isAfterMessage of [false, true]) {
      const w = open(SIZES[1] as (typeof SIZES)[number]);
      if (isAfterMessage) {
        w.choose();
        w.act('escape');
      }
      const id = `atlas-point-${place}`;
      w.bring(id, { x: 150, y: 300 });
      const before = JSON.stringify(w.view.nav.camera);
      const at = w.middle(id);
      w.press(at);
      expect(w.view.explorer.chosenKey).toBe(place);
      w.wait(120);
      w.pressAgain(at);
      expect(JSON.stringify(w.view.nav.camera)).not.toBe(before);
      w.view.close(null);
    }
  },
);

test('a press on the sky leaves a chosen place as it is, on the map and in the tree', () => {
  for (const place of PLACES) {
    const w = open(SIZES[1] as (typeof SIZES)[number]);
    const id = `atlas-point-${place}`;
    w.bring(id, { x: 150, y: 300 });
    w.press(w.middle(id));
    w.press(SKY);
    expect(w.view.explorer.chosenKey).toBe(place);
    w.view.close(null);
  }
  const w = open(SIZES[2] as (typeof SIZES)[number]);
  w.key('2');
  w.press(w.middle('tree-body-planet-arch'));
  const chosen = { ...w.view.nav.selection };
  expect(chosen.kind).toBe('body');
  w.wait(400);
  w.press(SKY);
  expect(w.view.nav.selection).toEqual(chosen as { kind: string });
  w.view.close(null);
});

test('a message that opens without a release lets the map go on, and another beside it stops it', () => {
  const w = open(SIZES[2] as (typeof SIZES)[number]);
  const isMoving = (dot: string) => {
    const { x } = w.middle(dot);
    w.wait(400);
    return w.middle(dot).x !== x;
  };
  const { id } = w.rest();
  expect(isMoving(id)).toBe(false);
  // Herdr may tell of the click alone.
  w.click(id);
  expect(w.view.nav.selection.kind).toBe('exchange');
  expect(isMoving(id)).toBe(true);
  w.hover(id, true);
  expect(isMoving(id)).toBe(false);
  w.view.close(null);
});

test('a double click beside the open column of a message opens the page of that place', () => {
  const w = open(SIZES[1] as (typeof SIZES)[number]);
  w.choose();
  const id = 'atlas-point-star/sys-nav';
  w.bring(id, { x: 150, y: 300 });
  const at = w.middle(id);
  w.press(at);
  expect(w.view.explorer.chosenKey).toBe('star/sys-nav');
  w.wait(120);
  w.pressAgain(at);
  expect(w.view.nav.camera).toMatchObject({ scale: 'system', systemId: 'sys-nav' });
  w.view.close(null);
});

test('a double click does not go on to a message that has come under the pointer', () => {
  const w = open(SIZES[2] as (typeof SIZES)[number]);
  const { id, at } = w.choose();
  const opened = { ...w.view.nav.selection };
  const other = w.messages().find(({ idName }) => idName !== id)?.idName;
  if (!other) throw new Error('Expected a second message');
  w.pressAgain(at, { on: other });
  expect(w.view.nav.selection).toEqual(opened);
  w.view.close(null);
});

test('a press on a message that shows its text stops a map on its way', () => {
  const w = open(SIZES[2] as (typeof SIZES)[number]);
  const { atlas } = w.view.explorer.cameras;
  const whole = atlas.zoom;
  w.click('spatial-in');
  w.click('spatial-in');
  w.click('spatial-in');
  w.click('spatial-fit', 60);
  const { at } = w.rest();
  w.press(at);
  expect(w.view.nav.selection.kind).toBe('exchange');
  const held = atlas.zoom;
  expect(held).toBeGreaterThan(whole);
  w.wait(900);
  expect(atlas.zoom).toBe(held);
  w.view.close(null);
});
