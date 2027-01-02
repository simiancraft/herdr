import { afterEach, expect, setSystemTime, test } from 'bun:test';
import { clearClickGesture } from '../../../../src/lib/simian-herdr-ui/adapter/click-gesture.ts';
import { findNodes, findPathById } from '../../../drawn-tree.ts';
import {
  collectText,
  findById,
  herdrMock,
  importMod,
  installKitStandin,
  lastCallArg,
  makeFakeContext,
  type RecordedNode,
  resetHerdrMock,
} from '../kit-standin.ts';
import { panelHeight } from '../panel-height.ts';

await installKitStandin();
const { default: SimianSpace } = await importMod<{
  default: new () => {
    init(props: unknown, cx: unknown): void;
    close(cx: unknown): void;
    render(): RecordedNode;
    explorer: {
      mode: string;
      seen: { canvasWidth: number; canvasHeight: number; camera: MapCamera };
    };
  };
}>('main.ts');
interface MapCamera {
  readonly x: number;
  readonly y: number;
  readonly zoom: number;
  set(x: number, y: number, zoom: number): void;
}
const { quantizeViewport } = await importMod<{
  quantizeViewport: (w: number, h: number) => { width: number; height: number };
}>('model/geometry.ts');
const { RAIL_W } = await importMod<{ RAIL_W: number }>('views/shell/layout.ts');

const PLANET = 'world/planet-arch';
const DOT = `atlas-point-${PLANET}`;

/** At how many milliseconds of a glide a test looks; `GLIDE_TIMES=all` adds the further ones. */
const times = (few: readonly number[], more: readonly number[]) =>
  process.env.GLIDE_TIMES === 'all' ? [...few, ...more] : few;

afterEach(() => {
  setSystemTime();
  resetHerdrMock();
});

/** The mod in a window of its own clock. */
function open(size: { width: number; height: number }) {
  herdrMock.props = () => ({ demo: true, overlay: 'ov-test' });
  const timers = new Set<{ ms: number; due: number; fn: (cx: unknown) => void }>();
  let now = 1_760_000_000_000;
  setSystemTime(now);
  let drawn: RecordedNode | null = null;
  const cx = {
    ...makeFakeContext(),
    notify: () => {
      drawn = null;
    },
    timer: {
      every(ms: number, fn: (cx: unknown) => void) {
        const timer = { ms, due: now + ms, fn };
        timers.add(timer);
        return { cancel: () => timers.delete(timer) };
      },
    },
  };
  const view = new SimianSpace();
  view.init({}, cx);
  /** Like the host, this draws anew only when the mod has asked for it. */
  const draw = () => (drawn ??= view.render());
  const find = (id: string) => findById(draw(), id);
  const click = (id: string, count = 1) => {
    const press = find(id)?.onClick;
    if (!press) throw new Error(`Expected a clickable ${id}`);
    press({ click_count: count }, cx);
  };
  const act = (action: string) =>
    draw().onActions.get(`simian-space:${action}`)?.({ action: `simian-space:${action}` }, cx);
  const key = (name: string) => {
    draw().onKeyDown?.({ key: name, is_held: false }, cx);
    draw().onKeyUp?.({ key: name }, cx);
  };
  /** What the toolbar of the map says, in percent. */
  const scale = () => {
    const isZoom = (text: string) => /^\d+%$/.test(text);
    const words = findNodes(draw(), ({ texts }) => texts.some(isZoom))[0]?.texts.find(isZoom);
    if (!words) throw new Error('The map is not open');
    return Number.parseInt(words, 10);
  };
  /** Presses one after the other, all before the next drawing. */
  const clickAtOnce = (...ids: string[]) => {
    const root = draw();
    for (const press of ids.map((id) => findById(root, id)?.onClick)) {
      if (!press) throw new Error(`Expected only clickable ones in ${ids}`);
      press({ click_count: 1 }, cx);
    }
  };
  /**
   * The pointer at something drawn, `late` after the drawing: pressed, held for a while, moved by `by`, and released.
   * False when something else has come under the pointer by then, or it was released just beside it.
   * Two presses at the same `y` are at the same spot, and the second opens a place before its release.
   */
  const press = (
    id: string,
    { by = 0, y = 900, count = 1, hold = () => {}, late = () => {}, isOff = false } = {},
  ) => {
    const shown = () => {
      const root = draw();
      const path = findPathById(root, id);
      const map = findNodes(root, ({ idName }) => /^spatial-surface-/.test(idName ?? ''))[0];
      const under = map?.idName ? findPathById(root, map.idName) : null;
      if (!(path && map && under)) throw new Error(`Expected ${id} on or beside a map`);
      const at = ['left', 'top'].map((side) =>
        path.reduce((sum, part) => sum + Number(lastCallArg(part, side) ?? 0), 0),
      );
      return { path, map, under, at };
    };
    const event = (x: number) => ({
      button: 'left',
      click_count: count,
      position: { x, y },
    });
    const { path, under, at } = shown();
    // What lies over the map hears the press first, then the map, then what holds them both.
    const way = [
      ...path.filter((part) => !under.includes(part)).reverse(),
      ...under.filter((part) => !path.includes(part)).reverse(),
      ...path.filter((part) => under.includes(part)).reverse(),
    ];
    late();
    // The press comes before the drawing that these steps have asked for.
    drawn = null;
    let isStopped = false;
    const stopping = { ...cx, stop_propagation: () => (isStopped = true) };
    for (const part of way) if (!isStopped) part.mouseDown.get('left')?.(event(900), stopping);
    hold();
    if (view.explorer.mode === 'cards') {
      clearClickGesture();
      return true;
    }
    const observe = (name: string, x: number) => {
      const fn = shown()
        .map.calls.find(({ method }) => method === name)
        ?.args.at(-1);
      if (typeof fn !== 'function') throw new Error(`Expected ${name} on the map`);
      fn(event(x), cx);
    };
    if (by !== 0) observe('on_window_mouse_move', 900 + by);
    const next = shown();
    observe('on_window_mouse_up', 900 + by);
    // A planet turns on, by less than this.
    const isHit = !isOff && next.at.every((side, k) => Math.abs(side - Number(at[k])) <= 4);
    if (isHit) {
      const node = next.path.at(-1);
      node?.mouseUp.get('left')?.(event(900 + by), cx);
      if (by === 0) node?.onClick?.(event(900), cx);
    }
    // `click` reports no press before it.
    clearClickGesture();
    return isHit;
  };
  /** Everything on the map that one picture of it lets one press, with its place there. */
  const pressables = () => {
    const root = draw();
    const map = findNodes(root, ({ idName }) => /^spatial-surface-/.test(idName ?? ''))[0];
    const ids = map ? findNodes(map, (node) => node.onClick !== undefined) : [];
    return ids.flatMap(({ idName: id }) => {
      const path = id ? findPathById(root, id) : null;
      if (!(id && path)) return [];
      const at = ['left', 'top'].map((side) =>
        path.reduce((sum, part) => sum + Number(lastCallArg(part, side) ?? 0), 0),
      );
      const event = { button: 'left', click_count: 1, position: { x: 900, y: 900 } };
      const down = () => {
        drawn = null;
        for (const part of path.toReversed()) part.mouseDown.get('left')?.(event, cx);
        // `click` reports no press before it.
        clearClickGesture();
      };
      return [{ id, at, down }];
    });
  };
  const sky = (how?: Parameters<typeof press>[1]) => press('spatial-surface-atlas', how);
  let shownSize = size;
  const resize = (next: { width: number; height: number }) => {
    shownSize = next;
    return draw().onSizeChange?.(next, cx);
  };
  resize(size);
  draw();
  /** Time goes by. Of what moves, the first step, the last, and some between are drawn, as in a busy window. */
  const run = (ms: number, first = now) => {
    const end = now + ms;
    for (let next = first; now < end; ) {
      now += 20;
      setSystemTime(now);
      for (const timer of [...timers]) {
        if (now < timer.due) continue;
        timer.due = Math.max(timer.due + timer.ms, now);
        timer.fn(cx);
      }
      if (drawn || (now < next && now < end)) continue;
      draw();
      next = now + 100;
    }
  };
  // No test looks at the map before it has settled.
  run(600, now + 600);
  const pose = () => {
    draw();
    const { x, y, zoom } = view.explorer.seen.camera;
    return { x, y, zoom };
  };
  /** The map lies so that the middle of this stands at a place of it. */
  const put = (id: string, x: number, y: number, zoom: number) => {
    const { camera, canvasWidth, canvasHeight } = view.explorer.seen;
    const first = boxOf(find(id));
    const ratio = zoom / camera.zoom;
    camera.set(
      canvasWidth / 2 - (first.x - camera.x) * ratio,
      canvasHeight / 2 - (first.y - camera.y) * ratio,
      zoom,
    );
    drawn = null;
    const at = boxOf(find(id));
    camera.set(camera.x + x - at.x, camera.y + y - at.y, zoom);
    drawn = null;
  };
  /** The map as it is drawn, which a rounded window makes a little larger than it counts. */
  const room = () => {
    draw();
    const { canvasWidth, canvasHeight } = view.explorer.seen;
    const counted = quantizeViewport(shownSize.width, shownSize.height);
    return {
      width: canvasWidth + shownSize.width - counted.width,
      height: canvasHeight + shownSize.height - counted.height,
      canvasWidth,
      canvasHeight,
    };
  };
  return {
    pose,
    put,
    room,
    find,
    pathTo: (id: string) => findPathById(draw(), id) ?? [],
    click,
    clickAtOnce,
    press,
    pressables,
    sky,
    resize,
    act,
    key,
    scale,
    run,
    close: () => view.close(cx),
  };
}
type Window = ReturnType<typeof open>;

