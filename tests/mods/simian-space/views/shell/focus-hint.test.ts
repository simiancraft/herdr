/**
 * Keyboard focus layout, repeat-key gating, focus transitions, and scoped Escape tests:
 * - Focus hint strip is a non-absolute flex sibling in the outer workspace column,
 *   the Agents table card and list viewport use `flex_1().min_h(0)` (never a hardcoded `.h(...)`
 *   that paints under a 1-line or 2-line hint), and End reveals the last row.
 * - Host auto-repeat shape (14 key-downs all with `is_held: false`, then one `on_key_up`)
 *   triggers exactly one activation per press, blocks activation across focus moves while held,
 *   re-enables after key-up, and clears on focus loss and on close.
 * - Native Tab focus gain (`is_focused()` false -> true) immediately enters keyboard mode
 *   and draws the mark without a second Tab; focus loss (`true -> false`) hides the mark and hint
 *   while retaining the active ID for return; mouse click does not show the keyboard mark.
 * - Context-scoped `simian-space:escape` action runs the entire Escape ladder (blur input,
 *   dismiss hint, nav escape, close overlay, docked no-op) in overlays too.
 */

import { afterEach, describe, expect, test } from 'bun:test';
import {
  ACTION_ESCAPE,
  ACTION_FOCUS_NEXT,
  ACTION_FOCUS_PREV,
} from '../../../../../src/mods/simian-space/model/focus/keys.ts';
import { findNodes } from '../../../../drawn-tree.ts';
import {
  collectText,
  findById,
  focusMock,
  herdrMock,
  importMod,
  inputMock,
  installKitStandin,
  lastCallArg,
  makeFakeContext,
  type RecordedNode,
  resetHerdrMock,
  scrollMock,
} from '../../kit-standin.ts';

await installKitStandin();

interface SimianSpaceInstance {
  init(props: unknown, cx: unknown): void;
  close(cx: unknown): void;
  render(): RecordedNode;
}

const { default: SimianSpace } = await importMod<{ default: new () => SimianSpaceInstance }>(
  'main.ts',
);

const NOW = 1_760_000_000_000;

function findParent(root: RecordedNode, targetId: string): RecordedNode | null {
  for (const child of root.childNodes) {
    if (child.idName === targetId) return root;
    const deeper = findParent(child, targetId);
    if (deeper !== null) return deeper;
  }
  return null;
}

