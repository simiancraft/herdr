import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import {
  collectText,
  findById,
  focusMock,
  herdrMock,
  importMod,
  installKitStandin,
  makeFakeContext,
  type RecordedNode,
  resetHerdrMock,
  scrollMock,
} from '../../../kit-standin.ts';

await installKitStandin();
const { default: SimianSpace } = await importMod<{
  default: new () => {
    init(props: unknown, cx: unknown): void;
    close(cx: unknown): void;
    render(): RecordedNode;
  };
}>('main.ts');

const find = (
  root: RecordedNode,
  hit: (node: RecordedNode) => boolean,
): RecordedNode | undefined => {
  if (hit(root)) return root;
  for (const child of root.childNodes) {
    const found = find(child, hit);
    if (found !== undefined) return found;
  }
  return undefined;
};

/** The element with the keys: the one the mark lies on, or the chart or button that tracks them. */
function focused(root: RecordedNode): string | null {
  const marked = find(root, (node) =>
    node.childNodes.some((child) => child.idName === 'keyboard-focus-mark'),
  );
  if (marked !== undefined) return marked.idName ?? null;
  const held = find(
    root,
    (node) =>
      node !== root &&
      node.calls.some(
        ({ method, args }) => method === 'track_focus' && args[0] === focusMock.activeHandle,
      ),
  );
  return held?.idName ?? null;
}

/** A demo planet with moons on its own screen, and the keys that go over it. */
function openPlanet() {
  herdrMock.props = () => ({ demo: true, overlay: 'simian-space' });
  const timers: ((cx: unknown) => void)[] = [];
  const cx = {
    ...makeFakeContext(),
    timer: {
      every(_ms: number, run: (cx: unknown) => void) {
        timers.push(run);
        return { cancel: () => {} };
      },
    },
  };
  const watch = (): void => {
    for (const run of timers) run(cx);
  };
  const view = new SimianSpace();
  view.init({}, cx);
  view.render().onSizeChange?.({ width: 1440, height: 1180 }, cx);
  const click = (id: string): void => {
    const press = findById(view.render(), id)?.onClick;
    if (!press) throw new Error(`${id} cannot be pressed`);
    press({ click_count: 1 }, cx);
  };
  const act = (name: string): string | null => {
    view.render().onActions.get(`simian-space:${name}`)?.({ action: `simian-space:${name}` }, cx);
    return focused(view.render());
  };
  view.render();
  watch();
  const open = (): void => {
    click('nav-tree');
    click('tree-system-sys-nav');
    click('zoom-planet-planet-arch');
    // The lines come one after the other, with the frames after the first.
    for (let frame = 0; frame < 4; frame += 1) {
      view.render();
      watch();
    }
  };
  click('mini-world/planet-arch');
  open();
  return {
    open,
    watch,
    view,
    cx,
    click,
    act,
    /** Tab until an element has the keys. */
    to: (id: string): void => {
      for (let step = 0; step < 60; step += 1) if (act('focus-next') === id) return;
      throw new Error(`Tab does not reach ${id}`);
    },
    /** A key that the element itself takes. */
    sends: (id: string, name: string): void => {
      findById(view.render(), id)?.onKeyDown?.({ key: name, modifiers: {} }, cx);
    },
    key: (name: string): void => {
      view.render().onKeyDown?.({ key: name, is_held: false }, cx);
      view.render().onKeyUp?.({ key: name }, cx);
    },
  };
}

const SECTIONS = [
  'planet-context-strip-strip',
  'planet-context-chart-plotFrame',
  'planet-context-now',
  'planet-tokens-written',
  'planet-tokens-new',
  'planet-tokens-cache',
  'planet-tokens-chart-plotFrame',
  'planet-work-rows-plot',
];