/** The middle of something on the map, and its size. */
function boxOf(node: RecordedNode | null) {
  if (!node) throw new Error('Expected it on the map');
  const last = (method: string) => Number(lastCallArg(node, method));
  const w = last(lastCallArg(node, 'w') === undefined ? 'size' : 'w');
  const h = last(lastCallArg(node, 'h') === undefined ? 'size' : 'h');
  return { x: last('left') + w / 2, y: last('top') + h / 2, w, h };
}

const isMarked = (w: Window, dot = DOT) =>
  w.find(dot)?.childNodes.some((node) => lastCallArg(node, 'border') !== undefined) ?? false;
const hasCard = (w: Window) => w.find('atlas-inspect') !== null;
const toPlanet = (w: Window) => {
  w.click(DOT, 2);
  expect(w.find('spatial-atlas')).toBeNull();
};
/** Steps with the keyboard to a place, and presses Enter there. */
const byKey = (w: Window, id: string) => {
  for (let step = 0; step < 80; step += 1) {
    const node = w.find(id);
    if (node && findById(node, 'keyboard-focus-mark')) {
      w.key('enter');
      return;
    }
    w.act('focus-next');
  }
  throw new Error(`The keyboard never stood on ${id}`);
};

test.each([
  ['the navigation', (w: Window) => w.click('nav-universe')],
  ['the small map', (w: Window) => w.click('mini-universe')],
  ['the navigation under the keyboard', (w: Window) => byKey(w, 'nav-universe')],
  ['the small map under the keyboard', (w: Window) => byKey(w, 'mini-universe')],
  ['the key 1', (w: Window) => w.key('1')],
])('from a planet %s leads to the whole map, which glides out from there', (_way, leave) => {
  const w = open({ width: 1440, height: 1180 });
  try {
    const whole = w.scale();
    w.click('spatial-in');
    w.click(DOT);
    w.run(600);
    const zoomed = w.scale();
    expect(zoomed).toBeGreaterThan(whole);
    expect([isMarked(w), hasCard(w)]).toEqual([true, true]);
    toPlanet(w);
    leave(w);
    expect([isMarked(w), hasCard(w)]).toEqual([true, false]);
    const way = [w.scale()];
    // Every step is drawn here, since a drawing must not begin the glide anew.
    while (way.length < 30) {
      w.run(20);
      way.push(w.scale());
    }
    expect(way[0]).toBeGreaterThan(whole + 10);
    for (const [at, scale] of way.slice(1).entries())
      expect(scale).toBeLessThanOrEqual(way[at] ?? 0);
    expect(new Set(way).size).toBeGreaterThan(5);
    expect(way.at(-1)).toBe(whole);
    expect([isMarked(w), hasCard(w)]).toEqual([true, false]);
    // Back goes the same way: first to the planet, then to the map as it stood, with its card.
    w.click('top-back');
    expect(w.find('planet-next')).not.toBeNull();
    w.click('top-back');
    w.run(600);
    expect(w.scale()).toBe(zoomed);
    expect([isMarked(w), hasCard(w)]).toEqual([true, true]);
  } finally {
    w.close();
  }
});

test('with reduced motion the whole map stands there at once, and the planet is marked', () => {
  const w = open({ width: 1440, height: 1180 });
  try {
    w.click('toggle-reduced-motion');
    const whole = w.scale();
    toPlanet(w);
    w.click('nav-universe');
    expect(w.scale()).toBe(whole);
    expect([isMarked(w), hasCard(w)]).toEqual([true, false]);
    w.run(600);
    expect(w.scale()).toBe(whole);
  } finally {
    w.close();
  }
});

test('on the open map, and from the agents, the navigation shows the whole map without a card', () => {
  const w = open({ width: 1440, height: 1180 });
  try {
    const whole = w.scale();
    for (const way of [['nav-universe'], ['nav-agents', 'nav-universe']]) {
      w.click('spatial-in');
      w.click(DOT);
      w.run(600);
      expect(w.scale()).toBeGreaterThan(whole);
      for (const id of way) w.click(id);
      w.run(600);
      expect(w.scale()).toBe(whole);
      expect([isMarked(w), hasCard(w)]).toEqual([false, false]);
    }
  } finally {
    w.close();
  }
});

test('the button of a card in the tree still opens the map at that place, with the card', () => {
  const w = open({ width: 1440, height: 1180 });
  try {
    const whole = w.scale();
    w.click('nav-tree');
    w.click('tree-body-planet-arch');
    w.click('tree-in-universe');
    w.run(600);
    expect(w.scale()).toBeGreaterThan(whole);
    expect([isMarked(w), hasCard(w)]).toEqual([true, true]);
  } finally {
    w.close();
  }
});

/** A window on the planet's own screen, and the scale of the whole map. */
function openPlanet() {
  const w = open({ width: 1440, height: 1180 });
  const whole = w.scale();
  toPlanet(w);
  w.run(200);
  return { w, whole };
}

test.each([
  ['', () => {}],
  [' with reduced motion', (w: Window) => w.click('toggle-reduced-motion')],
])(
  'the navigation closes a panel beside the open map, and the whole map takes its room%s',
  (_name, prepare) => {
    const w = open({ width: 1440, height: 1180 });
    try {
      prepare(w);
      const whole = w.scale();
      w.click('spatial-in');
      w.run(600);
      w.click('top-needs-you');
      w.run(600);
      expect(w.find('inspector-close')).not.toBeNull();
      expect(w.scale()).toBeGreaterThan(whole);
      w.click('nav-universe');
      w.run(600);
      expect(w.find('inspector-close')).toBeNull();
      expect(w.scale()).toBe(whole);
    } finally {
      w.close();
    }
  },
);