function seedLiveFleet(count: number): void {
  herdrMock.machines = () => [{ name: null, layout: 'ready' }];
  herdrMock.spaces = () => [
    {
      id: 'sp-1',
      name: 'Alpha Workspace With Long Name',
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
    Array.from({ length: count }, (_, i) => ({
      address: `t${i + 1}`,
      state: 'live',
      status: i === 0 ? 'blocked' : 'working',
      name: `Agent t${i + 1} with a long descriptive label`,
      title: `Long status line for agent t${i + 1} that wraps onto two lines at 650px width`,
      cwd: '/work/alpha',
      labels: { 'herdr.space': 'sp-1' },
      status_ms: NOW - (count - i) * 10_000,
    }));
}

function makeWatcherContext() {
  const base = makeFakeContext();
  let notifyCalls = 0;
  let focusTick: ((cx: unknown) => void) | null = null;
  const cx = {
    ...base,
    notify: () => {
      notifyCalls += 1;
    },
    timer: {
      every: (ms: number, fn: (innerCx: unknown) => void) => {
        if (ms < 1_000) {
          focusTick = fn;
        }
        return { cancel: () => {} };
      },
    },
  };
  return {
    cx,
    getNotifyCalls: () => notifyCalls,
    resetNotifyCalls: () => {
      notifyCalls = 0;
    },
    fireFocusWatch: () => {
      focusTick?.(cx);
    },
  };
}

describe('keyboard focus layout, repeat-key gating, focus transitions, and scoped Escape', () => {
  afterEach(() => {
    resetHerdrMock();
  });

  test('hint strip is a non-absolute flex sibling in the outer column, Agents list uses flex_1().min_h(0) with no fixed pixel height, and End reveals the last row', () => {
    seedLiveFleet(8);
    herdrMock.props = () => ({ overlay: 'ov-hint-layout', tab: 'agents' });
    const cx = makeFakeContext();
    const view = new SimianSpace();
    view.init({}, cx);
    try {
      let root = view.render();
      root.onSizeChange?.({ width: 650, height: 535 }, cx);
      root = view.render();

      const tabNext = root.onActions.get(ACTION_FOCUS_NEXT);
      // Tab into canvas:agents-roster
      let guard = 0;
      while (guard < 10) {
        tabNext?.({ action: ACTION_FOCUS_NEXT }, cx);
        root = view.render();
        const focusedRow = findNodes(
          root,
          (n) =>
            n.calls.some((c) => c.method === 'role' && c.args[0] === 'row') &&
            n.calls.some((c) => c.method === 'aria_active_descendant'),
        );
        if (focusedRow.length === 1) break;
        guard += 1;
      }
      expect(guard).toBeLessThan(10);

      // Press End -> reveals last row (index 7) and renders its long two-line hint
      scrollMock.laneScrollToCalls.length = 0;
      root.onKeyDown?.({ key: 'end' }, cx);
      root = view.render();
      expect(scrollMock.laneScrollToCalls.some((c) => c.index === 7)).toBe(true);

      const hintNode = findById(root, 'keyboard-focus-hint');
      expect(hintNode).not.toBeNull();
      expect(hintNode?.isAbsolute).toBe(false);
      expect(collectText(hintNode as RecordedNode).join(' ')).toContain('Agent t8');

      // The line stands under the page and beside the rail, not inside the list.
      const column = findParent(root, 'keyboard-focus-hint');
      expect(column?.childNodes.map(({ idName }) => idName)).toEqual([null, 'keyboard-focus-hint']);
      // The page before it gives the room: flex_1() + min_h(0)
      const page = column?.childNodes[0];
      expect(page?.calls.some((c) => c.method === 'flex_1')).toBe(true);
      expect(page?.calls.some((c) => c.method === 'min_h' && c.args[0] === 0)).toBe(true);

      // Agents table card and list viewport flex to remaining height instead of a hardcoded .h(...)
      const tableCard = findById(root, 'agents-table-card');
      const listViewport = findById(root, 'agents-list-viewport');
      expect(tableCard).not.toBeNull();
      expect(listViewport).not.toBeNull();
      expect(tableCard?.calls.some((c) => c.method === 'flex_1')).toBe(true);
      expect(tableCard?.calls.some((c) => c.method === 'min_h' && c.args[0] === 0)).toBe(true);
      expect(listViewport?.calls.some((c) => c.method === 'flex_1')).toBe(true);
      expect(listViewport?.calls.some((c) => c.method === 'min_h' && c.args[0] === 0)).toBe(true);
      expect(listViewport?.calls.some((c) => c.method === 'h')).toBe(false);
    } finally {
      view.close(cx);
    }
  });

  test('14 key-downs with is_held=false then key-up activate once, stay blocked across focus moves while held, re-enable after key-up, and clear on focus loss', () => {
    seedLiveFleet(3);
    herdrMock.props = () => ({ overlay: 'ov-repeat-gate', tab: 'universe' });
    const { cx, fireFocusWatch } = makeWatcherContext();
    const view = new SimianSpace();
    view.init({}, cx);
    try {
      let root = view.render();
      const tabPrev = root.onActions.get(ACTION_FOCUS_PREV);
      // Shift+Tab from first tab wraps to About (last footer stop), then Motion toggle
      tabPrev?.({ action: ACTION_FOCUS_PREV }, cx); // shell:about
      tabPrev?.({ action: ACTION_FOCUS_PREV }, cx); // shell:motion
      root = view.render();
      expect(collectText(findById(root, 'toggle-reduced-motion') as RecordedNode)).toEqual([
        'Motion',
      ]);

      // Real host auto-repeat shape for Space: 14 key-downs ALL with is_held: false -> toggles ONCE
      for (let i = 0; i < 14; i += 1) {
        root.onKeyDown?.({ key: 'space', is_held: false }, cx);
        root = view.render();
      }
      expect(collectText(findById(root, 'toggle-reduced-motion') as RecordedNode)).toEqual([
        'Static',
      ]);

      // Moving focus to another control while Space is still held must NOT activate the new control
      const tabNext = root.onActions.get(ACTION_FOCUS_NEXT);
      tabNext?.({ action: ACTION_FOCUS_NEXT }, cx); // shell:about
      tabNext?.({ action: ACTION_FOCUS_NEXT }, cx); // shell:tabs -> nav-universe
      root = view.render();
      root.onKeyDown?.({ key: 'right', is_held: false }, cx); // nav-tree
      root = view.render();
      root.onKeyDown?.({ key: 'space', is_held: false }, cx); // STILL held!
      root = view.render();
      // Still on Universe, did NOT switch to Tree!
      expect(findById(root, 'spatial-atlas')).not.toBeNull();

      // Releasing Space re-enables activation on next deliberate press
      root.onKeyUp?.({ key: 'space' }, cx);
      root.onKeyDown?.({ key: 'space', is_held: false }, cx);
      root = view.render();
      expect(findById(root, 'spatial-surface-tree')).not.toBeNull();

      // Same real repeat shape for Return ('enter'): 14 downs with is_held: false -> toggles Motion ONCE
      root.onKeyUp?.({ key: 'space' }, cx);
      tabPrev?.({ action: ACTION_FOCUS_PREV }, cx); // shell:about
      tabPrev?.({ action: ACTION_FOCUS_PREV }, cx); // shell:motion
      root = view.render();
      for (let i = 0; i < 14; i += 1) {
        root.onKeyDown?.({ key: 'enter', is_held: false }, cx);
        root = view.render();
      }
      expect(collectText(findById(root, 'toggle-reduced-motion') as RecordedNode)).toEqual([
        'Motion',
      ]);

      // Focus loss clears the held-key gate even if key-up was never delivered while unfocused
      focusMock.focused = false;
      fireFocusWatch();
      root = view.render();
      focusMock.focused = true;
      fireFocusWatch();
      root = view.render();
      // Returning focus kept shell:motion active; a fresh Enter press works immediately
      root.onKeyDown?.({ key: 'enter', is_held: false }, cx);
      root = view.render();
      expect(collectText(findById(root, 'toggle-reduced-motion') as RecordedNode)).toEqual([
        'Static',
      ]);
    } finally {
      view.close(cx);
    }
  });

  test('docked map enters keyboard on native focus gain without a second Tab, hides mark and hint on focus loss while retaining ID, restores on return, and ignores mouse focus', () => {
    seedLiveFleet(3);
    focusMock.focused = false;
    herdrMock.props = () => ({ tab: 'agents' });
    const { cx, fireFocusWatch } = makeWatcherContext();
    const view = new SimianSpace();
    view.init({}, cx);
    try {
      // Mounted docked & unfocused: zero marks, zero hints
      let root = view.render();
      expect(findNodes(root, (n) => n.idName === 'keyboard-focus-mark')).toHaveLength(0);
      expect(findById(root, 'keyboard-focus-hint')).toBeNull();

      // Native Tab moves focus onto the docked map's root handle -> mark appears WITHOUT a second Tab
      focusMock.focused = true;
      fireFocusWatch();
      root = view.render();
      expect(findNodes(root, (n) => n.idName === 'keyboard-focus-mark')).toHaveLength(1);
      expect(
        findById(findById(root, 'nav-agents') as RecordedNode, 'keyboard-focus-mark'),
      ).not.toBeNull();

      // Tab into roster and move down to row 2 ('planet:t2')
      const tabNext = root.onActions.get(ACTION_FOCUS_NEXT);
      let guard = 0;
      while (guard < 10) {
        tabNext?.({ action: ACTION_FOCUS_NEXT }, cx);
        root = view.render();
        if (
          findNodes(
            root,
            (n) =>
              n.calls.some((c) => c.method === 'role' && c.args[0] === 'row') &&
              n.calls.some((c) => c.method === 'aria_active_descendant'),
          ).length === 1
        ) {
          break;
        }
        guard += 1;
      }
      root.onKeyDown?.({ key: 'down', is_held: false }, cx);
      root = view.render();
      expect(
        collectText(findById(root, 'keyboard-focus-hint') as RecordedNode).join(' '),
      ).toContain('Agent t2');

      // Focus moves to an external shell/terminal -> mark AND hint vanish immediately
      focusMock.focused = false;
      fireFocusWatch();
      root = view.render();
      expect(findNodes(root, (n) => n.idName === 'keyboard-focus-mark')).toHaveLength(0);
      expect(findById(root, 'keyboard-focus-hint')).toBeNull();

      // Native Tab returns to the docked map -> retained row 'Agent t2' is restored immediately
      focusMock.focused = true;
      fireFocusWatch();
      root = view.render();
      expect(findNodes(root, (n) => n.idName === 'keyboard-focus-mark')).toHaveLength(1);
      expect(
        collectText(findById(root, 'keyboard-focus-hint') as RecordedNode).join(' '),
      ).toContain('Agent t2');

      // Focus leaves again, then user clicks inside map with mouse -> focus gained via pointer does NOT show keyboard mark
      focusMock.focused = false;
      fireFocusWatch();
      root = view.render();
      root.mouseDown.get('left')?.({ position: { x: 20, y: 20 } }, cx);
      focusMock.focused = true;
      fireFocusWatch();
      root = view.render();
      expect(findNodes(root, (n) => n.idName === 'keyboard-focus-mark')).toHaveLength(0);
    } finally {
      view.close(cx);
    }
  });

  test('the press and the release of a mouse button find the same layout after Tab, so the click on a control at the end of a scrolled page is not lost', () => {
    herdrMock.props = () => ({ overlay: 'ov-hint-place', tab: 'settings', section: 'data' });
    const cx = makeFakeContext();
    const view = new SimianSpace();
    view.init({}, cx);
    // Everything below the page; a change of it moves a page scrolled to its end.
    const belowPage = (root: RecordedNode, hintId: string): string[][] => {
      const column = findParent(root, hintId);
      return (column?.childNodes.slice(1) ?? []).map((node) => collectText(node));
    };
    try {
      let root = view.render();
      const tabNext = root.onActions.get(ACTION_FOCUS_NEXT);
      const hintText = (): string => {
        const hint = findById(root, 'keyboard-focus-hint');
        return hint === null ? '' : collectText(hint).join(' ');
      };
      for (let i = 0; i < 20 && hintText() !== 'Measure the script memory left'; i += 1) {
        tabNext?.({ action: ACTION_FOCUS_NEXT }, cx);
        root = view.render();
      }
      expect(hintText()).toBe('Measure the script memory left');
      const before = belowPage(root, 'keyboard-focus-hint');

      root.mouseDown.get('left')?.({ position: { x: 600, y: 880 } }, cx);
      root = view.render();
      expect(findById(root, 'keyboard-focus-hint')).toBeNull();
      expect(findById(root, 'keyboard-focus-mark')).toBeNull();
      const place = findById(root, 'keyboard-focus-hint-place');
      expect(place?.calls.some((c) => c.method === 'invisible')).toBe(true);
      expect(belowPage(root, 'keyboard-focus-hint-place')).toEqual(before);

      findById(root, 'settings-data-measure-memory')?.onClick?.({ click_count: 1 }, cx);
      root = view.render();
      expect(collectText(root).join(' ')).not.toContain('Script memory left: not measured');

      // Another tab moves everything anyway: the place goes with the screen it was for.
      root.mouseDown.get('left')?.({ position: { x: 80, y: 180 } }, cx);
      root = view.render();
      expect(findById(root, 'keyboard-focus-hint-place')).not.toBeNull();
      findById(root, 'nav-agents')?.onClick?.({ click_count: 1 }, cx);
      root = view.render();
      expect(findById(root, 'keyboard-focus-hint-place')).toBeNull();
      expect(findById(root, 'keyboard-focus-hint')).toBeNull();

      // Tab shows a line again, and Escape takes the line and its place.
      tabNext?.({ action: ACTION_FOCUS_NEXT }, cx);
      root = view.render();
      expect(hintText()).not.toBe('');
      expect(findById(root, 'keyboard-focus-hint-place')).toBeNull();
      root.onActions.get(ACTION_ESCAPE)?.({ action: ACTION_ESCAPE }, cx);
      root = view.render();
      expect(findById(root, 'keyboard-focus-hint')).toBeNull();
      expect(findById(root, 'keyboard-focus-hint-place')).toBeNull();
    } finally {
      view.close(cx);
    }
  });

  test.each([1440, 870, 360])(
    'the small map keeps its place at %i px before the line, with it, and after a press of the mouse',
    (width) => {
      herdrMock.props = () => ({ overlay: 'ov-hint-rail', demo: true, tab: 'agents' });
      const cx = makeFakeContext();
      const view = new SimianSpace();
      view.init({}, cx);
      /** What takes height beside the row that holds the rail: the line must not be in it. */
      const around = (root: RecordedNode): (string | null)[] => {
        const holds = (node: RecordedNode) => findById(node, 'small-map') !== null;
        let column = root;
        while (
          !column.childNodes.some((node) => findById(node, 'footer-about') !== null && !holds(node))
        ) {
          const next = column.childNodes.find(holds);
          if (!next) throw new Error('Expected the rail above the bottom bar');
          column = next;
        }
        return column.childNodes.map((node) => (holds(node) ? 'the rail' : node.idName));
      };
      try {
        view.render().onSizeChange?.({ width, height: 800 }, cx);
        const before = around(view.render());
        expect(before).toContain('the rail');
        view.render().onActions.get(ACTION_FOCUS_NEXT)?.({ action: ACTION_FOCUS_NEXT }, cx);
        let root = view.render();
        const line = findById(root, 'keyboard-focus-hint');
        expect(line && lastCallArg(line, 'h')).toBe(30);
        // Never a second line, as the room under the page is for one.
        expect(line?.childNodes[0]?.calls.some(({ method }) => method === 'truncate')).toBe(true);
        expect(around(root)).toEqual(before);
        root.mouseDown.get('left')?.({ position: { x: 300, y: 300 } }, cx);
        root = view.render();
        expect(findById(root, 'keyboard-focus-hint-place')).not.toBeNull();
        expect(around(root)).toEqual(before);
      } finally {
        view.close(cx);
      }
    },
  );

  test('scoped simian-space:escape action runs every rung of the Escape ladder in an overlay without prematurely closing the dialog', () => {
    seedLiveFleet(2);
    let closeCalls = 0;
    herdrMock.closeOverlay = () => {
      closeCalls += 1;
      return null;
    };
    herdrMock.props = () => ({ overlay: 'ov-escape-ladder', tab: 'universe' });
    const cx = makeFakeContext();
    const view = new SimianSpace();
    view.init({}, cx);
    try {
      let root = view.render();
      const escAction = root.onActions.get(ACTION_ESCAPE);
      expect(escAction).toBeDefined();

      // Open Needs you inspector so nav-escape rung is armed, and focus the search input for rung 1
      findById(root, 'top-needs-you')?.onClick?.({ click_count: 1 }, cx);
      root = view.render();
      expect(findById(root, 'inspector-close')).not.toBeNull();

      // Bring back keyboard focus on top-needs-you so a hint is visible too
      const tabNext = root.onActions.get(ACTION_FOCUS_NEXT);
      tabNext?.({ action: ACTION_FOCUS_NEXT }, cx);
      root = view.render();
      expect(findById(root, 'keyboard-focus-hint')).not.toBeNull();

      // Rung 1 (text input focused): blurs input, leaves hint, inspector, and overlay open
      const searchInput = inputMock.created.find((i) => i.placeholder.includes('Filter'));
      expect(searchInput).toBeDefined();
      searchInput?.emit('focus', {}, cx);
      escAction?.({ action: ACTION_ESCAPE }, cx);
      searchInput?.emit('blur', {}, cx);
      root = view.render();
      expect(searchInput?.blurCalls).toBe(1);
      expect(findById(root, 'keyboard-focus-hint')).not.toBeNull();
      expect(findById(root, 'inspector-close')).not.toBeNull();
      expect(closeCalls).toBe(0);

      // Rung 2 (visible focus hint): dismisses hint only; inspector and overlay stay open
      escAction?.({ action: ACTION_ESCAPE }, cx);
      root = view.render();
      expect(findById(root, 'keyboard-focus-hint')).toBeNull();
      expect(findById(root, 'inspector-close')).not.toBeNull();
      expect(closeCalls).toBe(0);

      // Rung 4 (nav escape): closes inspector; overlay stays open
      escAction?.({ action: ACTION_ESCAPE }, cx);
      root = view.render();
      expect(findById(root, 'inspector-close')).toBeNull();
      expect(closeCalls).toBe(0);

      // Rung 5 (overlay close): nothing above open -> closes overlay
      escAction?.({ action: ACTION_ESCAPE }, cx);
      expect(closeCalls).toBe(1);
    } finally {
      view.close(cx);
    }
  });

  test('scoped Escape is a no-op when docked at top level', () => {
    const cx = makeFakeContext();
    let dockedCloseCalls = 0;
    herdrMock.closeOverlay = () => {
      dockedCloseCalls += 1;
      return null;
    };
    herdrMock.props = () => ({});
    const docked = new SimianSpace();
    docked.init({}, cx);
    try {
      const root = docked.render();
      root.onActions.get(ACTION_ESCAPE)?.({ action: ACTION_ESCAPE }, cx);
      expect(dockedCloseCalls).toBe(0);
    } finally {
      docked.close(cx);
    }
  });
});
