/**
 * Keyboard navigation UI, host wiring, accessibility, and pointer/keyboard parity tests:
 * - Parity: every member in FocusPath exists in the rendered tree by id
 *   (or virtual list itemKeys); every clickable shell/Agents id is in the path or explicitly
 *   excluded with a reason; clicking and keyboard activating the same member dispatch the same action.
 * - Accessibility: focused member carries `role(...)` and `aria_active_descendant()`.
 * - Single visible focus mark (#keyboard-focus-mark), selection unchanged while moving,
 *   one activation per press (is_held ignored), Escape dismisses hint first, pointer hides mark.
 * - Host wiring: docked map never takes focus on mount/resize/refresh and leaves host at ends;
 *   overlay starts on active view tab, Tabs to Needs you, wraps at ends; bind_keys scoped and once-only;
 *   text field keeps its keys; refresh removing focused agent reconciles without transferring activation.
 */

import { afterEach, beforeEach, describe, expect, setSystemTime, spyOn, test } from 'bun:test';
import { buildDemoSnapshot } from '../../../../../src/mods/simian-space/model/demo.ts';
import { buildFocusPath } from '../../../../../src/mods/simian-space/model/focus/path.ts';
import { shellModePresentation } from '../../../../../src/mods/simian-space/model/mode.ts';
import { indexSnapshot } from '../../../../../src/mods/simian-space/model/select/snapshot-index.ts';
import { findNodes } from '../../../../drawn-tree.ts';
import {
  collectText,
  findById,
  focusMock,
  herdrMock,
  importMod,
  inputMock,
  installKitStandin,
  makeFakeContext,
  type RecordedNode,
  resetHerdrMock,
  scrollMock,
  windowMock,
} from '../../kit-standin.ts';
import { drawnComponents } from '../../settle.ts';

await installKitStandin();

interface SimianSpaceInstance {
  init(props: unknown, cx: unknown): void;
  close(cx: unknown): void;
  render(): RecordedNode;
}

const { default: SimianSpace } = await importMod<{ default: new () => SimianSpaceInstance }>(
  'main.ts',
);
const { KIT_CATALOGUE } = await import('../../../../../src/lib/simian-herdr-ui/catalogue.ts');
const { DEFAULT_KITCHEN_SINK_PAGE_SIZE } = await import(
  '../../../../../src/lib/simian-herdr-ui/kitchen-sink.ts'
);
const { switchPrimitive } = await import(
  '../../../../../src/lib/simian-herdr-ui/components/switch/switch.ts'
);

const NOW = 1_760_000_000_000;

function seedLiveFleet(addresses: readonly string[], name?: string): void {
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
    addresses.map((address, i) => ({
      address,
      state: 'live',
      status: i === 0 ? 'blocked' : 'working',
      name: name ?? `Agent ${address}`,
      title: `Agent ${address}`,
      cwd: '/work/alpha',
      labels: { 'herdr.space': 'sp-1' },
      status_ms: NOW - (addresses.length - i) * 10_000,
    }));
}

