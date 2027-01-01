/**
 * Behavioral UI tests for registered Factory load states and Settings -> Factories registration
 * (`views/factory/index.ts`, `runtime/registration-view.ts`, `main.ts` Enter submit):
 * - Failed first load (`Retry`)
 * - Stale banner with age and failure text, keeping last complete snapshot visible
 * - `"Board is empty"` ready state distinct from failed first load
 * - `#factory-cache-notice` rendering and omission
 * - Header `Refresh` button
 * - Registration form: `Enter` submit and invalid URL inline error
 */

import { afterEach, describe, expect, test } from 'bun:test';
import { buildDemoSnapshot } from '../../../../../src/mods/simian-space/model/demo.ts';
import type { FactoryLoadState } from '../../../../../src/mods/simian-space/model/factory/load.ts';
import { defaultCollapsedPhases } from '../../../../../src/mods/simian-space/model/factory/routes.ts';
import { indexSnapshot } from '../../../../../src/mods/simian-space/model/select/snapshot-index.ts';
import type { Factory } from '../../../../../src/mods/simian-space/model/types.ts';
import { findNodes, hasCall } from '../../../../drawn-tree.ts';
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
  signsOf,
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
const { renderFactoryCanvas } = await importMod<{
  renderFactoryCanvas: (props: Record<string, unknown>) => RecordedNode;
}>('views/factory/index.ts');

const NOW = 1_760_000_000_000;
const FAKE_CX = { stop_propagation: () => {} };

function makeHandlers() {
  const calls: string[] = [];
  const handlers = {
    onTogglePhase: (id: string) => calls.push(`toggle-phase:${id}`),
    onFocusPhase: (id: string) => calls.push(`focus-phase:${id}`),
    onSelectBranch: (b: string) => calls.push(`branch:${b}`),
    onSelectStation: (_f: string, s: string) => calls.push(`station:${s}`),
    onSelectIssue: (_f: string, c: string) => calls.push(`card:${c}`),
    onSelectUnclassified: () => calls.push('unclassified'),
    onClearFamily: () => calls.push('clear-family'),
    onRefreshBoard: () => calls.push('refresh'),
  };
  return { calls, handlers };
}

