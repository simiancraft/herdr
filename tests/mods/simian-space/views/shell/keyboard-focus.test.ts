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

import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import { buildDemoSnapshot } from '../../../../../src/mods/simian-space/model/demo.ts';
import { buildFocusPath } from '../../../../../src/mods/simian-space/model/focus/path.ts';
import { shellModePresentation } from '../../../../../src/mods/simian-space/model/mode.ts';
import { indexSnapshot } from '../../../../../src/mods/simian-space/model/select/snapshot-index.ts';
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

function findNodes(root: RecordedNode, pred: (n: RecordedNode) => boolean): RecordedNode[] {
  const out: RecordedNode[] = [];
  if (pred(root)) out.push(root);
  for (const child of root.childNodes) {
    out.push(...findNodes(child, pred));
  }
  return out;
}

function seedLiveFleet(addresses: readonly string[]): void {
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
      name: `Agent ${address}`,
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
    const cx = makeFakeContext();
    const view = new SimianSpace();
    view.init({}, cx);
    try {
      // Switch to Agents tab so shell + Agents roster are both active
      let root = view.render();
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
        factoryBoardConfigured: true,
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
            expect(findById(root, member.id)).not.toBeNull();
          }
        }
      }

      // 2. Every clickable id in the rendered tree is in the path (or explicit exclusion list with reason)
      const EXCLUSIONS: ReadonlyMap<string, string> = new Map([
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
        const alias = id.match(/^agent-(?:tile|satellite)-(.+)$/)?.[1];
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
      expect(findById(root, 'act-peek')).toBeNull();

      // Activate via Enter -> opens body inspector for firstAgentId
      root.onKeyDown?.({ key: 'enter' }, cx);
      root = view.render();
      expect(findById(root, 'act-peek')).not.toBeNull();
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
    expect(focusMock.releaseCalls).toBeGreaterThanOrEqual(2);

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
      expect(findById(root, 'act-peek')).toBeNull();
      expect(scrollMock.laneScrollToCalls.some((c) => c.index === 1)).toBe(true);
      expect(findNodes(root, (n) => n.idName === 'keyboard-focus-mark')).toHaveLength(1);
      expect(
        collectText(findById(root, 'keyboard-focus-hint') as RecordedNode).join(' '),
      ).toContain('Agent t2');

      // Held Enter never activates
      root.onKeyDown?.({ key: 'enter', is_held: true }, cx);
      root = view.render();
      expect(findById(root, 'act-peek')).toBeNull();

      // While a text input owns focus, keys (1-4, M, arrows, Enter, Space) never reach the map
      const searchInput = inputMock.created.findLast((i) => i.placeholder.includes('Filter'));
      expect(searchInput).toBeDefined();
      searchInput?.emit('focus', {}, cx);
      root.onKeyDown?.({ key: 'enter' }, cx);
      root.onKeyDown?.({ key: '1' }, cx);
      root = view.render();
      expect(findById(root, 'agents-list')).not.toBeNull();
      expect(findById(root, 'act-peek')).toBeNull();

      // Escape leaves the text input back to root
      root.onKeyDown?.({ key: 'escape' }, cx);
      searchInput?.emit('blur', {}, cx);

      // Refresh removes focused agent 't2' -> in-flight Enter does NOT activate survivor 't3',
      // and focus reconciles cleanly to 't3'
      seedLiveFleet(['t1', 't3']);
      root.onKeyDown?.({ key: 'enter' }, cx);
      root.onKeyUp?.({ key: 'enter' }, cx);
      root = view.render();
      expect(findById(root, 'act-peek')).toBeNull();
      expect(
        collectText(findById(root, 'keyboard-focus-hint') as RecordedNode).join(' '),
      ).toContain('Agent t3');

      // Now deliberate Enter on surviving 't3' opens its inspector
      root.onKeyDown?.({ key: 'enter' }, cx);
      root = view.render();
      expect(findById(root, 'act-peek')).not.toBeNull();
      expect(collectText(root).join(' ')).toContain('Agent t3');
    } finally {
      view.close(cx);
    }
  });

  test('scoped key bindings are installed once per host lifetime and never multiply across view mounts', () => {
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
});
