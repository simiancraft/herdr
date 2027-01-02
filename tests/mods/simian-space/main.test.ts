import { afterEach, describe, expect, test } from 'bun:test';
import { buildSynthetic100Factory } from '../../../src/mods/simian-space/model/demo/factory-data.ts';
import type { FactoryLoadState } from '../../../src/mods/simian-space/model/factory/load.ts';
import type { FocusPath } from '../../../src/mods/simian-space/model/focus/types.ts';
import { indexSnapshot } from '../../../src/mods/simian-space/model/select/snapshot-index.ts';
import { findNodes } from '../../drawn-tree.ts';
import { cutShort } from '../../lib/simian-herdr-ui/cut-short.ts';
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
  scrollMock,
} from './kit-standin.ts';
import { NOW, seedLiveLead } from './live-lead.ts';
import { drawnComponents, until } from './settle.ts';

await installKitStandin();

interface SimianSpaceInstance {
  init(props: unknown, cx: unknown): void;
  close(cx: unknown): void;
  render(): RecordedNode;
}

const { default: SimianSpace } = await importMod<{ default: new () => SimianSpaceInstance }>(
  'main.ts',
);
const { ERROR_TERMINAL_NOT_RUNNING } = await importMod<{ ERROR_TERMINAL_NOT_RUNNING: string }>(
  'io/commands.ts',
);

function mountAndSelectLead() {
  const cx = makeFakeContext();
  const view = new SimianSpace();
  view.init({}, cx);

  let root = view.render();
  const agentsNav = findById(root, 'nav-agents');
  expect(agentsNav?.onClick).not.toBeNull();
  agentsNav?.onClick?.({ click_count: 1 }, cx);

  root = view.render();
  const agentsList = findById(root, 'agents-list');
  expect(agentsList?.onItemClick).not.toBeNull();
  agentsList?.onItemClick?.('planet:t1', cx);

  root = view.render();
  return { view, cx, root };
}

/** The solar system that the demo tests open, and the name of its row of planets. */
const ROW = 'system-row-demo/sys-nav';

/** The track that holds the cards of the shown solar system, in their order. */
function planetRow(root: RecordedNode): RecordedNode | null {
  if (root.idName?.startsWith('system-row-') === true && root.idName.endsWith('-track')) {
    return root;
  }
  return root.childNodes.map(planetRow).find((found) => found !== null) ?? null;
}

/** The planets that have a mark above the row, in the order of their cards. */
function markIds(root: RecordedNode): string[] {
  const marks = findById(root, `${ROW}-marks`)?.childNodes ?? [];
  return marks.flatMap(({ idName }) =>
    idName?.startsWith(`${ROW}-mark-`) === true ? [idName.slice(`${ROW}-mark-`.length)] : [],
  );
}

/** Whether the text beside the marks, such as `4 to 7 of 12`, includes the planet. */
function isInView(root: RecordedNode, planetId: string): boolean {
  const at = markIds(root).indexOf(planetId) + 1;
  if (at === 0) throw new Error(`${planetId} has no mark`);
  const place = findById(root, `${ROW}-position`);
  const [first = 0, last = first] = (place === null ? '' : collectText(place).join(''))
    .split(' of ', 1)
    .flatMap((shown) => shown.split(' to ').map(Number));
  return first <= at && at <= last;
}