test('the map glides on to the whole when the window changes on the way', () => {
  const size = { width: 1500, height: 1000 };
  const plain = open(size);
  const whole = plain.scale();
  plain.close();
  const w = open({ width: 1440, height: 1180 });
  try {
    w.click('spatial-in');
    w.click(DOT);
    w.run(600);
    w.click('nav-universe');
    w.resize(size);
    w.run(600);
    expect(w.scale()).toBe(whole);
  } finally {
    w.close();
  }
});

test('a second press, at once or later, leads to the whole map as well and leaves the mark', () => {
  for (const wait of times([0, 160], [60, 1000])) {
    const { w, whole } = openPlanet();
    try {
      if (wait === 0) {
        w.clickAtOnce('nav-universe', 'nav-universe');
        expect(w.scale()).toBeGreaterThan(whole);
      } else {
        w.click('nav-universe');
        w.run(wait);
        w.click('mini-universe');
      }
      w.run(1000);
      expect([wait, w.scale()]).toEqual([wait, whole]);
      expect([isMarked(w), hasCard(w)]).toEqual([true, false]);
    } finally {
      w.close();
    }
  }
});

test('Back to a map that was left on its way shows the whole, with its mark', () => {
  for (const wait of times([0, 160], [20, 1000])) {
    const { w, whole } = openPlanet();
    try {
      w.click('nav-universe');
      w.run(wait);
      w.click('nav-agents');
      w.run(400);
      w.click('top-back');
      expect([wait, w.scale(), isMarked(w)]).toEqual([wait, whole, true]);
      // The same holds for the glide of the button that fits the map.
      w.click('spatial-in');
      w.click('spatial-fit');
      w.run(wait);
      w.click('nav-agents');
      w.click('top-back');
      w.run(600);
      expect([wait, w.scale()]).toEqual([wait, whole]);
    } finally {
      w.close();
    }
  }
});

test('the hand that zooms wins over the glide, also before it begins', () => {
  for (const wait of times([0, 160], [40])) {
    const { w, whole } = openPlanet();
    try {
      w.click('nav-universe');
      w.run(wait);
      w.click('spatial-in');
      const zoomed = w.scale();
      expect(zoomed).toBeGreaterThan(whole);
      w.run(1000);
      expect([wait, w.scale()]).toEqual([wait, zoomed]);
    } finally {
      w.close();
    }
  }
});

test('a click on the sky lets the map glide on, and a drag stops it there', () => {
  for (const wait of times([0, 140], [60])) {
    const { w, whole } = openPlanet();
    try {
      w.click('mini-universe');
      w.run(wait);
      w.sky();
      w.run(600);
      expect([wait, w.scale()]).toEqual([wait, whole]);
      toPlanet(w);
      w.click('mini-universe');
      w.run(wait);
      let held = 0;
      const hold = () => {
        // Long enough for the glide to begin under the press.
        w.run(100);
        held = w.scale();
      };
      w.sky({ by: 60, hold });
      w.run(600);
      expect([wait, w.scale()]).toEqual([wait, held]);
      expect(held).toBeGreaterThan(whole);
    } finally {
      w.close();
    }
  }
});

test('a click on the sky takes the mark away, and nothing else that moves the map does', () => {
  const { w } = openPlanet();
  try {
    w.click('mini-universe');
    w.run(200);
    // The second press of a double click on the small map, which has moved from under it.
    w.sky({ count: 2 });
    w.run(600);
    expect(isMarked(w)).toBe(true);
    w.sky({ by: 60 });
    // The small map lies over the sky.
    for (const id of ['mini-universe', 'mini-places', 'mini-places'])
      expect(w.press(id)).toBe(true);
    for (const id of ['spatial-in', 'spatial-out', 'spatial-fit']) w.click(id);
    w.click('top-needs-you');
    w.click('inspector-close');
    w.run(600);
    expect(isMarked(w)).toBe(true);
    w.sky();
    expect(isMarked(w)).toBe(false);
  } finally {
    w.close();
  }
});

const zoomInAndFit = (w: Window) => {
  for (let step = 0; step < 4; step += 1) w.click('spatial-in');
  w.run(300);
  w.click('spatial-fit');
};
test.each<[string, string, (w: Window) => void]>([
  ['a planet after Fit', DOT, zoomInAndFit],
  ['a name after Fit', 'atlas-label-star/sys-nav', zoomInAndFit],
  [
    'a sun after a jump',
    'atlas-point-star/sys-telemetry',
    (w) => w.click('mini-star/sys-telemetry'),
  ],
  [
    'a planet one comes from',
    DOT,
    (w) => {
      toPlanet(w);
      w.click('nav-universe');
    },
  ],
])('%s stays under the pointer from the press to the release', (_name, id, begin) => {
  for (const wait of times([120], [60, 200])) {
    const w = open({ width: 1440, height: 1180 });
    try {
      begin(w);
      w.run(wait);
      // The glide is a few steps ahead of the picture under the pointer.
      expect(w.press(id, { late: () => w.run(60), hold: () => w.run(100) })).toBe(true);
      expect(hasCard(w)).toBe(true);
    } finally {
      w.close();
    }
  }
});

test.each<[string, (w: Window) => void]>([
  ['the map', () => {}],
  ['the map with a card', (w) => w.click(DOT)],
  ['the tree', (w) => w.click('nav-tree')],
  [
    'the tree with a card marked',
    (w) => {
      w.click('nav-tree');
      w.click('tree-body-planet-arch');
    },
  ],
])('a press stops everything that moves with %s where the picture shows it', (_name, begin) => {
  const w = open({ width: 1440, height: 900 });
  try {
    begin(w);
    w.run(600);
    zoomInAndFit(w);
    w.run(40);
    const shown = w.scale();
    const drawn = w.pressables();
    w.run(60);
    const later = new Map(w.pressables().map(({ id, at }) => [id, at]));
    const moving = drawn.filter(({ id, at }) => {
      const next = later.get(id);
      return !next?.every((side, k) => Math.abs(side - (at[k] ?? 0)) < 1);
    });
    expect(moving.length).toBeGreaterThan(10);
    // One of each kind: `atlas-label-star/sys-nav` stands for all suns' names.
    const kinds = new Map(moving.map((one) => [/^[^/]+(?=\/)|^\w+-\w+/.exec(one.id)?.[0], one]));
    expect(kinds.size).toBeGreaterThan(3);
    const missed = [...kinds.values()].filter(({ down }) => {
      w.click('spatial-fit');
      w.run(40);
      const before = w.scale();
      down();
      return before === shown || w.scale() !== shown;
    });
    expect(missed.map(({ id }) => id)).toEqual([]);
  } finally {
    w.close();
  }
});

test('the button beside a place opens it during a glide, too', () => {
  for (const wait of times([40, 160], [100, 240])) {
    const w = open({ width: 1440, height: 1180 });
    try {
      w.click(DOT);
      w.run(400);
      zoomInAndFit(w);
      w.run(wait);
      const isHit = w.press('atlas-door', { hold: () => w.run(100) });
      expect([wait, isHit]).toEqual([wait, true]);
      expect(w.find('spatial-atlas')).toBeNull();
      expect(w.find('planet-next')).not.toBeNull();
    } finally {
      w.close();
    }
  }
});

const SYSTEM = 'tree-system-sys-nav';
const inTree = (w: Window) => {
  w.click('nav-tree');
  w.run(600);
};
/** The scale of the whole as Fit shows it, which the first visit to the tree does not. */
const fitted = (begin: (w: Window) => void) => {
  const w = open({ width: 1440, height: 1180 });
  try {
    begin(w);
    zoomInAndFit(w);
    w.run(600);
    return w.scale();
  } finally {
    w.close();
  }
};

