/**
 * Behavioral unit tests for the Events view (`views/events/index.ts`, `layout.ts`, and `parts/event-row.ts`).
 */

import { describe, expect, test } from 'bun:test';
import { buildDemoSnapshot } from '../../../../../src/mods/simian-space/model/demo.ts';
import { buildLiveSnapshot } from '../../../../../src/mods/simian-space/model/live/snapshot.ts';
import {
  type EventsModePresentation,
  eventsModePresentation,
} from '../../../../../src/mods/simian-space/model/mode.ts';
import {
  indexSnapshot,
  type SnapshotIndex,
} from '../../../../../src/mods/simian-space/model/select/snapshot-index.ts';
import type {
  EventFilter,
  LiveInput,
  RawSpace,
  RawTerminal,
  SelectionTarget,
  SimianSpaceSnapshot,
} from '../../../../../src/mods/simian-space/model/types.ts';
import {
  collectText,
  findById,
  importMod,
  installKitStandin,
  lastCallArg,
  makeFakeContext,
  type RecordedNode,
} from '../../kit-standin.ts';

await installKitStandin();

const { uiTokens } = await importMod<{ uiTokens: () => Record<string, string> }>('ui/tokens.ts');
const { renderEventsTab } = await importMod<{
  renderEventsTab: (props: {
    t: Record<string, string>;
    index: SnapshotIndex;
    selection: SelectionTarget;
    filterKind: EventFilter;
    presentation: EventsModePresentation;
    nowMs: number;
    handlers: {
      onSelectEvent: (eventId: string, cx: unknown) => void;
      onFilterEventKind: (kind: EventFilter, cx: unknown) => void;
    };
    canvasWidth: number;
    canvasHeight: number;
  }) => RecordedNode;
}>('views/events/index.ts');

const NOW = 1_760_000_000_000;

function makeSpace(overrides: Partial<RawSpace> & { id: string; name: string }): RawSpace {
  return {
    named: true,
    folder: `/work/example-org/${overrides.name.toLowerCase()}`,
    machine: null,
    branch: 'main',
    active: false,
    ...overrides,
  };
}

function makeTerminal(
  overrides: Partial<RawTerminal> & { address: string; name: string },
): RawTerminal {
  return {
    state: 'live',
    template: null,
    title: overrides.name,
    parent: null,
    cwd: '/work/example-org/repo',
    foregroundCwd: '/work/example-org/repo',
    status: 'working',
    app: 'claude',
    statusMessage: null,
    blockedKind: null,
    statusMs: NOW - 15_000,
    programName: 'claude',
    spaceLabel: 'sp-1',
    argv: ['claude'],
    foregroundArgv: ['claude'],
    ...overrides,
  };
}

function makeLiveFleetSnapshot(): SimianSpaceSnapshot {
  const input: LiveInput = {
    machines: [
      { name: null, layout: 'ready' },
      { name: 'node-b', layout: 'ready' },
    ],
    spaces: [
      makeSpace({ id: 'sp-1', name: 'Alpha', machine: null, active: true }),
      makeSpace({ id: 'node-b/sp-2', name: 'Beta', machine: 'node-b' }),
    ],
    agents: [],
    panes: [],
    terminals: [
      makeTerminal({
        address: 't10',
        name: 'Navigator',
        status: 'working',
        statusMessage: 'Running checks',
        spaceLabel: 'sp-1',
      }),
      makeTerminal({
        address: 'node-b/t22',
        name: 'Builder',
        status: 'blocked',
        blockedKind: 'permission',
        statusMessage: 'Approve workspace command?',
        spaceLabel: 'sp-2',
      }),
      makeTerminal({
        address: 't31',
        name: 'Verifier',
        status: 'done',
        statusMessage: 'Suite passed',
        spaceLabel: 'sp-1',
      }),
    ],
  };
  return buildLiveSnapshot(input, NOW);
}