describe('SimianSpace main.ts integration behavior', () => {
  afterEach(() => {
    resetHerdrMock();
  });

  test('the block under a terminal window takes the keyboard once and shows no map', () => {
    herdrMock.props = () => ({ keyboardHold: 1 });
    const calls: string[] = [];
    const ticks: Array<(tick: unknown) => void> = [];
    const cx = {
      ...makeFakeContext(),
      focus_handle: () => ({
        focus: () => calls.push('focus'),
        is_focused: () => false,
        release: () => calls.push('release'),
      }),
      timer: {
        every: (_ms: number, tick: (tickCx: unknown) => void) => {
          ticks.push(tick);
          return { cancel: () => calls.push('cancel') };
        },
      },
    };
    const view = new SimianSpace();
    view.init({}, cx);
    const root = view.render();
    expect(findById(root, 'keyboard-hold')).not.toBeNull();
    expect(findById(root, 'nav-agents')).toBeNull();
    // Not at once: the dialog that opened the window has not closed yet
    expect(calls).toEqual([]);
    expect(ticks).toHaveLength(1);
    ticks[0]?.(cx);
    expect(calls).toEqual(['cancel', 'focus']);
    view.close(cx);
    expect(calls).toEqual(['cancel', 'focus', 'cancel', 'release']);
  });

  test('Terminal opens a draggable window and closes the mod when it is a dialog that would hide it', () => {
    seedLiveLead('live');
    const opened: Array<{ kind?: string; key?: string }> = [];
    const closed: string[] = [];
    herdrMock.openOverlay = (spec) => {
      opened.push(spec as { kind?: string; key?: string });
      return 'win';
    };
    herdrMock.closeOverlay = (id) => {
      closed.push(id);
    };

    const { view, cx, root } = mountAndSelectLead();
    try {
      findById(root, 'act-terminal')?.onClick?.({ click_count: 1 }, cx);
      expect(opened.map((spec) => [spec.kind, spec.key])).toEqual([
        ['window', 'simian-space-terminal-t1'],
      ]);
      expect(closed).toEqual(['ov-test']);
    } finally {
      view.close(cx);
    }
  });

  test('standalone pre-check notice renders without action prefix while ordinary host errors keep action prefix', () => {
    seedLiveLead('live');
    const { view, cx, root } = mountAndSelectLead();
    try {
      const focusBtn = findById(root, 'act-focus');
      expect(focusBtn?.onClick).not.toBeNull();

      // Terminal finishes right before clicking Focus -> standalone sentence, NO "Focus failed:" prefix
      herdrMock.terminals = () => [
        { address: 't1', state: 'finished', status: 'working', name: 'Lead' },
      ];
      focusBtn?.onClick?.({ click_count: 1 }, cx);

      const afterPrecheck = view.render();
      const precheckBar = findById(afterPrecheck, 'action-notice-bar');
      expect(precheckBar).not.toBeNull();
      const precheckTexts = collectText(precheckBar as RecordedNode);
      expect(precheckTexts).toContain(ERROR_TERMINAL_NOT_RUNNING);
      expect(precheckTexts.join(' ')).not.toContain('Focus failed:');

      // Ordinary host throw on a live terminal keeps the "Focus failed:" prefix
      seedLiveLead('live');
      herdrMock.run = () => {
        throw new Error('host boom');
      };
      const liveRoot = view.render();
      const focusBtnLive = findById(liveRoot, 'act-focus');
      expect(focusBtnLive?.onClick).not.toBeNull();
      focusBtnLive?.onClick?.({ click_count: 1 }, cx);

      const afterHostErr = view.render();
      const errBar = findById(afterHostErr, 'action-notice-bar');
      expect(errBar).not.toBeNull();
      expect(collectText(errBar as RecordedNode)).toContain('Focus failed: host boom');
    } finally {
      view.close(cx);
    }
  });

  test('Pin records and renders the standalone pre-check notice when the terminal is no longer running', () => {
    seedLiveLead('live');
    const { view, cx, root } = mountAndSelectLead();
    try {
      const pinBtn = findById(root, 'act-pin');
      expect(pinBtn?.onClick).not.toBeNull();

      herdrMock.terminals = () => [
        { address: 't1', state: 'finished', status: 'working', name: 'Lead' },
      ];
      pinBtn?.onClick?.({ click_count: 1 }, cx);

      const afterPin = view.render();
      const noticeBar = findById(afterPin, 'action-notice-bar');
      expect(noticeBar).not.toBeNull();
      expect(collectText(noticeBar as RecordedNode)).toContain(ERROR_TERMINAL_NOT_RUNNING);
    } finally {
      view.close(cx);
    }
  });

  test('a second press after the inspector opens waits for release and cancels on drag', () => {
    herdrMock.props = () => ({ demo: true });
    const cx = makeFakeContext();
    const view = new SimianSpace();
    view.init({}, cx);
    try {
      findById(view.render(), 'nav-tree')?.onClick?.({ click_count: 1 }, cx);
      const point = { position: { x: 600, y: 400 } };
      for (const drag of [true, false]) {
        const first = view.render();
        first.mouseDown.get('left')?.(point, cx);
        findById(first, 'tree-body-planet-arch')?.onClick?.({ click_count: 1 }, cx);
        const second = view.render();
        expect(findById(second, 'insp-open-system')).not.toBeNull();
        second.mouseDown.get('left')?.(point, cx);
        expect(planetRow(view.render())).toBeNull();
        const move = lastCallArg(second, 'on_window_mouse_move');
        const release = second.calls.find((c) => c.method === 'on_window_mouse_up')?.args[1];
        if (typeof move !== 'function' || typeof release !== 'function')
          throw new Error('Missing gesture');
        if (drag) move({ position: { x: 630, y: 400 } }, cx);
        release(point, cx);
        expect(findById(view.render(), 'planet-next') !== null).toBe(!drag);
      }
    } finally {
      view.close(cx);
    }
  });

  test('opening the inspector pans both columns together just enough to expose the far card', () => {
    herdrMock.props = () => ({ demo: true });
    const cx = makeFakeContext();
    const view = new SimianSpace();
    view.init({}, cx);
    try {
      view.render().onSizeChange?.({ width: 1440, height: 1180 }, cx);
      findById(view.render(), 'nav-tree')?.onClick?.({ click_count: 1 }, cx);
      const pair = () => {
        const scene = view.render();
        const rect = (id: string) => {
          const node = findById(scene, `tree-body-planet-${id}`);
          if (!node) throw new Error('Expected both columns');
          return {
            x: Number(lastCallArg(node, 'left')),
            y: Number(lastCallArg(node, 'top')),
            width: Number(lastCallArg(node, 'w')),
            click: node.onClick,
          };
        };
        return { near: rect('arch'), far: rect('design') };
      };
      const before = pair();
      before.far.click?.({ click_count: 1 }, cx);
      const after = pair();
      const shift = after.far.x - before.far.x;
      expect(shift).toBeLessThan(0);
      expect(after.near.x - before.near.x).toBe(shift);
      expect(after.far.y).toBe(before.far.y);
      expect(after.near.y).toBe(before.near.y);
      expect(after.far.width).toBe(before.far.width);
      expect(after.far.x + after.far.width).toBe(1440 - 232 - 372 - 16);
    } finally {
      view.close(cx);
    }
  });

  test('System returns to the folded and zoomed Tree, including the inspector and double-click route', () => {
    herdrMock.props = () => ({ demo: true });
    const cx = makeFakeContext();
    const view = new SimianSpace();
    view.init({}, cx);
    try {
      const click = (id: string, count = 1) => {
        const action = findById(view.render(), id)?.onClick;
        if (!action) throw new Error(`Expected a clickable ${id}`);
        action({ click_count: count }, cx);
      };
      const system = 'tree-system-sys-nav';
      const agent = 'tree-body-planet-arch';
      const pose = () => {
        const root = view.render();
        const card = findById(root, system);
        if (!card) throw new Error('Missing Tree');
        return ['left', 'top', 'w', 'h'].map((key) => lastCallArg(card, key));
      };
      view.render().onSizeChange?.({ width: 1440, height: 1180 }, cx);
      click('toggle-reduced-motion');
      click('nav-tree');
      click('spatial-out');
      click(`${system}-fold`);
      const before = pose();
      const folded = findById(view.render(), system);
      const hover = folded && lastCallArg(folded, 'on_hover');
      if (typeof hover !== 'function') throw new Error('Missing hover');
      hover(true, cx);
      expect(findById(view.render(), `${system}-view`)).not.toBeNull();
      click(system);
      expect(planetRow(view.render())).not.toBeNull();
      expect(findById(view.render(), 'tree-trail')).toBeNull();
      click('top-back');
      expect(pose()).toEqual(before);
      expect(findById(view.render(), `${system}-view`)).toBeNull();
      expect(findById(view.render(), `${system}-preview`)).not.toBeNull();
      click(`${system}-fold`);
      const positions = () => {
        const scene = view.render();
        return [agent, 'tree-body-planet-design'].map((id) => {
          const card = findById(scene, id);
          if (!card) throw new Error('Missing agent');
          return ['left', 'top', 'w', 'h'].map((key) => Number(lastCallArg(card, key)));
        });
      };
      const [first, second] = positions();
      if (!(first && second)) throw new Error('Missing pair');
      expect(first[0]).not.toBe(second[0]);
      click(agent);
      expect(positions()).toEqual([first, second]);
      const inspected = pose();
      click('insp-open-system');
      expect(findById(view.render(), 'insp-zoom-planet')).not.toBeNull();
      click('nav-tree');
      expect(pose()).toEqual(inspected);
      expect(findById(view.render(), 'insp-open-system')).not.toBeNull();
      // As everywhere, a double click on an agent opens its own screen.
      click(agent, 2);
      expect(planetRow(view.render())).toBeNull();
      expect(findById(view.render(), 'planet-next')).not.toBeNull();
      click('top-back');
      expect(pose()).toEqual(inspected);
      click('nav-universe');
      expect(findById(view.render(), 'spatial-atlas')).not.toBeNull();
    } finally {
      view.close(cx);
    }
  });

  test('at 360 px every page has the folded rail, with the marks of the maps on the maps only', () => {
    herdrMock.props = () => ({ demo: false });
    const cx = makeFakeContext();
    const view = new SimianSpace();
    view.init({}, cx);
    try {
      view.render().onSizeChange?.({ width: 360, height: 1024 }, cx);
      const marks = (page: string) => {
        findById(view.render(), `nav-${page}`)?.onClick?.({ click_count: 1 }, cx);
        const root = view.render();
        expect(collectText(root)).not.toContain('Factories');
        return ['nav-settings', 'rail-board-setup', 'rail-legend'].map(
          (id) => findById(root, id) !== null,
        );
      };
      expect(marks('universe')).toEqual([true, true, true]);
      expect(marks('tree')).toEqual([true, true, false]);
      for (const page of ['factories', 'agents', 'events'])
        expect(marks(page)).toEqual([true, false, false]);
    } finally {
      view.close(cx);
    }
  });

  test('Fit draws the tree as large as the canvas lets it, in the lower right corner too', () => {
    herdrMock.props = () => ({ demo: true });
    const cx = makeFakeContext();
    // Without a timer the map stands at its new place at once.
    const still = Object.assign(makeFakeContext(), { timer: undefined });
    const pages = [
      { width: 360, canvasWidth: 308, edge: 12 },
      { width: 1440, canvasWidth: 1208, edge: 54 },
    ];
    for (const { width, canvasWidth, edge } of pages) {
      const view = new SimianSpace();
      view.init({}, cx);
      const click = (id: string, context = cx) => {
        const node = findById(view.render(), id);
        if (!node?.onClick) throw new Error(`Missing ${id}`);
        node.onClick({ click_count: 1 }, context);
      };
      try {
        view.render().onSizeChange?.({ width, height: 1024 }, cx);
        click('nav-tree');
        for (const layout of ['flat', 'staggered', 'compact', 'radial', 'fan']) {
          click(`tree-layout-${layout}`);
          click('spatial-fit', still);
          const root = view.render();
          const cards = findNodes(root, (node) =>
            /^tree-(machine|system|body)-[a-z]+-[a-z]+$/.test(node.idName ?? ''),
          )
            .map((card) => ['left', 'top', 'w', 'h'].map((key) => Number(lastCallArg(card, key))))
            .map(([x = 0, y = 0, w = 0, h = 0]) => ({ x, right: x + w, bottom: y + h }));
          const left = Math.min(...cards.map(({ x }) => x));
          const right = Math.max(...cards.map((card) => card.right));
          const bottom = Math.max(...cards.map((card) => card.bottom));
          // It stands in the middle, and its width or its height takes all the room there is.
          const ends = [canvasWidth - right, 898 - bottom].map(Math.round);
          expect([layout, Math.abs(left - (canvasWidth - right)) <= 1]).toEqual([layout, true]);
          expect([layout, Math.min(...ends)]).toEqual([layout, edge]);
        }
      } finally {
        view.close(cx);
      }
    }
  });

  test('everything that scrolls has a name of its own, and keeps it in the next drawing', () => {
    const cx = makeFakeContext();
    for (const demo of [false, true])
      for (const width of [360, 1440]) {
        herdrMock.props = () => ({ demo });
        const view = new SimianSpace();
        view.init({}, cx);
        try {
          view.render().onSizeChange?.({ width, height: 1024 }, cx);
          const scrolling = () =>
            findNodes(view.render(), (node) =>
              node.calls.some((call) => /^overflow_(x_|y_)?scroll/.test(call.method)),
            ).map((node) => node.idName);
          for (const page of ['universe', 'tree', 'factories', 'agents', 'events', 'settings']) {
            findById(view.render(), `nav-${page}`)?.onClick?.({ click_count: 1 }, cx);
            const names = scrolling();
            expect(names).toContain('left-rail');
            expect(names).not.toContain(null);
            expect(new Set(names).size).toBe(names.length);
            expect(scrolling()).toEqual(names);
          }
        } finally {
          view.close(cx);
        }
      }
  });

  describe('what floats over the map', () => {
    const SUN = 'atlas-point-star/sys-nav';
    const open = (width: number) => {
      herdrMock.props = () => ({ demo: true, overlay: 'ov-test' });
      const timers: ((cx: unknown) => void)[] = [];
      let stopped = 0;
      const cx = {
        ...makeFakeContext(),
        stop_propagation: () => {
          stopped += 1;
        },
        timer: {
          every(ms: number, fn: (cx: unknown) => void) {
            if (ms === 100) timers.push(fn);
            return { cancel: () => {} };
          },
        },
      };
      const view = new SimianSpace();
      view.init({}, cx);
      const resize = (to: number) => view.render().onSizeChange?.({ width: to, height: 1024 }, cx);
      resize(width);
      view.render();
      for (const fn of timers) fn(cx);
      const act = (action: string) =>
        view.render().onActions.get(`simian-space:${action}`)?.({}, cx);
      const click = (id: string) => {
        const press = findById(view.render(), id)?.onClick;
        if (!press) throw new Error(`Expected a clickable ${id}`);
        press({ click_count: 1 }, cx);
      };
      /** One press of the pointer: outside an open card first, then on the mark itself. */
      const pressMark = () => {
        const root = view.render();
        const event = { button: 'left', position: { x: 0, y: 0 } };
        const card = findById(root, 'universe-legend');
        if (card)
          (lastCallArg(card, 'on_mouse_down_out') as (e: unknown, c: unknown) => void)(event, cx);
        findById(root, 'rail-legend')?.mouseDown.get('left')?.(event, cx);
        click('rail-legend');
      };
      const shows = (...ids: string[]) => {
        const root = view.render();
        return ids.map((id) => findById(root, id) !== null);
      };
      const key = (name: string) => {
        view.render().onKeyDown?.({ key: name }, cx);
        view.render().onKeyUp?.({ key: name }, cx);
      };
      return {
        ...{ resize, act, click, key, pressMark, shows, view, cx },
        stops: () => stopped,
        close: () => view.close(cx),
      };
    };

    test('the small map stays at its place beside the panel of a sun at every width', () => {
      const h = open(360);
      try {
        const shown = () => h.shows('atlas-inspect', 'mini-open', 'mini-universe');
        expect(shown()).toEqual([false, true, false]);
        h.click(SUN);
        expect(shown()).toEqual([true, true, false]);
        h.resize(899);
        expect(shown()).toEqual([true, true, false]);
        h.resize(900);
        expect(shown()).toEqual([true, false, true]);
      } finally {
        h.close();
      }
    });

    test('the folded small map is one stop with a name, and Enter opens it for the keys', () => {
      const h = open(360);
      const hint = () => {
        const node = findById(h.view.render(), 'keyboard-focus-hint');
        return node ? collectText(node).join(' ') : '';
      };
      try {
        h.click(SUN);
        const way: string[] = [];
        for (let step = 0; step < 30; step++) {
          h.act('focus-next');
          way.push(hint());
        }
        expect(way.filter((said) => said.startsWith('Map, '))[0]).toBe(
          'Map, Navigation Core · 1 needs you',
        );
        while (hint() !== 'Map, Navigation Core · 1 needs you') h.act('focus-next');
        h.key('enter');
        expect(h.shows('mini-universe', 'atlas-inspect')).toEqual([true, true]);
        h.key('right');
        expect(hint()).not.toBe('Map, Navigation Core · 1 needs you');
        // Escape closes the form alone, and the keys are back at its mark.
        h.act('escape');
        expect(h.shows('mini-universe', 'atlas-inspect')).toEqual([false, true]);
        h.act('focus-next');
        h.act('focus-prev');
        expect(hint()).toBe('Map, Navigation Core · 1 needs you');
      } finally {
        h.close();
      }
    });

    test('a press beside the opened small map closes it and does nothing else', () => {
      const h = open(360);
      try {
        h.click('mini-open');
        expect(h.shows('mini-universe', 'atlas-inspect')).toEqual([true, false]);
        // Herdr tells them of the press before the planet that lies right there.
        const waiting = () =>
          findNodes(h.view.render(), (node) =>
            node.calls.some(({ method }) => method === 'on_mouse_down_out'),
          );
        /** Whether the press was taken away from what lies under it. */
        const press = (click_count: number, heardBy = waiting()) => {
          const event = { button: 'left', click_count, position: { x: 200, y: 300 } };
          const before = h.stops();
          for (const node of heardBy)
            (lastCallArg(node, 'on_mouse_down_out') as (e: unknown, cx: unknown) => void)(
              event,
              h.cx,
            );
          return h.stops() - before;
        };
        expect(press(1)).toBe(1);
        expect(h.shows('mini-universe', 'atlas-inspect')).toEqual([false, false]);
        // The second half of a fast double press belongs to the press that closed it.
        expect(press(2)).toBe(1);
        // With nothing open, nobody takes the next double press away from the planet, even where
        // nothing was drawn since.
        const still = waiting();
        expect(still).not.toEqual([]);
        expect([press(1, still), press(2, still)]).toEqual([0, 0]);
        expect(waiting()).toEqual([]);
        h.click('atlas-point-world/planet-arch');
        expect(h.shows('atlas-inspect')).toEqual([true]);
      } finally {
        h.close();
      }
    });

    /** Whether a press was taken away from what lies under the pointer. */
    const takes = (h: ReturnType<typeof open>, click_count: number) => {
      const event = { button: 'left', click_count, position: { x: 200, y: 300 } };
      const before = h.stops();
      for (const node of findNodes(h.view.render(), ({ calls }) =>
        calls.some(({ method }) => method === 'on_mouse_down_out'),
      ))
        (lastCallArg(node, 'on_mouse_down_out') as (e: unknown, cx: unknown) => void)(event, h.cx);
      return h.stops() > before;
    };

    test.each([
      ['a place in the picture', ['mini-open'], 'mini-star/sys-nav', 'atlas-inspect'],
      ['a row of the list', ['mini-open', 'mini-places'], 'choose-star/sys-nav', 'atlas-inspect'],
      ['the whole Tree', ['mini-open'], 'mini-tree', 'tree-system-sys-nav'],
      ['the whole map', ['nav-agents', 'mini-open'], 'mini-universe', SUN],
    ])(
      'a fast double press on %s in the large form does no more than a single one',
      (_what, way, choice, page) => {
        const h = open(870);
        try {
          for (const id of way) h.click(id);
          h.click(choice);
          // The form is gone, and the second half falls on what lay under it.
          expect(h.shows('mini-universe', page)).toEqual([false, true]);
          expect(takes(h, 2)).toBe(true);
          // The press after it is an ordinary one, slow or fast.
          expect([takes(h, 1), takes(h, 2)]).toEqual([false, false]);
        } finally {
          h.close();
        }
      },
    );

    test('after a choice by Enter every press on the map counts', () => {
      const h = open(870);
      try {
        h.click(SUN);
        const isOnMap = () => {
          const hint = findById(h.view.render(), 'keyboard-focus-hint');
          return hint !== null && collectText(hint).join().startsWith('Map, ');
        };
        for (let step = 0; step < 30 && !isOnMap(); step++) h.act('focus-next');
        h.key('enter');
        expect(h.shows('mini-universe')).toEqual([true]);
        h.key('right');
        h.key('enter');
        expect(h.shows('mini-universe')).toEqual([false]);
        expect([takes(h, 1), takes(h, 2)]).toEqual([false, false]);
      } finally {
        h.close();
      }
    });

    test('where a choice closes nothing, a fast double press is none of its business', () => {
      const h = open(1440);
      try {
        h.click('mini-star/sys-nav');
        expect(takes(h, 2)).toBe(false);
      } finally {
        h.close();
      }
    });

    test.each([
      ['on the map', 1440, [], 'mini-places'],
      ['in the Tree', 1440, ['nav-tree'], 'mini-places'],
      ['on a system', 1440, ['nav-tree', 'tree-system-sys-nav'], 'mini-places'],
      ['on a page without places', 1440, ['nav-agents'], 'mini-places'],
      [
        'on a planet',
        360,
        ['nav-tree', 'tree-system-sys-nav', 'zoom-planet-planet-arch'],
        'mini-places',
      ],
    ])(
      'Esc closes the open list of places %s, and only then what lies under it',
      (_where, width, way, opener) => {
        const h = open(width);
        try {
          const closed: string[] = [];
          herdrMock.closeOverlay = (id) => closed.push(id);
          for (const id of way) h.click(id);
          const isFolded = width < 900;
          if (isFolded) h.click('mini-open');
          h.click(opener);
          expect(h.shows('mini-places-list')).toEqual([true]);
          h.act('escape');
          expect(h.shows('mini-places-list', opener)).toEqual([false, true]);
          expect(closed).toEqual([]);
          if (isFolded) {
            h.act('escape');
            expect(h.shows(opener, 'mini-open')).toEqual([false, true]);
            expect(closed).toEqual([]);
          }
          h.act('escape');
          expect(closed).toEqual(['ov-test']);
        } finally {
          h.close();
        }
      },
    );

    test('the legend opens from its mark in the rail, and Esc closes only the legend', () => {
      const h = open(360);
      try {
        h.click(SUN);
        h.pressMark();
        expect(h.shows('universe-legend', 'atlas-inspect')).toEqual([true, true]);
        h.act('escape');
        expect(h.shows('universe-legend', 'atlas-inspect')).toEqual([false, true]);
        h.pressMark();
        h.pressMark();
        expect(h.shows('universe-legend')).toEqual([false]);
        h.pressMark();
        // The full rail has the legend as a card: nothing is left that Esc could close first.
        h.resize(1440);
        expect(h.shows('rail-legend', 'universe-legend', 'atlas-inspect')).toEqual([
          false,
          false,
          true,
        ]);
        h.act('escape');
        expect(h.shows('atlas-inspect')).toEqual([false]);
      } finally {
        h.close();
      }
    });
  });

  describe('the scans above the Universe', () => {
    const SCANS = ['activity', 'attention', 'communication', 'consumption', 'context', 'ownership'];
    const COLORS = ['bg', 'text_color', 'border_color', 'opacity'];
    /** What the chip of a map without any agent says. */
    const NO_NUMBERS =
      'No agent here reports its state yet.\nTurn on “Read session records”\nin Settings > Data.';
    const open = (demo: boolean, width: number) => {
      herdrMock.props = () => ({ demo });
      const timers: ((cx: unknown) => void)[] = [];
      const cx = {
        ...makeFakeContext(),
        timer: {
          every(ms: number, fn: (cx: unknown) => void) {
            if (ms === 100) timers.push(fn);
            return { cancel: () => {} };
          },
        },
      };
      const view = new SimianSpace();
      view.init({}, cx);
      view.render().onSizeChange?.({ width, height: 1180 }, cx);
      view.render();
      for (const fn of timers) fn(cx);
      const press = (root: RecordedNode, id: string) => {
        const onClick = findById(root, id)?.onClick;
        if (!onClick) throw new Error(`Expected a clickable ${id}`);
        onClick({ click_count: 1 }, cx);
      };
      const click = (id: string) => press(view.render(), id);
      const scans = () => SCANS.filter((id) => findById(view.render(), `scan-${id}`) !== null);
      const look = (node: RecordedNode): unknown[] => [
        node.texts,
        node.calls.filter(({ method }) => COLORS.includes(method)).map(({ args }) => args),
        node.childNodes.map(look),
      ];
      const lookOf = (id: string) => {
        const node = findById(view.render(), id);
        if (!node) throw new Error(`Expected ${id}`);
        return JSON.stringify(look(node));
      };
      /** What the hint says at every stop that the keyboard reaches. */
      const hints = () => {
        const said = new Set<string>();
        for (let step = 0; step < 40; step++) {
          const next = view.render().onActions.get('simian-space:focus-next');
          if (!next) throw new Error('Expected the keyboard to step');
          next({}, cx);
          const hint = findById(view.render(), 'keyboard-focus-hint');
          if (hint) said.add(collectText(hint).join(' '));
        }
        return said;
      };
      const pressed = lastCallArg(findById(view.render(), 'spatial-atlas') as RecordedNode, 'bg');
      const marked = () =>
        scans().filter((id) => {
          const chip = findById(view.render(), `scan-${id}`);
          return chip !== null && lastCallArg(chip, 'bg') === pressed;
        });
      const key = (name: string) => {
        view.render().onKeyDown?.({ key: name }, cx);
        view.render().onKeyUp?.({ key: name }, cx);
      };
      const hint = () => {
        const node = findById(view.render(), 'keyboard-focus-hint');
        return node ? collectText(node).join(' ') : '';
      };
      const tabTo = (wanted: RegExp) => {
        for (let step = 0; step < 40 && !wanted.test(hint()); step++)
          view.render().onActions.get('simian-space:focus-next')?.({}, cx);
        return hint();
      };
      /** Tab to the scans, then the arrows or, where one chip stands for all, Enter again and again. */
      const chooseByKey = (id: string) => {
        tabTo(/^(Next scan|Live working state)/);
        const alone = scans().length === 1;
        for (let step = 0; step < SCANS.indexOf(id); step++) key(alone ? 'enter' : 'right');
        if (!alone) key('enter');
      };
      /** In a narrow window one chip stands for all scans, and each press asks the next one. */
      const ask = (id: string) => {
        if (scans().includes(id)) click(`scan-${id}`);
        else for (let step = 0; step < 4 && scans()[0] !== id; step++) click(`scan-${scans()[0]}`);
      };
      const act = (name: string) => view.render().onActions.get(`simian-space:${name}`)?.({}, cx);
      const close = () => view.close(cx);
      return {
        ...{ act, ask, click, press, scans, marked, lookOf, hints, key, tabTo, chooseByKey },
        ...{ view, cx, close },
      };
    };

    test.each([
      ['Live', 1440],
      ['Live', 360],
      ['Demo', 1440],
      ['Demo', 360],
    ])(
      'in %s at %p px the map and the cards have those that answer there, for the pointer and the keyboard',
      (mode, width) => {
        for (const [way, shown] of [
          [[], ['activity', 'attention', 'consumption', 'context']],
          [['spatial-cards'], ['activity', 'attention']],
          [
            ['spatial-cards', 'spatial-atlas'],
            ['activity', 'attention', 'consumption', 'context'],
          ],
        ] as const) {
          const h = open(mode === 'Demo', width);
          try {
            for (const id of way) h.click(id);
            const where = way.join(' ');
            // Two stand side by side in a narrow window; one chip stands for four.
            expect(h.scans(), where).toEqual(
              width < 900 && shown.length > 2 ? ['activity'] : [...shown],
            );
            const stops = [...h.hints()];
            expect(stops.length, where).toBeGreaterThan(3);
            const hint = /^(Next scan|Live working state|No agent here reports its state)/;
            expect(
              stops.some((stop) => hint.test(stop)),
              where,
            ).toBe(true);
          } finally {
            h.close();
          }
        }
      },
    );

    test('Attention, chosen on the cards, is asked on the map as well, and still chosen on the way back', () => {
      const h = open(true, 1440);
      try {
        const map = [
          'atlas-point-world/planet-arch',
          'atlas-label-star/sys-nav',
          'universe-legend',
        ];
        const shown = map.filter((id) => findById(h.view.render(), id) !== null);
        expect(shown.length).toBeGreaterThan(1);
        const plain = shown.map(h.lookOf);
        const title = () => {
          const rows = findById(h.view.render(), 'legend-lens');
          return rows ? collectText(rows)[0] : null;
        };
        for (const id of ['attention', 'activity']) {
          h.click('spatial-cards');
          expect(h.scans()).toEqual(['activity', 'attention']);
          h.click(`scan-${id}`);
          expect(h.marked()).toEqual([id]);
          h.click('spatial-atlas');
          // Who stands out looks as before, and so does all that is no agent.
          expect(shown.map(h.lookOf), id).toEqual(plain);
          expect(title()).toBe(id === 'attention' ? 'One who needs you' : null);
          h.click('spatial-cards');
          expect(h.marked()).toEqual([id]);
          h.click('spatial-atlas');
        }
      } finally {
        h.close();
      }
    });

    test.each([
      ['the pointer', 1440, 'All'],
      ['the keyboard', 1440, 'All'],
      ['the keyboard', 360, 'All'],
      ['the pointer', 1440, 'Back'],
      ['the keyboard', 360, 'Back'],
    ])(
      'Context, chosen on a system with %s at %p px, is Activity on the cards it leaves for by %s',
      (by, width, way) => {
        const h = open(true, width);
        const pointer = by === 'the pointer';
        const SYSTEM = 'system-page-sys-nav';
        try {
          h.click('spatial-cards');
          const cards = h.lookOf('universe-scene-scroll');
          h.click('m-sys-sys-nav');
          expect(h.marked()).toEqual(['activity']);
          const plain = h.lookOf(SYSTEM);
          if (pointer) h.click('scan-context');
          else h.chooseByKey('context');
          expect(h.marked()).toEqual(['context']);
          const context = h.lookOf(SYSTEM);
          expect(context).not.toBe(plain);
          if (way === 'Back') {
            if (pointer) h.click('top-back');
            else h.key('backspace');
          } else if (pointer) h.click('crumb-universe');
          else {
            // Key 1 leads to the map, which is asked the same question.
            h.key('1');
            expect(h.marked()).toEqual(['context']);
            h.click('spatial-cards');
          }
          expect(h.scans()).toEqual(['activity', 'attention']);
          expect(h.marked()).toEqual(['activity']);
          expect(h.lookOf('universe-scene-scroll')).toBe(cards);
          h.click('m-sys-sys-nav');
          // Back restores all that was there before, the scan too; any other way keeps the choice.
          expect(h.marked()).toEqual([way === 'Back' ? 'activity' : 'context']);
          expect(h.lookOf(SYSTEM)).toBe(way === 'Back' ? plain : context);
        } finally {
          h.close();
        }
      },
    );

    test('a question on the map goes with a second press, or with Esc before the choice', () => {
      const h = open(true, 1440);
      const legend = () => {
        const rows = findById(h.view.render(), 'legend-lens');
        return rows ? collectText(rows) : null;
      };
      const chosen = () => findById(h.view.render(), 'atlas-inspect') !== null;
      try {
        expect(legend()).toBeNull();
        h.click('scan-context');
        expect(h.marked()).toEqual(['context']);
        expect(legend()?.slice(0, 2)).toEqual(['Five fullest contexts', 'Number · context in use']);
        h.click('scan-context');
        expect(h.marked()).toEqual(['activity']);
        expect(legend()).toBeNull();

        h.click('atlas-point-world/planet-arch');
        expect(chosen()).toBe(true);
        h.click('scan-consumption');
        expect(legend()?.[0]).toBe('Five largest users');
        h.act('escape');
        expect(legend()).toBeNull();
        expect(chosen()).toBe(true);
        h.act('escape');
        expect(chosen()).toBe(false);
      } finally {
        h.close();
      }
    });

    test.each([
      ['the legend', 360, 'rail-legend', 'universe-legend'],
      ['the list of places', 1440, 'mini-places', 'mini-places-list'],
    ])(
      'Esc closes %s on top of the map first, and only then takes the question off',
      (_what, width, opener, shown) => {
        const h = open(true, width);
        const there = (id: string) => findById(h.view.render(), id) !== null;
        // In a narrow window one chip stands for all scans and carries the chosen one.
        const asked = () => there(width === 360 ? 'scan-consumption' : 'legend-lens');
        try {
          h.ask(width === 360 ? 'consumption' : 'context');
          expect(asked()).toBe(true);
          h.click(opener);
          expect(there(shown)).toBe(true);
          h.act('escape');
          expect([there(shown), asked()]).toEqual([false, true]);
          h.act('escape');
          expect(asked()).toBe(false);
        } finally {
          h.close();
        }
      },
    );

    test.each([
      ['Needs you', 360],
      ['an event', 360],
      ['Needs you', 600],
      ['Needs you', 870],
      ['an event', 870],
      ['Needs you', 1440],
    ])('Esc and the panel of %s at %p px: first what lies over the map', (from, width) => {
      const h = open(true, width);
      // In a narrow window one chip stands for all scans and carries the chosen one.
      const shown = () => ({
        panel: findById(h.view.render(), 'inspector-close') !== null,
        question: (width < 900 ? h.scans() : h.marked())[0] === 'consumption',
      });
      try {
        h.ask('consumption');
        expect(shown()).toEqual({ panel: false, question: true });
        const isEvent = ({ idName }: RecordedNode) => idName?.startsWith('tl-pip-') === true;
        const event = findNodes(h.view.render(), isEvent)[0]?.idName ?? 'an event';
        h.click(from === 'an event' ? event : 'top-needs-you');
        expect(shown()).toEqual({ panel: true, question: true });
        h.act('escape');
        // A panel beside the map hides nothing of it, so there the question goes first.
        const isOver = width < 900;
        expect(shown()).toEqual({ panel: !isOver, question: isOver });
        h.act('escape');
        expect(shown()).toEqual({ panel: false, question: false });
      } finally {
        h.close();
      }
    });

    test.each([360, 1440])(
      'Esc ends Attention on the map at %p px, and first closes a panel that lies over it',
      (width) => {
        const h = open(true, width);
        const shown = () => ({
          panel: findById(h.view.render(), 'inspector-close') !== null,
          asked: (width < 900 ? h.scans() : h.marked())[0] === 'attention',
        });
        try {
          h.ask('attention');
          h.click('top-needs-you');
          expect(shown()).toEqual({ panel: true, asked: true });
          h.act('escape');
          const isOver = width < 900;
          expect(shown()).toEqual({ panel: !isOver, asked: isOver });
          h.act('escape');
          expect(shown()).toEqual({ panel: false, asked: false });
        } finally {
          h.close();
        }
      },
    );

    test('Esc takes off the question just chosen, also before its first picture is there', () => {
      const h = open(true, 1440);
      try {
        h.click('atlas-point-world/planet-arch');
        const before = h.view.render();
        h.press(before, 'scan-context');
        before.onActions.get('simian-space:escape')?.({}, h.cx);
        expect(h.marked()).toEqual(['activity']);
        expect(findById(h.view.render(), 'atlas-inspect')).not.toBeNull();
      } finally {
        h.close();
      }
    });

    test.each([
      [1440, '/min'],
      [960, '/min'],
      [870, ''],
      [360, ''],
    ])(
      'at %p px the pace beside a planet ends with "%s", and its tooltip with the unit',
      (width, unit) => {
        const h = open(true, width);
        const pace = (id: string) => {
          const node = findById(h.view.render(), id);
          const text = node ? collectText(node).find((word) => /^≥?[\d.]+k/.test(word)) : undefined;
          return { text, tip: node?.tooltipText?.split('\n')[0] };
        };
        try {
          h.ask('consumption');
          expect(pace('atlas-label-world/planet-arch')).toEqual({
            text: `37k${unit}`,
            tip: 'Architect · 37k/min',
          });
          h.click('atlas-point-star/sys-nav');
          h.click('atlas-door');
          const beside = pace('planet-number-planet-arch');
          expect(beside.text).toBe(`37k${unit}`);
          if (unit === '') expect(beside.tip).toBe('37k/min');
        } finally {
          h.close();
        }
      },
    );

    test('Back brings a question on the map back with it, and a system is asked the same one', () => {
      const h = open(true, 1440);
      try {
        h.click('atlas-point-star/sys-nav');
        h.click('scan-context');
        const map = h.lookOf('legend-lens');
        h.click('atlas-door');
        expect(h.marked()).toEqual(['context']);
        expect(h.lookOf('legend-lens')).not.toBe('');
        expect(findById(h.view.render(), 'planet-number-planet-arch')).not.toBeNull();
        h.click('scan-activity');
        expect(findById(h.view.render(), 'planet-number-planet-arch')).toBeNull();
        h.click('top-back');
        expect(h.marked()).toEqual(['context']);
        expect(h.lookOf('legend-lens')).toBe(map);
      } finally {
        h.close();
      }
    });

    test('the chart of a system shows what the system is asked, and returns when the question goes', () => {
      const h = open(true, 1440);
      const chart = () => {
        const root = h.view.render();
        const chip = findById(root, `scan-${h.marked()[0]}`) as RecordedNode;
        const chosen = lastCallArg(chip, 'bg');
        return ['working', 'turns', 'waiting', 'context', 'tokens'].filter((id) => {
          const tab = findById(root, `system-tab-${id}`);
          return tab !== null && lastCallArg(tab, 'bg') === chosen;
        });
      };
      const enter = () => {
        h.click('atlas-point-star/sys-nav');
        h.click('atlas-door');
      };
      try {
        enter();
        const asked = () => [...chart(), ...h.marked()];
        expect(asked()).toEqual(['working', 'activity']);
        h.click('scan-context');
        expect(asked()).toEqual(['context', 'context']);
        h.click('scan-consumption');
        expect(asked()).toEqual(['tokens', 'consumption']);
        // The same chip again: the chart from before the questions.
        h.click('scan-consumption');
        expect(asked()).toEqual(['working', 'activity']);

        // Another chart leaves the question, and stays when the question goes.
        h.click('scan-context');
        h.click('system-tab-turns');
        expect(asked()).toEqual(['turns', 'context']);
        h.click('scan-context');
        expect(asked()).toEqual(['turns', 'activity']);

        // Back ends the question here, so the next visit has the chart from before it.
        h.click('scan-context');
        expect(chart()).toEqual(['context']);
        h.click('top-back');
        expect(h.marked()).toEqual(['activity']);
        enter();
        expect(asked()).toEqual(['turns', 'activity']);

        // A question that comes along from the map turns the chart as well.
        h.click('top-back');
        h.click('scan-consumption');
        enter();
        expect(asked()).toEqual(['tokens', 'consumption']);

        // It ends on the map as well, however it is taken off there: asked anew, it turns the chart.
        for (const off of ['the chip', 'Esc', 'another question']) {
          h.click('system-tab-turns');
          expect(asked(), off).toEqual(['turns', 'consumption']);
          h.click('top-back');
          expect(h.marked(), off).toEqual(['consumption']);
          if (off === 'the chip') h.click('scan-consumption');
          else if (off === 'Esc') h.act('escape');
          else h.click('scan-context');
          expect(h.marked(), off).not.toContain('consumption');
          h.click('scan-consumption');
          enter();
          expect(asked(), off).toEqual(['tokens', 'consumption']);
        }
      } finally {
        h.close();
      }
    });

    test.each(['the pointer', 'the keyboard'])(
      'the one chip of the narrow map takes off a question that waits for its numbers, by %s',
      (by) => {
        const h = open(true, 360);
        try {
          h.ask('consumption');
          expect(h.scans()).toEqual(['consumption']);
          // Live has no number here, and the choice is kept.
          h.click('top-demo-toggle');
          const chip = () => findById(h.view.render(), 'scan-activity');
          expect(chip()?.tooltipText).toBe(`Activity · Take Consumption off\n${NO_NUMBERS}`);
          if (by === 'the pointer') h.click('scan-activity');
          else {
            expect(h.tabTo(/^Take /)).toContain('Settings > Data');
            h.key('enter');
          }
          expect(chip()?.onClick).toBeNull();
          expect(chip()?.tooltipText).toBe(NO_NUMBERS);
          // Back in Demo, where the numbers are, it does not come again.
          h.click('top-demo-toggle');
          expect(h.scans()).toEqual(['activity']);
        } finally {
          h.close();
        }
      },
    );

    test('where no scan has a number, the one chip of the narrow map is disabled and says why', () => {
      const h = open(false, 360);
      try {
        const chip = findById(h.view.render(), 'scan-activity');
        expect(chip?.onClick).toBeNull();
        expect(chip?.tooltipText).toBe(NO_NUMBERS);
        expect(h.tabTo(/Read session records/)).toContain('Settings > Data');
        h.key('enter');
        expect(h.scans()).toEqual(['activity']);
      } finally {
        h.close();
      }
    });

    test('Context, chosen in Demo, neither dims a system in Live nor marks a chip there', () => {
      seedLiveLead('live');
      const h = open(true, 1440);
      try {
        h.click('spatial-cards');
        h.click('m-sys-sys-nav');
        h.click('scan-context');
        h.click('top-demo-toggle');
        h.click('spatial-cards');
        expect(h.marked()).toEqual(['activity']);
        const [live] = findNodes(h.view.render(), (node) => /^m-sys-/.test(node.idName ?? ''));
        if (!live?.idName) throw new Error('Expected the live system');
        const page = live.idName.replace('m-sys-', 'system-page-');
        h.click(live.idName);
        expect(h.scans()).toEqual(['activity', 'attention', 'consumption', 'context']);
        expect(h.marked()).toEqual(['activity']);
        // No number is read yet: both stand there disabled and say where that is switched on.
        for (const id of ['scan-consumption', 'scan-context']) {
          const chip = findById(h.view.render(), id);
          expect(chip?.onClick, id).toBeNull();
          expect(chip?.tooltipText, id).toContain('Read session records');
        }
        const hidden = h.lookOf(page);
        // The keyboard comes to the chip used last, reads the same, and Enter on the next one
        // chooses nothing: back in Demo, Context is still the choice.
        expect(h.tabTo(/Read session records/)).toContain('Settings > Data');
        h.key('left');
        h.key('enter');
        expect(h.marked()).toEqual(['activity']);
        h.click('top-demo-toggle');
        h.click('spatial-cards');
        h.click('m-sys-sys-nav');
        expect(h.marked()).toEqual(['context']);
        h.click('top-demo-toggle');
        h.click('spatial-cards');
        h.click(live.idName);
        expect(h.lookOf(page)).toBe(hidden);
        h.click('scan-attention');
        expect(h.lookOf(page)).not.toBe(hidden);
        h.click('scan-activity');
        expect(h.lookOf(page)).toBe(hidden);
      } finally {
        h.close();
      }
    });
  });

  test('a name in the ranking selects its planet and brings its card into view', () => {
    herdrMock.props = () => ({ demo: true });
    const cx = makeFakeContext();
    const view = new SimianSpace();
    view.init({}, cx);
    try {
      const click = (id: string) => {
        const action = findById(view.render(), id)?.onClick;
        if (!action) throw new Error(`Expected a clickable ${id}`);
        action({ click_count: 1 }, cx);
      };
      // Narrow enough that the three planets do not fit side by side.
      view.render().onSizeChange?.({ width: 700, height: 1180 }, cx);
      click('nav-tree');
      click('tree-system-sys-nav');
      // At the other end of the row first, so that the name has something to do.
      const marks = markIds(view.render());
      const far = marks.indexOf('planet-arch') < marks.length / 2 ? marks.at(-1) : marks[0];
      click(`${ROW}-mark-${far}`);
      expect(isInView(view.render(), 'planet-arch')).toBe(false);
      click('system-rank-planet-arch');
      expect(isInView(view.render(), 'planet-arch')).toBe(true);
      expect(findById(view.render(), 'inspector-body-scroll')).not.toBeNull();
    } finally {
      view.close(cx);
    }
  });

  test('a mark brings its planet into view, and Back from that planet finds it there', () => {
    herdrMock.props = () => ({ demo: true });
    const ticks: ((cx: unknown) => void)[] = [];
    const cx = {
      ...makeFakeContext(),
      timer: {
        every(ms: number, fn: (cx: unknown) => void) {
          if (ms === 100) ticks.push(fn);
          return { cancel: () => {} };
        },
      },
    };
    const view = new SimianSpace();
    view.init({}, cx);
    try {
      const click = (id: string) => {
        const action = findById(view.render(), id)?.onClick;
        if (!action) throw new Error(`Expected a clickable ${id}`);
        action({ click_count: 1 }, cx);
      };
      view.render().onSizeChange?.({ width: 700, height: 1180 }, cx);
      click('nav-tree');
      click('tree-system-sys-nav');
      const last = markIds(view.render()).at(-1) ?? 'no mark';
      expect(isInView(view.render(), last)).toBe(false);
      click(`${ROW}-mark-${last}`);
      const card = findById(view.render(), `peer-col-${last}`);
      if (card === null) throw new Error('The mark brought no card');
      const zoom = (root: RecordedNode): string | null =>
        root.idName?.startsWith('zoom-planet-') === true
          ? root.idName
          : (root.childNodes.map(zoom).find((id) => id !== null) ?? null);
      click(zoom(card) ?? 'a Zoom button on the last card');
      expect(planetRow(view.render())).toBeNull();
      for (const tick of ticks) tick(cx);
      click('top-back');
      expect(isInView(view.render(), last)).toBe(true);
    } finally {
      view.close(cx);
    }
  });

  describe('after a press in the row of planets', () => {
    const NEXT = `${ROW}-next`;

    /** Presses a part of the row in a narrow window, then gives one key to the page. */
    function afterPress(press: (marks: readonly string[]) => readonly string[]) {
      herdrMock.props = () => ({ demo: true });
      const ticks: ((cx: unknown) => void)[] = [];
      const cx = {
        ...makeFakeContext(),
        timer: {
          every(ms: number, fn: (cx: unknown) => void) {
            if (ms === 100) ticks.push(fn);
            return { cancel: () => {} };
          },
        },
      };
      const view = new SimianSpace();
      view.init({}, cx);
      const click = (id: string) => {
        const action = findById(view.render(), id)?.onClick;
        if (!action) throw new Error(`Expected a clickable ${id}`);
        action({ click_count: 1 }, cx);
        for (const tick of ticks) tick(cx);
      };
      view.render().onSizeChange?.({ width: 700, height: 1180 }, cx);
      click('nav-tree');
      click('tree-system-sys-nav');
      for (const id of press(markIds(view.render()).map((mark) => `${ROW}-mark-${mark}`))) {
        click(id);
      }
      return { view, cx };
    }

    const presses = {
      mark: (marks: readonly string[]) => marks.slice(-1),
      arrow: () => ['system-rank-planet-arch', NEXT],
      'mark and then an arrow': (marks: readonly string[]) => [...marks.slice(0, 1), NEXT],
    };

    for (const [name, press] of Object.entries(presses)) {
      test(`Tab, Esc, Backspace, M, and the numbers work again: ${name}`, () => {
        const shown = (key: string): RecordedNode => {
          const { view, cx } = afterPress(press);
          try {
            // No press with the pointer shows the keyboard's own mark.
            expect(findById(view.render(), 'keyboard-focus-mark')).toBeNull();
            const root = view.render();
            if (key === 'tab') root.onActions.get('simian-space:focus-next')?.({}, cx);
            else if (key === 'escape') root.onActions.get('simian-space:escape')?.({}, cx);
            else root.onKeyDown?.({ key }, cx);
            return view.render();
          } finally {
            view.close(cx);
          }
        };
        expect(findById(shown('tab'), 'keyboard-focus-mark')).not.toBeNull();
        // A planet is chosen in each case, and Esc closes its panel first.
        expect(findById(shown('no key'), 'inspector-body-scroll')).not.toBeNull();
        expect(findById(shown('escape'), 'inspector-body-scroll')).toBeNull();
        expect(planetRow(shown('backspace'))).toBeNull();
        expect(planetRow(shown('2'))).toBeNull();
        const motion = (root: RecordedNode) =>
          collectText(findById(root, 'toggle-reduced-motion') as RecordedNode).join(' ');
        expect(motion(shown('m'))).not.toBe(motion(shown('no key')));
      });
    }

    test('left and right stay with a pressed mark', () => {
      const { view, cx } = afterPress((marks) => marks.slice(-1));
      try {
        const before = JSON.stringify(
          markIds(view.render()).map((id) => isInView(view.render(), id)),
        );
        view.render().onKeyDown?.({ key: 'left' }, cx);
        expect(findById(view.render(), 'keyboard-focus-mark')).toBeNull();
        expect(
          JSON.stringify(markIds(view.render()).map((id) => isInView(view.render(), id))),
        ).toBe(before);
      } finally {
        view.close(cx);
      }
    });
  });

  test('the row is ordered anew once the window was hidden, and not before', () => {
    seedLiveLead();
    const lead = herdrMock.terminals()[0] as Record<string, unknown>;
    const second = { ...lead, address: 't2', name: 'Second', title: 'Second', status: 'working' };
    herdrMock.terminals = () => [lead, second];
    const ticks: ((cx: unknown) => void)[] = [];
    const cx = {
      ...makeFakeContext(),
      timer: {
        every(ms: number, fn: (cx: unknown) => void) {
          if (ms === 100) ticks.push(fn);
          return { cancel: () => {} };
        },
      },
    };
    const tick = () => {
      for (const fn of ticks) fn(cx);
    };
    const view = new SimianSpace();
    view.init({}, cx);
    try {
      findById(view.render(), 'spatial-cards')?.onClick?.({ click_count: 1 }, cx);
      findById(view.render(), 'm-sys-sys:sp-1')?.onClick?.({ click_count: 2 }, cx);
      const order = () => {
        const row = planetRow(view.render());
        return row?.childNodes.map((card) => (findById(card, 'peer-col-planet:t1') ? 't1' : 't2'));
      };
      expect(order()).toEqual(['t1', 't2']);
      herdrMock.terminals = () => [lead, { ...second, status: 'blocked' }];
      tick();
      expect(order()).toEqual(['t1', 't2']);
      herdrMock.window = () => ({ visible: false });
      tick();
      herdrMock.window = () => ({ visible: true });
      expect(order()).toEqual(['t2', 't1']);
    } finally {
      view.close(cx);
    }
  });

  test("on a planet's own screen the map marks that planet, not the one selected before", () => {
    herdrMock.props = () => ({ demo: true });
    const timers: ((cx: unknown) => void)[] = [];
    const cx = {
      ...makeFakeContext(),
      timer: {
        every(ms: number, fn: (cx: unknown) => void) {
          if (ms === 100) timers.push(fn);
          return { cancel: () => {} };
        },
      },
    };
    const view = new SimianSpace();
    view.init({}, cx);
    try {
      const click = (id: string) => {
        const action = findById(view.render(), id)?.onClick;
        if (!action) throw new Error(`Expected a clickable ${id}`);
        action({ click_count: 1 }, cx);
      };
      view.render().onSizeChange?.({ width: 1440, height: 1600 }, cx);
      view.render();
      for (const fn of timers) fn(cx);
      click('mini-world/planet-arch');
      click('nav-tree');
      click('tree-system-sys-nav');
      click('zoom-planet-planet-review');
      view.render().onSizeChange?.({ width: 1440, height: 1100 }, cx);
      const map = findById(view.render(), 'mini-places');
      expect(map && collectText(map)).toEqual(['Reviewer']);
    } finally {
      view.close(cx);
    }
  });
  test('the computers have the same colors in the small map before the large one was ever shown', () => {
    herdrMock.props = () => ({ demo: true, tab: 'agents' });
    const timers: ((cx: unknown) => void)[] = [];
    const cx = {
      ...makeFakeContext(),
      timer: {
        every(ms: number, fn: (cx: unknown) => void) {
          if (ms === 100) timers.push(fn);
          return { cancel: () => {} };
        },
      },
    };
    const view = new SimianSpace();
    view.init({}, cx);
    try {
      view.render().onSizeChange?.({ width: 1440, height: 1000 }, cx);
      view.render();
      for (const fn of timers) fn(cx);
      const go = (id: string) => findById(view.render(), id)?.onClick?.({ click_count: 1 }, cx);
      const colors = () => {
        const picture = findById(view.render(), 'mini-picture');
        const squares = picture
          ? findNodes(picture, (node) => lastCallArg(node, 'size') === 9 && node.onClick === null)
          : [];
        return squares.map((square) => lastCallArg(square, 'bg'));
      };
      const first = colors();
      expect(new Set(first).size).toBe(3);
      expect(findById(view.render(), 'spatial-atlas')).toBeNull();
      go('nav-universe');
      expect(findById(view.render(), 'spatial-atlas')).not.toBeNull();
      expect(colors()).toEqual(first);
      go('nav-agents');
      expect(colors()).toEqual(first);
    } finally {
      view.close(cx);
    }
  });
  test('a low System screen keeps the small map, which leads to every place from there', () => {
    herdrMock.props = () => ({ demo: true });
    const timers: ((cx: unknown) => void)[] = [];
    const cx = {
      ...makeFakeContext(),
      timer: {
        every(ms: number, fn: (cx: unknown) => void) {
          if (ms === 100) timers.push(fn);
          return { cancel: () => {} };
        },
      },
    };
    const view = new SimianSpace();
    view.init({}, cx);
    try {
      const find = (id: string) => findById(view.render(), id);
      const click = (id: string) => {
        const action = find(id)?.onClick;
        if (!action) throw new Error(`Expected a clickable ${id}`);
        action({ click_count: 1 }, cx);
      };
      view.render().onSizeChange?.({ width: 1440, height: 1600 }, cx);
      view.render();
      for (const fn of timers) fn(cx);
      click('nav-tree');
      click('tree-system-sys-nav');
      for (const height of [1600, 535]) {
        view.render().onSizeChange?.({ width: 1440, height }, cx);
        expect(find('mini-places')).not.toBeNull();
      }
      // Without marks for the row nothing stands between the chart and the cards.
      expect(find('system-buttons') === null).toBe(markIds(view.render()).length === 0);
      click('mini-places');
      click('choose-galaxy/mach-orbital');
      expect(planetRow(view.render())).toBeNull();
      expect(find('mini-places-list')).toBeNull();
    } finally {
      view.close(cx);
    }
  });

  test.each([
    ['a sun', 'atlas-point-star/sys-nav', 'system-page-sys-nav'],
    ['a planet', 'atlas-point-world/planet-arch', 'planet-first-screen'],
  ])(
    'every door of %s opens its own view, and Back leads to the same place',
    (_kind, point, inside) => {
      herdrMock.props = () => ({ demo: true });
      const timers: ((cx: unknown) => void)[] = [];
      const cx = {
        ...makeFakeContext(),
        timer: {
          every(ms: number, fn: (cx: unknown) => void) {
            if (ms === 100) timers.push(fn);
            return { cancel: () => {} };
          },
        },
      };
      const view = new SimianSpace();
      view.init({}, cx);
      try {
        const click = (id: string, count = 1) => {
          const action = findById(view.render(), id)?.onClick;
          if (!action) throw new Error(`Expected a clickable ${id}`);
          action({ click_count: count }, cx);
        };
        const place = () => {
          const node = findById(view.render(), point);
          if (!node) throw new Error('Missing place');
          return ['left', 'top', 'w'].map((method) => Number(lastCallArg(node, method)));
        };
        const doorAt = () => {
          const node = findById(view.render(), 'atlas-door');
          return node && ['left', 'top'].map((method) => Number(lastCallArg(node, method)));
        };
        const press = (x: number) =>
          view.render().mouseDown.get('left')?.({ position: { x, y: 300 } }, cx);
        const opened = () => findById(view.render(), inside) !== null;
        view.render().onSizeChange?.({ width: 1440, height: 1180 }, cx);
        click('toggle-reduced-motion');
        view.render();
        for (const fn of timers) fn(cx);
        press(500);
        click(point);
        // The button keeps the side it took at another zoom, also over a visit to the system.
        view.render();
        for (let step = 0; step < 4; step++) click('spatial-out');
        expect(opened()).toBe(false);
        const before = place();
        const doorBefore = doorAt();
        expect(doorBefore).not.toBeNull();
        const doors: (() => void)[] = [
          () => click('atlas-door'),
          () => click('atlas-way-in'),
          () => press(500),
          () => click(point, 2),
          () => view.render().onKeyDown?.({ key: 'enter' }, cx),
        ];
        for (const [at, open] of doors.entries()) {
          // The third door is the second press of a double click.
          if (at === 2) {
            press(500);
            click(point);
          }
          open();
          expect(opened(), `door ${at}`).toBe(true);
          view.render().onKeyUp?.({ key: 'enter' }, cx);
          press(900);
          click('top-back');
          expect(place(), `door ${at}`).toEqual(before);
          expect(doorAt(), `door ${at}`).toEqual(doorBefore);
          press(900);
        }
        click('atlas-close');
        view.render().onKeyDown?.({ key: 'enter' }, cx);
        expect(opened()).toBe(false);
      } finally {
        view.close(cx);
      }
    },
  );

  test('Back leads to the map an agent was opened from, also after a step to the next agent', () => {
    herdrMock.props = () => ({ demo: true });
    const timers: ((cx: unknown) => void)[] = [];
    const cx = {
      ...makeFakeContext(),
      timer: {
        every(ms: number, fn: (cx: unknown) => void) {
          if (ms === 100) timers.push(fn);
          return { cancel: () => {} };
        },
        after: () => ({ cancel: () => {} }),
      },
    };
    const view = new SimianSpace();
    view.init({}, cx);
    try {
      const click = (id: string) => {
        const action = findById(view.render(), id)?.onClick;
        if (!action) throw new Error(`Expected a clickable ${id}`);
        action({ click_count: 1 }, cx);
      };
      const onMap = () => findById(view.render(), 'atlas-point-star/sys-nav') !== null;
      view.render().onSizeChange?.({ width: 1440, height: 1180 }, cx);
      click('toggle-reduced-motion');
      view.render();
      for (const fn of timers) fn(cx);
      for (const step of [false, true]) {
        click('traffic-ex-1');
        click('ex-goto-from');
        expect(onMap()).toBe(true);
        click('insp-zoom-planet');
        expect(onMap()).toBe(false);
        if (step) click('planet-next');
        click('top-back');
        expect([step, onMap()]).toEqual([step, true]);
        click('inspector-close');
      }
    } finally {
      view.close(cx);
    }
  });

  test.each([
    ['one step', ['planet-next'], 1, 'planet-prev'],
    ['two steps', ['planet-next', 'planet-next'], 1, 'planet-next'],
    ['a step and Solar system', ['planet-next', 'crumb-system'], 2, 'planet-prev'],
    ['Solar system and a step', ['crumb-system', 'top-back', 'planet-next'], 1, 'planet-prev'],
  ])(
    'from a planet pressed on the map, Back after %s marks the agent stepped to on the map',
    (_name, way, backs, toFirst) => {
      herdrMock.props = () => ({ demo: true });
      const timers: ((cx: unknown) => void)[] = [];
      const cx = {
        ...makeFakeContext(),
        timer: {
          every(ms: number, fn: (cx: unknown) => void) {
            if (ms === 100) timers.push(fn);
            return { cancel: () => {} };
          },
          after: () => ({ cancel: () => {} }),
        },
      };
      const view = new SimianSpace();
      view.init({}, cx);
      try {
        const click = (id: string) => {
          const action = findById(view.render(), id)?.onClick;
          if (!action) throw new Error(`Expected a clickable ${id}`);
          action({ click_count: 1 }, cx);
        };
        const place = () => {
          const node = findById(view.render(), 'atlas-point-star/sys-nav');
          return node && ['left', 'top', 'w'].map((method) => Number(lastCallArg(node, method)));
        };
        view.render().onSizeChange?.({ width: 1440, height: 1180 }, cx);
        click('toggle-reduced-motion');
        view.render();
        for (const fn of timers) fn(cx);
        click('atlas-point-world/planet-arch');
        const before = place();
        const panel = collectText(view.render()).join(' ');
        expect(before).not.toBeNull();
        click('atlas-door');
        for (const id of way) click(id);
        expect(place()).toBeNull();
        for (let at = 0; at < backs; at += 1) click('top-back');
        expect(place()).toEqual(before);
        expect(collectText(view.render()).join(' ')).not.toBe(panel);
        // The door stands beside the marked agent: from its screen one step leads to the first.
        click('atlas-door');
        click(toFirst);
        click('top-back');
        expect(collectText(view.render()).join(' ')).toBe(panel);
      } finally {
        view.close(cx);
      }
    },
  );

  test('Tree and Universe are separate rail destinations and preserve the selected agent in both directions', () => {
    herdrMock.props = () => ({ demo: true });
    const timers: ((cx: unknown) => void)[] = [];
    const cx = {
      ...makeFakeContext(),
      timer: {
        every(ms: number, fn: (cx: unknown) => void) {
          if (ms === 100) timers.push(fn);
          return { cancel: () => {} };
        },
      },
    };
    const view = new SimianSpace();
    view.init({}, cx);
    try {
      const click = (id: string) => {
        const action = findById(view.render(), id)?.onClick;
        if (!action) throw new Error(`Expected a clickable ${id}`);
        action({ click_count: 1 }, cx);
      };
      expect(findById(view.render(), 'spatial-tree')).toBeNull();
      view.render().onSizeChange?.({ width: 1440, height: 1180 }, cx);
      click('toggle-reduced-motion');
      click('nav-tree');
      expect(findById(view.render(), 'spatial-cards')).toBeNull();
      expect(findById(view.render(), 'tree-system-sys-nav')).not.toBeNull();
      click('tree-body-planet-arch');
      click('tree-in-universe');
      expect(findById(view.render(), 'spatial-atlas')).not.toBeNull();
      for (const fn of timers) fn(cx);
      expect(collectText(view.render())).toContain('Architect');
      click('atlas-tree');
      expect(collectText(view.render())).toContain('Architect');
      expect(findById(view.render(), 'tree-in-universe')).not.toBeNull();
    } finally {
      view.close(cx);
    }
  });

  test('Back button closes Agents and Events row inspectors first, keeping the list mounted, before returning to Universe', () => {
    seedLiveLead('live');
    const cx = makeFakeContext();
    const view = new SimianSpace();
    view.init({}, cx);
    try {
      // 1. Agents tab: Universe -> Agents -> select row -> #top-back closes inspector keeping #agents-list -> #top-back returns to Universe
      let root = view.render();
      findById(root, 'nav-agents')?.onClick?.({ click_count: 1 }, cx);
      root = view.render();
      findById(root, 'agents-list')?.onItemClick?.('planet:t1', cx);
      root = view.render();
      expect(findById(root, 'act-terminal')).not.toBeNull();

      findById(root, 'top-back')?.onClick?.({ click_count: 1 }, cx);
      root = view.render();
      expect(findById(root, 'act-terminal')).toBeNull();
      expect(findById(root, 'agents-list')).not.toBeNull();

      findById(root, 'top-back')?.onClick?.({ click_count: 1 }, cx);
      root = view.render();
      expect(findById(root, 'agents-list')).toBeNull();
      expect(findById(root, 'spatial-atlas')).not.toBeNull();

      // 2. Events tab: Universe -> Events -> select event row -> #top-back closes event inspector keeping #events-list -> #top-back returns to Universe
      findById(root, 'nav-events')?.onClick?.({ click_count: 1 }, cx);
      root = view.render();
      // Wide Events omits compact #ev-term; narrow 650x535 passes canvasWidth < 900 and shows it
      expect(findById(root, 'ev-term-live-ev-planet:t1')).toBeNull();
      root.onSizeChange?.({ width: 650, height: 535 }, cx);
      root = view.render();
      expect(findById(root, 'ev-term-live-ev-planet:t1')).not.toBeNull();
      root.onSizeChange?.({ width: 1280, height: 720 }, cx);
      root = view.render();
      findById(root, 'events-list')?.onItemClick?.('live-ev-planet:t1', cx);
      root = view.render();
      expect(findById(root, 'ev-goto-agent')).not.toBeNull();

      findById(root, 'top-back')?.onClick?.({ click_count: 1 }, cx);
      root = view.render();
      expect(findById(root, 'ev-goto-agent')).toBeNull();
      expect(findById(root, 'events-list')).not.toBeNull();
      expect(findById(root, 'return-to-live')).toBeNull();

      findById(root, 'top-back')?.onClick?.({ click_count: 1 }, cx);
      root = view.render();
      expect(findById(root, 'events-list')).toBeNull();
      expect(findById(root, 'spatial-atlas')).not.toBeNull();
    } finally {
      view.close(cx);
    }
  });

  test('Back from an inspected Needs you request restores scroll to the anchored address (including new arrival and cleared fallbacks), then closes Needs you', () => {
    const makeBlockedTerminals = (specs: Array<{ addr: string; ageSec: number }>) =>
      specs.map(({ addr, ageSec }) => ({
        address: addr,
        state: 'live',
        status: 'blocked',
        name: `Req ${addr}`,
        title: `Req ${addr}`,
        cwd: '/work/alpha',
        labels: { 'herdr.space': 'sp-1' },
        report: {
          state: 'blocked',
          kind: 'question',
          msg: `Approve ${addr}?`,
          status_ms: NOW - ageSec * 1_000,
        },
        status_ms: NOW - ageSec * 1_000,
      }));

    herdrMock.props = () => ({ overlay: 'ov-test' });
    herdrMock.machines = () => [{ name: null, layout: 'ready' }];
    herdrMock.spaces = () => [
      {
        id: 'sp-1',
        name: 'Alpha',
        named: true,
        folder: '/work/alpha',
        machine: null,
        branch: 'main',
        active: true,
      },
    ];
    herdrMock.panes = () => [];
    herdrMock.agents = () => [];
    herdrMock.terminals = () =>
      makeBlockedTerminals([
        { addr: 't1', ageSec: 400 },
        { addr: 't2', ageSec: 300 },
        { addr: 't3', ageSec: 200 },
        { addr: 't4', ageSec: 100 },
      ]);

    const cx = makeFakeContext();
    const view = new SimianSpace();
    view.init({}, cx);
    try {
      // Switch to Events, then open Needs you: on Agents that button steps through the agents
      let root = view.render();
      findById(root, 'nav-events')?.onClick?.({ click_count: 1 }, cx);
      root = view.render();
      findById(root, 'top-needs-you')?.onClick?.({ click_count: 1 }, cx);
      root = view.render();
      expect(findById(root, 'needs-inspect-att:planet:t3')).not.toBeNull();

      // Simulate scrolled Needs you where t2 is first visible (intro 74 + 1 card 160 = 234px)
      scrollMock.offsetY = 234;
      scrollMock.contentHeight = 74 + 4 * 160;
      scrollMock.viewportHeight = 370;
      scrollMock.inspectorScrollToCalls.length = 0;

      // Inspect t3 while t2 is anchored as first visible
      findById(root, 'needs-inspect-att:planet:t3')?.onClick?.({ click_count: 1 }, cx);
      root = view.render();
      expect(findById(root, 'planet-terminal-planet:t3')).not.toBeNull();
      expect(findById(root, 'act-terminal')).toBeNull();

      // Case 1: A new oldest request t0 arrives while inspecting -> t2 shifts from index 1 to index 2,
      // and with saved visibleSpan 1 (t2..t3 visible), restore reveals t3 (index 3 -> direct child index 4)
      herdrMock.terminals = () =>
        makeBlockedTerminals([
          { addr: 't0', ageSec: 500 },
          { addr: 't1', ageSec: 400 },
          { addr: 't2', ageSec: 300 },
          { addr: 't3', ageSec: 200 },
          { addr: 't4', ageSec: 100 },
        ]);
      scrollMock.inspectorScrollToCalls.length = 0;

      // First Back returns to Needs you scrolled to reveal t3 (index 3 -> direct child index 4)
      findById(root, 'top-back')?.onClick?.({ click_count: 1 }, cx);
      root = view.render();
      expect(findById(root, 'needs-inspect-att:planet:t2')).not.toBeNull();
      expect(scrollMock.inspectorScrollToCalls).toEqual([4]);

      // Case 2: Inspect t3 with t2 anchored (span 1: t2..t3), then t2 clears -> anchor resolves to t3 (index 2),
      // + span 1 reveals t4 (index 3 -> direct child index 4)
      scrollMock.offsetY = 394; // intro 74 + 2 cards 320 -> t2 at index 2 of 5-item queue
      scrollMock.contentHeight = 74 + 5 * 160;
      findById(root, 'needs-inspect-att:planet:t3')?.onClick?.({ click_count: 1 }, cx);
      root = view.render();
      herdrMock.terminals = () =>
        makeBlockedTerminals([
          { addr: 't0', ageSec: 500 },
          { addr: 't1', ageSec: 400 },
          { addr: 't3', ageSec: 200 },
          { addr: 't4', ageSec: 100 },
        ]);
      scrollMock.inspectorScrollToCalls.length = 0;
      findById(root, 'top-back')?.onClick?.({ click_count: 1 }, cx);
      root = view.render();
      expect(scrollMock.inspectorScrollToCalls).toEqual([4]);

      // Case 3 (wide 1600px viewport): 12 requests, offset 1169, content 1976, viewport 807,
      // inspect 10th -> Back reveals child 12 (request 12, last child), NOT 8
      herdrMock.terminals = () =>
        makeBlockedTerminals(
          Array.from({ length: 12 }, (_, i) => ({
            addr: `r${String(i + 1).padStart(2, '0')}`,
            ageSec: 1200 - i * 50,
          })),
        );
      root = view.render();
      scrollMock.offsetY = 1169;
      scrollMock.contentHeight = 1976;
      scrollMock.viewportHeight = 807;
      findById(root, 'needs-inspect-att:planet:r10')?.onClick?.({ click_count: 1 }, cx);
      root = view.render();
      scrollMock.inspectorScrollToCalls.length = 0;
      findById(root, 'top-back')?.onClick?.({ click_count: 1 }, cx);
      root = view.render();
      expect(scrollMock.inspectorScrollToCalls).toEqual([12]);

      // Case 4 (wide viewport expanded to 20 at end): expand 20 requests, inspect 18th at end ->
      // Back stays expanded and reveals child 21 (Show top 12 button at the very end)
      herdrMock.terminals = () =>
        makeBlockedTerminals(
          Array.from({ length: 20 }, (_, i) => ({
            addr: `e${String(i + 1).padStart(2, '0')}`,
            ageSec: 2000 - i * 50,
          })),
        );
      root = view.render();
      findById(root, 'needs-show-all')?.onClick?.({ click_count: 1 }, cx);
      root = view.render();
      expect(findById(root, 'needs-show-less')).not.toBeNull();
      scrollMock.offsetY = 2507;
      scrollMock.contentHeight = 3314;
      scrollMock.viewportHeight = 807;
      findById(root, 'needs-inspect-att:planet:e18')?.onClick?.({ click_count: 1 }, cx);
      root = view.render();
      scrollMock.inspectorScrollToCalls.length = 0;
      findById(root, 'top-back')?.onClick?.({ click_count: 1 }, cx);
      root = view.render();
      expect(findById(root, 'needs-show-less')).not.toBeNull();
      expect(scrollMock.inspectorScrollToCalls).toEqual([21]);

      // Second Back closes Needs you inspector, staying on Events tab
      findById(root, 'top-back')?.onClick?.({ click_count: 1 }, cx);
      root = view.render();
      expect(findById(root, 'needs-inspect-att:planet:t3')).toBeNull();
      expect(findById(root, 'events-list')).not.toBeNull();

      // Third Back returns from Events to Universe
      findById(root, 'top-back')?.onClick?.({ click_count: 1 }, cx);
      root = view.render();
      expect(findById(root, 'events-list')).toBeNull();
      expect(findById(root, 'spatial-atlas')).not.toBeNull();
    } finally {
      view.close(cx);
    }
  });

  test('on Agents each press on Needs you goes to the next agent that needs a person, in place', () => {
    const states: Record<string, string> = {
      t1: 'working',
      t2: 'blocked',
      t3: 'idle',
      t4: 'blocked',
    };
    herdrMock.props = () => ({ overlay: 'ov-test', tab: 'agents' });
    herdrMock.machines = () => [{ name: null, layout: 'ready' }];
    herdrMock.spaces = () => [];
    herdrMock.panes = () => [];
    herdrMock.agents = () => [];
    herdrMock.terminals = () =>
      Object.entries(states).map(([address, status], i) => ({
        address,
        state: 'live',
        status,
        name: `Agent ${address}`,
        title: `Agent ${address}`,
        cwd: '/work/alpha',
        report: { state: status, kind: 'question', msg: `Approve ${address}?` },
        status_ms: NOW - (9 - i) * 10_000,
      }));
    const cx = makeFakeContext();
    const view = new SimianSpace();
    view.init({}, cx);
    try {
      let root = view.render();
      const order = () => {
        const drawn: string[] = [];
        const walk = (node: RecordedNode) => {
          const id = node.idName?.match(/^agent-tile-(planet:t\d)$/)?.[1];
          if (id) drawn.push(id);
          node.childNodes.forEach(walk);
        };
        walk(root);
        return drawn;
      };
      findById(root, 'agents-view-tiles')?.onClick?.({ click_count: 1 }, cx);
      root = view.render();
      const places = order();
      expect(places).toHaveLength(4);
      const press = () => {
        findById(root, 'top-needs-you')?.onClick?.({ click_count: 1 }, cx);
        root = view.render();
        // The detail column of that agent, not the list of all requests
        expect(findById(root, 'needs-inspect-att:planet:t2')).toBeNull();
        expect(findById(root, 'act-terminal')).not.toBeNull();
        expect(order()).toEqual(places);
        return collectText(root).find((text) => /^Approve t\d\?$/.test(text));
      };
      expect(findById(root, 'top-needs-you')?.tooltipText).toBe(
        'Go to the next of 2 that need you',
      );
      expect([press(), press(), press()]).toEqual(['Approve t2?', 'Approve t4?', 'Approve t2?']);

      // "t1" and "t3" begin to wait, before and after the shown "t2", and "t2" is answered: its
      // time still says who is next
      states.t1 = 'blocked';
      states.t3 = 'blocked';
      states.t2 = 'working';
      root = view.render();
      expect(order()).toEqual(places);
      expect([press(), press(), press()]).toEqual(['Approve t3?', 'Approve t4?', 'Approve t1?']);

      // With nobody waiting it does what it does on every other tab
      for (const address of ['t1', 't3', 't4']) states[address] = 'idle';
      root = view.render();
      findById(root, 'top-needs-you')?.onClick?.({ click_count: 1 }, cx);
      root = view.render();
      expect(findById(root, 'act-terminal')).toBeNull();
      expect(order()).toEqual(places);
    } finally {
      view.close(cx);
    }
  });

  test('the order of the agents holds on screen, and is set anew on a return to the tab or the window', () => {
    const states: Record<string, string> = { t1: 'blocked', t2: 'working', t3: 'working' };
    herdrMock.props = () => ({ overlay: 'ov-test', tab: 'agents' });
    herdrMock.machines = () => [{ name: null, layout: 'ready' }];
    herdrMock.spaces = () => [];
    herdrMock.panes = () => [];
    herdrMock.agents = () => [];
    herdrMock.terminals = () =>
      Object.entries(states).map(([address, status]) => ({
        address,
        state: 'live',
        status,
        name: `Agent ${address}`,
        title: `Agent ${address}`,
        cwd: '/work/alpha',
        status_ms: NOW - 10_000,
      }));
    const ticks: ((tick: unknown) => void)[] = [];
    let drawn = 0;
    const cx = {
      ...makeFakeContext(),
      notify: () => {
        drawn += 1;
      },
      timer: {
        every: (ms: number, tick: (tickCx: unknown) => void) => {
          if (ms === 100) ticks.push(tick);
          return { cancel: () => {} };
        },
      },
    };
    const view = new SimianSpace();
    view.init({}, cx);
    try {
      let root = view.render();
      const tick = () => {
        for (const run of ticks) run(cx);
      };
      const rows = () => {
        root = view.render();
        const all: string[] = [];
        const walk = (node: RecordedNode) => {
          const id = node.idName?.match(/^agent-provider-planet:(t\d)$/)?.[1];
          if (id) all.push(id);
          node.childNodes.forEach(walk);
        };
        walk(findById(root, 'agents-list') as RecordedNode);
        return [all.join(' '), findById(root, 'agents-resort') !== null];
      };
      expect(rows()).toEqual(['t1 t2 t3', false]);
      states.t1 = 'idle';
      states.t3 = 'blocked';
      tick();
      expect(rows()).toEqual(['t1 t2 t3', true]);

      // Another tab and back
      findById(root, 'nav-events')?.onClick?.({ click_count: 1 }, cx);
      root = view.render();
      findById(root, 'nav-agents')?.onClick?.({ click_count: 1 }, cx);
      expect(rows()).toEqual(['t3 t2 t1', false]);

      // The window hidden, with one more render, and shown again
      states.t1 = 'blocked';
      states.t3 = 'idle';
      herdrMock.window = () => ({ visible: false });
      tick();
      view.render();
      tick();
      herdrMock.window = () => ({ visible: true });
      drawn = 0;
      tick();
      expect(drawn).toBeGreaterThan(0);
      expect(rows()).toEqual(['t1 t2 t3', false]);
      drawn = 0;
      tick();
      expect(drawn).toBe(0);
    } finally {
      view.close(cx);
    }
  });

  for (const layout of ['list', 'tiles'] as const) {
    for (const selected of [null, 't15']) {
      test(`a return or a new layout shows ${selected ?? 'the top'} in the ${layout} with the first drawing, if the order changed`, () => {
        const states: Record<string, string> = {};
        for (let i = 11; i <= 40; i += 1) states[`t${i}`] = 'working';
        herdrMock.props = () => ({ overlay: 'ov-test', tab: 'agents' });
        herdrMock.machines = () => [{ name: null, layout: 'ready' }];
        herdrMock.spaces = () => [];
        herdrMock.panes = () => [];
        herdrMock.agents = () => [];
        herdrMock.terminals = () =>
          Object.entries(states).map(([address, status]) => ({
            address,
            state: 'live',
            status,
            name: `Agent ${address}`,
            title: `Agent ${address}`,
            cwd: '/work/alpha',
            status_ms: NOW - 10_000,
          }));
        const ticks: ((tick: unknown) => void)[] = [];
        const cx = {
          ...makeFakeContext(),
          timer: {
            every: (ms: number, run: (tickCx: unknown) => void) => {
              if (ms === 100) ticks.push(run);
              return { cancel: () => {} };
            },
          },
        };
        const tick = () => {
          for (const run of ticks) run(cx);
        };
        const view = new SimianSpace();
        view.init({}, cx);
        try {
          let root = view.render();
          const press = (id: string) => findById(root, id)?.onClick?.({ click_count: 1 }, cx);
          /** The rows one drawing asks for. */
          const asked = () => {
            const calls =
              layout === 'list' ? scrollMock.laneScrollToCalls : scrollMock.inspectorScrollToCalls;
            const before = calls.length;
            root = view.render();
            return calls
              .slice(before)
              .map((call) => (typeof call === 'number' ? call : call.index));
          };
          const away = () => {
            herdrMock.window = () => ({ visible: false });
            tick();
            herdrMock.window = () => ({ visible: true });
            tick();
          };
          press('agents-view-list');
          root = view.render();
          if (selected !== null) {
            findById(root, 'agents-list')?.onItemClick?.(`planet:${selected}`, cx);
            root = view.render();
          }
          press(`agents-view-${layout}`);
          view.render();
          root = view.render();
          const columns =
            layout === 'list'
              ? 1
              : findById(root, 'agents-tile-rows')?.childNodes[0]?.childNodes.length;
          expect(columns).toBeGreaterThan(0);
          const rowOf = (place: number) => Math.floor(place / (columns ?? 1));
          expect(asked()).toEqual([]);

          away();
          expect(asked()).toEqual([]);

          // t40 waits now and comes first, so t15 goes from the fifth place to the sixth.
          states.t40 = 'blocked';
          away();
          expect(asked()).toEqual([selected === null ? 0 : rowOf(5)]);
          expect(asked()).toEqual([]);

          // Another layout and back: the same order stays, another one starts anew.
          const other = layout === 'list' ? 'tiles' : 'list';
          press(`agents-view-${other}`);
          root = view.render();
          press(`agents-view-${layout}`);
          expect(asked()).toEqual([]);
          states.t39 = 'blocked';
          press(`agents-view-${other}`);
          root = view.render();
          press(`agents-view-${layout}`);
          expect(asked()).toEqual([selected === null ? 0 : rowOf(6)]);
          expect(asked()).toEqual([]);
        } finally {
          view.close(cx);
        }
      });
    }
  }

  test('with an empty history on Agents tab, Back button and Backspace activate while a row inspector is open and close it', () => {
    seedLiveLead('live');
    herdrMock.props = () => ({ overlay: 'ov-test', tab: 'agents' });
    const cx = makeFakeContext();
    const view = new SimianSpace();
    view.init({}, cx);
    try {
      // Nothing selected + empty history -> Back button is disabled (no onClick, dimmed opacity 0.4)
      let root = view.render();
      const backDisabled = findById(root, 'top-back');
      expect(backDisabled).not.toBeNull();
      expect(backDisabled?.onClick).toBeNull();
      expect(lastCallArg(backDisabled as RecordedNode, 'opacity')).toBe(0.4);

      // Select row in Agents (history is still empty) -> Back button becomes enabled
      findById(root, 'agents-list')?.onItemClick?.('planet:t1', cx);
      root = view.render();
      expect(findById(root, 'act-terminal')).not.toBeNull();
      const backEnabled = findById(root, 'top-back');
      expect(backEnabled?.onClick).not.toBeNull();
      expect(lastCallArg(backEnabled as RecordedNode, 'opacity')).toBeUndefined();

      // Clicking enabled Back button closes row inspector and disables Back again
      backEnabled?.onClick?.({ click_count: 1 }, cx);
      root = view.render();
      expect(findById(root, 'act-terminal')).toBeNull();
      expect(findById(root, 'agents-list')).not.toBeNull();
      expect(findById(root, 'top-back')?.onClick).toBeNull();

      // Re-open row inspector with empty history -> Backspace closes it
      findById(root, 'agents-list')?.onItemClick?.('planet:t1', cx);
      root = view.render();
      expect(findById(root, 'act-terminal')).not.toBeNull();
      expect(root.onKeyDown).not.toBeNull();
      root.onKeyDown?.({ key: 'backspace' }, cx);
      root = view.render();
      expect(findById(root, 'act-terminal')).toBeNull();
      expect(findById(root, 'agents-list')).not.toBeNull();
    } finally {
      view.close(cx);
    }
  });

  test('Live registered factory opens from overview and retains its actions, rail card, and keyboard path', () => {
    herdrMock.props = () => ({ tab: 'factories', demo: false });
    herdrMock.checking = () => true;
    const cx = makeFakeContext();
    const view = new SimianSpace();
    view.init({}, cx);
    try {
      const { factory } = buildSynthetic100Factory(NOW);
      const internal = view as unknown as {
        live: {
          liveFactories: {
            registerState: 'ready';
            factories: (typeof factory)[];
            state: FactoryLoadState;
          };
        };
        focus: { buildPath: () => FocusPath };
      };
      internal.live.liveFactories.registerState = 'ready';
      internal.live.liveFactories.factories = [factory];
      internal.live.liveFactories.state = {
        kind: 'ready',
        current: { factory, fetchedAtMs: NOW },
      };

      const overview = view.render();
      expect(findById(overview, 'factory-overview')).not.toBeNull();
      const openBtn = findById(overview, `factory-open-${factory.id}`);
      expect(openBtn).not.toBeNull();

      openBtn?.onClick?.({ click_count: 1 }, cx);
      internal.live.liveFactories.state = {
        kind: 'ready',
        current: { factory, fetchedAtMs: NOW },
      };
      const root = view.render();
      expect(collectText(findById(root, 'view-title') as RecordedNode)).toContain(factory.name);
      expect(findById(root, 'factory-overview')).toBeNull();
      expect(findById(root, 'station-A1')).not.toBeNull();
      expect(findById(root, 'top-factory-decisions')).not.toBeNull();
      const rail = findById(root, `rail-fac-${factory.id}`);
      expect(rail?.tooltipText).toBe(`All factories · ${factory.name} · ${factory.sourceLabel}`);
      const stops = internal.focus.buildPath().stops;
      expect(stops.some((s) => s.id === 'factory:overview')).toBe(false);
      expect(stops.some((s) => s.id === 'shell:decisions')).toBe(true);
      expect(stops.flatMap((s) => s.members).find((m) => m.id === rail?.idName)?.target).toEqual({
        kind: 'tab',
        tab: 'factories',
      });
      rail?.onClick?.({ click_count: 1 }, cx);
      expect(findById(view.render(), 'factory-overview')).not.toBeNull();
    } finally {
      view.close(cx);
    }
  });
  test('the art strip has a fixed height, Demo offers no Retry, and each card pushes its action to the row bottom', () => {
    herdrMock.props = () => ({ demo: true, tab: 'factories' });
    const cx = makeFakeContext();
    const view = new SimianSpace();
    view.init({}, cx);
    try {
      const root = view.render();
      for (const id of ['fac-nebula', 'ember-kiln', 'tidal-archive']) {
        const card = findById(root, `factory-open-${id}`) as RecordedNode;
        const [art, body] = card.childNodes;
        if (!(art && body)) throw new Error(id);
        expect(lastCallArg(art, 'h')).toBe(116);
        expect(findById(card, `factory-retry-${id}`)).toBeNull();
        expect(lastCallArg(body, 'flex_grow')).toBe(1);
        expect(collectText(body)).toContain('Open cards by phase');
        expect(body.childNodes.at(-2)?.calls.some((c) => c.method === 'flex_1')).toBe(true);
        expect(collectText(body.childNodes.at(-1) as RecordedNode)).toContain('Open factory');
      }
    } finally {
      view.close(cx);
    }
  });

  test('Factories opens the overview, selects each board independently, and returns with Back', () => {
    herdrMock.props = () => ({ demo: true, tab: 'factories' });
    const ticks: ((tick: unknown) => void)[] = [];
    const cx = {
      ...makeFakeContext(),
      timer: {
        every: (ms: number, tick: (tickCx: unknown) => void) => {
          if (ms === 100) ticks.push(tick);
          return { cancel: () => {} };
        },
      },
    };
    const view = new SimianSpace();
    view.init({}, cx);
    try {
      let root = view.render();
      for (const [id, name] of [
        ['fac-nebula', 'Aurora Loom'],
        ['ember-kiln', 'Ember Kiln'],
        ['tidal-archive', 'Tidal Archive'],
        ['zephyr-foundry', 'Zephyr Foundry'],
        ['solstice-array', 'Solstice Array'],
      ] as const) {
        expect(findById(root, 'view-title')?.srcPath).toBe('mods/simian-space/title-factories.svg');
        expect(findById(root, 'factory-overview')).not.toBeNull();
        expect(findById(root, 'top-factory-decisions')).toBeNull();
        expect(findById(root, 'station-A1')).toBeNull();
        expect(collectText(root)).toContain('103 open');
        findById(root, `factory-open-${id}`)?.onClick?.({ click_count: 1 }, cx);
        root = view.render();
        expect(findById(root, 'factory-overview')).toBeNull();
        expect(findById(root, `rail-fac-${id}`)).not.toBeNull();
        // The row of factories stands instead of the band.
        expect(findById(root, 'factory-activity')).toBeNull();
        expect(findById(root, 'factory-life-row-band')).not.toBeNull();
        // The records are counted outside the render, a few milliseconds per turn.
        for (let turn = 0; turn < 50 && !findById(root, 'factory-life-score'); turn += 1) {
          for (const tick of ticks) tick(cx);
          root = view.render();
        }
        expect(findById(root, 'factory-life-score')).not.toBeNull();
        expect(collectText(findById(root, 'factory-life-row-band') as RecordedNode)).toContain(
          name,
        );
        expect(collectText(findById(root, 'view-title') as RecordedNode).join(' ')).toContain(name);
        if (id !== 'solstice-array') {
          expect(findById(root, 'station-A1')).not.toBeNull();
        }
        findById(root, 'top-back')?.onClick?.({ click_count: 1 }, cx);
        root = view.render();
      }
      expect(findById(root, 'view-title')?.srcPath).toBe('mods/simian-space/title-factories.svg');
      expect(findById(root, 'factory-overview')).not.toBeNull();
    } finally {
      view.close(cx);
    }
  });

  test('paged Station Inspector exits step via Next/Prev and wheel and reset when changing station', () => {
    herdrMock.props = () => ({ overlay: 'ov-test', tab: 'factories', demo: true });
    const cx = makeFakeContext();
    const view = new SimianSpace();
    view.init({}, cx);
    try {
      let root = view.render();
      // Size viewport to 650x500 so Factory canvasHeight = 414 (room = 256 -> below 132px raise threshold
      // for 2-exit A1/B1 needing 146px -> scroll-all with 1 visible paged exit row)
      root.onSizeChange?.({ width: 650, height: 500 }, cx);
      root = view.render();

      findById(root, 'factory-open-fac-nebula')?.onClick?.({ click_count: 1 }, cx);
      root = view.render();
      // Select Inbox (A1, 2 exits)
      const stationA1 = findById(root, 'station-A1');
      expect(stationA1).not.toBeNull();
      expect(stationA1?.onClick).not.toBeNull();
      stationA1?.onClick?.({ click_count: 1 }, cx);
      root = view.render();

      const range1 = findById(root, 'station-exits-range');
      expect(range1).not.toBeNull();
      expect(collectText(range1 as RecordedNode)).toEqual(['1 to 1 of 2']);
      expect(findById(root, 'exit-link-A1-0')).not.toBeNull();
      expect(findById(root, 'exit-link-A1-1')).toBeNull();

      // Click Next -> advances stationExitStart to 1 ('2 to 2 of 2')
      findById(root, 'station-exits-next')?.onClick?.({ click_count: 1 }, cx);
      root = view.render();
      expect(collectText(findById(root, 'station-exits-range') as RecordedNode)).toEqual([
        '2 to 2 of 2',
      ]);
      expect(findById(root, 'exit-link-A1-1')).not.toBeNull();
      expect(findById(root, 'exit-link-A1-0')).toBeNull();

      // Wheel up over #station-exits-list steps back to 0 ('1 to 1 of 2')
      findById(root, 'station-exits-list')?.scrollWheel?.({ delta: { x: 0, y: 78 } }, cx);
      root = view.render();
      expect(collectText(findById(root, 'station-exits-range') as RecordedNode)).toEqual([
        '1 to 1 of 2',
      ]);

      // Step forward again, then switch to Ready (B1) -> stationExitStart resets to 0
      findById(root, 'station-exits-next')?.onClick?.({ click_count: 1 }, cx);
      root = view.render();
      expect(collectText(findById(root, 'station-exits-range') as RecordedNode)).toEqual([
        '2 to 2 of 2',
      ]);

      const stationB1 = findById(root, 'station-B1');
      expect(stationB1).not.toBeNull();
      stationB1?.onClick?.({ click_count: 1 }, cx);
      root = view.render();
      expect(collectText(findById(root, 'station-exits-range') as RecordedNode)).toEqual([
        '1 to 1 of 2',
      ]);
      expect(findById(root, 'exit-link-B1-0')).not.toBeNull();
    } finally {
      view.close(cx);
    }
  });

  test('a page at rest asks for one more render after a cut one, and for none otherwise', () => {
    herdrMock.props = () => ({ demo: true });
    herdrMock.window = () => ({ visible: true });
    const watches: ((cx: unknown) => void)[] = [];
    let asked = 0;
    const cx = {
      ...makeFakeContext(),
      notify: () => {
        asked += 1;
      },
      timer: {
        every(ms: number, fn: (cx: unknown) => void) {
          if (ms === 100) watches.push(fn);
          return { cancel: () => {} };
        },
      },
    };
    const view = new SimianSpace();
    view.init({}, cx);
    /** Lets the watch look, draws what it asks for, and says how many renders that were. */
    const rendersIn = (looks: number) => {
      let renders = 0;
      for (let n = 0; n < looks; n += 1) {
        asked = 0;
        for (const watch of watches) watch(cx);
        if (asked === 0) continue;
        renders += 1;
        view.render();
      }
      return renders;
    };
    const now = Date.now;
    const cut = () => {
      try {
        cutShort((hold) => {
          Date.now = hold;
          view.render();
        });
      } finally {
        Date.now = now;
      }
    };
    try {
      findById(view.render(), 'nav-settings')?.onClick?.({ click_count: 1 }, cx);
      view.render();
      rendersIn(5);
      expect(rendersIn(50)).toBe(0);

      cut();
      expect(rendersIn(50)).toBe(1);

      herdrMock.window = () => ({ visible: false });
      cut();
      expect(rendersIn(50)).toBe(0);
      herdrMock.window = () => ({ visible: true });
      expect(rendersIn(50)).toBe(1);
    } finally {
      view.close(cx);
    }
  });

  test('hidden clock ticks advance nowMs without redrawing or starting board auto-refresh, and ages stay current on return', async () => {
    const origDateNow = Date.now;
    let fakeNow = NOW;
    Date.now = () => fakeNow;

    const captured: {
      tickFn: ((tickCx: unknown) => void) | null;
      intervalMs: number | null;
    } = { tickFn: null, intervalMs: null };
    let execCalls = 0;
    let notifyCount = 0;

    seedLiveLead('live');
    herdrMock.readTextFile = (path: string) =>
      Promise.resolve(
        path.includes('board-config.json')
          ? JSON.stringify({
              url: 'https://github.com/orgs/example/projects/1',
              machine: null,
            })
          : null,
      );
    herdrMock.exec = () => {
      execCalls += 1;
      return Promise.resolve({ code: 1, stdout: '', stderr: 'unavailable' });
    };
    herdrMock.window = () => ({ visible: true });

    const baseCx = makeFakeContext();
    const tickCx = {
      ...baseCx,
      notify: () => {
        notifyCount += 1;
      },
    };
    const initCx = {
      ...baseCx,
      timer: {
        every: (ms: number, fn: (c: unknown) => void) => {
          if (ms === 15_000) {
            captured.intervalMs = ms;
            captured.tickFn = fn;
          }
          return { cancel: () => {} };
        },
      },
    };

    const flush = () => new Promise<void>((resolve) => setTimeout(resolve, 0));
    const view = new SimianSpace();
    try {
      view.init({}, initCx);
      // No board read is needed while viewing the universe.
      await flush();

      expect(captured.intervalMs).toBe(15_000);
      expect(captured.tickFn).not.toBeNull();
      const execAfterInit = execCalls;
      expect(execAfterInit).toBe(0);

      // Zoom into active system sp-1 where Lead planet's age ('5s') is drawn
      let root = view.render();
      findById(root, 'spatial-cards')?.onClick?.({ click_count: 1 }, baseCx);
      root = view.render();
      findById(root, 'm-sys-sys:sp-1')?.onClick?.({ click_count: 2 }, baseCx);
      root = view.render();
      const leadCol = findById(root, 'peer-col-planet:t1');
      expect(leadCol).not.toBeNull();
      const initialLeadTexts = collectText(leadCol as RecordedNode);
      expect(initialLeadTexts).toContain('Working · 5s');

      // Hide window for 2 minutes (8 ticks): nowMs advances, NO redraw, NO board refresh
      herdrMock.window = () => ({ visible: false });
      notifyCount = 0;
      for (let i = 0; i < 8; i += 1) {
        fakeNow += 15_000;
        captured.tickFn?.(tickCx);
      }
      expect(notifyCount).toBe(0);
      expect(execCalls).toBe(execAfterInit);

      // Window unhides and renders BEFORE the next 15s tick: age reflects hidden stretch ('2m', not '5s')
      herdrMock.window = () => ({ visible: true });
      fakeNow += 5_000; // 5s past the last hidden tick (within one tick)
      const afterReturnRoot = view.render();
      const returnedLeadTexts = collectText(
        findById(afterReturnRoot, 'peer-col-planet:t1') as RecordedNode,
      );
      expect(returnedLeadTexts).toContain('Working · 2m');
      expect(returnedLeadTexts).not.toContain('Working · 5s');

      // First tick while visible again requests a redraw (still under 5-minute board auto-refresh interval)
      fakeNow += 10_000;
      captured.tickFn?.(tickCx);
      expect(notifyCount).toBe(1);
      expect(execCalls).toBe(execAfterInit);

      // Hide again past the 5-minute auto-refresh interval: hidden ticks still start NO board refresh or redraw
      herdrMock.window = () => ({ visible: false });
      notifyCount = 0;
      fakeNow += 6 * 60_000;
      captured.tickFn?.(tickCx);
      expect(notifyCount).toBe(0);
      expect(execCalls).toBe(execAfterInit);

      // Becoming visible still leaves unrelated boards alone until Factories opens.
      herdrMock.window = () => ({ visible: true });
      fakeNow += 15_000;
      captured.tickFn?.(tickCx);
      await flush();
      expect(execCalls).toBe(execAfterInit);
      findById(view.render(), 'nav-factories')?.onClick?.({ click_count: 1 }, baseCx);
      await flush();
      expect(execCalls).toBe(execAfterInit + 1);
      expect(collectText(view.render())).toContain('Could not read, trying again');
    } finally {
      Date.now = origDateNow;
      view.close(initCx);
    }
  });

  test('main.ts caches live and demo snapshots, invalidates when factory loads while terminals are quiet, cancels clockTask on close, and blocks double-click zoom on unavailable machines', async () => {
    const flush = () => new Promise<void>((resolve) => setTimeout(resolve, 0));
    let clockCancelCount = 0;
    let resolveBoardExec: ((res: { code: number; stdout: string; stderr: string }) => void) | null =
      null;

    seedLiveLead('live');
    herdrMock.machines = () => [
      { name: null, layout: 'ready' },
      { name: 'ash', layout: 'unavailable' },
    ];
    herdrMock.readTextFile = (path: string) =>
      Promise.resolve(
        path.includes('board-config.json')
          ? JSON.stringify({
              url: 'https://github.com/orgs/example/projects/1',
              machine: null,
            })
          : null,
      );
    herdrMock.exec = () =>
      new Promise<{ code: number; stdout: string; stderr: string }>((resolve) => {
        resolveBoardExec = resolve;
      });

    const baseCx = makeFakeContext();
    const initCx = {
      ...baseCx,
      timer: {
        every: () => ({
          cancel: () => {
            clockCancelCount += 1;
          },
        }),
      },
    };

    const view = new SimianSpace();
    const internal = view as unknown as {
      snapshots: {
        cachedLiveSnapshot: unknown;
        cachedLiveIndex: unknown;
        cachedDemoSnapshot: unknown;
        cachedDemoIndex: unknown;
      };
    };

    try {
      view.init({}, initCx);
      await flush();

      // 1. Live snapshot cache hit: two consecutive renders with identical inputs reuse the exact same snapshot & index objects
      findById(view.render(), 'spatial-cards')?.onClick?.({ click_count: 1 }, baseCx);
      const firstRoot = view.render();
      const snap1 = internal.snapshots.cachedLiveSnapshot;
      const idx1 = internal.snapshots.cachedLiveIndex;
      expect(snap1).not.toBeNull();
      expect(idx1).not.toBeNull();

      view.render();
      expect(internal.snapshots.cachedLiveSnapshot).toBe(snap1);
      expect(internal.snapshots.cachedLiveIndex).toBe(idx1);

      // 2. Double-clicking an UNAVAILABLE machine card does NOT zoom into Galaxy, while double-clicking a connected one DOES
      const ashCard = findById(firstRoot, 'machine-card-machine:ash');
      expect(ashCard).not.toBeNull();
      ashCard?.onClick?.({ click_count: 2 }, baseCx);
      const afterUnavailableDbl = view.render();
      expect(findById(afterUnavailableDbl, 'machine-card-machine:ash')).not.toBeNull();

      const localCard = findById(afterUnavailableDbl, 'machine-card-local:');
      expect(localCard).not.toBeNull();
      localCard?.onClick?.({ click_count: 2 }, baseCx);
      const afterOnlineDbl = view.render();
      expect(findById(afterOnlineDbl, 'machine-card-local:')).toBeNull();

      // 3. Factory finishes loading while herdr terminals stay completely quiet: cachedLiveFactory invalidates cache and board renders
      findById(afterOnlineDbl, 'nav-factories')?.onClick?.({ click_count: 1 }, baseCx);
      await flush();
      const beforeLoadRoot = view.render();
      const snapBeforeBoard = internal.snapshots.cachedLiveSnapshot;
      expect(collectText(beforeLoadRoot)).not.toContain('Loaded Live Board');

      const boardPage = {
        data: {
          organization: {
            projectV2: {
              title: 'Loaded Live Board',
              url: 'https://github.com/orgs/example/projects/1',
              updatedAt: '2026-10-10T10:00:00Z',
              fields: { nodes: [{ name: 'Status', options: [{ id: 'A1', name: 'Inbox' }] }] },
              items: {
                totalCount: 0,
                pageInfo: { hasNextPage: false, endCursor: null },
                nodes: [],
              },
            },
          },
        },
      };
      (
        resolveBoardExec as ((r: { code: number; stdout: string; stderr: string }) => void) | null
      )?.({
        code: 0,
        stdout: JSON.stringify(boardPage),
        stderr: '',
      });
      await flush();

      const afterLoadRoot = view.render();
      expect(internal.snapshots.cachedLiveSnapshot).not.toBe(snapBeforeBoard);
      expect(collectText(afterLoadRoot)).toContain('Project 1');
      expect(findById(afterLoadRoot, 'factory-open-f-original')).not.toBeNull();

      // 4. Demo snapshot cache hit: two consecutive renders in demo mode reuse the exact same cachedDemoSnapshot & cachedDemoIndex
      findById(afterLoadRoot, 'top-demo-toggle')?.onClick?.({ click_count: 1 }, baseCx);
      view.render();
      const demoSnap1 = internal.snapshots.cachedDemoSnapshot;
      const demoIdx1 = internal.snapshots.cachedDemoIndex;
      expect(demoSnap1).not.toBeNull();
      expect(demoIdx1).not.toBeNull();
      view.render();
      expect(internal.snapshots.cachedDemoSnapshot).toBe(demoSnap1);
      expect(internal.snapshots.cachedDemoIndex).toBe(demoIdx1);
    } finally {
      // 5. close() cancels the clock, focus watcher, and shared turning task so no timers outlive the view
      view.close(initCx);
    }
    expect(clockCancelCount).toBe(3);
  });

  test('store-driven live rebuild between 15s ticks refreshes nowMs so new states show their real non-zero age immediately', () => {
    const origDateNow = Date.now;
    let fakeNow = NOW;
    Date.now = () => fakeNow;

    seedLiveLead('live');
    const cx = makeFakeContext();
    const view = new SimianSpace();
    const internal = view as unknown as {
      snapshots: {
        cachedLiveSnapshot: { capturedAtMs: number } | null;
      };
    };

    try {
      view.init({}, cx);
      // Zoom into active system sp-1 where Lead planet's age ('5s') is drawn
      let root = view.render();
      findById(root, 'spatial-cards')?.onClick?.({ click_count: 1 }, cx);
      root = view.render();
      findById(root, 'm-sys-sys:sp-1')?.onClick?.({ click_count: 2 }, cx);
      root = view.render();
      expect(collectText(findById(root, 'peer-col-planet:t1') as RecordedNode)).toContain(
        'Working · 5s',
      );
      expect(internal.snapshots.cachedLiveSnapshot?.capturedAtMs).toBe(NOW);

      // Advance wall clock by 10s WITHOUT firing the 15s tick, then change store state (since = NOW + 3s -> 7s old)
      fakeNow = NOW + 10_000;
      herdrMock.terminals = () => [
        {
          address: 't1',
          state: 'live',
          status: 'blocked',
          name: 'Lead',
          title: 'Lead',
          cwd: '/work/alpha',
          labels: { 'herdr.space': 'sp-1' },
          report: { app: 'claude', state: 'blocked', kind: 'permission', msg: 'Approve?' },
          status_ms: NOW + 3_000,
        },
      ];
      herdrMock.agents = () => [
        {
          address: 't1',
          pane: 'p1',
          space: 'sp-1',
          space_name: 'Alpha',
          tab: 'tab-1',
          status: 'blocked',
          since: NOW + 3_000,
          app: 'claude',
          program: { name: 'claude' },
          title: 'Lead',
          pane_name: 'Lead',
          pinned: false,
          focused: true,
        },
      ];

      // Rebuild triggered by the store change takes Date.now() -> age reads '7s', NOT '0s'
      const rebuiltRoot = view.render();
      const leadTexts = collectText(findById(rebuiltRoot, 'peer-col-planet:t1') as RecordedNode);
      expect(leadTexts).toContain('Needs you · 7s');
      expect(leadTexts.join(' ')).not.toContain('· 0s');
      expect(internal.snapshots.cachedLiveSnapshot?.capturedAtMs).toBe(NOW + 10_000);

      // Quiet render with unchanged stores keeps cached snapshot and does not churn capturedAtMs
      fakeNow = NOW + 14_000;
      view.render();
      expect(internal.snapshots.cachedLiveSnapshot?.capturedAtMs).toBe(NOW + 10_000);
    } finally {
      Date.now = origDateNow;
      view.close(cx);
    }
  });

  test('main caches active FamilySummary once per (factory, familyKey), shares it across board and station inspector, and invalidates when factory is replaced under the same key', () => {
    herdrMock.props = () => ({ demo: true, tab: 'factories' });
    const cx = makeFakeContext();
    const view = new SimianSpace();
    const internal = view as unknown as {
      snapshots: {
        cachedFamily: {
          factory: unknown;
          familyKey: string;
          summary: {
            familyKey: string;
            childIssueIds: string[];
            childIssueIdSet: ReadonlySet<string>;
          };
        } | null;
        cachedDemoSnapshot: {
          factories: Array<{
            id: string;
            repository: string;
            cards: Record<string, unknown>[];
            stations: { id: string; cardIds: string[] }[];
          }>;
        } | null;
        cachedDemoIndex: unknown;
      };
      nav: { familyKey: string | null };
    };

    try {
      view.init({}, cx);
      let root = view.render();
      expect(internal.snapshots.cachedFamily).toBeNull();

      findById(root, 'factory-open-fac-nebula')?.onClick?.({ click_count: 1 }, cx);
      root = view.render();
      // Open the Inbox station (A1) so both board and station inspector render simultaneously
      const firstStationBtn = findById(root, 'station-A1');
      expect(firstStationBtn).not.toBeNull();
      firstStationBtn?.onClick?.({ click_count: 1 }, cx);
      root = view.render();

      // Measure baseline factory.cards reads with no family active, then activate Demo epic #101:
      // first render computes computeFamily ONCE (+2 reads shared by board + station inspector),
      // second render with the same (factory, familyKey) computes ZERO times (baseline reads only).
      const demoSnap = internal.snapshots.cachedDemoSnapshot;
      const demoFactory = demoSnap?.factories[0];
      expect(demoFactory).toBeDefined();
      const origCards = demoFactory?.cards ?? [];
      let cardsReads = 0;
      if (demoFactory) {
        Object.defineProperty(demoFactory, 'cards', {
          configurable: true,
          get() {
            cardsReads += 1;
            return origCards;
          },
        });
      }

      cardsReads = 0;
      view.render();
      const baselineReads = cardsReads;

      const famKey = `${demoFactory?.repository ?? ''}#101`.toLowerCase();
      internal.nav.familyKey = famKey;

      cardsReads = 0;
      root = view.render();
      const firstCached = internal.snapshots.cachedFamily;
      expect(firstCached).not.toBeNull();
      expect(firstCached?.familyKey).toBe(famKey);
      expect(firstCached?.summary.childIssueIds.length).toBe(10);
      expect(collectText(root).some((s) => s.includes('10 children'))).toBe(true);
      // computeFamily reads factory.cards twice (parent lookup + child scan) once across board + inspector
      expect(cardsReads).toBe(baselineReads + 2);

      // Second render with the SAME factory and SAME familyKey reuses cached FamilySummary (zero computeFamily reads)
      cardsReads = 0;
      view.render();
      expect(internal.snapshots.cachedFamily).toBe(firstCached);
      expect(internal.snapshots.cachedFamily?.summary).toBe(firstCached?.summary);
      expect(cardsReads).toBe(baselineReads);
      if (demoFactory) {
        Object.defineProperty(demoFactory, 'cards', {
          configurable: true,
          writable: true,
          value: origCards,
        });
      }

      // Replacing the factory with a NEW object adding one child under the SAME familyKey
      // invalidates the cache and draws the updated family (11 children, not stale 10 children)
      if (demoSnap && demoFactory) {
        const templateChild = demoFactory.cards.find(
          (c) => c.parentNumber === 101 && c.stationId === 'A1',
        );
        expect(templateChild).toBeDefined();
        const extraChild = {
          ...templateChild,
          id: 'card-extra-family-child',
          number: 9991,
          title: 'Extra family child',
        };
        const refreshedFactory = {
          ...demoFactory,
          cards: [...demoFactory.cards, extraChild],
          stations: demoFactory.stations.map((st) =>
            st.id === 'A1' ? { ...st, cardIds: [...st.cardIds, 'card-extra-family-child'] } : st,
          ),
        };
        const refreshedSnap = {
          ...demoSnap,
          factories: [refreshedFactory, ...demoSnap.factories.slice(1)],
        };
        internal.snapshots.cachedDemoSnapshot = refreshedSnap;
        internal.snapshots.cachedDemoIndex = indexSnapshot(refreshedSnap as never);

        const refreshedRoot = view.render();
        expect(internal.snapshots.cachedFamily).not.toBe(firstCached);
        expect(internal.snapshots.cachedFamily?.factory).toBe(refreshedFactory);
        expect(internal.snapshots.cachedFamily?.familyKey).toBe(famKey);
        expect(internal.snapshots.cachedFamily?.summary.childIssueIds.length).toBe(11);
        const refreshedTexts = collectText(refreshedRoot);
        expect(refreshedTexts.some((s) => s.includes('11 children'))).toBe(true);
        expect(refreshedTexts.some((s) => s.includes('10 children'))).toBe(false);
      }

      // Changing familyKey recomputes; clearing familyKey clears cachedFamily
      const beforeKeyChange = internal.snapshots.cachedFamily;
      internal.nav.familyKey = `${demoFactory?.repository ?? ''}#999999`.toLowerCase();
      view.render();
      expect(internal.snapshots.cachedFamily).not.toBe(beforeKeyChange);
      expect(internal.snapshots.cachedFamily?.familyKey).toBe(
        `${demoFactory?.repository ?? ''}#999999`.toLowerCase(),
      );

      internal.nav.familyKey = null;
      view.render();
      expect(internal.snapshots.cachedFamily).toBeNull();
    } finally {
      view.close(cx);
    }
  });

  test('narrow (650px) Factory canvas keeps its persistent scroll handle when clicking Exits on Review, and resets scroll only when switching branches', () => {
    herdrMock.props = () => ({ demo: true });
    const cx = makeFakeContext();
    const view = new SimianSpace();
    view.init({}, cx);
    let trackedHandle: { scrollToCalls: number[]; released: boolean } | undefined;
    try {
      let root = view.render();
      root.onSizeChange?.({ width: 650, height: 535 }, cx);
      root = view.render();

      findById(root, 'nav-factories')?.onClick?.({ click_count: 1 }, cx);
      root = view.render();

      findById(root, 'factory-open-fac-nebula')?.onClick?.({ click_count: 1 }, cx);
      root = view.render();
      // Factory scroll container must carry a stable id and track a persistent ScrollHandle
      const scrollBefore = findById(root, 'factory-canvas-scroll');
      expect(scrollBefore).not.toBeNull();
      trackedHandle = lastCallArg(scrollBefore as RecordedNode, 'track_scroll') as
        | { scrollToCalls: number[]; released: boolean }
        | undefined;
      expect(trackedHandle).toBeDefined();
      expect(trackedHandle?.scrollToCalls).toEqual([0]);

      // Click Exits on Review at 650px -> scroll handle stays attached to the exact same instance and is NOT reset to top
      const reviewExitsBtn = findById(root, 'phase-focus-phase-review');
      expect(reviewExitsBtn).not.toBeNull();
      reviewExitsBtn?.onClick?.({ click_count: 1 }, cx);
      root = view.render();

      const scrollAfterFocus = findById(root, 'factory-canvas-scroll');
      expect(scrollAfterFocus).not.toBeNull();
      expect(lastCallArg(scrollAfterFocus as RecordedNode, 'track_scroll')).toBe(trackedHandle);
      expect(trackedHandle?.scrollToCalls).toEqual([0]);
      expect(collectText(root)).toContain('Exits from Review phase');

      // Clicking Exits on Review again (unfocus) keeps the same scroll handle with no reset
      findById(root, 'phase-focus-phase-review')?.onClick?.({ click_count: 1 }, cx);
      root = view.render();
      expect(
        lastCallArg(findById(root, 'factory-canvas-scroll') as RecordedNode, 'track_scroll'),
      ).toBe(trackedHandle);
      expect(trackedHandle?.scrollToCalls).toEqual([0]);

      // Switching narrow branch (Delivery -> Decisions) leaves the tabs under the pointer
      findById(root, 'branch-tab-decisions')?.onClick?.({ click_count: 1 }, cx);
      root = view.render();
      expect(trackedHandle?.scrollToCalls).toEqual([0]);
    } finally {
      view.close(cx);
    }
    expect(trackedHandle?.released).toBe(true);
  });

  test('Debug leaves the navigation rail and saved debug or components tabs open Settings at Components', async () => {
    seedLiveLead('live');
    herdrMock.checking = () => true;
    const cx = makeFakeContext();
    const view = new SimianSpace();
    view.init({}, cx);
    try {
      const root = view.render();
      expect(findById(root, 'nav-debug')).toBeNull();
      expect(findById(root, 'nav-components')).toBeNull();
      expect(findById(root, 'nav-settings')).not.toBeNull();
    } finally {
      view.close(cx);
    }

    for (const savedTab of ['debug', 'components'] as const) {
      herdrMock.props = () => ({ demo: true, tab: savedTab });
      const savedView = new SimianSpace();
      savedView.init({}, cx);
      try {
        const root = await drawnComponents(savedView);
        expect(findById(root, 'settings-screen-root')).not.toBeNull();
      } finally {
        savedView.close(cx);
      }
    }
  });

  test('workspace shell mounts static Cinder Veil sky with independent star glints respecting Motion toggle', () => {
    herdrMock.props = () => ({ demo: true });
    const cx = makeFakeContext();
    const view = new SimianSpace();
    view.init({}, cx);
    try {
      let root = view.render();
      const sky = findById(root, 'simian-space-sky');
      expect(sky).not.toBeNull();
      const backdrop = findById(root, 'simian-space-galactic-backdrop');
      expect(backdrop).not.toBeNull();

      const collectLoops = (
        node: RecordedNode,
        out: Array<{ prop: string; period: number }> = [],
      ): Array<{ prop: string; period: number }> => {
        for (const call of node.calls) {
          if (call.method === 'loop' && typeof call.args[0] === 'string') {
            const policy = call.args[1] as { period?: number } | undefined;
            out.push({ prop: call.args[0], period: policy?.period ?? 0 });
          }
        }
        for (const child of node.childNodes) {
          collectLoops(child, out);
        }
        return out;
      };
      const collectImages = (node: RecordedNode, out: string[] = []): string[] => {
        if (node.kind === 'image' && node.srcPath !== null) out.push(node.srcPath);
        for (const child of node.childNodes) collectImages(child, out);
        return out;
      };

      const images = collectImages(backdrop as RecordedNode);
      const uniqueImages = [...new Set(images)];
      expect(uniqueImages).toContain('mods/simian-space/sky-cinder-base.svg');
      expect(uniqueImages).toContain('mods/simian-space/sky-cinder-distant-stars.svg');
      expect(uniqueImages).toContain('mods/simian-space/sky-cinder-foreground-stars.svg');
      expect(uniqueImages).toContain('mods/simian-space/sky-glint.svg');
      const coloredImages = images.filter((src) =>
        /^mods\/simian-space\/sky-glint-s[0-4]\.svg$/.test(src),
      );
      expect(coloredImages.length).toBe(5);
      // Independent localized opacity glints with distinct periods and zero position loops
      const loops = collectLoops(backdrop as RecordedNode);
      expect(loops.length).toBeGreaterThanOrEqual(12);
      expect(loops.every((l) => l.prop === 'opacity')).toBe(true);
      expect(new Set(loops.map((l) => l.period)).size).toBe(loops.length);

      // Toggling reduced motion removes all glint loops immediately and keeps only the 3 static layers
      findById(root, 'toggle-reduced-motion')?.onClick?.({ click_count: 1 }, cx);
      root = view.render();
      const staticBackdrop = findById(root, 'simian-space-galactic-backdrop');
      expect(staticBackdrop).not.toBeNull();
      expect(collectLoops(staticBackdrop as RecordedNode)).toEqual([]);
      expect(collectImages(staticBackdrop as RecordedNode)).toEqual([
        'mods/simian-space/sky-cinder-base.svg',
        'mods/simian-space/sky-cinder-distant-stars.svg',
        'mods/simian-space/sky-cinder-foreground-stars.svg',
      ]);
    } finally {
      view.close(cx);
    }
  });
});

