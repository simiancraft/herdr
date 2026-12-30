import { describe, expect, test } from 'bun:test';
import type { FactoryLoadState } from '../../../src/mods/spaces-plus/model/factory/load.ts';
import { OFFLINE_LAST_KNOWN_LABEL } from '../../../src/mods/spaces-plus/model/format.ts';
import { buildLiveSnapshot } from '../../../src/mods/spaces-plus/model/live.ts';
import {
  attentionAssistAction,
  bodyActions,
  eventsModePresentation,
  externalUrlAction,
} from '../../../src/mods/spaces-plus/model/mode.ts';
import { type FactoryIndex, indexSnapshot } from '../../../src/mods/spaces-plus/model/select.ts';
import type {
  AttentionItem,
  Body,
  Card,
  Factory,
  LiveInput,
  RawSpace,
  RawTerminal,
  SpacesPlusSnapshot,
  Station,
} from '../../../src/mods/spaces-plus/model/types.ts';
import {
  collectText,
  findById,
  importMod,
  installKitStandin,
  makeFakeInputState,
  type RecordedNode,
} from './kit-standin.ts';

await installKitStandin();

const { uiTokens } = await importMod<{ uiTokens: () => Record<string, string> }>('ui/theme.ts');
const { renderAttentionInspector } = await importMod<{
  renderAttentionInspector: (
    props: Record<string, unknown>,
    items: readonly AttentionItem[],
  ) => RecordedNode;
}>('ui/inspector/attention.ts');
const { renderCardInspector } = await importMod<{
  renderCardInspector: (
    props: Record<string, unknown>,
    factory: Factory,
    factoryIndex: FactoryIndex,
    card: Card,
    fromStation: Station | null,
  ) => RecordedNode;
}>('ui/inspector/card.ts');
const { renderUnclassifiedTray } = await importMod<{
  renderUnclassifiedTray: (
    t: Record<string, string>,
    factory: Factory,
    unclassifiedCards: readonly Card[],
    opts: Record<string, unknown>,
  ) => RecordedNode;
}>('ui/factory/card.ts');
const { renderFactoryCanvas } = await importMod<{
  renderFactoryCanvas: (props: Record<string, unknown>) => RecordedNode;
}>('ui/factory/index.ts');

const NOW = 1_760_000_000_000;

const NOOP_INSPECTOR_HANDLERS = {
  onCloseInspector: () => {},
  onZoomMachine: () => {},
  onZoomSystem: () => {},
  onZoomPlanet: () => {},
  onSelectPlanet: () => {},
  onSelectExchange: () => {},
  onSelectWorkstation: () => {},
  onSelectIssue: () => {},
  onFollowStationExit: () => {},
  onBackToStation: () => {},
  onJumpToIssue: () => {},
  onShowFamily: () => {},
  onPeekAgent: () => {},
  onAssistAgent: () => {},
  onFocusAgent: () => {},
  onTogglePinAgent: () => {},
  onOpenExternalUrl: () => {},
  onToggleExpandedList: () => {},
};

const NOOP_FACTORY_HANDLERS = {
  onSelectStation: () => {},
  onSelectUnclassified: () => {},
  onSelectIssue: () => {},
  onTogglePhase: () => {},
  onFocusPhase: () => {},
  onSelectBranch: () => {},
  onClearFamily: () => {},
  onRefreshBoard: () => {},
  onOpenBoardConfig: () => {},
  onSelectConfigMachine: () => {},
  onSaveBoardConfig: () => {},
  onCancelBoardConfig: () => {},
};

function makeSpace(overrides: Partial<RawSpace> & { id: string; name: string }): RawSpace {
  return {
    named: true,
    folder: '/work/repo',
    machine: null,
    branch: 'main',
    active: false,
    ...overrides,
  };
}

