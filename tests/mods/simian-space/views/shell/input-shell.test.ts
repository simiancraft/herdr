/**
 * Behavioral tests for input handling and shell contracts:
 * - `Backspace` and `1`–`4` ignored while a text field has focus (`is_focused() === false`)
 * - Return to Live triggers an overdue board refresh (and skips when not overdue)
 * - Selection kept during `loading` while refreshing a board
 * - Scroll position restored on Back via `laneScrollHandle.scroll_to_item`
 * - Double-click on an Agents row zooms to planet scale
 * - Action notice renders above bottom bar and Dismiss clears it
 * - Scan selection leaves the camera still
 * - The usage column distinguishes missing context from zero
 * - Event row height stays constant (74 px) across wide and compact layouts
 * - `reducedMotion: true` suppresses every `.loop(...)` animation
 */

import { afterEach, describe, expect, spyOn, test } from 'bun:test';
import { buildDemoSnapshot } from '../../../../../src/mods/simian-space/model/demo.ts';
import { eventsModePresentation } from '../../../../../src/mods/simian-space/model/mode.ts';
import { navigate } from '../../../../../src/mods/simian-space/model/nav/reduce.ts';
import { createInitialNavState } from '../../../../../src/mods/simian-space/model/nav/state.ts';
import { indexSnapshot } from '../../../../../src/mods/simian-space/model/select/snapshot-index.ts';
import type {
  Body,
  Factory,
  SimianSpaceSnapshot,
} from '../../../../../src/mods/simian-space/model/types.ts';
import {
  collectText,
  findById,
  focusMock,
  herdrMock,
  importMod,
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
const { uiTokens } = await importMod<{ uiTokens: () => Record<string, string> }>('ui/tokens.ts');
const { renderAgentsTab } = await importMod<{
  renderAgentsTab: (props: Record<string, unknown>) => RecordedNode;
}>('views/agents/index.ts');
const { renderEventsTab } = await importMod<{
  renderEventsTab: (props: Record<string, unknown>) => RecordedNode;
}>('views/events/index.ts');
const { planetVisual } = await importMod<{
  planetVisual: (
    t: Record<string, string>,
    planet: Body,
    opts: Record<string, unknown>,
  ) => RecordedNode;
}>('bodies/planet-visual.ts');

const NOW = 1_760_000_000_000;

function seedLiveLead(): void {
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
  herdrMock.panes = () => [
    {
      pane: 'p1',
      terminal: 't1',
      tab: 'tab-1',
      title: 'Lead',
      name: 'Lead',
      cwd: '/work/alpha',
      branch: 'main',
      focused: true,
    },
  ];
  herdrMock.terminals = () => [
    {
      address: 't1',
      state: 'live',
      status: 'working',
      name: 'Lead',
      title: 'Lead',
      cwd: '/work/alpha',
      labels: { 'herdr.space': 'sp-1' },
      status_ms: NOW - 5_000,
    },
  ];
  herdrMock.agents = () => [
    {
      address: 't1',
      pane: 'p1',
      space: 'sp-1',
      space_name: 'Alpha',
      tab: 'tab-1',
      status: 'working',
      since: NOW - 5_000,
      app: 'claude',
      program: { name: 'claude' },
      title: 'Lead',
      pane_name: 'Lead',
      pinned: false,
      focused: true,
    },
  ];
}

function makeBoardPayload(title = 'Live Board') {
  return JSON.stringify({
    data: {
      organization: {
        projectV2: {
          title,
          url: 'https://github.com/orgs/example/projects/1',
          updatedAt: '2026-01-01T00:00:00Z',
          fields: {
            nodes: [
              {
                name: 'Status',
                options: [
                  { id: 'opt-1', name: '📏 Inbox', color: 'BLUE' },
                  { id: 'opt-2', name: '🔨 Coding', color: 'YELLOW' },
                ],
              },
            ],
          },
          items: {
            totalCount: 2,
            pageInfo: { hasNextPage: false, endCursor: null },
            nodes: [
              {
                id: 'item-1',
                type: 'ISSUE',
                status: { name: '📏 Inbox', updatedAt: '2026-01-01T00:00:00Z' },
                content: {
                  __typename: 'Issue',
                  number: 101,
                  title: 'First live card',
                  url: 'https://github.com/example/repo/issues/101',
                  repository: { nameWithOwner: 'example/repo' },
                  state: 'OPEN',
                  stateReason: null,
                  issueType: { name: 'Task' },
                  labels: { nodes: [] },
                  parent: null,
                  subIssuesSummary: { total: 0, completed: 0 },
                  blockedBy: { totalCount: 0, nodes: [] },
                  closedByPullRequestsReferences: { nodes: [] },
                },
              },
              {
                id: 'item-2',
                type: 'ISSUE',
                status: { name: '🔨 Coding', updatedAt: '2026-01-01T00:00:00Z' },
                content: {
                  __typename: 'Issue',
                  number: 102,
                  title: 'Second live card',
                  url: 'https://github.com/example/repo/issues/102',
                  repository: { nameWithOwner: 'example/repo' },
                  state: 'OPEN',
                  stateReason: null,
                  issueType: { name: 'Task' },
                  labels: { nodes: [] },
                  parent: null,
                  subIssuesSummary: { total: 0, completed: 0 },
                  blockedBy: { totalCount: 0, nodes: [] },
                  closedByPullRequestsReferences: { nodes: [] },
                },
              },
            ],
          },
        },
      },
    },
  });
}

function findNodes(root: RecordedNode, pred: (n: RecordedNode) => boolean): RecordedNode[] {
  const out: RecordedNode[] = [];
  if (pred(root)) out.push(root);
  for (const child of root.childNodes) {
    out.push(...findNodes(child, pred));
  }
  return out;
}

describe('Input and shell behavioral tests', () => {
  afterEach(() => {
    resetHerdrMock();
  });

  test('Backspace and 1 to 6 are ignored while a text field has focus and work when root has focus', () => {
    seedLiveLead();
    const cx = makeFakeContext();
    const view = new SimianSpace();
    view.init({}, cx);
    try {
      // Navigate into Agents so Backspace would otherwise return to Universe
      let root = view.render();
      findById(root, 'nav-agents')?.onClick?.({ click_count: 1 }, cx);
      root = view.render();
      expect(findById(root, 'agents-list')).not.toBeNull();

      // Simulate a text field holding focus (root focusHandle is NOT focused)
      focusMock.focused = false;
      for (const key of ['backspace', '1', '2', '3', '4', '5', '6']) {
        root.onKeyDown?.({ key }, cx);
        root = view.render();
        expect(findById(root, 'agents-list')).not.toBeNull();
      }

      // Escape returns focus to the root handle
      root.onKeyDown?.({ key: 'escape' }, cx);
      expect(focusMock.focused).toBe(true);

      // Now 1-6 and Backspace work again
      root.onKeyDown?.({ key: '5' }, cx);
      root = view.render();
      expect(findById(root, 'events-list')).not.toBeNull();

      root.onKeyDown?.({ key: '1' }, cx);
      root = view.render();
      expect(findById(root, 'spatial-atlas')).not.toBeNull();

      root.onKeyDown?.({ key: '4' }, cx);
      root = view.render();
      expect(findById(root, 'agents-list')).not.toBeNull();

      root.onKeyDown?.({ key: 'backspace' }, cx);
      root = view.render();
      expect(findById(root, 'agents-list')).toBeNull();
      expect(findById(root, 'spatial-atlas')).not.toBeNull();
    } finally {
      view.close(cx);
    }
  });

  test('return to Live triggers an overdue refresh and keeps selection during loading', async () => {
    seedLiveLead();
    let fakeNow = NOW;
    const nowSpy = spyOn(Date, 'now').mockImplementation(() => fakeNow);
    let execCount = 0;
    const pendingResolvers: Array<(res: { code: number; stdout: string; stderr: string }) => void> =
      [];
    const finishPending = (title: string): void => {
      const fn = pendingResolvers.shift();
      fn?.({ code: 0, stdout: makeBoardPayload(title), stderr: '' });
    };

    herdrMock.readTextFile = (path: string) => {
      if (path.endsWith('board-config.json')) {
        return Promise.resolve(
          JSON.stringify({
            version: 1,
            url: 'https://github.com/orgs/example/projects/1',
            machine: null,
          }),
        );
      }
      return Promise.resolve(null);
    };
    let activityReads = 0;
    let recordReads = 0;
    herdrMock.exec = (_command, args) => {
      // The factory's record is read beside the board; answer it apart from the board reads.
      if (
        Array.isArray(args) &&
        args.some((arg) => typeof arg === 'string' && arg.includes('rateLimit{remaining resetAt}'))
      ) {
        recordReads++;
        return Promise.resolve({ code: 1, stdout: '', stderr: 'no record in this test' });
      }
      if (
        Array.isArray(args) &&
        args.some((arg) => typeof arg === 'string' && arg.startsWith('queryText='))
      ) {
        activityReads++;
        return Promise.resolve({
          code: 0,
          stdout: JSON.stringify({
            data: {
              search: {
                issueCount: 0,
                nodes: [],
                pageInfo: { hasNextPage: false, endCursor: null },
              },
            },
          }),
          stderr: '',
        });
      }
      execCount += 1;
      if (execCount <= 2) {
        return Promise.resolve({ code: 0, stdout: makeBoardPayload('Board v1'), stderr: '' });
      }
      return new Promise((resolve) => {
        pendingResolvers.push(resolve);
      });
    };

    const cx = makeFakeContext();
    const view = new SimianSpace();
    view.init({}, cx);
    try {
      await new Promise((r) => setTimeout(r, 0));
      expect(execCount).toBe(0);

      // Open Factories and select station A1
      let root = view.render();
      findById(root, 'nav-factories')?.onClick?.({ click_count: 1 }, cx);
      await new Promise((r) => setTimeout(r, 0));
      expect(execCount).toBe(1);
      expect(activityReads).toBe(2);
      findById(view.render(), 'factory-open-f-original')?.onClick?.({ click_count: 1 }, cx);
      await new Promise((r) => setTimeout(r, 0));
      root = view.render();
      const stationChip = findById(root, 'station-A1');
      expect(stationChip).not.toBeNull();
      stationChip?.onClick?.({ click_count: 1 }, cx);
      root = view.render();
      expect(findById(root, 'station-lane-rows')).not.toBeNull();

      // Trigger manual refresh -> enters loading while keeping A1 station inspector open
      findById(root, 'factory-header-refresh')?.onClick?.({ click_count: 1 }, cx);
      root = view.render();
      expect(execCount).toBe(3);
      expect(findById(root, 'station-lane-rows')).not.toBeNull();
      expect(collectText(root)).toContain('A1 · Inbox');

      // Finish pending refresh
      finishPending('Board v2');
      await new Promise((r) => setTimeout(r, 0));

      // Toggle to Demo, advance clock past 5-minute auto-refresh interval, toggle back to Live
      root = view.render();
      findById(root, 'top-demo-toggle')?.onClick?.({ click_count: 1 }, cx);
      root = view.render();
      expect(collectText(findById(root, 'top-demo-toggle') as RecordedNode)).toContain('DEMO');

      fakeNow += 10 * 60_000;
      findById(root, 'top-demo-toggle')?.onClick?.({ click_count: 1 }, cx);
      await new Promise((r) => setTimeout(r, 0));
      expect(execCount).toBe(3);

      findById(view.render(), 'nav-factories')?.onClick?.({ click_count: 1 }, cx);
      await new Promise((r) => setTimeout(r, 0));
      expect(execCount).toBe(4);
      expect(activityReads).toBe(2);
      expect(recordReads).toBeGreaterThan(0);
      finishPending('Board v3');
      await new Promise((r) => setTimeout(r, 0));
    } finally {
      nowSpy.mockRestore();
      view.close(cx);
    }
  });

  test('scroll position is restored on Back from a card to its station queue', () => {
    herdrMock.props = () => ({ demo: true });
    const cx = makeFakeContext();
    const view = new SimianSpace();
    view.init({}, cx);
    try {
      let root = view.render();
      findById(root, 'nav-factories')?.onClick?.({ click_count: 1 }, cx);
      root = view.render();

      const demoSnap = buildDemoSnapshot(NOW);
      const demoIdx = indexSnapshot(demoSnap);
      const fac = demoSnap.factories[0] as Factory;
      const fIdx = demoIdx.factoryIndexById.get(fac.id);
      const multiStation = fac.stations.find(
        (s) => (fIdx?.cardsByStation.get(s.id)?.length ?? 0) >= 3,
      );
      expect(multiStation).toBeDefined();
      const stationId = multiStation?.id ?? '';
      const cards = fIdx?.cardsByStation.get(stationId) ?? [];
      const targetCard = cards[2];
      expect(targetCard).toBeDefined();

      findById(root, 'factory-open-fac-nebula')?.onClick?.({ click_count: 1 }, cx);
      root = view.render();
      // Open station, then click the 3rd card (index 2)
      findById(root, `station-${stationId}`)?.onClick?.({ click_count: 1 }, cx);
      root = view.render();
      findById(root, 'station-lane-rows')?.onItemClick?.(targetCard?.id ?? '', cx);
      root = view.render();
      expect(findById(root, 'issue-back-lane')).not.toBeNull();

      // Back to station restores scroll to card index 2 centered
      scrollMock.laneScrollToCalls.length = 0;
      findById(root, 'issue-back-lane')?.onClick?.({ click_count: 1 }, cx);
      expect(scrollMock.laneScrollToCalls).toEqual([{ index: 2, strategy: 'center' }]);
    } finally {
      view.close(cx);
    }
  });

  test('double-click on an Agents row zooms to planet scale', () => {
    seedLiveLead();
    const cx = makeFakeContext();
    const view = new SimianSpace();
    view.init({}, cx);
    try {
      let root = view.render();
      findById(root, 'nav-agents')?.onClick?.({ click_count: 1 }, cx);
      root = view.render();

      const agentsList = findById(root, 'agents-list') as RecordedNode;
      expect(agentsList).not.toBeNull();

      // First click selects the agent while staying on the Agents tab
      agentsList.onItemClick?.('planet:t1', cx);
      root = view.render();
      expect(findById(root, 'agents-list')).not.toBeNull();
      expect(findById(root, 'act-terminal')).not.toBeNull();

      // Second click within DOUBLE_CLICK_MS zooms to planet scale
      findById(root, 'agents-list')?.onItemClick?.('planet:t1', cx);
      root = view.render();
      expect(findById(root, 'agents-list')).toBeNull();
      expect(findById(root, 'crumb-universe')).not.toBeNull();
      expect(findById(root, 'crumb-system')).not.toBeNull();
      expect(collectText(root)).toContain('Lead');
    } finally {
      view.close(cx);
    }
  });

  test('action notice renders above bottom bar and Dismiss clears it', () => {
    seedLiveLead();
    herdrMock.run = () => {
      throw new Error('simulated focus failure');
    };
    const cx = makeFakeContext();
    const view = new SimianSpace();
    view.init({}, cx);
    try {
      let root = view.render();
      findById(root, 'nav-agents')?.onClick?.({ click_count: 1 }, cx);
      root = view.render();
      findById(root, 'agents-list')?.onItemClick?.('planet:t1', cx);
      root = view.render();

      findById(root, 'act-focus')?.onClick?.({ click_count: 1 }, cx);
      root = view.render();

      const noticeBar = findById(root, 'action-notice-bar');
      expect(noticeBar).not.toBeNull();
      expect(collectText(noticeBar as RecordedNode).join(' ')).toContain('simulated focus failure');

      // Notice bar appears before the bottom bar in document order
      const allText = collectText(root);
      const noticeIdx = allText.findIndex((t) => t.includes('simulated focus failure'));
      const bottomIdx = allText.findIndex((t) => t.includes('Motion') || t.includes('Esc'));
      expect(noticeIdx).toBeGreaterThanOrEqual(0);
      expect(bottomIdx).toBeGreaterThan(noticeIdx);

      // Clicking Dismiss clears the action notice
      const dismissBtn = findById(root, 'action-notice-dismiss') as RecordedNode;
      expect(dismissBtn).not.toBeNull();
      dismissBtn.onClick?.({ click_count: 1 }, cx);
      root = view.render();
      expect(findById(root, 'action-notice-bar')).toBeNull();
    } finally {
      view.close(cx);
    }
  });

  test('select-scan leaves the camera and selection untouched across every zoom level', () => {
    const snap = buildDemoSnapshot(NOW);
    const idx = indexSnapshot(snap);
    const firstMachine = snap.machines[0]?.id ?? '';
    const firstSystem = snap.systems[0]?.id ?? '';
    const firstPlanet = snap.bodies.find((b) => b.role === 'planet')?.id ?? '';

    const initDemo = () =>
      createInitialNavState({ demo: true, initialTab: null, initialScale: null });
    const zoomedStates = [
      navigate(initDemo(), { type: 'zoom-machine', machineId: firstMachine }, snap, idx),
      navigate(initDemo(), { type: 'zoom-system', systemId: firstSystem }, snap, idx),
      navigate(initDemo(), { type: 'zoom-body', bodyId: firstPlanet }, snap, idx),
    ];

    for (const before of zoomedStates) {
      const afterAttention = navigate(
        before,
        { type: 'select-scan', scan: 'attention' },
        snap,
        idx,
      );
      expect(afterAttention.scan).toBe('attention');
      expect(afterAttention.camera).toEqual(before.camera);
      expect(afterAttention.selection).toEqual(before.selection);

      const afterOwnership = navigate(
        afterAttention,
        { type: 'select-scan', scan: 'ownership' },
        snap,
        idx,
      );
      expect(afterOwnership.scan).toBe('ownership');
      expect(afterOwnership.camera).toEqual(before.camera);
      expect(afterOwnership.selection).toEqual(before.selection);
    }
  });

  test('Agents tab keeps token rates visible when only some agents report context', () => {
    const demoSnap = buildDemoSnapshot(NOW);
    const noContextSnap: SimianSpaceSnapshot = {
      ...demoSnap,
      bodies: demoSnap.bodies.map((b) => ({ ...b, contextUsed: null, contextCapacity: null })),
    };
    const withContextSnap: SimianSpaceSnapshot = {
      ...noContextSnap,
      bodies: noContextSnap.bodies.map((b, i) =>
        i === 0 ? { ...b, contextUsed: 50_000, contextCapacity: 200_000 } : b,
      ),
    };

    const hiddenRoot = renderAgentsTab({
      t: uiTokens(),
      index: indexSnapshot(noContextSnap),
      selection: { kind: 'none' },
      nowMs: NOW,
      handlers: { onClickAgentRow: () => {} },
      canvasWidth: 1280,
      canvasHeight: 760,
    });
    const hiddenText = collectText(hiddenRoot);
    expect(hiddenText).toContain('CONTEXT · TOKENS/MIN VS TOP');
    expect(hiddenText.join(' ')).toContain('Context not reported');

    const shownRoot = renderAgentsTab({
      t: uiTokens(),
      index: indexSnapshot(withContextSnap),
      selection: { kind: 'none' },
      nowMs: NOW,
      handlers: { onClickAgentRow: () => {} },
      canvasWidth: 1280,
      canvasHeight: 760,
    });
    const shownText = collectText(shownRoot);
    expect(shownText).toContain('CONTEXT · TOKENS/MIN VS TOP');
    expect(shownText.join(' ')).toContain('Context 25%');
  });

  test('Events tab keeps event row height constant (74 px) across wide and compact widths', () => {
    const demoSnap = buildDemoSnapshot(NOW);
    const idx = indexSnapshot(demoSnap);
    const presentation = eventsModePresentation('demo', { hasUnknownStatus: false });

    for (const canvasWidth of [1280, 650]) {
      const root = renderEventsTab({
        t: uiTokens(),
        index: idx,
        selection: { kind: 'none' },
        filterKind: 'all',
        presentation,
        nowMs: NOW,
        handlers: { onSelectEvent: () => {}, onFilterEventKind: () => {} },
        canvasWidth,
      });
      const rows = findNodes(root, (n) => Boolean(n.idName?.startsWith('ev-row-')));
      expect(rows.length).toBeGreaterThan(0);
      for (const row of rows) {
        expect(lastCallArg(row, 'h')).toBe(74);
      }
    }
  });

  test('the Events list takes the height that is left, and a narrow row puts its time on its own line', () => {
    const index = indexSnapshot(buildDemoSnapshot(NOW));
    const draw = (canvasWidth: number) =>
      renderEventsTab({
        t: uiTokens(),
        index,
        selection: { kind: 'none' },
        filterKind: 'all',
        presentation: eventsModePresentation('demo', { hasUnknownStatus: false }),
        nowMs: NOW,
        handlers: { onSelectEvent: () => {}, onFilterEventKind: () => {} },
        canvasWidth,
      });
    const row = (root: RecordedNode) =>
      findNodes(root, (n) => Boolean(n.idName?.startsWith('ev-row-')))[0] as RecordedNode;
    const narrow = draw(308);
    expect(lastCallArg(row(narrow), 'h')).toBe(96);
    expect(lastCallArg(row(draw(440)), 'h')).toBe(74);
    // The line of badge and name holds no time; the line below the detail does.
    const [title, below] = row(narrow).childNodes as [RecordedNode, RecordedNode];
    expect(collectText(title).join(' ')).not.toContain('ago');
    expect(collectText(below).join(' ')).toContain('ago');
    const list = findNodes(narrow, (n) => n.childNodes.some((c) => c.idName === 'events-list'))[0];
    expect(list?.calls.map((c) => c.method)).toContain('flex_1');
    expect(list?.calls.map((c) => c.method)).not.toContain('h');
  });

  test('reducedMotion suppresses every .loop(...) call on animated planets', () => {
    const demoSnap = buildDemoSnapshot(NOW);
    const workingPlanet = demoSnap.bodies.find(
      (b) => b.role === 'planet' && b.status === 'working',
    ) as Body;
    expect(workingPlanet).toBeDefined();

    const animated = planetVisual(uiTokens(), workingPlanet, {
      scale: 'card',
      selected: false,
      reducedMotion: false,
      blockedMoons: [],
      isMoonWaiting: () => false,
      totalMoons: 0,
    });
    const loopNodesAnimated = findNodes(animated, (n) => n.calls.some((c) => c.method === 'loop'));
    expect(loopNodesAnimated.length).toBeGreaterThan(0);

    const reduced = planetVisual(uiTokens(), workingPlanet, {
      scale: 'card',
      selected: false,
      reducedMotion: true,
      blockedMoons: [],
      isMoonWaiting: () => false,
      totalMoons: 0,
    });
    const loopNodesReduced = findNodes(reduced, (n) => n.calls.some((c) => c.method === 'loop'));
    expect(loopNodesReduced).toHaveLength(0);
  });
});