describe('Factory startup', () => {
  afterEach(() => resetHerdrMock());
  test('empty Universe factory card opens registration directly', async () => {
    herdrMock.props = () => ({ overlay: 'ov-empty' });
    const view = new SimianSpace();
    const cx = makeFakeContext();
    view.init({}, cx);
    try {
      const pending = findById(view.render(), 'rail-board-setup') as RecordedNode;
      expect(collectText(pending).join(' ').toLowerCase()).toBe('factories');
      await new Promise((resolve) => setTimeout(resolve, 0));
      const card = findById(view.render(), 'rail-board-setup');
      expect(card).not.toBeNull();
      expect(card ? collectText(card) : []).toEqual(['FACTORIES', 'No factories yet,', 'add one']);
      card?.onClick?.({ click_count: 1 }, cx);
      const root = view.render();
      expect(findById(root, 'settings-screen-root')).not.toBeNull();
      expect(findById(root, 'registration-pending')).not.toBeNull();
      await new Promise((resolve) => setTimeout(resolve, 0));
      expect(collectText(view.render()).join(' ')).toContain('Find boards');
    } finally {
      view.close(cx);
    }
  });

  test('a damaged register leads from Universe to factory settings', async () => {
    herdrMock.props = () => ({ overlay: 'ov-broken' });
    herdrMock.readTextFile = async (path) => (path.endsWith('factories.json') ? '{' : null);
    const view = new SimianSpace();
    const cx = makeFakeContext();
    view.init({}, cx);
    try {
      await new Promise((resolve) => setTimeout(resolve, 0));
      const card = findById(view.render(), 'rail-board-setup') as RecordedNode;
      expect(collectText(card).join(' ')).toContain('The list cannot be read');
      card.onClick?.({ click_count: 1 }, cx);
      expect(findById(view.render(), 'settings-screen-root')).not.toBeNull();
    } finally {
      view.close(cx);
    }
  });

  for (const cached of [false, true]) {
    test(`Live startup reads only local factory data, with saved counts ${cached}`, async () => {
      herdrMock.props = () => ({ overlay: 'ov-home' });
      const entries = ['sun', 'moon'].map((name, i) => ({
        id: `f-${name}`,
        name,
        url: `https://github.com/orgs/example/projects/${81 + i}`,
        machine: null,
      }));
      const time = Date.now() - 600000;
      let reads = 0;
      let requests = 0;
      herdrMock.readTextFile = (path) => {
        if (path.endsWith('factories.json')) {
          reads++;
          return Promise.resolve(JSON.stringify({ version: 1, entries }));
        }
        if (cached && path.endsWith('summary-factory-cache-f-sun.json'))
          return Promise.resolve(
            JSON.stringify({
              version: 1,
              url: entries[0]?.url,
              machine: null,
              time,
              counts: {
                open: 4,
                unknown: 0,
                review: 2,
                phases: { Human: 2, Work: 2 },
                line: { total: 4, done: 0, boardAt: null, stationAt: time },
              },
            }),
          );
        return Promise.resolve(null);
      };
      herdrMock.exec = (cmd) => {
        if (cmd === 'gh') requests++;
        return Promise.resolve({ code: 1, stdout: '', stderr: 'unavailable' });
      };
      const view = new SimianSpace();
      const cx = makeFakeContext();
      view.init({}, cx);
      try {
        const first = view.render();
        const height = lastCallArg(findById(first, 'rail-board-setup') as RecordedNode, 'h');
        expect(findById(first, 'top-factory-decisions')).toBeNull();
        await new Promise((resolve) => setTimeout(resolve, 0));
        const root = view.render();
        const card = findById(root, 'rail-board-setup') as RecordedNode;
        expect(lastCallArg(card, 'h')).toBe(height);
        expect(collectText(card).join(' ')).toContain('2 registered');
        const badge = findById(root, 'top-factory-decisions');
        if (cached) {
          expect(card.tooltipText).toContain('1 moving · 10m ago');
          expect(badge?.tooltipText).toContain('1 of 2 read');
          expect(collectText(badge as RecordedNode).join(' ')).toContain('2+');
        } else {
          expect(card.tooltipText).not.toContain('moving');
          expect(badge).toBeNull();
        }
        for (const id of ['nav-tree', 'nav-agents', 'nav-events', 'nav-universe']) {
          const nav = findById(view.render(), id) as RecordedNode;
          nav.onClick?.({ click_count: 1 }, cx);
          await new Promise((resolve) => setTimeout(resolve, 0));
        }
        view.render().onSizeChange?.({ width: 700, height: 1024 }, cx);
        expect(findById(view.render(), 'rail-board-setup')?.tooltipText).toBe(card.tooltipText);
        expect(reads).toBe(1);
        expect(requests).toBe(0);
        findById(view.render(), 'nav-factories')?.onClick?.({ click_count: 1 }, cx);
        await new Promise((resolve) => setTimeout(resolve, 0));
        expect(requests).toBeGreaterThan(0);
      } finally {
        view.close(cx);
      }
    });
  }
});

test('evidence chosen in Demo or Live ends with a change between them', async () => {
  herdrMock.props = () => ({ demo: true, tab: 'events' });
  const cx = makeFakeContext();
  const view = new SimianSpace();
  view.init({}, cx);
  const press = (id: string) => findById(view.render(), id)?.onClick?.({ click_count: 1 }, cx);
  const draws = (id: string) => findById(view.render(), id) !== null;
  try {
    press('events-activity');
    await until(() => draws('activity-tile-merged'), 'the Demo tiles');
    press('activity-tile-merged');
    await until(() => draws('activity-clear'), 'the merges of Demo');
    press('top-demo-toggle');
    press('top-demo-toggle');
    press('nav-events');
    await until(() => draws('activity-tile-merged'), 'the Demo tiles again');
    expect(draws('activity-clear')).toBe(false);
  } finally {
    view.close(cx);
  }
});