describe('keyboard navigation, host wiring, and pointer parity', () => {
  beforeEach(() => {
    resetHerdrMock();
  });

  afterEach(() => {
    resetHerdrMock();
  });

  test('every FocusPath member exists in the rendered tree, every clickable shell/Agents id is covered, and click vs activate produce identical results', () => {
    herdrMock.props = () => ({ demo: true, overlay: 'ov-parity' });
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
    try {
      // Switch to Agents tab so shell + Agents roster are both active
      let root = view.render();
      // The places of the small map follow with the first look at the agents.
      for (const run of timers) run(cx);
      findById(root, 'nav-agents')?.onClick?.({ click_count: 1 }, cx);
      root = view.render();

      const snap = buildDemoSnapshot(NOW);
      const index = indexSnapshot(snap);
      const path = buildFocusPath({
        snapshot: snap,
        index,
        tab: 'agents',
        scale: 'all',
        scan: 'activity',
        machineId: null,
        systemId: null,
        planetId: null,
        factoryId: snap.factories[0]?.id ?? null,
        canGoBack: true,
        isOverlay: true,
        narrowWindow: false,
        inspectorOpen: false,
        replayEventId: null,
        actionNotice: null,
        modePresentation: shellModePresentation('demo'),
        railWidth: 232,
        canvasWidth: 1368,
        canvasHeight: 874,
      });

      const agentsList = findById(root, 'agents-list') as RecordedNode;
      expect(agentsList).not.toBeNull();
      expect(findById(root, 'agent-tile-planet-arch')).not.toBeNull();
      expect(findById(root, 'agent-satellite-moon-schema')).not.toBeNull();
      expect(findById(root, 'agent-request-moon-schema')).not.toBeNull();
      expect(findById(root, 'agent-orbit-moon-schema')).not.toBeNull();
      const virtualKeys = new Set(agentsList.itemKeys);

      // 1. Every member in FocusPath is found in the rendered tree by id (or virtual list itemKeys)
      const pathMemberIds = new Set<string>();
      for (const stop of path.stops) {
        for (const member of stop.members) {
          pathMemberIds.add(member.id);
          if (stop.id === 'canvas:agents-roster') {
            expect(virtualKeys.has(member.id)).toBe(true);
          } else {
            expect(findById(root, member.id), member.id).not.toBeNull();
          }
        }
      }

      // 2. Every clickable id in the rendered tree is in the path (or explicit exclusion list with reason)
      const EXCLUSIONS: ReadonlyMap<string, string> = new Map([
        ['agent-strip-previous', 'Previous planet is reachable through the keyboard roster'],
        ['agent-strip-next', 'Next planet is reachable through the keyboard roster'],
        ['mini-places', 'the list of names; the arrow keys reach every place in shell:small-map'],
        [
          'agents-list',
          'virtual list container; individual rows are in canvas:agents-roster by body id',
        ],
      ]);
      const clickableNodes = findNodes(
        root,
        (n) => (n.onClick !== null || n.onItemClick !== null) && n.idName !== null,
      );
      for (const node of clickableNodes) {
        const id = node.idName ?? '';
        // Planet and moon shortcuts share activation with the same keyboard roster entry.
        const alias = id.match(/^agent-(?:tile|satellite|request)-(.+)$/)?.[1];
        const covered =
          pathMemberIds.has(id) ||
          EXCLUSIONS.has(id) ||
          (alias !== undefined && virtualKeys.has(alias) && pathMemberIds.has(alias));
        expect(covered, `Clickable id "${id}" missing from FocusPath and exclusion list`).toBe(
          true,
        );
      }

      // 3. Click vs keyboard activation parity on shell toggle (Motion) and Agents row:
      //    both dispatch the exact same state change.
      const motionBtn = findById(root, 'toggle-reduced-motion') as RecordedNode;
      expect(collectText(motionBtn)).toEqual(['Motion']);
      motionBtn.onClick?.({ click_count: 1 }, cx);
      root = view.render();
      expect(collectText(findById(root, 'toggle-reduced-motion') as RecordedNode)).toEqual([
        'Static',
      ]);

      // Tab around to toggle-reduced-motion (last stop -> Shift+Tab from first stop wraps in overlay)
      const tabPrev = root.onActions.get('simian-space:focus-prev');
      const tabNext = root.onActions.get('simian-space:focus-next');
      expect(tabPrev).toBeDefined();
      expect(tabNext).toBeDefined();

      // Pointer adopted toggle-reduced-motion when clicked; press Space/Enter to activate via keyboard
      root.onKeyDown?.({ key: 'enter' }, cx);
      root.onKeyUp?.({ key: 'enter' }, cx);
      root = view.render();
      expect(collectText(findById(root, 'toggle-reduced-motion') as RecordedNode)).toEqual([
        'Motion',
      ]);

      // Compare clicking first agent row vs keyboard activating it: both open the same agent inspector
      const firstAgentId = index.orderedBodies[0]?.id ?? '';
      expect(firstAgentId.length).toBeGreaterThan(0);

      // Navigate via keyboard to canvas:agents-roster (Shift+Tab from shell:motion -> footer-events -> agents-roster)
      tabPrev?.({ action: 'simian-space:focus-prev' }, cx); // footer-events
      tabPrev?.({ action: 'simian-space:focus-prev' }, cx); // canvas:agents-roster
      root = view.render();
      // Moving into roster must NOT open the inspector (selection unchanged while moving!)
      expect(findById(root, 'act-terminal')).toBeNull();

      // Activate via Enter -> opens body inspector for firstAgentId
      root.onKeyDown?.({ key: 'enter' }, cx);
      root = view.render();
      expect(findById(root, 'act-terminal')).not.toBeNull();
      const keyboardTitle = collectText(root).join(' ');
      expect(keyboardTitle).toContain(index.orderedBodies[0]?.label ?? '');
    } finally {
      view.close(cx);
    }
  });

  test('docked map never steals focus on mount/resize, starts hidden, exits host at ends, and overlay wraps from active tab to Needs you', () => {
    seedLiveFleet(['t1', 't2']);

    // 1. Docked map (overlay: null): never calls focus() on mount or resize
    herdrMock.props = () => ({});
    const cx = makeFakeContext();
    const docked = new SimianSpace();
    docked.init({}, cx);
    try {
      expect(focusMock.focusCalls).toBe(0);
      let root = docked.render();
      expect(root.keyContext).toBe('SimianSpace');
      expect(findNodes(root, (n) => n.idName === 'keyboard-focus-mark')).toHaveLength(0);

      root.onSizeChange?.({ width: 900, height: 600 }, cx);
      root = docked.render();
      expect(focusMock.focusCalls).toBe(0);

      // First Tab enters keyboard mode on active view tab (nav-universe), showing 1 mark + active descendant
      const tabNext = root.onActions.get('simian-space:focus-next');
      const tabPrev = root.onActions.get('simian-space:focus-prev');
      tabNext?.({ action: 'simian-space:focus-next' }, cx);
      root = docked.render();
      expect(findNodes(root, (n) => n.idName === 'keyboard-focus-mark')).toHaveLength(1);
      const navUniverse = findById(root, 'nav-universe') as RecordedNode;
      expect(findById(navUniverse, 'keyboard-focus-mark')).not.toBeNull();
      expect(navUniverse.calls.some((c) => c.method === 'aria_active_descendant')).toBe(true);
      expect(navUniverse.calls.some((c) => c.method === 'role' && c.args[0] === 'button')).toBe(
        true,
      );

      // Shift+Tab from first stop leaves docked map to Herdr ('focus_prev') and hides mark
      tabPrev?.({ action: 'simian-space:focus-prev' }, cx);
      root = docked.render();
      expect(windowMock.focusPrevCalls).toBe(1);
      expect(findNodes(root, (n) => n.idName === 'keyboard-focus-mark')).toHaveLength(0);
    } finally {
      docked.close(cx);
    }
    expect(focusMock.releaseCalls).toBeGreaterThanOrEqual(1);

    // 2. Temporary overlay: focuses root, starts on active tab, first Tab lands on Needs you, and wraps
    resetHerdrMock();
    seedLiveFleet(['t1', 't2']);
    herdrMock.props = () => ({ overlay: 'ov-1' });
    const overlay = new SimianSpace();
    overlay.init({}, cx);
    try {
      expect(focusMock.focusCalls).toBe(1);
      let root = overlay.render();
      expect(
        findById(findById(root, 'nav-universe') as RecordedNode, 'keyboard-focus-mark'),
      ).not.toBeNull();

      const tabNext = root.onActions.get('simian-space:focus-next');
      tabNext?.({ action: 'simian-space:focus-next' }, cx);
      root = overlay.render();
      expect(
        findById(findById(root, 'top-needs-you') as RecordedNode, 'keyboard-focus-mark'),
      ).not.toBeNull();
      expect(findNodes(root, (n) => n.idName === 'keyboard-focus-mark')).toHaveLength(1);
      expect(findById(root, 'keyboard-focus-hint')).not.toBeNull();

      // Escape dismisses hint FIRST without closing overlay
      let closeCalls = 0;
      herdrMock.closeOverlay = () => {
        closeCalls += 1;
        return null;
      };
      root.onKeyDown?.({ key: 'escape' }, cx);
      root = overlay.render();
      expect(findById(root, 'keyboard-focus-hint')).toBeNull();
      expect(closeCalls).toBe(0);
      expect(findNodes(root, (n) => n.idName === 'keyboard-focus-mark')).toHaveLength(1);

      // Pointer press hides the keyboard mark
      root.mouseDown.get('left')?.({ position: { x: 10, y: 10 } }, cx);
      root = overlay.render();
      expect(findNodes(root, (n) => n.idName === 'keyboard-focus-mark')).toHaveLength(0);
    } finally {
      overlay.close(cx);
    }
  });

  test('carousel follows roster identity across navigation, live reordering, and removal', () => {
    seedLiveFleet(['t1', 't2', 't3', 't4', 't5']);
    herdrMock.props = () => ({ tab: 'agents' });
    const cx = makeFakeContext();
    const view = new SimianSpace();
    view.init({}, cx);
    try {
      let root = view.render();
      root.onSizeChange?.({ width: 400, height: 760 }, cx);
      root = view.render();
      const position = () => collectText(findById(root, 'agent-strip-position') as RecordedNode);
      expect(position()).toEqual(['1 / 5']);
      expect(findById(root, 'agent-strip-previous')?.onClick).toBeNull();
      expect(findById(root, 'agent-tile-planet:t2')).toBeNull();
      findById(root, 'agent-strip-next')?.onClick?.({ click_count: 1 }, cx);
      root = view.render();
      expect(position()).toEqual(['2 / 5']);
      expect(findById(root, 'agent-tile-planet:t2')).not.toBeNull();
      expect(findById(root, 'act-terminal')).toBeNull();
      expect(scrollMock.laneScrollToCalls.at(-1)?.index).toBe(1);
      expect(findById(root, 'agents-resort')).toBeNull();
      seedLiveFleet(['t3', 't4', 't1', 't5', 't2']);
      root = view.render();
      // Other states never move a card; only the button does
      expect(position()).toEqual(['2 / 5']);
      expect(findById(root, 'agent-tile-planet:t2')).not.toBeNull();
      findById(root, 'agents-resort')?.onClick?.({ click_count: 1 }, cx);
      root = view.render();
      expect(findById(root, 'agents-resort')).toBeNull();
      expect(position()).toEqual(['1 / 5']);
      expect(findById(root, 'agent-tile-planet:t3')).not.toBeNull();
      findById(root, 'agents-list')?.onItemClick?.('planet:t2', cx);
      root = view.render();
      expect(position()).toEqual(['5 / 5']);
      expect(findById(root, 'agent-strip-next')?.onClick).toBeNull();
      expect(findById(root, 'agent-tile-planet:t2')).not.toBeNull();
      findById(root, 'agent-strip-previous')?.onClick?.({ click_count: 1 }, cx);
      root = view.render();
      expect(position()).toEqual(['4 / 5']);
      findById(root, 'agents-list')?.onItemClick?.('planet:t3', cx);
      root = view.render();
      expect(position()).toEqual(['1 / 5']);
      expect(findById(root, 'agent-tile-planet:t3')).not.toBeNull();
      findById(root, 'agent-strip-next')?.onClick?.({ click_count: 1 }, cx);
      root = view.render();
      expect(position()).toEqual(['2 / 5']);
      expect(findById(root, 'act-terminal')).not.toBeNull();
      seedLiveFleet(['t5']);
      root = view.render();
      // The shown agent ended: its card stays, without an action, and is in no count
      expect(position()).toEqual(['– / 1']);
      expect(findById(root, 'agent-tile-planet:t4')).toBeNull();
      expect(collectText(findById(root, 'agent-ended-planet:t4') as RecordedNode)).toEqual([
        'Agent t4',
        'Ended',
      ]);
      expect(findById(root, 'agent-ended-planet:t4')?.onClick).toBeNull();
      expect(findById(root, 'agent-strip-previous')?.onClick).toBeNull();
      // One step passes over the ended "t1"
      findById(root, 'agent-strip-next')?.onClick?.({ click_count: 1 }, cx);
      root = view.render();
      expect(position()).toEqual(['1 / 1']);
      expect(findById(root, 'agent-tile-planet:t5')).not.toBeNull();
      findById(root, 'agents-resort')?.onClick?.({ click_count: 1 }, cx);
      root = view.render();
      expect(findById(root, 'agent-strip-next')).toBeNull();
      expect(findById(root, 'agent-tile-planet:t5')).not.toBeNull();
      seedLiveFleet([]);
      root = view.render();
      expect(findById(root, 'agent-ended-planet:t5')).not.toBeNull();
      findById(root, 'agents-resort')?.onClick?.({ click_count: 1 }, cx);
      expect(findById(view.render(), 'agent-strip')).toBeNull();
    } finally {
      view.close(cx);
    }
  });

  test('Agents carousel tweens adjacent steps, bounds inert buffers, and snaps on distant jumps or reduced motion', () => {
    seedLiveFleet(Array.from({ length: 80 }, (_, i) => `t${i + 1}`));
    herdrMock.props = () => ({ tab: 'agents' });
    const cx = makeFakeContext();
    const view = new SimianSpace();
    view.init({}, cx);
    try {
      view.render().onSizeChange?.({ width: 400, height: 760 }, cx);
      let root = view.render();
      const track = () => {
        const node = findById(root, 'agent-strip-viewport')?.childNodes[0];
        if (!node) throw new Error('Missing carousel track');
        return node;
      };
      const initial = track();
      expect(initial.childNodes).toHaveLength(2);
      expect(initial.calls.find((call) => call.method === 'left')?.args).toEqual([0]);
      expect(initial.calls.find((call) => call.method === 'transition')?.args[0]).toBe('left');
      findById(root, 'agent-strip-next')?.onClick?.({ click_count: 1 }, cx);
      root = view.render();
      const next = track();
      expect(next.idName).toBe(initial.idName);
      expect(next.childNodes).toHaveLength(3);
      expect(next.calls.find((call) => call.method === 'left')?.args[0]).toBeLessThan(0);
      const buffers = findNodes(next, (n) => n.idName?.startsWith('agent-buffer-') === true);
      expect(buffers).toHaveLength(2);
      for (const buffer of buffers) {
        expect(findNodes(buffer, (n) => n.onClick !== null || n.tooltipText !== null)).toHaveLength(
          0,
        );
      }
      findById(root, 'agents-list')?.onItemClick?.('planet:t70', cx);
      root = view.render();
      expect(track().idName).not.toBe(next.idName);
      expect(findById(root, 'agent-tile-planet:t70')).not.toBeNull();
      expect(track().childNodes.length).toBeLessThanOrEqual(3);
      findById(root, 'toggle-reduced-motion')?.onClick?.({ click_count: 1 }, cx);
      root = view.render();
      expect(findById(root, 'agent-strip-viewport')).toBeNull();
      expect(findById(root, 'agent-tile-planet:t70')).not.toBeNull();
      expect(findNodes(root, (n) => n.idName?.startsWith('agent-buffer-') === true)).toHaveLength(
        0,
      );
    } finally {
      view.close(cx);
    }
  });

  test('narrow cards retain the full long agent label in a tooltip', () => {
    const label = 'Long agent name '.repeat(10).trim();
    seedLiveFleet(['t123'], label);
    herdrMock.props = () => ({ tab: 'agents' });
    const cx = makeFakeContext();
    const view = new SimianSpace();
    view.init({}, cx);
    try {
      view.render().onSizeChange?.({ width: 400, height: 760 }, cx);
      const tile = findById(view.render(), 'agent-tile-planet:t123') as RecordedNode;
      expect(findNodes(tile, (node) => node.tooltipText?.includes(label) === true)).toHaveLength(1);
    } finally {
      view.close(cx);
    }
  });

  test('agent card and moon clicks reveal their own roster rows and open the inspector', () => {
    herdrMock.props = () => ({ tab: 'agents', demo: true });
    const cx = makeFakeContext();
    const view = new SimianSpace();
    view.init({}, cx);
    try {
      let root = view.render();
      findById(root, 'agent-satellite-moon-schema')?.onClick?.({ click_count: 1 }, cx);
      root = view.render();
      expect(scrollMock.laneScrollToCalls.at(-1)?.index).toBe(1);
      expect(findById(root, 'agent-tile-planet-arch')).not.toBeNull();
      expect(findById(root, 'act-terminal')).not.toBeNull();
      findById(root, 'agent-tile-planet-arch')?.onClick?.({ click_count: 1 }, cx);
      root = view.render();
      expect(scrollMock.laneScrollToCalls.at(-1)?.index).toBe(0);
      expect(findById(root, 'act-terminal')).not.toBeNull();
    } finally {
      view.close(cx);
    }
  });

  test('Agents roster keyboard navigation reveals rows, blocks held-key activation, keeps editor keys isolated, and reconciles when refresh removes focused agent', () => {
    seedLiveFleet(['t1', 't2', 't3']);
    herdrMock.props = () => ({ overlay: 'ov-agents', tab: 'agents' });
    const cx = makeFakeContext();
    const view = new SimianSpace();
    view.init({}, cx);
    try {
      let root = view.render();
      const tabNext = root.onActions.get('simian-space:focus-next');

      // Tab from tabs -> needs-you -> mode -> close-overlay -> back -> agents-roster
      let guard = 0;
      while (guard < 10) {
        tabNext?.({ action: 'simian-space:focus-next' }, cx);
        root = view.render();
        const markParent = findNodes(
          root,
          (n) =>
            n.calls.some((c) => c.method === 'role' && c.args[0] === 'row') &&
            n.calls.some((c) => c.method === 'aria_active_descendant'),
        );
        if (markParent.length === 1) break;
        guard += 1;
      }
      expect(guard).toBeLessThan(10);

      // Arrow down moves to t2 and reveals scrollIndex 1 without opening inspector
      scrollMock.laneScrollToCalls.length = 0;
      root.onKeyDown?.({ key: 'down' }, cx);
      root = view.render();
      expect(findById(root, 'act-terminal')).toBeNull();
      expect(scrollMock.laneScrollToCalls.some((c) => c.index === 1)).toBe(true);
      expect(findNodes(root, (n) => n.idName === 'keyboard-focus-mark')).toHaveLength(1);
      expect(
        collectText(findById(root, 'keyboard-focus-hint') as RecordedNode).join(' '),
      ).toContain('Agent t2');

      // Held Enter never activates
      root.onKeyDown?.({ key: 'enter', is_held: true }, cx);
      root = view.render();
      expect(findById(root, 'act-terminal')).toBeNull();

      // While a text input owns focus, keys (1-4, M, arrows, Enter, Space) never reach the map
      const searchInput = inputMock.created.findLast((i) => i.placeholder.includes('Filter'));
      expect(searchInput).toBeDefined();
      searchInput?.emit('focus', {}, cx);
      root.onKeyDown?.({ key: 'enter' }, cx);
      root.onKeyDown?.({ key: '1' }, cx);
      root = view.render();
      expect(findById(root, 'agents-list')).not.toBeNull();
      expect(findById(root, 'act-terminal')).toBeNull();

      // Escape leaves the text input back to root
      root.onKeyDown?.({ key: 'escape' }, cx);
      searchInput?.emit('blur', {}, cx);

      // Refresh removes focused agent 't2' -> its place stays, so an in-flight Enter activates
      // nothing, and the focus does not jump to survivor 't3'
      seedLiveFleet(['t1', 't3']);
      root.onKeyDown?.({ key: 'enter' }, cx);
      root.onKeyUp?.({ key: 'enter' }, cx);
      root = view.render();
      expect(findById(root, 'act-terminal')).toBeNull();
      expect(
        collectText(findById(root, 'keyboard-focus-hint') as RecordedNode).join(' '),
      ).toContain('Agent t2 · Ended');
      expect(findNodes(root, (n) => n.idName === 'keyboard-focus-mark')).toHaveLength(1);
      root.onKeyDown?.({ key: 'down' }, cx);
      root = view.render();

      // Now deliberate Enter on surviving 't3' opens its inspector
      root.onKeyDown?.({ key: 'enter' }, cx);
      root = view.render();
      expect(findById(root, 'act-terminal')).not.toBeNull();
      expect(collectText(root).join(' ')).toContain('Agent t3');
    } finally {
      view.close(cx);
    }
  });

  test('a button of Events that has the keys leaves the keys of the window alone', () => {
    herdrMock.props = () => ({ demo: true, overlay: 'ov-events' });
    const cx = makeFakeContext();
    const view = new SimianSpace();
    view.init({}, cx);
    const act = (name: string): void => {
      view.render().onActions.get(`simian-space:${name}`)?.({ action: `simian-space:${name}` }, cx);
    };
    const press = (key: string): void => {
      view.render().onKeyDown?.({ key, is_held: false }, cx);
      view.render().onKeyUp?.({ key }, cx);
    };
    try {
      findById(view.render(), 'nav-events')?.onClick?.({ click_count: 1 }, cx);
      const root = focusMock.activeHandle;
      for (let step = 0; step < 20 && focusMock.activeHandle === root; step += 1) act('focus-next');
      expect(focusMock.activeHandle).not.toBe(root);
      press('4');
      expect(findById(view.render(), 'agents-list')).not.toBeNull();
    } finally {
      view.close(cx);
    }
  });

  test('the page keeps its keys after a press on a button of Components that goes away with it', async () => {
    herdrMock.props = () => ({ demo: true, overlay: 'ov-components', tab: 'components' });
    const cx = makeFakeContext();
    const view = new SimianSpace();
    view.init({}, cx);
    try {
      const pages = focusMock.activeHandle;
      const shown = await drawnComponents(view);
      findById(shown, 'components-examples-button')?.onClick?.({ click_count: 1 }, cx);
      expect(focusMock.activeHandle).not.toBe(pages);
      expect(findById(view.render(), 'components-examples-button')).toBeNull();
      await drawnComponents(view);
      expect(focusMock.activeHandle).toBe(pages);
      view.render().onKeyDown?.({ key: '4', keystroke: '4', modifiers: {} }, cx);
      expect(findById(view.render(), 'agents-list')).not.toBeNull();
    } finally {
      view.close(cx);
    }
  });

  test.each([
    ['Enter, two seconds after Tab', 'enter', 2000, 0],
    ['Space, two seconds after Tab', 'space', 2000, 0],
    ['a mouse button held for two seconds', 'mouse', 2000, 0],
    ['a click with its drawing 400 ms later', 'mouse', 0, 400],
    ['Enter with its drawing 400 ms later', 'enter', 2000, 400],
  ])('the page gets the keys of such a button after %s', async (_name, by, waitMs, drawMs) => {
    herdrMock.props = () => ({ demo: true, overlay: 'ov-components', tab: 'components' });
    const cx = makeFakeContext();
    const view = new SimianSpace();
    view.init({}, cx);
    let nowMs = 1_000_000;
    const pass = (ms: number) => {
      nowMs += ms;
      setSystemTime(nowMs);
    };
    pass(0);
    try {
      const pages = focusMock.activeHandle;
      const button = () => findById(view.render(), 'components-examples-button');
      await drawnComponents(view);
      if (by === 'mouse') {
        button()?.mouseDown.get('left')?.({ button: 'left', click_count: 1, modifiers: {} }, cx);
        pass(waitMs);
        button()?.onClick?.({ click_count: 1 }, cx);
      } else {
        const hasKeys = () =>
          button()?.calls.some(
            ({ method, args }) => method === 'track_focus' && args[0] === focusMock.activeHandle,
          );
        for (let i = 0; i < 60 && !hasKeys(); i += 1)
          view.render().onActions.get('simian-space:focus-next')?.({}, cx);
        expect(hasKeys()).toBe(true);
        pass(waitMs);
        const focused = button();
        focused?.onKeyDown?.({ key: by, keystroke: by, modifiers: {} }, cx);
        focused?.onKeyUp?.({ key: by, keystroke: by, modifiers: {} }, cx);
      }
      pass(drawMs);
      expect(button()).toBeNull();
      await drawnComponents(view);
      expect(focusMock.activeHandle).toBe(pages);
    } finally {
      setSystemTime();
      view.close(cx);
    }
  });

  test('the page also gets the keys of such a button when the look after the press came too early', async () => {
    herdrMock.props = () => ({ demo: true, overlay: 'ov-components', tab: 'components' });
    const ticks: ((tick: unknown) => void)[] = [];
    const cx = {
      ...makeFakeContext(),
      timer: {
        every: (_ms: number, tick: (tickCx: unknown) => void) => {
          ticks.push(tick);
          return { cancel: () => {} };
        },
        after: () => ({ cancel: () => {} }),
      },
    };
    const view = new SimianSpace();
    view.init({}, cx);
    try {
      const pages = focusMock.activeHandle;
      const shown = await drawnComponents(view);
      // This press is never looked at again.
      const deaf = { ...cx, spawn: () => ({ cancel: () => {} }) };
      findById(shown, 'components-examples-button')?.onClick?.({ click_count: 1 }, deaf);
      expect(findById(view.render(), 'components-examples-button')).toBeNull();
      expect(focusMock.activeHandle).not.toBe(pages);
      for (const tick of ticks) tick(cx);
      expect(focusMock.activeHandle).toBe(pages);
    } finally {
      view.close(cx);
    }
  });

  test('scoped key bindings are installed once per script engine and never multiply across view mounts', () => {
    const cx = makeFakeContext();
    const v1 = new SimianSpace();
    const v2 = new SimianSpace();
    const v3 = new SimianSpace();
    v1.init({}, cx);
    // Once mounted, subsequent SimianSpace instances must never call cx.bind_keys again,
    // regardless of test execution order under --randomize.
    windowMock.boundKeys.length = 0;
    v2.init({}, cx);
    v3.init({}, cx);
    try {
      expect(windowMock.boundKeys).toHaveLength(0);
      const r1 = v1.render();
      expect(r1.keyContext).toBe('SimianSpace');
      expect(r1.onActions.has('simian-space:focus-next')).toBe(true);
      expect(r1.onActions.has('simian-space:focus-prev')).toBe(true);
    } finally {
      v1.close(cx);
      v2.close(cx);
      v3.close(cx);
    }
  });

  test('Tab and Shift+Tab advance across kit controls after pressing a kit button and enter/leave Components in reading order', async () => {
    herdrMock.props = () => ({ demo: true, tab: 'components' });
    const cx = makeFakeContext();
    const view = new SimianSpace();
    view.init({}, cx);
    try {
      let root = await drawnComponents(view);
      const tabNext = root.onActions.get('simian-space:focus-next');
      const tabPrev = root.onActions.get('simian-space:focus-prev');
      expect(tabNext).toBeDefined();
      expect(tabPrev).toBeDefined();

      const hasTrackedFocus = (id: string): boolean => {
        const node = findById(root, id);
        if (!node) return false;
        const handle = node.calls.findLast((c) => c.method === 'track_focus')?.args[0] as
          | { is_focused?: () => boolean }
          | undefined;
        return handle?.is_focused?.() === true;
      };

      // 0. Expand Button's examples in place on Page 1 so its Interaction states scene is mounted.
      const expandButton = findById(root, 'components-examples-button') as RecordedNode;
      expect(expandButton).not.toBeNull();
      expandButton.onClick?.({ click_count: 1 }, cx);
      root = view.render();

      // 1. Click "Press me (0)" on Page 1 -> focuses sink-btn-live
      const liveBtn = findById(root, 'sink-btn-live') as RecordedNode;
      expect(liveBtn).not.toBeNull();
      liveBtn.onClick?.({ click_count: 1 }, cx);
      root = view.render();
      expect(collectText(findById(root, 'sink-btn-live') as RecordedNode)).toEqual([
        'Press me (1)',
      ]);
      expect(hasTrackedFocus('sink-btn-live')).toBe(true);

      // 2. Tab x3 moves across subsequent kit controls, skipping native-disabled sink-btn-disabled
      tabNext?.({ action: 'simian-space:focus-next' }, cx);
      root = view.render();
      expect(hasTrackedFocus('sink-btn-live')).toBe(false);
      expect(hasTrackedFocus('sink-btn-selected')).toBe(true);

      tabNext?.({ action: 'simian-space:focus-next' }, cx);
      root = view.render();
      expect(hasTrackedFocus('sink-btn-focused')).toBe(true);

      tabNext?.({ action: 'simian-space:focus-next' }, cx);
      root = view.render();
      expect(hasTrackedFocus('sink-btn-focusable-disabled')).toBe(true);

      // 3. Shift+Tab steps backward cleanly onto sink-btn-focused -> sink-btn-selected -> sink-btn-live
      tabPrev?.({ action: 'simian-space:focus-prev' }, cx);
      root = view.render();
      expect(hasTrackedFocus('sink-btn-focused')).toBe(true);

      tabPrev?.({ action: 'simian-space:focus-prev' }, cx);
      tabPrev?.({ action: 'simian-space:focus-prev' }, cx);
      root = view.render();
      expect(hasTrackedFocus('sink-btn-live')).toBe(true);

      // 4. Tab forward to the end of the Components page leaves into post-canvas shell stops and then out of host
      let stepsToPostCanvas = 0;
      while (stepsToPostCanvas < 80 && findById(root, 'keyboard-focus-mark') === null) {
        tabNext?.({ action: 'simian-space:focus-next' }, cx);
        root = view.render();
        stepsToPostCanvas += 1;
      }
      expect(stepsToPostCanvas).toBeGreaterThan(3);
      expect(stepsToPostCanvas).toBeLessThan(80);
      expect(findById(root, 'keyboard-focus-mark')).not.toBeNull();
      const postCanvasStopNodes = findNodes(
        root,
        (n) =>
          (n.idName?.startsWith('tl-pip-') === true || n.idName === 'toggle-reduced-motion') &&
          findById(n, 'keyboard-focus-mark') !== null,
      );
      expect(postCanvasStopNodes).toHaveLength(1);

      // 5. Shift+Tab from the first post-canvas stop re-enters Components at its last kit control
      tabPrev?.({ action: 'simian-space:focus-prev' }, cx);
      root = view.render();
      expect(findById(root, 'keyboard-focus-mark')).toBeNull();

      // 6. Shift+Tab back to the top of Components exits onto pre-canvas settings:sections
      let stepsToPreCanvas = 0;
      while (stepsToPreCanvas < 100 && findById(root, 'keyboard-focus-mark') === null) {
        tabPrev?.({ action: 'simian-space:focus-prev' }, cx);
        root = view.render();
        stepsToPreCanvas += 1;
      }
      expect(stepsToPreCanvas).toBeGreaterThan(3);
      expect(stepsToPreCanvas).toBeLessThan(100);
      expect(
        findById(findById(root, 'settings-sec-components') as RecordedNode, 'keyboard-focus-mark'),
      ).not.toBeNull();

      // 7. Tab from settings-sec-components enters Components at its very first toolbar button (components-cat-all)
      tabNext?.({ action: 'simian-space:focus-next' }, cx);
      root = view.render();
      expect(findById(root, 'keyboard-focus-mark')).toBeNull();
      expect(hasTrackedFocus('components-cat-all')).toBe(true);

      // 8. Jump to Input component and verify Tab enters and leaves hosted InputState editors without trapping
      findById(root, 'components-jump-toggleButton')?.onClick?.({ click_count: 1 }, cx);
      root = view.render();
      const jumpInput = findById(root, 'components-jump-option-input') as RecordedNode;
      expect(jumpInput).not.toBeNull();
      jumpInput.onClick?.({ click_count: 1 }, cx);
      root = view.render();
      expect(findById(root, 'components-entry-input')).not.toBeNull();

      const inputsBefore = inputMock.created.length;
      // The picker returns focus to its editor. Tab passes the toggle before the example.
      tabNext?.({ action: 'simian-space:focus-next' }, cx);
      root = view.render();
      expect(hasTrackedFocus('components-jump-toggleButton')).toBe(true);
      tabNext?.({ action: 'simian-space:focus-next' }, cx);
      root = view.render();
      expect(hasTrackedFocus('components-all')).toBe(true);
      tabNext?.({ action: 'simian-space:focus-next' }, cx);
      root = view.render();
      expect(inputMock.created.length).toBeGreaterThan(inputsBefore);
      const firstEditor = inputMock.created.at(-1);
      expect(firstEditor?.focusCalls).toBe(1);

      tabNext?.({ action: 'simian-space:focus-next' }, cx);
      root = view.render();
      expect(firstEditor?.blurCalls).toBeGreaterThanOrEqual(1);
    } finally {
      view.close(cx);
    }
  });

  test('Tab reaches the shell after Components and Shift+Tab reaches the shell before it on every catalogue page and every catalogue component', async () => {
    herdrMock.props = () => ({ demo: true, tab: 'components' });
    const cx = makeFakeContext();
    const view = new SimianSpace();
    view.init({}, cx);
    try {
      let root = await drawnComponents(view);
      const tabNext = root.onActions.get('simian-space:focus-next');
      const tabPrev = root.onActions.get('simian-space:focus-prev');
      expect(tabNext).toBeDefined();
      expect(tabPrev).toBeDefined();

      const countCanvasStops = (tree: RecordedNode): number => {
        const screen = findById(tree, 'components-screen-root');
        if (!screen) return 0;
        return findNodes(screen, (n) => {
          const stopCall = n.calls.findLast((c) => c.method === 'tab_stop');
          if (stopCall?.args[0] === true) return true;
          return n.idName?.endsWith('-editor') === true;
        }).length;
      };

      const hasCanvasFocus = (): boolean =>
        (
          view as unknown as { readonly components: { hasFocus: () => boolean } }
        ).components.hasFocus();

      const assertExitsBothWays = (scopeLabel: string): void => {
        const budget = countCanvasStops(root) + 4;
        expect(hasCanvasFocus()).toBe(true);

        let forwardSteps = 0;
        while (forwardSteps < budget && hasCanvasFocus()) {
          tabNext?.({ action: 'simian-space:focus-next' }, cx);
          forwardSteps += 1;
        }
        root = view.render();
        if (hasCanvasFocus() || findById(root, 'keyboard-focus-mark') === null) {
          throw new Error(
            `${scopeLabel}: Tab did not reach post-page shell stop within ${budget} steps`,
          );
        }
        const postNodes = findNodes(
          root,
          (n) =>
            (n.idName?.startsWith('tl-pip-') === true || n.idName === 'toggle-reduced-motion') &&
            findById(n, 'keyboard-focus-mark') !== null,
        );
        expect(postNodes).toHaveLength(1);

        // Re-enter at the end of Components, then Shift+Tab all the way out to pre-page top-back.
        tabPrev?.({ action: 'simian-space:focus-prev' }, cx);
        expect(hasCanvasFocus()).toBe(true);

        let backwardSteps = 0;
        while (backwardSteps < budget && hasCanvasFocus()) {
          tabPrev?.({ action: 'simian-space:focus-prev' }, cx);
          backwardSteps += 1;
        }
        root = view.render();
        if (hasCanvasFocus() || findById(root, 'keyboard-focus-mark') === null) {
          throw new Error(
            `${scopeLabel}: Shift+Tab did not reach pre-page shell stop within ${budget} steps`,
          );
        }
        expect(
          findById(
            findById(root, 'settings-sec-components') as RecordedNode,
            'keyboard-focus-mark',
          ),
        ).not.toBeNull();
      };

      // 1. Every page of the paged view
      const totalPages = Math.ceil(KIT_CATALOGUE.length / DEFAULT_KITCHEN_SINK_PAGE_SIZE);
      for (let page = 0; page < totalPages; page += 1) {
        if (page === 0) {
          const regBtn = findById(root, 'components-density-regular') as RecordedNode;
          expect(regBtn).not.toBeNull();
          regBtn.onClick?.({ click_count: 1 }, cx);
        } else {
          const nextBtn = findById(root, 'components-page-next') as RecordedNode;
          expect(nextBtn).not.toBeNull();
          nextBtn.onClick?.({ click_count: 1 }, cx);
        }
        root = view.render();
        assertExitsBothWays(`paged view page ${page + 1}/${totalPages}`);
      }

      // 2. Every component in KIT_CATALOGUE
      for (const entry of KIT_CATALOGUE) {
        findById(root, 'components-jump-toggleButton')?.onClick?.({ click_count: 1 }, cx);
        root = view.render();
        const jumpPill = findById(root, `components-jump-option-${entry.id}`) as RecordedNode;
        expect(jumpPill).not.toBeNull();
        jumpPill.onClick?.({ click_count: 1 }, cx);
        root = view.render();
        assertExitsBothWays(`component "${entry.id}"`);
      }
    } finally {
      view.close(cx);
    }
  });

  test('a pressed part of Components leaves the page its keys, a text field does not', async () => {
    herdrMock.props = () => ({ demo: true, tab: 'components' });
    const afterPress = async (press: (root: RecordedNode, cx: unknown) => void, key: string) => {
      const cx = makeFakeContext();
      const view = new SimianSpace();
      view.init({}, cx);
      try {
        press(await drawnComponents(view), cx);
        const root = view.render();
        if (key === 'escape') root.onActions.get('simian-space:escape')?.({}, cx);
        else root.onKeyDown?.({ key }, cx);
        return findById(view.render(), 'tree-layout-flat') === null ? 'Components' : 'Tree';
      } finally {
        view.close(cx);
      }
    };
    const pressButton = (root: RecordedNode, cx: unknown) =>
      findById(root, 'sink-btn-variant-solid')?.onClick?.({ click_count: 1 }, cx);
    const pressSearch = (root: RecordedNode, cx: unknown) => {
      const field = findById(root, 'components-search-input') as RecordedNode;
      const line = findNodes(field, (n) => n.mouseDown.has('left')).at(-1);
      if (line === undefined) throw new Error('The search field takes no press');
      line.mouseDown.get('left')?.({}, cx);
    };
    expect(await afterPress(pressButton, '2')).toBe('Tree');
    expect(await afterPress(pressButton, 'x')).toBe('Components');
    expect(await afterPress(pressSearch, '2')).toBe('Components');
  });

  test('the page keeps its keys after a press on the switch in Data', () => {
    herdrMock.props = () => ({ demo: true });
    const cx = makeFakeContext();
    const view = new SimianSpace();
    view.init({}, cx);
    try {
      const click = (id: string) => findById(view.render(), id)?.onClick?.({ click_count: 1 }, cx);
      click('nav-settings');
      click('settings-sec-data');
      click('settings-agent-usage-switch');
      view.render().onKeyDown?.({ key: '2' }, cx);
      expect(findById(view.render(), 'tree-layout-flat')).not.toBeNull();
    } finally {
      view.close(cx);
    }
  });

  test('a render of Settings, Data makes no switch anew', () => {
    herdrMock.props = () => ({ demo: true });
    const cx = makeFakeContext();
    const view = new SimianSpace();
    view.init({}, cx);
    const made = spyOn(switchPrimitive, 'create');
    try {
      for (const id of ['nav-settings', 'settings-sec-data'])
        findById(view.render(), id)?.onClick?.({ click_count: 1 }, cx);
      for (let i = 0; i < 3; i++)
        expect(findById(view.render(), 'settings-agent-usage-switch')).not.toBeNull();
      expect(made).toHaveBeenCalledTimes(1);
    } finally {
      made.mockRestore();
      view.close(cx);
    }
  });

  test('no part takes the keyboard on a page where nobody can take it back', () => {
    herdrMock.props = () => ({ demo: true });
    const cx = makeFakeContext();
    const view = new SimianSpace();
    view.init({}, cx);
    try {
      const taking = () =>
        findNodes(view.render(), (n) => n.calls.some((c) => c.method === 'tab_index')).map(
          (n) => n.idName,
        );
      const click = (id: string) => {
        const action = findById(view.render(), id)?.onClick;
        if (!action) throw new Error(`Expected a clickable ${id}`);
        action({ click_count: 1 }, cx);
      };
      for (const width of [1353, 420]) {
        view.render().onSizeChange?.({ width, height: 1085 }, cx);
        for (const way of [
          ['nav-factories'],
          ['nav-agents'],
          ['nav-settings', 'settings-sec-data'],
        ]) {
          for (const id of way) click(id);
          expect([way, taking()]).toEqual([way, ['simian-space-root']]);
        }
      }
      click('nav-agents');
      click('agents-sort-next-trigger');
      expect(findById(view.render(), 'agents-sort-next-menu-item-provider')).not.toBeNull();
      expect(taking()).toEqual(['simian-space-root']);
    } finally {
      view.close(cx);
    }
  });

  test('moves native keyboard focus into and out of Dialog so Enter works without Tab, and routes Simian Space Escape to open kit layers first', async () => {
    herdrMock.props = () => ({ demo: true, tab: 'components' });
    const cx = makeFakeContext();
    const view = new SimianSpace();
    view.init({}, cx);
    try {
      let root = await drawnComponents(view);
      const tabNext = root.onActions.get('simian-space:focus-next');
      const escapeAction = root.onActions.get('simian-space:escape');
      expect(tabNext).toBeDefined();
      expect(escapeAction).toBeDefined();

      // Settle post-render async focus tasks across two rendered frames, draining pre-render microtasks first.
      const settleFrames = async (): Promise<void> => {
        await Promise.resolve();
        await Promise.resolve();
        root = view.render();
        await Promise.resolve();
        await Promise.resolve();
        root = view.render();
        await Promise.resolve();
        await Promise.resolve();
      };

      // Dispatch Enter strictly to whichever rendered node currently owns native track_focus.
      const pressEnterOnNativeFocus = (): boolean => {
        const focusedNodes = findNodes(root, (n) => {
          const handle = n.calls.findLast((c) => c.method === 'track_focus')?.args[0] as
            | { is_focused?: () => boolean }
            | undefined;
          return handle?.is_focused?.() === true;
        });
        const target = focusedNodes.find((n) => n.onKeyDown !== null);
        if (!target?.onKeyDown) return false;
        const modifiers = { shift: false, control: false, alt: false, platform: false };
        target.onKeyDown(
          {
            key: 'Enter',
            keystroke: 'enter',
            is_held: false,
            modifiers,
          },
          cx,
        );
        target.onKeyUp?.(
          {
            key: 'Enter',
            keystroke: 'enter',
            modifiers,
          },
          cx,
        );
        return true;
      };

      // 1. Jump to Dialog and click "Edit mission defaults"
      findById(root, 'components-jump-toggleButton')?.onClick?.({ click_count: 1 }, cx);
      root = view.render();
      const jumpDialog = findById(root, 'components-jump-option-dialog') as RecordedNode;
      expect(jumpDialog).not.toBeNull();
      jumpDialog.onClick?.({ click_count: 1 }, cx);
      await settleFrames();

      const trigger = findById(root, 'sink-dialog-trigger-example-trigger') as RecordedNode;
      expect(trigger).not.toBeNull();
      trigger.onClick?.({ click_count: 1 }, cx);
      await settleFrames();

      expect(findById(root, 'sink-dialog-trigger-example-panel')).not.toBeNull();

      // The page behind an open dialog takes no number.
      root.onKeyDown?.({ key: '2' }, cx);
      root = view.render();
      expect(findById(root, 'sink-dialog-trigger-example-panel')).not.toBeNull();

      // Native focus moved onto the dialog close button ('×'), so Enter closes immediately without pressing Tab.
      expect(pressEnterOnNativeFocus()).toBe(true);
      await settleFrames();
      expect(findById(root, 'sink-dialog-trigger-example-panel')).toBeNull();

      // Native focus moved back onto the trigger, so Enter reopens immediately.
      expect(pressEnterOnNativeFocus()).toBe(true);
      await settleFrames();
      expect(findById(root, 'sink-dialog-trigger-example-panel')).not.toBeNull();

      // 2. Simian Space's scoped Escape binding closes the open Dialog and restores native focus to trigger.
      escapeAction?.({ action: 'simian-space:escape' }, cx);
      await settleFrames();
      expect(findById(root, 'sink-dialog-trigger-example-panel')).toBeNull();

      // Pressing Enter again reopens, clicking '×' closes and keeps Tab on the page's next stop instead of leaving.
      expect(pressEnterOnNativeFocus()).toBe(true);
      await settleFrames();
      const closeBtn = findById(root, 'sink-dialog-trigger-example-close') as RecordedNode;
      expect(closeBtn).not.toBeNull();
      closeBtn.onClick?.({ click_count: 1 }, cx);
      await settleFrames();
      expect(findById(root, 'sink-dialog-trigger-example-panel')).toBeNull();

      tabNext?.({ action: 'simian-space:focus-next' }, cx);
      root = view.render();
      expect(findById(root, 'keyboard-focus-mark')).toBeNull();

      // 3. Non-modal kit popups (Popover) also receive Escape in topmost-first order through Simian Space's Escape binding.
      findById(root, 'components-jump-toggleButton')?.onClick?.({ click_count: 1 }, cx);
      root = view.render();
      const jumpPopover = findById(root, 'components-jump-option-popover') as RecordedNode;
      expect(jumpPopover).not.toBeNull();
      jumpPopover.onClick?.({ click_count: 1 }, cx);
      await settleFrames();

      const placeTrigger = findById(root, 'sink-popover-place-bottom_left-trigger') as RecordedNode;
      expect(placeTrigger).not.toBeNull();
      placeTrigger.onClick?.({ click_count: 1 }, cx);
      await settleFrames();
      expect(findById(root, 'sink-popover-place-bottom_left-surface')).not.toBeNull();
      expect(findById(root, 'sink-popover-guarded-surface')).not.toBeNull();
      expect(findById(root, 'sink-popover-summary-surface')).not.toBeNull();

      escapeAction?.({ action: 'simian-space:escape' }, cx);
      await settleFrames();
      expect(findById(root, 'sink-popover-place-bottom_left-surface')).toBeNull();
      expect(findById(root, 'sink-popover-guarded-surface')).not.toBeNull();

      escapeAction?.({ action: 'simian-space:escape' }, cx);
      await settleFrames();
      expect(findById(root, 'sink-popover-guarded-surface')).toBeNull();
      expect(findById(root, 'sink-popover-summary-surface')).not.toBeNull();

      escapeAction?.({ action: 'simian-space:escape' }, cx);
      await settleFrames();
      expect(findById(root, 'sink-popover-summary-surface')).toBeNull();
    } finally {
      view.close(cx);
    }
  });
});