describe('Registered Factory load states and registration form', () => {
  const demoSnap = buildDemoSnapshot(NOW);
  const demoIdx = indexSnapshot(demoSnap);
  const demoFac = demoSnap.factories[0] as Factory;

  function makeCanvasProps(
    loadState: FactoryLoadState,
    overrides: Record<string, unknown> = {},
  ): Record<string, unknown> {
    return {
      t: uiTokens(),
      loadState,
      registered: true,
      configNotice: null,
      cacheNotice: null,
      index: demoIdx,
      selection: { kind: 'none' },
      collapsedPhases: defaultCollapsedPhases(demoFac),
      focusedPhaseId: null,
      narrowBranch: 'delivery',
      family: null,
      canvasWidth: 1280,
      canvasHeight: 760,
      nowMs: NOW,
      handlers: makeHandlers().handlers,
      ...overrides,
    };
  }

  test('neutral phase frames separate open decisions from the total and omit zero', () => {
    const t = uiTokens();
    const render = (factory: Factory) =>
      renderFactoryCanvas(
        makeCanvasProps(
          { kind: 'ready', current: { factory, fetchedAtMs: NOW } },
          { index: indexSnapshot({ ...demoSnap, factories: [factory] }), t },
        ),
      );
    const root = render(demoFac);
    function frame(node: RecordedNode, id: string): RecordedNode | undefined {
      if (node.childNodes.some((c) => c.idName === id)) return node;
      for (const child of node.childNodes) {
        const found = frame(child, id);
        if (found) return found;
      }
    }
    for (const phase of ['human', 'waits', 'parked']) {
      const box = frame(root, `phase-header-phase-${phase}`);
      if (!box) throw new Error(phase);
      expect(lastCallArg(box, 'border_color')).toBe(t.borderStrong);
    }
    const parked = findById(root, 'station-P1') as RecordedNode;
    expect(collectText(parked)).toContain('7 cards · 5 open');
    const header = findById(root, 'phase-header-phase-human') as RecordedNode;
    // One number where both are the same, so that the name of the phase keeps its room.
    expect(collectText(header)).toEqual(['HUMAN DECISIONS', 'Exits', '5 to decide']);
    const closed = render({
      ...demoFac,
      cards: demoFac.cards.map((c) => ({ ...c, trackerState: 'closed' as const })),
    });
    expect(collectText(closed).join(' ')).not.toContain('to decide');
  });

  test('a narrow page leaves the names whole: counts drop their words, and tooltips keep them', () => {
    const root = renderFactoryCanvas(
      makeCanvasProps(
        { kind: 'ready', current: { factory: demoFac, fetchedAtMs: NOW } },
        { canvasWidth: 286, narrowBranch: 'decisions' },
      ),
    );
    const human = findById(root, 'phase-header-phase-human') as RecordedNode;
    expect(collectText(human)).toEqual(['HUMAN DECISIONS', '5']);
    const exits = findById(root, 'phase-focus-phase-human') as RecordedNode;
    expect(lastCallArg(exits, 'accessibility_label')).toBe('Exits');
    expect(exits.tooltipText).toBe('Show all outgoing routes from Human Decisions');
    expect(human.tooltipText).toBe('Human Decisions');
    expect(findNodes(human, (n) => n.tooltipText === '5 to decide')).toHaveLength(1);
    expect(collectText(findById(root, 'station-P1') as RecordedNode)).toContain('5 of 7 open');
    // One drawing of a kind stays; how many more there are goes before it.
    const needs = findById(root, 'station-H1') as RecordedNode;
    expect(collectText(needs)).toEqual(['H1', 'Needs decision', '3']);
    expect(signsOf(needs)).toContain('kind-');
  });

  test('the button for exits keeps its word wherever the heading stands whole beside it', () => {
    const texts = (canvasWidth: number, phase: string) => {
      const root = renderFactoryCanvas(
        makeCanvasProps(
          { kind: 'ready', current: { factory: demoFac, fetchedAtMs: NOW } },
          { canvasWidth, narrowBranch: 'decisions' },
        ),
      );
      return collectText(findById(root, `phase-header-phase-${phase}`) as RecordedNode);
    };
    // The same box: a short heading leaves the word its room, and a long one takes it.
    expect(texts(286, 'parked')).toEqual(['PARKED HOLDS', 'Exits', '7']);
    expect(texts(286, 'human')).toEqual(['HUMAN DECISIONS', '5']);
    // A wider box whose count is still short.
    expect(texts(310, 'human')).toEqual(['HUMAN DECISIONS', 'Exits', '5']);
  });

  test('keep overview counts during the first read and failure, then leave without stale cards', () => {
    const { calls, handlers } = makeHandlers();
    const summaryFactory = {
      ...demoFac,
      refreshedAtMs: NOW - 12000,
      stations: [],
      phases: [],
      cards: [],
      summary: {
        open: 7,
        review: 0,
        unknown: 0,
        phases: { Ready: 7 },
        statuses: { '🟢 Ready': 7 },
      },
    };
    const loading = { kind: 'loading', previous: null } as const;
    const props = { summaryFactory, handlers };
    const slow = renderFactoryCanvas(makeCanvasProps(loading, props));
    expect(collectText(slow)).toContain('7');
    expect(collectText(slow).join(' ')).toContain('reading cards');
    expect(findById(slow, 'preview-status-B1')).not.toBeNull();
    const mixed = renderFactoryCanvas(
      makeCanvasProps(loading, {
        ...props,
        summaryFactory: {
          ...summaryFactory,
          summary: {
            open: 7,
            review: 2,
            unknown: 0,
            phases: { Human: 7 },
            statuses: { 'Needs decision': 3, Parked: 6 },
          },
        },
      }),
    );
    const header = findById(mixed, 'preview-phase-human') as RecordedNode;
    expect(
      collectText(header.childNodes[0]?.childNodes.at(-1) as RecordedNode).join(' '),
    ).toContain('2 of 9 to decide');
    const failed = renderFactoryCanvas(
      makeCanvasProps({ kind: 'failed', failure: 'Read timed out' }, props),
    );
    expect(collectText(failed)).toContain('7');
    expect(collectText(failed).join(' ')).toContain('Read timed out');
    findById(failed, 'preview-retry')?.onClick?.({}, FAKE_CX);
    expect(calls).toEqual(['refresh']);
    expect(
      findById(
        renderFactoryCanvas(makeCanvasProps(loading, { summaryFactory: null })),
        'factory-preview',
      ),
    ).toBeNull();
  });
  test('failed first load shows failure text and Retry button wired to handler', () => {
    const { calls, handlers } = makeHandlers();
    const root = renderFactoryCanvas(
      makeCanvasProps(
        { kind: 'failed', failure: 'gh is not authenticated on this machine.' },
        { handlers },
      ),
    );
    const text = collectText(root).join(' ');
    expect(text).toContain('Could not load factory board');
    expect(text).toContain('gh is not authenticated on this machine.');
    expect(text).not.toContain('Board is empty');
    expect(text).not.toContain('Board settings');

    const retryBtn = findById(root, 'factory-failed-retry') as RecordedNode;
    expect(retryBtn).not.toBeNull();
    expect(findById(root, 'factory-failed-config')).toBeNull();
    expect(collectText(retryBtn)).toEqual(['Retry']);

    retryBtn.onClick?.({}, FAKE_CX);
    expect(calls).toEqual(['refresh']);
  });

  test('stale state shows failure reason, snapshot age, Retry, and keeps last complete board visible', () => {
    const { calls, handlers } = makeHandlers();
    const root = renderFactoryCanvas(
      makeCanvasProps(
        {
          kind: 'stale',
          current: { factory: demoFac, fetchedAtMs: NOW - 12 * 60_000 },
          failure: 'GitHub rate limit exceeded',
        },
        { handlers },
      ),
    );
    const text = collectText(root).join(' ');
    expect(text).toContain('Refresh failed: GitHub rate limit exceeded');
    expect(text).toContain('Showing last complete snapshot (12m ago)');
    expect(text).toContain('Production flow');

    const retryBtn = findById(root, 'factory-stale-retry') as RecordedNode;
    expect(retryBtn).not.toBeNull();
    expect(findById(root, 'factory-stale-config')).toBeNull();
    retryBtn.onClick?.({}, FAKE_CX);
    expect(calls).toEqual(['refresh']);
  });

  test('ready empty board shows "Board is empty" distinct from failed load and wires Refresh', () => {
    const emptyFactory: Factory = {
      ...demoFac,
      stations: [],
      cards: [],
      phases: [],
      unclassifiedCardIds: [],
      decisionCount: 0,
      discrepancyCount: 0,
    };
    const { calls, handlers } = makeHandlers();
    const root = renderFactoryCanvas(
      makeCanvasProps(
        { kind: 'ready', current: { factory: emptyFactory, fetchedAtMs: NOW - 60_000 } },
        { handlers },
      ),
    );
    const text = collectText(root).join(' ');
    expect(text).toContain('Board is empty');
    expect(text).not.toContain('Could not load factory board');
    expect(findById(root, 'factory-empty-config')).toBeNull();

    findById(root, 'factory-empty-refresh')?.onClick?.({}, FAKE_CX);
    expect(calls).toEqual(['refresh']);
  });

  test('renders #factory-cache-notice when present (omitted when null) and wires header Refresh button', () => {
    const { calls, handlers } = makeHandlers();
    const noticeText = 'Could not save the board cache this time. Live refreshes still work.';
    const withNotice = renderFactoryCanvas(
      makeCanvasProps(
        { kind: 'ready', current: { factory: demoFac, fetchedAtMs: NOW } },
        { cacheNotice: noticeText, handlers },
      ),
    );
    const noticeNode = findById(withNotice, 'factory-cache-notice');
    expect(noticeNode).not.toBeNull();
    expect(collectText(noticeNode as RecordedNode).join(' ')).toContain(noticeText);

    const refreshBtn = findById(withNotice, 'factory-header-refresh') as RecordedNode;
    expect(refreshBtn).not.toBeNull();
    expect(findById(withNotice, 'factory-header-config')).toBeNull();

    // In a narrow window the words beside the button wrap instead of running out of it.
    const toolbar = findNodes(withNotice, (node) => node.childNodes.includes(refreshBtn))[0];
    expect(hasCall(toolbar as RecordedNode, 'max_w_full')).toBe(true);
    expect(hasCall(toolbar?.childNodes[0] as RecordedNode, 'whitespace_normal')).toBe(true);
    refreshBtn.onClick?.({}, FAKE_CX);
    expect(calls).toEqual(['refresh']);

    const withoutNotice = renderFactoryCanvas(
      makeCanvasProps(
        { kind: 'ready', current: { factory: demoFac, fetchedAtMs: NOW } },
        { cacheNotice: null },
      ),
    );
    expect(findById(withoutNotice, 'factory-cache-notice')).toBeNull();
  });

  test('Enter submit on boardUrlInput in SimianSpace keeps error on invalid URL and saves & loads on valid URL', async () => {
    resetHerdrMock();
    const writes: Array<{ path: string; text: string }> = [];
    const execCalls: Array<{ cmd: string; args: unknown }> = [];
    herdrMock.readTextFile = () => Promise.resolve(null);
    herdrMock.writeTextFile = (path: string, text: string) => {
      writes.push({ path, text });
      return Promise.resolve(null);
    };
    herdrMock.exec = (cmd: unknown, args?: unknown) => {
      execCalls.push({ cmd: String(cmd), args });
      return Promise.resolve({
        code: 0,
        stdout: JSON.stringify({
          data: {
            organization: {
              projectV2: {
                title: 'Submitted Board',
                url: 'https://github.com/orgs/example/projects/9',
                updatedAt: '2026-01-01T00:00:00Z',
                fields: { nodes: [] },
                items: {
                  totalCount: 0,
                  pageInfo: { hasNextPage: false, endCursor: null },
                  nodes: [],
                },
              },
            },
          },
        }),
        stderr: '',
      });
    };

    const cx = makeFakeContext();
    const view = new SimianSpace();
    view.init({}, cx);
    try {
      await new Promise((r) => setTimeout(r, 0));
      let root = view.render();
      findById(root, 'nav-factories')?.onClick?.({ click_count: 1 }, cx);
      root = view.render();
      expect(findById(root, 'registration-pending')).toBeNull();
      expect(findById(root, 'registration-welcome')).not.toBeNull();
      expect(collectText(root)).toContain(
        'A factory reads a GitHub Projects board; Simian Space only writes when you press Create board in Settings.',
      );
      expect(collectText(root)).toContain('Add factory');
      findById(root, 'registration-open')?.onClick?.({ click_count: 1 }, cx);
      await new Promise((r) => setTimeout(r, 0));
      expect(findById(view.render(), 'registration-field')).not.toBeNull();
      const machine = findById(view.render(), 'registration-machine-0') as RecordedNode;
      expect(lastCallArg(machine, 'bg')).toBe(uiTokens().cyanFill);
      expect(lastCallArg(machine, 'accessibility_label')).toBe('This machine, in use');
      const boardInput = inputMock.created.find((i) => i.placeholder.includes('github.com'));
      expect(boardInput).toBeDefined();

      // Invalid URL + Enter submit: stays on settings form with error, no save/fetch
      boardInput?.set_value('http://not-github.example/invalid');
      boardInput?.emit('change', {}, cx);
      boardInput?.emit('submit', {}, cx);
      await new Promise((r) => setTimeout(r, 0));
      root = view.render();
      expect(collectText(root).join(' ')).toContain(
        'Enter a GitHub project URL or repository (owner/repo)',
      );
      expect(writes).toHaveLength(0);
      expect(execCalls).toHaveLength(0);

      // Valid URL + Enter submit: writes factories.json, blurs input, refocuses root, and fetches board
      focusMock.focused = false;
      boardInput?.set_value('https://github.com/orgs/example/projects/9');
      boardInput?.emit('change', {}, cx);
      boardInput?.emit('submit', {}, cx);
      await new Promise((r) => setTimeout(r, 0));

      expect(
        writes.some((w) => w.path.endsWith('factories.json') && w.text.includes('projects/9')),
      ).toBe(true);
      expect(boardInput?.blurCalls).toBeGreaterThan(0);
      expect(focusMock.focused).toBe(true);
      expect(execCalls.some((c) => c.cmd === 'gh')).toBe(true);
    } finally {
      view.close(cx);
      resetHerdrMock();
    }
  });
});