describe("the keys on a planet's own screen", () => {
  beforeEach(() => {
    resetHerdrMock();
  });
  afterEach(() => {
    resetHerdrMock();
  });

  test('Tab reaches the buttons, the moons, and every part of the sections as they are read, and Shift+Tab goes back', () => {
    const { view, cx, act } = openPlanet();
    try {
      const way: (string | null)[] = [];
      for (let step = 0; step < 40 && way.at(-1) !== 'toggle-reduced-motion'; step += 1) {
        way.push(act('focus-next'));
      }
      // The small map belongs to the sidebar, before all that is the planet's own.
      const from = way.indexOf('planet-terminal-planet-arch');
      expect(way.slice(0, from)).toContain('mini-universe');
      const to = way.indexOf('planet-work-rows-plot');
      expect(way.slice(from, to + 1)).toEqual([
        'planet-terminal-planet-arch',
        'moon-request-planet-arch',
        ...SECTIONS,
      ]);
      const back: (string | null)[] = [];
      for (let step = 1; step < way.length; step += 1) back.push(act('focus-prev'));
      expect(back).toEqual(way.slice(0, -1).reverse());
    } finally {
      view.close(cx);
    }
  });

  test('what Tab reaches comes into view once, and what a press reaches stays where it is', () => {
    const { view, cx, act, to, click, watch } = openPlanet();
    try {
      const asked = scrollMock.inspectorScrollToCalls;
      const calls = (run: () => void): number[] => {
        const before = asked.length;
        run();
        view.render();
        return asked.slice(before);
      };
      to('planet-terminal-planet-arch');
      expect(calls(() => act('focus-next'))).toEqual([2]);
      expect(calls(() => act('focus-next'))).toEqual([2]);
      expect(calls(() => watch())).toEqual([]);
      expect(calls(() => click('planet-tokens-new'))).toEqual([]);
      // From the pressed button on, the keys lead again.
      expect(calls(() => expect(act('focus-next')).toBe('planet-tokens-cache'))).toEqual([2]);
    } finally {
      view.close(cx);
    }
  });

  test('a moon on the minimap opens facts without taking the canvas away from the root', () => {
    const { view, cx, click } = openPlanet();
    try {
      click('mini-world/moon-schema');
      expect(findById(view.render(), 'planet-scroll-planet-arch')).not.toBeNull();
      expect(findById(view.render(), 'planet-terminal-moon-schema')).not.toBeNull();
      click('planet-zoom');
      expect(findById(view.render(), 'planet-scroll-moon-schema')).not.toBeNull();
    } finally {
      view.close(cx);
    }
  });

  test('the arrows go to a moon and bring its row into view; Enter inspects it in place, and its first stop leads back', () => {
    const { view, cx, act, to, key } = openPlanet();
    try {
      to('moon-request-planet-arch');
      const before = scrollMock.inspectorScrollToCalls.length;
      key('down');
      const moon = focused(view.render());
      expect(moon).toStartWith('orbit-moon-');
      expect(scrollMock.inspectorScrollToCalls.slice(before)).toEqual([2, 0]);
      key('enter');
      expect(findById(view.render(), 'jump-parent-planet')).not.toBeNull();
      expect(findById(view.render(), 'planet-scroll-planet-arch')).not.toBeNull();
      expect(findById(view.render(), 'planet-zoom')).not.toBeNull();
      expect(findById(view.render(), moon ?? '')).not.toBeNull();
      expect(
        findById(view.render(), `planet-terminal-${moon?.slice('orbit-moon-'.length)}`),
      ).not.toBeNull();
      to('jump-parent-planet');
      key('enter');
      expect(findById(view.render(), 'planet-terminal-planet-arch')).not.toBeNull();
      expect(act('focus-next')).not.toBeNull();
    } finally {
      view.close(cx);
    }
  });

  test('Escape in a chart ends its reading, and then leaves the sections', () => {
    const { view, cx, act, to, sends } = openPlanet();
    try {
      const chart = 'planet-context-chart-plotFrame';
      const words = (): string => {
        const line = findById(view.render(), 'planet-context-reading');
        return line === null ? '' : collectText(line).join('');
      };
      to(chart);
      const rest = words();
      sends(chart, 'ArrowLeft');
      expect(words()).not.toBe(rest);
      expect(act('escape')).toBe(chart);
      expect(words()).toBe(rest);
      // The keys are back at the stop before the sections, and the planet is still there.
      expect(act('escape')).toBe('moon-request-planet-arch');
      expect(findById(view.render(), 'planet-facts')).not.toBeNull();
    } finally {
      view.close(cx);
    }
  });

  test('after a press on a tab, on Now, or on a chart, every key of the window still works', () => {
    const { view, cx, click, key, to, open } = openPlanet();
    const drawn = (id: string): boolean => findById(view.render(), id) !== null;
    const onPlanet = (): boolean => drawn('planet-terminal-planet-arch');
    const motion = (): string => JSON.stringify(findById(view.render(), 'toggle-reduced-motion'));
    try {
      const from: readonly (readonly [string, () => void])[] = [
        ['tab', () => click('planet-tokens-new')],
        ['Now', () => click('planet-context-now')],
        ['chart', () => to('planet-tokens-chart-plotFrame')],
      ];
      for (const [where, press] of from) {
        for (const name of [']', '[', 'backspace', '1', '2', '3', '4', '5', '6']) {
          press();
          expect(focused(view.render()), where).toStartWith('planet-');
          key(name);
          expect(onPlanet(), `${name} after ${where}`).toBe(false);
          open();
        }
        press();
        const before = motion();
        key('m');
        expect(motion(), `m after ${where}`).not.toBe(before);
      }
    } finally {
      view.close(cx);
    }
  });

  test('another planet does not take over the chart that had the keys', () => {
    const { view, cx, to, click, act } = openPlanet();
    try {
      to('planet-tokens-chart-plotFrame');
      click('planet-next');
      expect(findById(view.render(), 'planet-facts')).not.toBeNull();
      expect(findById(view.render(), 'planet-terminal-planet-arch')).toBeNull();
      expect(focused(view.render())).toBeNull();
      expect(act('focus-next')).not.toBeNull();
    } finally {
      view.close(cx);
    }
  });
});