function findNodes(root: RecordedNode, predicate: (node: RecordedNode) => boolean): RecordedNode[] {
  const matches: RecordedNode[] = [];
  const walk = (node: RecordedNode): void => {
    if (predicate(node)) matches.push(node);
    for (const child of node.childNodes) walk(child);
  };
  walk(root);
  return matches;
}

describe('views/events', () => {
  test('renders filter chips, activates the matching chip, falls back to all for unknown filter, and stops propagation on click', () => {
    const t = uiTokens();
    const snap = makeLiveFleetSnapshot();
    const index = indexSnapshot(snap);
    const presentation = eventsModePresentation('live', { hasUnknownStatus: false });
    const clicked: EventFilter[] = [];

    const root = renderEventsTab({
      t,
      index,
      selection: { kind: 'none' },
      filterKind: 'blocked',
      presentation,
      nowMs: NOW,
      handlers: {
        onSelectEvent: () => {},
        onFilterEventKind: (kind) => clicked.push(kind),
      },
      canvasWidth: 1200,
      canvasHeight: 760,
    });

    for (const filter of presentation.filters) {
      const chip = findById(root, `ev-filter-${filter.id}`);
      expect(chip).not.toBeNull();
      expect(lastCallArg(chip as RecordedNode, 'border_color')).toBe(
        filter.id === 'blocked' ? t.cyan : t.hairline,
      );
    }

    // Only the single blocked event is listed when filtered to 'blocked'
    const rows = findNodes(root, (n) => Boolean(n.idName?.startsWith('ev-row-')));
    expect(rows).toHaveLength(1);
    expect(collectText(root)).toContain('1 of 3 shown');

    // Clicking a chip invokes onFilterEventKind and stops propagation
    let stopped = false;
    const workingChip = findById(root, 'ev-filter-working');
    workingChip?.onClick?.(
      {},
      {
        stop_propagation: () => {
          stopped = true;
        },
      },
    );
    expect(stopped).toBe(true);
    expect(clicked).toEqual(['working']);

    // An inapplicable filter kind (for example, a demo-only filter in live mode) falls back to 'all'
    const fallbackRoot = renderEventsTab({
      t,
      index,
      selection: { kind: 'none' },
      filterKind: 'exchange',
      presentation,
      nowMs: NOW,
      handlers: { onSelectEvent: () => {}, onFilterEventKind: () => {} },
      canvasWidth: 1200,
      canvasHeight: 760,
    });
    expect(
      lastCallArg(findById(fallbackRoot, 'ev-filter-all') as RecordedNode, 'border_color'),
    ).toBe(t.cyan);
    expect(findNodes(fallbackRoot, (n) => Boolean(n.idName?.startsWith('ev-row-')))).toHaveLength(
      3,
    );
  });

  test('renders empty state for both filtered-empty and unfiltered-empty live snapshots', () => {
    const t = uiTokens();
    const snap = makeLiveFleetSnapshot();
    const index = indexSnapshot(snap);
    const presentation = eventsModePresentation('live', { hasUnknownStatus: false });

    // Filtered empty: snapshot has events, but none match 'error'
    const filteredEmpty = renderEventsTab({
      t,
      index,
      selection: { kind: 'none' },
      filterKind: 'error',
      presentation,
      nowMs: NOW,
      handlers: { onSelectEvent: () => {}, onFilterEventKind: () => {} },
      canvasWidth: 1200,
      canvasHeight: 760,
    });
    expect(findById(filteredEmpty, 'events-list')).toBeNull();
    expect(collectText(filteredEmpty)).toContain(presentation.emptyListText);
    expect(collectText(filteredEmpty)).toContain('0 of 3 shown');

    // Unfiltered empty live snapshot: zero events total
    const emptySnap = buildLiveSnapshot(
      {
        machines: [{ name: null, layout: 'ready' }],
        spaces: [],
        agents: [],
        panes: [],
        terminals: [],
      },
      NOW,
    );
    const emptyRoot = renderEventsTab({
      t,
      index: indexSnapshot(emptySnap),
      selection: { kind: 'none' },
      filterKind: 'all',
      presentation,
      nowMs: NOW,
      handlers: { onSelectEvent: () => {}, onFilterEventKind: () => {} },
      canvasWidth: 1200,
      canvasHeight: 760,
    });
    expect(findById(emptyRoot, 'events-list')).toBeNull();
    expect(collectText(emptyRoot)).toContain(presentation.emptyListText);
    expect(collectText(emptyRoot)).toContain('0 reported');
  });

  test('switches terminal tag column at the 900 px breakpoint while keeping row height at 74 px', () => {
    const t = uiTokens();
    const baseSnap = makeLiveFleetSnapshot();
    const snap: SimianSpaceSnapshot = {
      ...baseSnap,
      events: [
        ...baseSnap.events,
        {
          id: 'ev-system-note',
          atMs: NOW - 5_000,
          kind: 'transition',
          title: 'Workspace synced',
          detail: 'All hosts reachable',
          bodyId: null,
          systemId: null,
          cardNumber: null,
        },
      ],
    };
    const index = indexSnapshot(snap);
    const presentation = eventsModePresentation('live', { hasUnknownStatus: false });
    const handlers = { onSelectEvent: () => {}, onFilterEventKind: () => {} };

    const compactRoot = renderEventsTab({
      t,
      index,
      selection: { kind: 'none' },
      filterKind: 'all',
      presentation,
      nowMs: NOW,
      handlers,
      canvasWidth: 899,
      canvasHeight: 720,
    });

    const localTerm = findById(compactRoot, 'ev-term-live-ev-planet:t10');
    const remoteTerm = findById(compactRoot, 'ev-term-live-ev-planet:node-b/t22');
    expect(localTerm).not.toBeNull();
    expect(remoteTerm).not.toBeNull();
    expect(collectText(localTerm as RecordedNode)).toEqual(['t10']);
    expect(collectText(remoteTerm as RecordedNode)).toEqual(['t22']);
    expect(findById(compactRoot, 'ev-term-ev-system-note')).toBeNull();

    for (const row of findNodes(compactRoot, (n) => Boolean(n.idName?.startsWith('ev-row-')))) {
      expect(lastCallArg(row, 'h')).toBe(74);
    }

    const wideRoot = renderEventsTab({
      t,
      index,
      selection: { kind: 'none' },
      filterKind: 'all',
      presentation,
      nowMs: NOW,
      handlers,
      canvasWidth: 900,
      canvasHeight: 720,
    });

    expect(findById(wideRoot, 'ev-term-live-ev-planet:t10')).toBeNull();
    expect(findById(wideRoot, 'ev-term-live-ev-planet:node-b/t22')).toBeNull();
    for (const row of findNodes(wideRoot, (n) => Boolean(n.idName?.startsWith('ev-row-')))) {
      expect(lastCallArg(row, 'h')).toBe(74);
    }
  });

  test('highlights the selected event row and stops propagation when a row is clicked', () => {
    const t = uiTokens();
    const snap = makeLiveFleetSnapshot();
    const index = indexSnapshot(snap);
    const presentation = eventsModePresentation('live', { hasUnknownStatus: false });
    const firstEvent = index.eventsDesc[0];
    const secondEvent = index.eventsDesc[1];
    expect(firstEvent).toBeDefined();
    expect(secondEvent).toBeDefined();
    if (!(firstEvent && secondEvent)) return;

    const selectedIds: string[] = [];
    const root = renderEventsTab({
      t,
      index,
      selection: { kind: 'event', eventId: firstEvent.id },
      filterKind: 'all',
      presentation,
      nowMs: NOW,
      handlers: {
        onSelectEvent: (id) => selectedIds.push(id),
        onFilterEventKind: () => {},
      },
      canvasWidth: 1200,
      canvasHeight: 760,
    });

    const selectedRow = findById(root, `ev-row-${firstEvent.id}`);
    const unselectedRow = findById(root, `ev-row-${secondEvent.id}`);
    expect(selectedRow).not.toBeNull();
    expect(unselectedRow).not.toBeNull();

    expect(lastCallArg(selectedRow as RecordedNode, 'bg')).toBe(t.cyanFill);
    expect(lastCallArg(selectedRow as RecordedNode, 'border_color')).toBe(t.cyan);
    expect(lastCallArg(unselectedRow as RecordedNode, 'bg')).toBeUndefined();
    expect(lastCallArg(unselectedRow as RecordedNode, 'border_color')).toBe(t.transparent);

    const listNode = findById(root, 'events-list');
    expect(listNode).not.toBeNull();
    let stopped = false;
    listNode?.onItemClick?.(secondEvent.id, {
      stop_propagation: () => {
        stopped = true;
      },
    });
    expect(stopped).toBe(true);
    expect(selectedIds).toEqual([secondEvent.id]);
  });

  test('renders demo timeline badges and filters across event kinds', () => {
    const t = uiTokens();
    const demoSnap = buildDemoSnapshot(NOW);
    const index = indexSnapshot(demoSnap);
    const presentation = eventsModePresentation('demo', { hasUnknownStatus: false });

    const root = renderEventsTab({
      t,
      index,
      selection: { kind: 'none' },
      filterKind: 'attention',
      presentation,
      nowMs: NOW,
      handlers: { onSelectEvent: () => {}, onFilterEventKind: () => {} },
      canvasWidth: 1280,
      canvasHeight: 800,
    });

    const rows = findNodes(root, (n) => Boolean(n.idName?.startsWith('ev-row-')));
    const expectedAttentionCount = index.eventsDesc.filter((ev) => ev.kind === 'attention').length;
    expect(rows.length).toBe(expectedAttentionCount);
    expect(collectText(root)).toContain('NEEDS YOU');
    expect(collectText(root).join(' ')).toContain(
      'Confirm whether to preserve legacy 36-lane fixture for mismatch tests.',
    );
  });

  test('shows current waiting question, kind fallback, and location fallback at 1440 px and 700 px without leaking onto older events', () => {
    const t = uiTokens();
    const longQuestion =
      'Approve applying the workspace migration script across all four test fixtures before continuing?';
    const liveSnap = buildLiveSnapshot(
      {
        machines: [
          { name: null, layout: 'ready' },
          { name: 'node-b', layout: 'ready' },
        ],
        spaces: [
          makeSpace({ id: 'sp-1', name: 'Alpha', machine: null, active: true }),
          makeSpace({ id: 'node-b/sp-2', name: 'Beta', machine: 'node-b' }),
        ],
        agents: [],
        panes: [],
        terminals: [
          makeTerminal({
            address: 'node-b/t22',
            name: 'Builder',
            status: 'blocked',
            blockedKind: 'permission',
            statusMessage: longQuestion,
            statusMs: NOW - 10_000,
            spaceLabel: 'sp-2',
          }),
          makeTerminal({
            address: 't11',
            name: 'Signer',
            status: 'blocked',
            blockedKind: 'auth',
            statusMessage: null,
            statusMs: NOW - 20_000,
            spaceLabel: 'sp-1',
          }),
          makeTerminal({
            address: 't12',
            name: 'SilentWait',
            status: 'blocked',
            blockedKind: null,
            statusMessage: null,
            statusMs: NOW - 30_000,
            spaceLabel: 'sp-1',
          }),
        ],
      },
      NOW,
    );
    const snapWithOldEvent: SimianSpaceSnapshot = {
      ...liveSnap,
      events: [
        ...liveSnap.events,
        {
          id: 'old-ev-builder',
          atMs: NOW - 180_000,
          kind: 'attention',
          title: 'Builder',
          detail: null,
          bodyId: 'planet:node-b/t22',
          cardNumber: null,
          systemId: 'sys:node-b:sp-2',
        },
      ],
    };
    const index = indexSnapshot(snapWithOldEvent);
    const presentation = eventsModePresentation('live', { hasUnknownStatus: false });
    const handlers = { onSelectEvent: () => {}, onFilterEventKind: () => {} };

    for (const canvasWidth of [1440, 700]) {
      const root = renderEventsTab({
        t,
        index,
        selection: { kind: 'none' },
        filterKind: 'all',
        presentation,
        nowMs: NOW,
        handlers,
        canvasWidth,
        canvasHeight: 760,
      });

      const currentRow = findById(root, 'ev-row-live-ev-planet:node-b/t22') as RecordedNode;
      expect(currentRow).not.toBeNull();
      expect(lastCallArg(currentRow, 'h')).toBe(74);
      expect(collectText(currentRow).join(' ')).toContain(longQuestion);
      expect(collectText(currentRow).join(' ')).toContain('node-b / Beta / node-b/t22');
      const detailTooltips = findNodes(currentRow, (n) => Boolean(n.tooltipText)).map(
        (n) => n.tooltipText ?? '',
      );
      expect(detailTooltips.some((tip) => tip.includes(longQuestion))).toBe(true);
      expect(detailTooltips.some((tip) => tip.includes('node-b / Beta / node-b/t22'))).toBe(true);

      const authRow = findById(root, 'ev-row-live-ev-planet:t11') as RecordedNode;
      expect(authRow).not.toBeNull();
      expect(lastCallArg(authRow, 'h')).toBe(74);
      expect(collectText(authRow).join(' ')).toContain(
        'Asks for a sign-in · This computer / Alpha / t11',
      );

      const silentRow = findById(root, 'ev-row-live-ev-planet:t12') as RecordedNode;
      expect(silentRow).not.toBeNull();
      expect(lastCallArg(silentRow, 'h')).toBe(74);
      expect(collectText(silentRow).join(' ')).toContain('This computer / Alpha / t12');

      // Older attention event for Builder must NOT show Builder's newer question.
      const oldRow = findById(root, 'ev-row-old-ev-builder') as RecordedNode;
      expect(oldRow).not.toBeNull();
      expect(collectText(oldRow).join(' ')).not.toContain(longQuestion);
      expect(collectText(oldRow).join(' ')).toContain('node-b / Beta / node-b/t22');
    }
  });
});