test('two presses at once show the whole of a window that has changed on another page', () => {
  const w = open({ width: 1440, height: 1180 });
  const next = { width: 1440, height: 900 };
  try {
    w.click(DOT);
    w.run(400);
    expect(hasCard(w)).toBe(true);
    w.click('nav-agents');
    w.resize(next);
    w.run(200);
    w.clickAtOnce('nav-universe', 'nav-universe');
    w.run(600);
    const other = open(next);
    try {
      expect(w.scale()).toBe(other.scale());
    } finally {
      other.close();
    }
  } finally {
    w.close();
  }
});

/** With a card open the whole stands beside it, so Back from a chosen place shows that. */
const choose = (w: Window) => w.click(DOT);
test.each<[string, string, (w: Window) => void, (w: Window) => void, (w: Window) => void]>([
  ['the button beside a place', 'atlas-door', choose, () => {}, choose],
  ['a place, then its button', DOT, () => {}, (w) => w.click('atlas-door'), choose],
  ['a system in the tree', SYSTEM, inTree, () => {}, inTree],
])('Back shows the whole when %s was pressed on the way there', (_name, id, begin, open2, left) => {
  const whole = fitted(left);
  for (const wait of times([100], [40, 160])) {
    const w = open({ width: 1440, height: 1180 });
    try {
      begin(w);
      w.run(400);
      zoomInAndFit(w);
      w.run(wait);
      const shown = w.scale();
      expect(w.press(id, { hold: () => w.run(100) })).toBe(true);
      w.run(20);
      if (w.find('spatial-atlas')) expect(w.scale()).toBe(shown);
      open2(w);
      expect(w.find(id)).toBeNull();
      w.run(600);
      w.click('top-back');
      w.run(600);
      expect([wait, w.scale()]).toEqual([wait, whole]);
    } finally {
      w.close();
    }
  }
});

test.each<[string, (w: Window) => void]>([
  ['a zoom', (w) => w.click('spatial-in')],
  ['a drag', (w) => w.sky({ by: 60 })],
])('Back shows the view of the hand when %s came after the press', (_name, move) => {
  const w = open({ width: 1440, height: 1180 });
  try {
    const whole = w.scale();
    zoomInAndFit(w);
    w.run(100);
    expect(w.press(DOT, { hold: () => w.run(60) })).toBe(true);
    // Long enough after it that the next press makes no double click.
    w.run(600);
    move(w);
    w.run(600);
    const left = w.scale();
    expect(left).toBeGreaterThan(whole);
    expect(w.press('atlas-door')).toBe(true);
    w.run(600);
    w.click('top-back');
    w.run(600);
    expect(w.scale()).toBe(left);
  } finally {
    w.close();
  }
});

test.each<[string, string, (w: Window) => void]>([
  ['the map', DOT, () => {}],
  ['the tree', SYSTEM, inTree],
])('%s goes on to the whole when the press was no click, unless it was a drag', (_n, id, begin) => {
  const whole = fitted(begin);
  for (const by of [0, 60]) {
    const w = open({ width: 1440, height: 1180 });
    try {
      begin(w);
      zoomInAndFit(w);
      w.run(100);
      const shown = w.scale();
      expect(shown).toBeGreaterThan(whole);
      w.press(id, { by, isOff: true, hold: () => w.run(100) });
      expect(w.scale()).toBe(shown);
      w.run(600);
      expect([by, w.scale()]).toEqual([by, by === 0 ? whole : shown]);
    } finally {
      w.close();
    }
  }
});

test('a name stays under the pointer while the planets go on and would push it away', () => {
  const zoomed = (w: Window) => {
    for (let step = 0; step < 4; step += 1) w.click('spatial-in');
    w.run(300);
    w.click('spatial-fit');
  };
  const fromPlanet = (w: Window) => {
    toPlanet(w);
    w.click('nav-universe');
  };
  // At these times a planet takes the place of the name while it is held.
  const cases: [string, (w: Window) => void, number, number, number][] = [
    ['moon-design-1', zoomed, 300, 0, 100],
    ['planet-design', zoomed, 1800, 60, 100],
    ['moon-design-1', fromPlanet, 500, 0, 260],
    ['planet-forge', zoomed, 2100, 0, 260],
  ];
  for (const [id, begin, wait, late, held] of cases) {
    const w = open({ width: 1440, height: 1080 });
    try {
      begin(w);
      w.run(wait);
      const isHit = w.press(`atlas-label-world/${id}`, {
        late: () => w.run(late),
        hold: () => w.run(held),
      });
      expect([id, wait, isHit]).toEqual([id, wait, true]);
    } finally {
      w.close();
    }
  }
});

test.each([
  [1440, 'from the planet'],
  [870, 'zoomed out'],
])(
  'a pressed name of an answer keeps its place beside the planet, at %p px %s, wherever it stands',
  (width, begin) => {
    let pressed = 0;
    const answers = (w: Window) =>
      w.pressables().filter(({ id }) => {
        const node = id.startsWith('atlas-label-world/') ? w.find(id) : null;
        return node && collectText(node).some((text) => /^≥?[\d.]+[kM%]?(\/min)?$/.test(text));
      });
    const start = () => {
      const w = open({ width, height: 1080 });
      const ask = () => {
        // In the narrow window one chip stands for all scans: to who needs a person, and on.
        if (width < 900) for (const id of ['activity', 'attention']) w.click(`scan-${id}`);
        else w.click('scan-context');
      };
      if (begin === 'zoomed out') {
        ask();
        for (let step = 0; step < 4; step += 1) w.click('spatial-in');
        w.run(300);
        w.click('spatial-fit');
      } else {
        toPlanet(w);
        w.click('nav-universe');
        ask();
      }
      w.run(160);
      return w;
    };
    const first = start();
    const ids = answers(first).map(({ id }) => id);
    first.close();
    for (const id of ids) {
      const w = start();
      try {
        const places = () => {
          const all = w.pressables();
          return [id, id.replace('-label-', '-point-')].map(
            (one) => all.find((each) => each.id === one)?.at ?? [],
          );
        };
        const before = places();
        // A planet takes its name along, and at the edge of the map the name lags behind. It
        // never goes further than the planet, as it would with another place beside it.
        const jump = () => {
          const [name = 0, planet = 0] = places().map((at, k) =>
            Math.hypot(...at.map((side, n) => side - Number(before[k]?.[n]))),
          );
          return name - planet;
        };
        const jumps: number[] = [];
        const hold = () => {
          for (let step = 0; step < 4; step += 1) {
            w.run(20);
            jumps.push(jump());
          }
        };
        w.press(id, { isOff: true, late: () => w.run(60), hold });
        expect(Math.max(...jumps), id).toBeLessThan(1);
        pressed += 1;
      } finally {
        w.close();
      }
    }
    expect(pressed).toBeGreaterThan(2);
  },
);

test('a name keeps its slot only until the release, and the other names make room for it', () => {
  const names = (window: Window) =>
    window.pressables().flatMap(({ id, at: [left = 0, top = 0] }) => {
      const node = id.startsWith('atlas-label-') ? window.find(id) : null;
      if (!node) return [];
      return [
        { id, left, top, w: Number(lastCallArg(node, 'w')), h: Number(lastCallArg(node, 'h')) },
      ];
    });
  const overlaps = (all: ReturnType<typeof names>) =>
    all.flatMap((a, k) =>
      all
        .slice(k + 1)
        .filter((b) => a.left < b.left + b.w && b.left < a.left + a.w)
        .filter((b) => a.top < b.top + b.h && b.top < a.top + a.h)
        .map((b) => `${a.id} over ${b.id}`),
    );
  const size = { width: 1440, height: 1080 };
  const untouched = open(size);
  untouched.run(2200);
  const expected = names(untouched);
  untouched.close();
  const w = open(size);
  try {
    w.run(400);
    w.press('atlas-label-world/moon-design-1', {
      isOff: true,
      hold: () => {
        for (let step = 0; step < 8; step += 1) {
          w.run(100);
          expect(names(w).length).toBeGreaterThan(5);
          expect(overlaps(names(w))).toEqual([]);
        }
      },
    });
    w.run(1000);
    expect(names(w)).toEqual(expected);
  } finally {
    w.close();
  }
});