function makeTerminal(overrides: Partial<RawTerminal> & { address: string }): RawTerminal {
  return {
    state: 'live',
    name: null,
    template: null,
    title: null,
    parent: null,
    cwd: '/work/repo',
    foregroundCwd: null,
    status: 'working',
    app: 'claude',
    statusMessage: null,
    blockedKind: null,
    statusMs: NOW - 10_000,
    programName: 'claude',
    spaceLabel: null,
    tabLabel: null,
    argv: [],
    foregroundArgv: [],
    ...overrides,
  };
}

function makeCard(overrides: Partial<Card> & { id: string; title: string }): Card {
  return {
    itemType: 'issue',
    repository: 'example-org/example-repo',
    number: 101,
    kind: 'feature',
    kindSource: 'label',
    stationId: 'station-ready',
    trackerState: 'open',
    discrepancy: null,
    flag: null,
    isParent: false,
    parentRepository: null,
    parentNumber: null,
    childKeys: [],
    childrenReported: 0,
    blockedByKeys: [],
    blockedByTotal: 0,
    waitReason: null,
    placedAtMs: NOW - 60_000,
    seatLabel: null,
    bodyId: null,
    worktreePath: null,
    prNumber: null,
    prUrl: null,
    url: 'https://github.com/example-org/example-repo/issues/101',
    latestEvidence: null,
    ...overrides,
  };
}

function makeFactory(cards: Card[], unclassifiedCardIds: string[] = []): Factory {
  return {
    id: 'fac-1',
    name: 'Example Board',
    repository: 'example-org/example-repo',
    boardLabel: 'Example Board',
    blueprintVersion: 'v1',
    blueprintMismatchNote: null,
    sourceLabel: 'GitHub Projects',
    refreshedAtMs: NOW,
    boardUpdatedAtMs: NOW - 30_000,
    staleError: null,
    lineState: 'unknown',
    pauseReason: null,
    driverLabel: null,
    workforceOccupied: null,
    workforceCapacity: null,
    phases: [
      {
        id: 'phase-work',
        label: 'Work',
        column: 'delivery',
        stationIds: ['station-ready'],
        collapsedByDefault: false,
      },
    ],
    stations: [
      {
        id: 'station-ready',
        code: 'B1',
        label: 'Ready',
        phaseId: 'phase-work',
        column: 'delivery',
        presence: 'board-and-blueprint',
        role: 'work',
        cardIds: cards.filter((c) => c.stationId === 'station-ready').map((c) => c.id),
        oldestPlacedAtMs: NOW - 60_000,
        exits: [],
        metrics: { arrivals: null, departures: null, retries: null, waitingShare: null },
      },
    ],
    cards,
    unclassifiedCardIds,
    decisionCount: 0,
    discrepancyCount: 0,
  };
}

function makeInspectorProps(snapshot: SpacesPlusSnapshot) {
  const idx = indexSnapshot(snapshot);
  return {
    t: uiTokens(),
    snapshot,
    index: idx,
    selection: { kind: 'attention' as const },
    bodyActionsFor: (body: Body) => bodyActions(body, snapshot.mode, false),
    attentionAssistFor: (present: boolean) => attentionAssistAction(present, snapshot.mode, false),
    externalUrlActionFor: (url: string | null) => externalUrlAction(url, snapshot.mode, false),
    eventsPresentation: eventsModePresentation(snapshot.mode, { hasUnknownStatus: false }),
    isZoomed: false,
    nowMs: NOW,
    canvasHeight: 720,
    expandedLists: new Set<string>(),
    laneFilter: '',
    laneSearchInput: makeFakeInputState(),
    inspectorScrollHandle: null,
    laneScrollHandle: null,
    familyKey: null,
    handlers: NOOP_INSPECTOR_HANDLERS,
  };
}

