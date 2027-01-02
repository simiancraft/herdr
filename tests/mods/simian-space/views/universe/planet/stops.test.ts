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
} from '../../../kit-standin.ts';

await installKitStandin();
const { default: SimianSpace } = await importMod<{
  default: new () => {
    init(props: unknown, cx: unknown): void;
    close(cx: unknown): void;
    render(): RecordedNode;
  };
}>('main.ts');

const NOW = Date.UTC(2026, 0, 15, 12);
const SIZES = [
  [1440, 1180],
  [1100, 700],
  [700, 900],
  [360, 800],
] as const;

/** The element that shows that it has the keys: with the mark on it, or tracking them itself. */
function keysAt(root: RecordedNode): string | null {
  const nodes: RecordedNode[] = [root];
  let held: string | null = null;
  for (let node = nodes.pop(); node !== undefined; node = nodes.pop()) {
    if (node.childNodes.some((child) => child.idName === 'keyboard-focus-mark')) return node.idName;
    const tracks = node.calls.some(
      ({ method, args }) => method === 'track_focus' && args[0] === focusMock.activeHandle,
    );
    if (node !== root && tracks) held = node.idName;
    nodes.push(...node.childNodes);
  }
  return held;
}

function open(demo: boolean) {
  herdrMock.props = () => ({ demo, overlay: 'simian-space' });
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
  const view = new SimianSpace();
  view.init({}, cx);
  const draw = (): RecordedNode => {
    view.render();
    for (const run of timers) run(cx);
    return view.render();
  };
  const act = (name: string): void => {
    view.render().onActions.get(`simian-space:${name}`)?.({ action: `simian-space:${name}` }, cx);
  };
  return {
    draw,
    close: () => view.close(cx),
    size: (width: number, height: number): void => {
      view.render().onSizeChange?.({ width, height }, cx);
    },
    click: (id: string): void => {
      const press = findById(draw(), id)?.onClick;
      if (!press) throw new Error(`${id} cannot be pressed`);
      press({ click_count: 1 }, cx);
    },
    key: (name: string): void => {
      view.render().onKeyDown?.({ key: name, is_held: false }, cx);
      view.render().onKeyUp?.({ key: name }, cx);
    },
    at: (): string | null => keysAt(view.render()),
    tab: (): string | null => {
      act('focus-next');
      return keysAt(view.render());
    },
  };
}

/** Goes once around with Tab; null stands for a stop with nothing drawn for it. */
function around(tab: () => string | null): readonly (string | null)[] {
  const way: (string | null)[] = [];
  for (let step = 0; step < 80; step += 1) {
    const at = tab();
    if (at !== null && way.includes(at)) return way;
    way.push(at);
  }
  return way;
}

/** Two agents of one space on a machine whose layout can be changed. */
function liveAgents() {
  const state = { layout: 'ready', present: true, space: true };
  const terminal = (address: string, name: string) => ({
    address,
    state: 'live',
    status: 'working',
    name,
    title: name,
    cwd: '/work/alpha',
    labels: { 'herdr.space': 'sp-1' },
    status_ms: NOW - 5_000,
  });
  herdrMock.machines = () => [{ name: null, layout: state.layout }];
  herdrMock.spaces = () =>
    state.space
      ? [
          {
            id: 'sp-1',
            name: 'Alpha',
            named: true,
            folder: '/work/alpha',
            machine: null,
            branch: 'main',
            active: true,
          },
        ]
      : [];
  herdrMock.terminals = () =>
    !state.space
      ? []
      : state.present
        ? [terminal('t1', 'Lead'), terminal('t2', 'Second')]
        : [terminal('t2', 'Second')];
  return state;
}

describe("the stops of a planet's own screen", () => {
  beforeEach(() => {
    resetHerdrMock();
  });
  afterEach(() => {
    resetHerdrMock();
  });

  for (const [width, height] of SIZES) {
    test(`each has something drawn, for a planet and a moon at ${width} x ${height}`, () => {
      const { size, click, tab, draw, close } = open(true);
      try {
        size(1440, 1180);
        click('mini-world/planet-arch');
        click('nav-tree');
        click('tree-system-sys-nav');
        click('zoom-planet-planet-arch');
        size(width, height);
        const planet = around(tab);
        expect(planet).not.toContain(null);
        expect(planet).toContain('planet-terminal-planet-arch');
        // Folded, the rail has one target for the small map.
        expect(planet).toContain(width < 900 ? 'mini-open' : 'mini-universe');
        const moon = draw();
        const row = JSON.stringify(moon).match(/orbit-moon-[\w-]+/)?.[0];
        if (row === undefined) throw new Error('the planet has no moon');
        click(row);
        const own = around(tab);
        expect(own).not.toContain(null);
        expect(own).toContain('jump-parent-planet');
      } finally {
        close();
      }
    });

    test(`each has something drawn when the agent is gone, at ${width} x ${height}`, () => {
      const state = liveAgents();
      const { size, click, tab, draw, close } = open(false);
      try {
        size(1440, 1180);
        click('mini-world/planet:t1');
        click('nav-tree');
        click('tree-system-sys:sp-1');
        click('zoom-planet-planet:t1');
        size(width, height);
        expect(around(tab)).not.toContain(null);
        const gone = (words: string): void => {
          expect(collectText(draw())).toContain(words);
          const way = around(tab);
          expect(way, words).not.toContain(null);
          expect(way).toContain('planet-gone-back');
          expect(way).toContain(width < 900 ? 'mini-open' : 'mini-universe');
        };
        state.present = false;
        gone('This agent has ended.');
        state.layout = 'loading';
        gone('The machine of this agent is connecting.');
        state.space = false;
        gone('The machine of this agent is connecting.');
      } finally {
        close();
      }
    });
  }

  test('an Enter that was meant for what is gone does nothing, and the next one counts', () => {
    const state = liveAgents();
    const { size, click, tab, draw, at, key, close } = open(false);
    try {
      size(1440, 1180);
      click('mini-world/planet:t1');
      click('nav-tree');
      click('tree-system-sys:sp-1');
      click('zoom-planet-planet:t1');
      while (tab() !== 'planet-terminal-planet:t1');
      state.present = false;
      draw();
      expect(at()).toBe('planet-gone-back');
      key('enter');
      expect(at()).toBe('planet-gone-back');
      key('enter');
      expect(findById(draw(), 'planet-gone-back')).toBeNull();
      expect(findById(draw(), 'peer-col-planet:t2')).not.toBeNull();
    } finally {
      close();
    }
  });
});