test('a place stays under the pointer when the glide ends between the picture and the press', () => {
  const w = open({ width: 1440, height: 1180 });
  try {
    zoomInAndFit(w);
    w.run(100);
    const shown = w.scale();
    expect(w.press(DOT, { late: () => w.run(400), hold: () => w.run(100) })).toBe(true);
    expect([w.scale(), hasCard(w)]).toEqual([shown, true]);
  } finally {
    w.close();
  }
});

test.each<[string, (w: Window) => void]>([
  ['the zoom button', (w) => w.click('spatial-in')],
  ['a smaller window', (w) => w.resize({ width: 1040, height: 1180 })],
  ['a larger window', (w) => w.resize({ width: 1740, height: 1180 })],
])('a press on a place in the old picture keeps the scale %s has set', (_name, late) => {
  // Its drawing may be cut before or after the map has taken the new size.
  for (const isDrawn of [false, true]) {
    const w = open({ width: 1440, height: 1180 });
    try {
      const before = w.scale();
      let set = 0;
      const change = () => {
        late(w);
        if (isDrawn) set = w.scale();
      };
      w.press(DOT, { late: change, hold: () => (set ||= w.scale()) });
      expect(set).not.toBe(before);
      expect([isDrawn, w.scale()]).toEqual([isDrawn, set]);
    } finally {
      w.close();
    }
  }
});

test('a card of the tree stays under the pointer from the press to the release', () => {
  const w = open({ width: 1440, height: 1180 });
  try {
    w.click('nav-tree');
    w.run(600);
    zoomInAndFit(w);
    w.run(100);
    const moves = { late: () => w.run(60), hold: () => w.run(100) };
    expect(w.press('tree-body-planet-arch', moves)).toBe(true);
    expect(w.find('inspector-close')).not.toBeNull();
  } finally {
    w.close();
  }
});

test.each(['tree-more-up', 'tree-more-down'])(
  '%s at the edge of the tree leads to the same system after a long press during a glide',
  (id) => {
    const tops = [0, 100].map((ms) => {
      const w = open({ width: 1440, height: 900 });
      try {
        w.click('nav-tree');
        w.click('tree-layout-flat');
        w.run(600);
        zoomInAndFit(w);
        w.run(40);
        expect(w.press(id, { hold: () => w.run(ms) })).toBe(true);
        w.run(600);
        return ['sys-nav', 'sys-telemetry', 'sys-build'].map((system) => {
          const card = w.find(`tree-system-${system}`);
          return card && lastCallArg(card, 'top');
        });
      } finally {
        w.close();
      }
    });
    expect(tops[0]?.some((top) => top !== null)).toBe(true);
    expect(tops[1]).toEqual(tops[0] ?? []);
  },
);

test('a message under the pointer stops the map, too', () => {
  const w = open({ width: 1440, height: 1180 });
  try {
    const whole = w.scale();
    zoomInAndFit(w);
    w.run(100);
    const held = w.scale();
    expect(held).toBeGreaterThan(whole);
    // The press alone: it travels on, and a pointer that stands on it would stop it.
    expect(w.press('traffic-ex-1')).toBe(true);
    w.run(600);
    expect(w.scale()).toBe(held);
  } finally {
    w.close();
  }
});

test('a place that leaves the pointer keeps the mark of the one left', () => {
  const { w } = openPlanet();
  try {
    w.click('nav-universe');
    w.run(600);
    const hold = () => w.resize({ width: 1300, height: 1100 });
    expect(w.press('atlas-point-star/sys-nav', { hold })).toBe(false);
    expect(isMarked(w)).toBe(true);
  } finally {
    w.close();
  }
});

test('a press on the small map still takes the mark of the keyboard away', () => {
  const w = open({ width: 1440, height: 1180 });
  try {
    w.act('focus-next');
    expect(w.find('keyboard-focus-mark')).not.toBeNull();
    w.press('mini-universe');
    expect(w.find('keyboard-focus-mark')).toBeNull();
  } finally {
    w.close();
  }
});

test('a press on the small map wins over the glide before it begins', () => {
  const { w, whole } = openPlanet();
  try {
    w.click('nav-universe');
    w.click('mini-star/sys-nav');
    w.run(1000);
    expect(w.scale()).toBeGreaterThan(whole);
  } finally {
    w.close();
  }
});

test('with reduced motion the hand wins also before the whole map is drawn', () => {
  const w = open({ width: 1440, height: 1180 });
  try {
    w.click('toggle-reduced-motion');
    const whole = w.scale();
    w.click('spatial-in');
    w.clickAtOnce('nav-universe', 'spatial-in');
    expect(w.scale()).toBeGreaterThan(whole);
  } finally {
    w.close();
  }
});

test('the navigation shows the whole map also before a place is drawn that the tree opens', () => {
  const w = open({ width: 1440, height: 1180 });
  try {
    const whole = w.scale();
    w.click('nav-tree');
    w.click('tree-body-planet-arch');
    w.clickAtOnce('tree-in-universe', 'nav-universe');
    w.run(1000);
    expect([w.scale(), hasCard(w)]).toEqual([whole, false]);
  } finally {
    w.close();
  }
});

test('from the agents two presses at once show the whole map at once', () => {
  const w = open({ width: 1440, height: 1180 });
  try {
    const whole = w.scale();
    w.click('spatial-in');
    w.click('nav-agents');
    w.clickAtOnce('nav-universe', 'nav-universe');
    w.run(20);
    expect(w.scale()).toBe(whole);
  } finally {
    w.close();
  }
});

test('reduced motion ends the glide at the whole map at once', () => {
  for (const wait of [-1, 0, 160]) {
    const { w, whole } = openPlanet();
    try {
      if (wait < 0) w.clickAtOnce('nav-universe', 'toggle-reduced-motion');
      else {
        w.click('nav-universe');
        w.run(wait);
        expect(w.scale()).toBeGreaterThan(whole);
        w.click('toggle-reduced-motion');
      }
      expect([wait, w.scale()]).toEqual([wait, whole]);
      expect(isMarked(w)).toBe(true);
    } finally {
      w.close();
    }
  }
});

test('the first picture has the place in the middle, since no card takes any room', () => {
  const { w } = openPlanet();
  try {
    w.click('nav-universe');
    const sun = w.find('atlas-point-star/sys-nav');
    const [left, width] = ['left', 'size'].map((side) => Number(sun && lastCallArg(sun, side)));
    expect((left ?? 0) + (width ?? 0) / 2).toBeCloseTo((1440 - RAIL_W) / 2, 0);
  } finally {
    w.close();
  }
});

test('the small map names the place one left, until another one is chosen', () => {
  const { w } = openPlanet();
  try {
    const caption = () => {
      const places = w.find('mini-places');
      return places && findNodes(places, ({ texts }) => texts.length > 0).flatMap((n) => n.texts);
    };
    w.click('nav-universe');
    w.run(600);
    expect(caption()).toEqual(['Architect']);
    const other = 'world/planet-design';
    w.click(`atlas-point-${other}`);
    w.run(20);
    expect([isMarked(w), isMarked(w, `atlas-point-${other}`)]).toEqual([false, true]);
    w.click('nav-universe');
    w.run(600);
    expect([isMarked(w), isMarked(w, `atlas-point-${other}`)]).toEqual([false, false]);
    expect(caption()).toEqual(['Universe']);
  } finally {
    w.close();
  }
});