describe('Inspector and Factory views call-site pins (Review 9 step 6)', () => {
  test('U4: Needs you inspector shows "Offline · Last known" only on offline-hosted request cards', () => {
    const input: LiveInput = {
      machines: [
        { name: null, layout: 'ready' },
        { name: 'ash', layout: 'unavailable' },
      ],
      spaces: [makeSpace({ id: 'sp-1', name: 'Alpha', machine: null, active: true })],
      agents: [],
      panes: [],
      terminals: [
        makeTerminal({
          address: 't1',
          name: 'LocalBlocked',
          status: 'blocked',
          blockedKind: 'question',
          statusMessage: 'Local confirm?',
          spaceLabel: 'sp-1',
        }),
        makeTerminal({
          address: 'ash/t2',
          name: 'OfflineHelper',
          parent: 't1',
          status: 'blocked',
          blockedKind: 'permission',
          statusMessage: 'Offline confirm?',
        }),
      ],
    };
    const snap = buildLiveSnapshot(input, NOW);
    const root = renderAttentionInspector(makeInspectorProps(snap), snap.attentionQueue);

    const offlineItem = snap.attentionQueue.find((a) => a.address === 'ash/t2');
    const localItem = snap.attentionQueue.find((a) => a.address === 't1');
    expect(offlineItem).toBeDefined();
    expect(localItem).toBeDefined();
    const offlineCard = findById(root, `needs-item-${offlineItem?.id ?? ''}`);
    const localCard = findById(root, `needs-item-${localItem?.id ?? ''}`);
    expect(offlineCard).not.toBeNull();
    expect(localCard).not.toBeNull();
    expect(collectText(offlineCard as RecordedNode)).toContain(OFFLINE_LAST_KNOWN_LABEL);
    expect(collectText(localCard as RecordedNode)).not.toContain(OFFLINE_LAST_KNOWN_LABEL);
  });

  test('U8: Factory canvas renders #factory-config-notice in every load state and editing state', () => {
    const factory = makeFactory([makeCard({ id: 'c1', title: 'Card 1' })]);
    const snap: SpacesPlusSnapshot = {
      mode: 'live',
      capturedAtMs: NOW,
      machines: [],
      systems: [],
      bodies: [],
      exchanges: [],
      workstations: [],
      attentionQueue: [],
      factories: [factory],
      events: [],
    };
    const idx = indexSnapshot(snap);
    const noticeText =
      'Cannot read data/spaces-plus/board-config.json in your Herdr home. Move it aside, then save your settings again.';
    const baseControls = {
      configuredUrl: 'https://github.com/orgs/example-org/projects/42',
      configuredMachine: null,
      editing: false,
      canCancel: true,
      urlDraft: 'https://github.com/orgs/example-org/projects/42',
      urlInput: makeFakeInputState(),
      machineDraft: null,
      availableMachines: [],
      savingOrLoading: false,
    };

    const cases: Array<{
      label: string;
      loadState: FactoryLoadState;
      controls: typeof baseControls | null;
    }> = [
      { label: 'never-loaded-setup', loadState: { kind: 'never-loaded' }, controls: baseControls },
      { label: 'loading', loadState: { kind: 'loading', previous: null }, controls: baseControls },
      {
        label: 'failed',
        loadState: { kind: 'failed', failure: 'gh failed' },
        controls: baseControls,
      },
      {
        label: 'stale',
        loadState: {
          kind: 'stale',
          current: { factory, fetchedAtMs: NOW - 60_000 },
          failure: 'timeout',
        },
        controls: baseControls,
      },
      {
        label: 'editing',
        loadState: { kind: 'ready', current: { factory, fetchedAtMs: NOW } },
        controls: { ...baseControls, editing: true },
      },
      {
        label: 'ready',
        loadState: { kind: 'ready', current: { factory, fetchedAtMs: NOW } },
        controls: baseControls,
      },
    ];

    for (const c of cases) {
      const root = renderFactoryCanvas({
        t: uiTokens(),
        loadState: c.loadState,
        configNotice: noticeText,
        cacheNotice: null,
        boardConfigControls: c.controls,
        index: idx,
        selection: { kind: 'none' },
        collapsedPhases: new Set(),
        focusedPhaseId: null,
        narrowBranch: 'delivery',
        familyKey: null,
        canvasWidth: 650,
        canvasHeight: 535,
        nowMs: NOW,
        handlers: NOOP_FACTORY_HANDLERS,
      });
      const strip = findById(root, 'factory-config-notice');
      expect(strip, `config notice missing in state ${c.label}`).not.toBeNull();
      expect(collectText(strip as RecordedNode)).toContain(noticeText);
    }
  });

  test('U12: Card inspector shows "No repository" for draft cards and "Not reported" for non-draft cards with missing repo', () => {
    const draftCard = makeCard({
      id: 'draft-1',
      itemType: 'draft',
      repository: null,
      number: null,
      title: 'Draft planning card',
      url: null,
    });
    const missingRepoIssue = makeCard({
      id: 'issue-1',
      itemType: 'issue',
      repository: null,
      number: 55,
      title: 'Issue without repo',
    });
    const factory = makeFactory([draftCard, missingRepoIssue]);
    const snap: SpacesPlusSnapshot = {
      mode: 'live',
      capturedAtMs: NOW,
      machines: [],
      systems: [],
      bodies: [],
      exchanges: [],
      workstations: [],
      attentionQueue: [],
      factories: [factory],
      events: [],
    };
    const props = makeInspectorProps(snap);
    const fIdx = props.index.factoryIndexById.get(factory.id);
    expect(fIdx).toBeDefined();
    if (!fIdx) return;

    const draftRoot = renderCardInspector(props, factory, fIdx, draftCard, null);
    expect(collectText(draftRoot)).toContain('No repository · Ready');
    expect(collectText(draftRoot)).not.toContain('Not reported · Ready');

    const issueRoot = renderCardInspector(props, factory, fIdx, missingRepoIssue, null);
    expect(collectText(issueRoot)).toContain('Not reported · Ready');
    expect(collectText(issueRoot)).not.toContain('No repository · Ready');
  });

  test('U13: Unclassified tray heading uses "Unclassified · 1 card with no matching station" and plural form', () => {
    const c1 = makeCard({ id: 'u1', title: 'Unclassified 1', stationId: null });
    const c2 = makeCard({ id: 'u2', title: 'Unclassified 2', stationId: null });
    const fac = makeFactory([c1, c2], ['u1', 'u2']);

    const oneRoot = renderUnclassifiedTray(uiTokens(), fac, [c1], {
      selected: false,
      selectedCardId: null,
      familyCardIds: null,
      ambiguousNumbers: new Set(),
      handlers: NOOP_FACTORY_HANDLERS,
    });
    expect(collectText(oneRoot)).toContain('Unclassified · 1 card with no matching station');

    const twoRoot = renderUnclassifiedTray(uiTokens(), fac, [c1, c2], {
      selected: false,
      selectedCardId: null,
      familyCardIds: null,
      ambiguousNumbers: new Set(),
      handlers: NOOP_FACTORY_HANDLERS,
    });
    expect(collectText(twoRoot)).toContain('Unclassified · 2 cards with no matching station');
  });

  test('U15: Needs you inspector location line uses placed system machine and separates differing host', () => {
    const input: LiveInput = {
      machines: [
        { name: null, layout: 'ready' },
        { name: 'vps', layout: 'ready' },
      ],
      spaces: [makeSpace({ id: 'sp-1', name: 'Alpha', machine: null, active: true })],
      agents: [],
      panes: [],
      terminals: [
        makeTerminal({ address: 't1', name: 'Lead', status: 'working', spaceLabel: 'sp-1' }),
        makeTerminal({
          address: 'vps/t8',
          name: 'RemoteMoon',
          parent: 't1',
          status: 'blocked',
          blockedKind: 'question',
          statusMessage: 'Keep going?',
        }),
      ],
    };
    const snap = buildLiveSnapshot(input, NOW);
    const root = renderAttentionInspector(makeInspectorProps(snap), snap.attentionQueue);
    const item = snap.attentionQueue.find((a) => a.address === 'vps/t8');
    expect(item).toBeDefined();
    const card = findById(root, `needs-item-${item?.id ?? ''}`);
    expect(card).not.toBeNull();
    expect(collectText(card as RecordedNode)).toContain(
      'This computer / Alpha · parent: Lead · host: vps · vps/t8',
    );
  });
});