afterEach(() => {
  resetHerdrMock();
});

test('paused registrations offer a route to Resume instead of a first board', async () => {
  const { LiveFactories } = await importMod<{
    LiveFactories: new () => { update(entries: unknown[]): void; allPaused: boolean };
  }>('runtime/live-factories.ts');
  const { renderRegistration } = await importMod<{
    renderRegistration: (...args: unknown[]) => RecordedNode;
  }>('runtime/registration-view.ts');
  const live = new LiveFactories();
  live.update([]);
  expect(live.allPaused).toBe(false);
  live.update([
    {
      id: 'f-test',
      machine: null,
      name: 'Test',
      url: 'https://github.com/orgs/example/projects/2',
      paused: true,
    },
  ]);
  expect(live.allPaused).toBe(true);
  let opened = false;
  const root = renderRegistration(
    uiTokens(),
    live,
    buildDemoSnapshot(12000),
    null,
    undefined,
    () => {},
    12000,
    () => {
      opened = true;
    },
  );
  expect(collectText(root)).toContain('All factories are paused');
  expect(collectText(root)).not.toContain('Add factory');
  findById(root, 'registration-open')?.onClick?.({ click_count: 1 }, makeFakeContext());
  expect(opened).toBe(true);
});

test('a damaged register blocks setup and retries in place without writing', async () => {
  resetHerdrMock();
  const entry = {
    id: 'bad',
    name: 'Saved factory',
    url: 'https://github.com/orgs/example/projects/1',
    machine: null,
    paused: true,
  };
  const writes: string[] = [];
  herdrMock.readTextFile = (path) =>
    Promise.resolve(
      path.endsWith('factories.json') ? JSON.stringify({ version: 1, entries: [entry] }) : null,
    );
  herdrMock.writeTextFile = (path) => {
    writes.push(path);
    return Promise.resolve(null);
  };
  const cx = makeFakeContext();
  const view = new SimianSpace();
  view.init({}, cx);
  const settle = () => new Promise((r) => setTimeout(r, 0));
  try {
    await settle();
    findById(view.render(), 'nav-factories')?.onClick?.({ click_count: 1 }, cx);
    await settle();
    const broken = view.render();
    expect(findById(broken, 'registration-open')).toBeNull();
    expect(collectText(broken).join(' ')).toContain('data/simian-space/factories.json');
    entry.id = 'f-repaired';
    findById(broken, 'registration-retry')?.onClick?.({ click_count: 1 }, cx);
    await settle();
    const recovered = view.render();
    expect(collectText(recovered)).toContain('All factories are paused');
    expect(findById(recovered, 'registration-error')).toBeNull();
    entry.id = 'bad';
    findById(recovered, 'registration-open')?.onClick?.({ click_count: 1 }, cx);
    await settle();
    const settings = view.render();
    expect(findById(settings, 'registration-field')).toBeNull();
    expect(collectText(settings).join(' ')).toContain('Cannot read the factory register');
    entry.id = 'f-repaired';
    findById(settings, 'registration-retry')?.onClick?.({ click_count: 1 }, cx);
    await settle();
    expect(collectText(view.render())).toContain('Saved factory');
    expect(writes.some((path) => path.endsWith('factories.json'))).toBe(false);
  } finally {
    view.close(cx);
    resetHerdrMock();
  }
});