test.each([
  ['the tree', 'nav-tree'],
  ['Back to the tree', 'top-back'],
])('a glide that had not begun is forgotten on the way to %s', (_name, way) => {
  const w = open({ width: 1440, height: 1180 });
  try {
    const whole = w.scale();
    w.click('nav-tree');
    w.click('tree-body-planet-arch');
    w.click('nav-universe');
    w.click(way);
    if (w.find('tree-in-universe') === null) w.click('tree-body-planet-arch');
    w.click('tree-in-universe');
    w.run(1000);
    expect(w.scale()).toBeGreaterThan(whole);
    expect([isMarked(w), hasCard(w)]).toEqual([true, true]);
  } finally {
    w.close();
  }
});

const PLACES = {
  galaxy: 'galaxy/mach-orbital',
  system: 'star/sys-nav',
  planet: PLANET,
  'planet without moons': 'world/planet-review',
  moon: 'world/moon-schema',
} as const;
const WINDOWS = [
  { width: 1471, height: 1023 },
  { width: 1440, height: 992 },
  { width: 1024, height: 640 },
  { width: 870, height: 700 },
  { width: 360, height: 740 },
] as const;
type Kind = keyof typeof PLACES;
const KINDS = Object.keys(PLACES) as Kind[];
const dotOf = (kind: Kind) => `atlas-point-${PLACES[kind]}`;

/** Where the panel really stands, from the real edges of the map, with the sum of what is in it. */
function panelOf(w: Window) {
  const panel = w.find('atlas-inspect');
  if (!panel) throw new Error('Expected the panel');
  const last = (method: string) => Number(lastCallArg(panel, method));
  const [right, bottom, width] = ['right', 'bottom', 'w'].map(last);
  const { height: whole, width: all } = w.room();
  const hint = w.find('keyboard-focus-hint');
  const height = whole - (hint ? Number(lastCallArg(hint, 'h')) : 0);
  const high = panelHeight(panel);
  return {
    place: { right, bottom, width },
    high,
    left: all - Number(right) - Number(width),
    top: height - Number(bottom) - high,
  };
}

/** The panel covers neither of them, and both are in view. */
function expectClear(w: Window, kind: Kind, where: string) {
  const { left, top } = panelOf(w);
  const { canvasWidth, canvasHeight } = w.room();
  for (const id of [dotOf(kind), `atlas-label-${PLACES[kind]}`]) {
    const node = w.find(id);
    if (!node) throw new Error(`Missing ${id}, ${where}`);
    const box = boxOf(node);
    const isLabel = id.startsWith('atlas-label');
    const h = isLabel ? (kind === 'galaxy' ? 43 : 22) : box.h;
    const y = isLabel ? Number(lastCallArg(node, 'top')) + h / 2 : box.y;
    expect(box.x + box.w / 2 <= left || y + h / 2 <= top, `${id}, ${where}`).toBe(true);
    expect(box.x - box.w / 2, where).toBeGreaterThanOrEqual(0);
    expect(y - h / 2, where).toBeGreaterThanOrEqual(0);
    expect(box.x + box.w / 2, where).toBeLessThanOrEqual(canvasWidth);
    expect(y + h / 2, where).toBeLessThanOrEqual(canvasHeight);
  }
  // The button beside it has found its place there as well.
  const thing = boxOf(w.find(dotOf(kind)));
  const door = boxOf(w.find('atlas-door'));
  const away = Math.max(Math.abs(door.x - thing.x), Math.abs(door.y - thing.y));
  expect(away, where).toBeLessThan(thing.w / 2 + 40);
  expect(door.x + door.w / 2 <= left || door.y + door.h / 2 <= top, where).toBe(true);
}

test('the panel stands at one place for every kind', () => {
  for (const size of WINDOWS) {
    const w = open(size);
    try {
      const places = KINDS.map((kind) => {
        w.click(dotOf(kind));
        return panelOf(w).place;
      });
      const width = Math.min(280, w.room().canvasWidth - 20);
      expect(new Set(places.map((place) => JSON.stringify(place)))).toEqual(
        new Set([JSON.stringify({ right: 10, bottom: 12, width })]),
      );
    } finally {
      w.close();
    }
  }
});

test.each(WINDOWS)(
  'at $width x $height the map steps aside once for the panel, by the shortest way, and then stays',
  (size) => {
    for (const kind of KINDS) {
      const w = open(size);
      try {
        const { canvasWidth, canvasHeight } = w.room();
        w.put(dotOf(kind), canvasWidth - 100, canvasHeight - 120, 0.5);
        const before = w.pose();
        expect(w.press(dotOf(kind))).toBe(true);
        expect(w.pose(), kind).toEqual(before);
        const way = [before];
        for (let step = 0; step < 20; step += 1) {
          w.run(20);
          way.push(w.pose());
        }
        const end = w.pose();
        const moved = [end.x - before.x, end.y - before.y];
        expect([...moved.map(Math.sign)].sort(), kind).toEqual([-1, 0]);
        for (const [i, pose] of way.slice(1).entries()) {
          expect(pose.x, kind).toBeLessThanOrEqual(Number(way[i]?.x));
          expect(pose.y, kind).toBeLessThanOrEqual(Number(way[i]?.y));
        }
        expect(new Set(way.map((pose) => `${pose.x}/${pose.y}`)).size).toBeGreaterThan(5);
        expect(end.zoom).toBe(before.zoom);
        expectClear(w, kind, `${kind} at ${size.width}`);
        // Later data and the steps of the orbits move nothing.
        w.run(16_000);
        expect(w.pose(), kind).toEqual(end);
      } finally {
        w.close();
      }
    }
  },
);

test('the line of hints for the keyboard lifts the panel onto none of them', () => {
  for (const size of WINDOWS)
    for (const kind of KINDS) {
      const w = open(size);
      try {
        const { canvasWidth, canvasHeight } = w.room();
        w.put(dotOf(kind), canvasWidth - 160, canvasHeight - 120, 0.5);
        expect(w.press(dotOf(kind))).toBe(true);
        w.run(600);
        const before = w.pose();
        const hint = () => w.find('keyboard-focus-hint');
        for (let i = 0; i < 40 && hint() === null; i += 1) w.act('focus-next');
        expect(hint()).not.toBeNull();
        expectClear(w, kind, `${kind} at ${size.width}`);
        expect(w.pose()).toEqual(before);
      } finally {
        w.close();
      }
    }
});

test('a place that the panel leaves free does not move the map, nor does closing the panel', () => {
  for (const kind of KINDS) {
    const w = open({ width: 1440, height: 992 });
    try {
      w.put(dotOf(kind), 300, 300, 0.5);
      const before = w.pose();
      expect(w.press(dotOf(kind))).toBe(true);
      w.run(600);
      expect(w.pose(), kind).toEqual(before);
      w.click('atlas-close');
      w.run(600);
      expect(w.pose(), kind).toEqual(before);
    } finally {
      w.close();
    }
  }
});