describe('views/events/index: Latest and Activity', () => {
  test('opens with Latest and draws only the chosen view, below the switch', async () => {
    const { renderEventsScreen } =
      await importMod<typeof import('../../../../../src/mods/simian-space/views/events/index.ts')>(
        'views/events/index.ts',
      );
    const { EventsScreenState } = await importMod<
      typeof import('../../../../../src/mods/simian-space/views/events/activity/screen-state.ts')
    >('views/events/activity/screen-state.ts');
    const { div } = await import('gpui-kit');
    const state = new EventsScreenState();
    let drawnAgain = 0;
    const draw = () =>
      renderEventsScreen({
        t: uiTokens() as never,
        kit: {},
        state,
        refresh: () => {
          drawnAgain += 1;
        },
        canvasHeight: 800,
        latest: (height) => div().id('latest-view').h(height),
        activity: (height) => div().id('activity-view').h(height),
      }) as unknown as RecordedNode;
    const first = draw();
    expect(findById(first, 'activity-view')).toBeNull();
    const latest = findById(first, 'latest-view');
    expect(latest === null ? null : lastCallArg(latest, 'h')).toBe(760);
    expect(collectText(first)).toEqual(['Latest', 'Activity']);
    findById(first, 'events-activity')?.onClick?.({} as never, makeFakeContext() as never);
    expect([state.screen, drawnAgain]).toEqual(['activity', 1]);
    const second = draw();
    expect(findById(second, 'activity-view')).not.toBeNull();
    expect(findById(second, 'latest-view')).toBeNull();
  });
});