const WAYS_IN: [string, (w: Window, dot: string) => void][] = [
  ['a second press', (w, dot) => expect(w.press(dot, { count: 2 })).toBe(true)],
  ['the button beside it', (w) => expect(w.press('atlas-door', { y: 860 })).toBe(true)],
  ['the button in the panel', (w) => w.click('atlas-way-in')],
  ['Enter', (w) => w.key('enter')],
];
test.each(WAYS_IN.flatMap(([way, enter]) => KINDS.map((kind) => [kind, way, enter] as const)))(
  'Back to a %s that %s opened during the step aside finds the map where it was going',
  (kind, _way, enter) => {
    for (const size of [
      { width: 1440, height: 900 },
      { width: 870, height: 700 },
    ])
      for (const ms of [0, 40, 140]) {
        const w = open(size);
        try {
          const { canvasWidth, canvasHeight } = w.room();
          const start = () => w.put(dotOf(kind), canvasWidth - 90, canvasHeight - 110, 0.5);
          start();
          const begin = w.pose();
          expect(w.press(dotOf(kind))).toBe(true);
          w.run(ms);
          enter(w, dotOf(kind));
          w.run(1000);
          expect(w.find(dotOf(kind))).toBeNull();
          w.click('top-back');
          w.run(20);
          const back = w.pose();
          expect(hasCard(w)).toBe(true);
          expectClear(w, kind, `${kind} at ${size.width} after ${ms} ms`);
          expect(back).not.toEqual(begin);
          w.run(600);
          expect(w.pose()).toEqual(back);
        } finally {
          w.close();
        }
      }
  },
);

/** A map at 1440 x 900 on which the panel of this place would cover it, and where that step ends. */
function openAtCorner(id: string) {
  const w = open({ width: 1440, height: 900 });
  const { canvasWidth, canvasHeight } = w.room();
  const begin = () => w.put(id, canvasWidth - 90, canvasHeight - 110, 0.5);
  return { w, begin };
}
/** To the agents and back to the map. */
const leaveAndReturn = (w: Window) => {
  w.click('nav-agents');
  w.run(1000);
  w.click('top-back');
  w.run(20);
  return w.pose();
};

test.each<[string, (w: Window) => void]>([
  ['Center', (w) => w.click('atlas-center')],
  ['a place of the small map', (w) => w.click(`mini-${PLACES.system}`)],
  [
    'a place of the list',
    (w) => {
      w.click('mini-places');
      w.click(`choose-${PLACES.moon}`);
    },
  ],
  ['the step aside', (w) => w.press(dotOf('system'))],
])(
  'Back to a map that was left on its way through %s finds it at the end of that way',
  (_name, go) => {
    const ends = [600, 60].map((ms) => {
      const { w, begin } = openAtCorner(dotOf('system'));
      try {
        w.click(DOT);
        w.run(600);
        begin();
        const from = w.pose();
        go(w);
        w.run(ms);
        const end = leaveAndReturn(w);
        expect(end).not.toEqual(from);
        return end;
      } finally {
        w.close();
      }
    });
    const [late, early] = ends.map((end) => Object.values(end).map((value) => value.toFixed(6)));
    expect(early).toEqual(late);
  },
);

test.each(
  ['2', '3', '4', '5', '6'].flatMap((page) => [
    ['in the lower right', page] as const,
    ['out of view, from the small map', page] as const,
  ]),
)(
  'Back to a place chosen %s and left with the key %s shows it clear of the panel',
  (from, page) => {
    for (const size of [
      { width: 1440, height: 900 },
      { width: 870, height: 700 },
    ])
      for (const ms of [0, 90]) {
        const w = open(size);
        try {
          const { canvasWidth, canvasHeight } = w.room();
          const isOut = from.startsWith('out');
          const [x, y] = isOut
            ? [canvasWidth + 1500, canvasHeight + 900]
            : [canvasWidth - 90, canvasHeight - 110];
          w.put(dotOf('system'), x, y, 0.5);
          if (isOut && !w.find(`mini-${PLACES.system}`)) w.click('mini-open');
          if (isOut) w.click(`mini-${PLACES.system}`);
          else expect(w.press(dotOf('system'))).toBe(true);
          w.run(ms);
          w.key(page);
          w.run(1000);
          expect(w.find(dotOf('system'))).toBeNull();
          w.click('top-back');
          w.run(20);
          expect(hasCard(w)).toBe(true);
          expectClear(w, 'system', `at ${size.width} after ${ms} ms`);
          const back = w.pose();
          w.run(600);
          expect(w.pose()).toEqual(back);
        } finally {
          w.close();
        }
      }
  },
);

test.each<[string, (w: Window) => void]>([
  [
    'the button of a card in the tree',
    (w) => {
      w.click('nav-tree');
      w.click('tree-body-planet-arch');
      w.click('tree-in-universe');
    },
  ],
  [
    'the small map beside the agents',
    (w) => {
      w.click('nav-agents');
      w.click(`mini-${PLACES.moon}`);
    },
  ],
])(
  'Back to a map that %s opened at a place finds it there, also when it was still on its way',
  (_name, go) => {
    const ends = [800, 90, 0].map((ms) => {
      const w = open({ width: 1440, height: 900 });
      try {
        go(w);
        w.run(ms);
        const end = leaveAndReturn(w);
        expect(hasCard(w)).toBe(true);
        return Object.values(end).map((value) => value.toFixed(6));
      } finally {
        w.close();
      }
    });
    expect(ends[1]).toEqual(ends[0]);
    expect(ends[2]).toEqual(ends[0]);
  },
);

test.each<[string, (w: Window) => void]>([
  ['the sky', (w) => w.sky({ by: -50, y: 300 })],
  ['the chosen place', (w) => w.press(DOT, { by: -50, y: 860 })],
])('Back finds a map where the hand has left it that took it from its way by %s', (_name, drag) => {
  const { w, begin } = openAtCorner(DOT);
  try {
    begin();
    w.press(DOT);
    w.run(60);
    const midway = w.pose();
    drag(w);
    const left = w.pose();
    expect(left.x).toBeCloseTo(midway.x - 50, 6);
    w.run(600);
    expect(w.pose()).toEqual(left);
    expect(leaveAndReturn(w)).toEqual(left);
  } finally {
    w.close();
  }
});

test('a window that changes while a press holds the map midway leaves it there on release', () => {
  for (const size of [
    { width: 1740, height: 1100 },
    { width: 1240, height: 860 },
  ]) {
    const { w, begin } = openAtCorner(DOT);
    try {
      begin();
      w.press(DOT);
      w.run(80);
      let shown = w.pose();
      const hold = () => {
        w.resize(size);
        shown = w.pose();
      };
      w.press(DOT, { y: 860, isOff: true, hold });
      w.run(600);
      expect(w.pose(), `${size.width}`).toEqual(shown);
      expect(leaveAndReturn(w), `${size.width}`).toEqual(shown);
    } finally {
      w.close();
    }
  }
});

test.each([
  ['the chosen place', DOT],
  ['the button beside it', 'atlas-door'],
])('a press on %s that is let go beside it lets the step aside go on', (_name, id) => {
  for (const held of [0, 200]) {
    const { w, begin } = openAtCorner(DOT);
    try {
      begin();
      w.press(DOT);
      w.run(80);
      const midway = w.pose();
      expect(w.press(id, { y: 860, isOff: true, hold: () => w.run(held) })).toBe(false);
      w.run(600);
      expect(w.pose()).not.toEqual(midway);
      expectClear(w, 'planet', `after the press of ${held} ms`);
    } finally {
      w.close();
    }
  }
});

test('a press on another place ends the step aside, and Back finds the map as it was then', () => {
  const { w, begin } = openAtCorner(DOT);
  try {
    begin();
    w.press(DOT);
    w.run(60);
    expect(w.press(dotOf('galaxy'), { y: 400 })).toBe(true);
    w.run(600);
    const seen = w.pose();
    expect(leaveAndReturn(w)).toEqual(seen);
  } finally {
    w.close();
  }
});

test('a second press on a machine that is away lets the map finish its step', () => {
  const away = 'atlas-point-galaxy/mach-relay';
  const { w, begin } = openAtCorner(away);
  try {
    begin();
    w.press(away);
    w.run(60);
    expect(w.press(away)).toBe(true);
    w.run(600);
    const { left, top } = panelOf(w);
    const { x, y } = boxOf(w.find(away));
    expect(x < left || y < top).toBe(true);
  } finally {
    w.close();
  }
});

test('a planet that has turned on for a while counts where it is now', () => {
  for (const kind of ['planet', 'moon'] as const) {
    const w = open({ width: 1440, height: 900 });
    try {
      w.run(40_000);
      const { canvasWidth, canvasHeight } = w.room();
      w.put(dotOf(kind), canvasWidth - 90, canvasHeight - 110, 1);
      expect(w.press(dotOf(kind))).toBe(true);
      w.run(400);
      expectClear(w, kind, kind);
      const { left, top } = panelOf(w);
      const { x, y, w: wide } = boxOf(w.find(dotOf(kind)));
      // No further than it must: the name, the gap, and the line of hints take less than this.
      expect(Math.min(left - x, top - y)).toBeLessThan(wide / 2 + 110);
    } finally {
      w.close();
    }
  }
});

test('a place out of view that is chosen in the panel leaves the map where it is', () => {
  const w = open({ width: 1440, height: 900 });
  try {
    const { canvasWidth, canvasHeight } = w.room();
    w.click(dotOf('system'));
    w.put(dotOf('system'), canvasWidth + 2000, canvasHeight + 2000, 0.5);
    const before = w.pose();
    w.click('atlas-parent');
    w.run(600);
    expect(w.pose()).toEqual(before);
  } finally {
    w.close();
  }
});

test('Center puts the chosen place into the middle of what the panel leaves free', () => {
  const w = open({ width: 1440, height: 900 });
  try {
    w.click(dotOf('system'));
    w.click('atlas-center');
    w.run(600);
    expect(boxOf(w.find(dotOf('system'))).x).toBeCloseTo(panelOf(w).left / 2, 0);
  } finally {
    w.close();
  }
});

test('the map reaches the edge of the window, which can lie beyond the width it counts on', () => {
  const w = open({ width: 1471, height: 1023 });
  try {
    w.click(dotOf('system'));
    const { canvasWidth, width } = w.room();
    expect(width).toBeGreaterThan(canvasWidth);
    const widths = w.pathTo('atlas-inspect').map((part) => lastCallArg(part, 'w'));
    expect(widths).not.toContain(canvasWidth);
  } finally {
    w.close();
  }
});

test('without motion the map steps aside at once', () => {
  const w = open({ width: 1440, height: 992 });
  try {
    w.click('toggle-reduced-motion');
    const { canvasWidth, canvasHeight } = w.room();
    w.put(DOT, canvasWidth - 100, canvasHeight - 120, 0.5);
    const before = w.pose();
    w.click(DOT);
    const after = w.pose();
    expect(after).not.toEqual(before);
    expectClear(w, 'planet', 'at once');
    w.run(600);
    expect(w.pose()).toEqual(after);
  } finally {
    w.close();
  }
});

test('a map that the hand moves afterwards stays there, also with the place under the panel', () => {
  const w = open({ width: 1440, height: 992 });
  try {
    w.click(dotOf('system'));
    w.run(600);
    const { canvasWidth, canvasHeight } = w.room();
    const sun = boxOf(w.find(dotOf('system')));
    w.sky({ by: canvasWidth - 100 - sun.x });
    w.put(dotOf('system'), canvasWidth - 100, canvasHeight - 120, w.pose().zoom);
    const left = w.pose();
    w.run(16_000);
    // A press on the same place chooses nothing new.
    expect(w.press(dotOf('system'))).toBe(true);
    w.run(600);
    expect(w.pose()).toEqual(left);
    expect(hasCard(w)).toBe(true);
  } finally {
    w.close();
  }
});

test.each([
  ['the small map', { width: 1440, height: 992 }, false],
  ['the list of places', { width: 1440, height: 992 }, true],
  ['the small map of a narrow window', { width: 360, height: 740 }, false],
  ['the list of places of a narrow window', { width: 360, height: 740 }, true],
  ['the small map of a low window', { width: 1024, height: 640 }, false],
] as const)(
  'from %s the map goes to a place out of view in one movement, clear of the panel',
  (_name, size, byList) => {
    for (const kind of KINDS) {
      const w = open(size);
      try {
        w.put(dotOf(kind), -2000, -1500, 0.8);
        if (size.width < 900) w.click('mini-open');
        if (byList) w.click('mini-places');
        const id = byList ? `choose-${PLACES[kind]}` : `mini-${PLACES[kind]}`;
        const way = [w.pose()];
        w.click(id);
        const began = way[0];
        for (let step = 0; step < 16; step += 1) {
          w.run(20);
          way.push(w.pose());
        }
        const end = w.pose();
        if (!began) throw new Error('Missing pose');
        const isOnWay = (a: number, b: number, from: number, to: number) =>
          Math.sign(to - from) * (b - a) >= -1e-6;
        for (const [i, pose] of way.slice(1).entries()) {
          const last = way[i];
          if (!last) continue;
          expect(isOnWay(last.x, pose.x, began.x, end.x), `${kind} ${i}`).toBe(true);
          expect(isOnWay(last.y, pose.y, began.y, end.y), `${kind} ${i}`).toBe(true);
        }
        w.run(600);
        expect(w.pose(), kind).toEqual(end);
        expectClear(w, kind, `${kind}, ${id}`);
      } finally {
        w.close();
      }
    }
  },
);

test('a place chosen on the way to Fit gets its room, and the map the zoom it was on the way to', () => {
  let steps = 0;
  // In the narrowest window there is no room for the names at Fit.
  for (const size of WINDOWS.filter(({ width }) => width > 400))
    for (const kind of KINDS) {
      const w = open(size);
      try {
        const whole = w.pose();
        const { canvasWidth, canvasHeight } = w.room();
        w.put(dotOf(kind), canvasWidth / 2, canvasHeight / 2, 0.9);
        w.click('spatial-fit');
        w.run(60);
        expect(w.pose().zoom).toBeGreaterThan(whole.zoom);
        w.click(dotOf(kind));
        w.run(600);
        const { x, y, zoom } = w.pose();
        if (x !== whole.x || y !== whole.y) steps += 1;
        expect(zoom, `${kind} at ${size.width}`).toBeCloseTo(whole.zoom);
        expectClear(w, kind, `${kind} at ${size.width}`);
      } finally {
        w.close();
      }
    }
  expect(steps).toBeGreaterThan(2);
});

test('Fit counts the place of the panel while it is open, and the whole map once it is closed', () => {
  for (const size of WINDOWS) {
    const w = open(size);
    const where = `${size.width}`;
    try {
      const whole = w.pose();
      w.click(dotOf('system'));
      w.click('spatial-fit');
      w.run(600);
      const { left, top } = panelOf(w);
      for (const kind of ['galaxy', 'system'] as const) {
        const { x, y } = boxOf(w.find(dotOf(kind)));
        expect(x <= left || y <= top, `${kind} ${where}`).toBe(true);
      }
      expect(w.pose().zoom, where).toBeLessThanOrEqual(whole.zoom);
      const beside = w.pose();
      w.click('atlas-close');
      w.run(600);
      expect(w.pose(), where).toEqual(beside);
      w.click('spatial-fit');
      w.run(600);
      expect(w.pose(), where).toEqual(whole);
    } finally {
      w.close();
    }
  }
});

test('a smaller window keeps the chosen place clear of the panel', () => {
  const w = open({ width: 1440, height: 992 });
  try {
    w.put(dotOf('system'), 700, 600, 0.5);
    w.click(dotOf('system'));
    w.run(600);
    for (const size of [
      { width: 1100, height: 800 },
      { width: 1024, height: 640 },
      { width: 870, height: 600 },
    ]) {
      w.resize(size);
      w.run(600);
      expectClear(w, 'system', `${size.width}`);
    }
  } finally {
    w.close();
  }
});
