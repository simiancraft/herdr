import { describe, expect, test } from 'bun:test';
import {
  attentionTerminalAction,
  bodyActions,
  externalUrlAction,
} from '../../../../../src/mods/simian-space/model/actions.ts';
import { issueMarkdown } from '../../../../../src/mods/simian-space/model/factory/issue.ts';
import {
  STATION_EXIT_ROW_GAP_H,
  STATION_EXIT_ROW_H,
  STATION_EXITS_HEADER_GAP_H,
  STATION_EXITS_HEADER_H,
  STATION_METRICS_ROW_H,
  STATION_PRESENCE_NOTE_BODY_H,
  STATION_PRESENCE_NOTE_BODY_LINE_H,
  STATION_PRESENCE_NOTE_GAP_H,
  STATION_PRESENCE_NOTE_H,
  STATION_PRESENCE_NOTE_PAD_Y,
  STATION_PRESENCE_NOTE_TITLE_H,
  STATION_SUMMARY_BLOCK_GAP,
  STATION_SUMMARY_DIVIDER_H,
  STATION_SUMMARY_PAD_Y,
  STATION_UNAVAILABLE_GAP_H,
  STATION_UNAVAILABLE_LINE_H,
} from '../../../../../src/mods/simian-space/model/factory/layout.ts';
import type { FactoryLoadState } from '../../../../../src/mods/simian-space/model/factory/load.ts';
import { defaultCollapsedPhases } from '../../../../../src/mods/simian-space/model/factory/routes.ts';
import { computeFamily } from '../../../../../src/mods/simian-space/model/family.ts';
import { UNAVAILABLE_LAST_KNOWN_LABEL } from '../../../../../src/mods/simian-space/model/format/fleet.ts';
import { buildLiveSnapshot } from '../../../../../src/mods/simian-space/model/live/snapshot.ts';
import {
  eventsModePresentation,
  shellModePresentation,
} from '../../../../../src/mods/simian-space/model/mode.ts';
import type { FactoryIndex } from '../../../../../src/mods/simian-space/model/select/snapshot-index.ts';
import { indexSnapshot } from '../../../../../src/mods/simian-space/model/select/snapshot-index.ts';
import type {
  AttentionItem,
  Body,
  Card,
  Factory,
  LiveInput,
  Machine,
  SimianSpaceSnapshot,
  Station,
  System,
  TimelineEvent,
  WorkstationItem,
} from '../../../../../src/mods/simian-space/model/types.ts';
import { repoCrew } from '../../invented-crew.ts';
import {
  collectText,
  findById,
  importMod,
  installKitStandin,
  lastCallArg,
  makeFakeInputState,
  type RecordedNode,
  signsOf,
} from '../../kit-standin.ts';

await installKitStandin();

const { uiTokens } = await importMod<{ uiTokens: () => Record<string, string> }>('ui/tokens.ts');
const { renderAttentionInspector } = await importMod<{
  renderAttentionInspector: (
    props: Record<string, unknown>,
    items: readonly AttentionItem[],
  ) => RecordedNode;
}>('views/inspector/subjects/attention.ts');
const { renderCardInspector } = await importMod<{
  renderCardInspector: (
    props: Record<string, unknown>,
    factory: Factory,
    factoryIndex: FactoryIndex,
    card: Card,
    fromStation: Station | null,
  ) => RecordedNode;
}>('views/inspector/subjects/card.ts');
const { renderInlineCardGlyphs } = await importMod<{
  renderInlineCardGlyphs: (
    t: Record<string, string>,
    factoryId: string,
    stationId: string,
    shown: readonly Card[],
    remainder: number,
    opts: Record<string, unknown>,
  ) => RecordedNode;
}>('views/factory/stations/inline-glyphs.ts');
const { renderUnclassifiedTray } = await importMod<{
  renderUnclassifiedTray: (
    t: Record<string, string>,
    factory: Factory,
    unclassifiedCards: readonly Card[],
    opts: Record<string, unknown>,
  ) => RecordedNode;
}>('views/factory/stations/unclassified-tray.ts');
const { renderStationInspector } = await importMod<{
  renderStationInspector: (
    props: Record<string, unknown>,
    factory: Factory,
    factoryIndex: FactoryIndex,
    station: Station | null,
    allLaneCards: readonly Card[],
    isUnclassified: boolean,
  ) => RecordedNode;
}>('views/inspector/subjects/station.ts');
const { renderFactoryCanvas } = await importMod<{
  renderFactoryCanvas: (props: Record<string, unknown>) => RecordedNode;
}>('views/factory/index.ts');
const { renderBodyInspector } = await importMod<{
  renderBodyInspector: (props: Record<string, unknown>, planet: Body) => RecordedNode;
}>('views/inspector/subjects/body.ts');
const { renderGalaxyScale } = await importMod<{
  renderGalaxyScale: (props: Record<string, unknown>) => RecordedNode;
}>('views/universe/galaxy.ts');
const { renderSystemScale } = await importMod<{
  renderSystemScale: (props: Record<string, unknown>) => RecordedNode;
}>('views/universe/system.ts');
const { renderSystemDemoDock } = await importMod<{
  renderSystemDemoDock: (props: Record<string, unknown>) => RecordedNode;
}>('views/universe/dock/index.ts');
const { renderSystemInspector } = await importMod<{
  renderSystemInspector: (props: Record<string, unknown>, sys: System) => RecordedNode;
}>('views/inspector/subjects/system.ts');
const { renderMachineInspector } = await importMod<{
  renderMachineInspector: (props: Record<string, unknown>, machine: Machine) => RecordedNode;
}>('views/inspector/subjects/machine.ts');
const { renderLeftRail } = await importMod<{
  renderLeftRail: (props: Record<string, unknown>) => RecordedNode;
}>('views/shell/rail.ts');
const { renderEventInspector } = await importMod<{
  renderEventInspector: (props: Record<string, unknown>, ev: TimelineEvent) => RecordedNode;
}>('views/inspector/subjects/event.ts');
const { renderWorkstationInspector } = await importMod<{
  renderWorkstationInspector: (props: Record<string, unknown>, ws: WorkstationItem) => RecordedNode;
}>('views/inspector/subjects/workstation.ts');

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
  onStepStationExits: () => {},
  onBackToStation: () => {},
  onJumpToIssue: () => {},
  onShowFamily: () => {},
  onOpenTerminal: () => {},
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
};

const { makeSpace, makeTerminal } = repoCrew;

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

function makeInspectorProps(snapshot: SimianSpaceSnapshot) {
  const idx = indexSnapshot(snapshot);
  return {
    t: uiTokens(),
    snapshot,
    index: idx,
    selection: { kind: 'attention' as const },
    bodyActionsFor: (body: Body) => bodyActions(body, snapshot.mode, false),
    attentionTerminalFor: (body: Body | undefined) =>
      attentionTerminalAction(body !== undefined, snapshot.mode, false),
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
    family: null,
    handlers: NOOP_INSPECTOR_HANDLERS,
  };
}

describe('Inspector and Factory views', () => {
  test('Needs you inspector shows "Unavailable · Last known" only on unavailable-hosted request cards', () => {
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
          name: 'UnavailableHelper',
          parent: 't1',
          status: 'blocked',
          blockedKind: 'permission',
          statusMessage: 'Unavailable confirm?',
        }),
      ],
    };
    const snap = buildLiveSnapshot(input, NOW);
    const root = renderAttentionInspector(makeInspectorProps(snap), snap.attentionQueue);

    const unavailableItem = snap.attentionQueue.find((a) => a.address === 'ash/t2');
    const localItem = snap.attentionQueue.find((a) => a.address === 't1');
    expect(unavailableItem).toBeDefined();
    expect(localItem).toBeDefined();
    const unavailableCard = findById(root, `needs-item-${unavailableItem?.id ?? ''}`);
    const localCard = findById(root, `needs-item-${localItem?.id ?? ''}`);
    expect(unavailableCard).not.toBeNull();
    expect(localCard).not.toBeNull();
    expect(collectText(unavailableCard as RecordedNode)).toContain(UNAVAILABLE_LAST_KNOWN_LABEL);
    expect(collectText(localCard as RecordedNode)).not.toContain(UNAVAILABLE_LAST_KNOWN_LABEL);

    const names = (card: RecordedNode | null) => card?.childNodes[0]?.childNodes[0]?.childNodes[0];
    const moonMark = names(unavailableCard)?.childNodes[0];
    expect(moonMark?.kind).toBe('svg');
    expect(lastCallArg(moonMark as RecordedNode, 'accessibility_label')).toBe('Moon');
    expect(collectText(unavailableCard as RecordedNode)).toContain('UnavailableHelper');
    expect(names(localCard)?.childNodes).toHaveLength(0);
  });

  test('Factory canvas renders #factory-config-notice in every load state', () => {
    const factory = makeFactory([makeCard({ id: 'c1', title: 'Card 1' })]);
    const snap: SimianSpaceSnapshot = {
      mode: 'live',
      registered: true,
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
    const noticeText = 'Cannot read the factory register. Saved boards have been left in place.';

    const cases: Array<{
      label: string;
      loadState: FactoryLoadState;
    }> = [
      { label: 'never-loaded', loadState: { kind: 'never-loaded' } },
      { label: 'loading', loadState: { kind: 'loading', previous: null } },
      { label: 'failed', loadState: { kind: 'failed', failure: 'gh failed' } },
      {
        label: 'stale',
        loadState: {
          kind: 'stale',
          current: { factory, fetchedAtMs: NOW - 60_000 },
          failure: 'timeout',
        },
      },
      {
        label: 'ready',
        loadState: { kind: 'ready', current: { factory, fetchedAtMs: NOW } },
      },
    ];

    for (const c of cases) {
      const root = renderFactoryCanvas({
        t: uiTokens(),
        loadState: c.loadState,
        registered: true,
        configNotice: noticeText,
        cacheNotice: null,
        index: idx,
        selection: { kind: 'none' },
        collapsedPhases: new Set(),
        focusedPhaseId: null,
        narrowBranch: 'delivery',
        family: null,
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

  test('Card inspector shows "No repository" for draft cards and "Not reported" for non-draft cards with missing repo', () => {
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
    const snap: SimianSpaceSnapshot = {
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
    const draftRepoNode = findById(draftRoot, 'insp-card-repo-draft-1');
    expect(draftRepoNode).not.toBeNull();
    expect(collectText(draftRepoNode as RecordedNode)).toEqual(['No repository']);
    expect(draftRepoNode?.tooltipText).toBeNull();
    expect(
      collectText(findById(draftRoot, 'insp-card-station-sub-draft-1') as RecordedNode),
    ).toEqual(['Ready']);
    expect(collectText(draftRoot)).not.toContain('Not reported');

    const issueRoot = renderCardInspector(props, factory, fIdx, missingRepoIssue, null);
    const issueRepoNode = findById(issueRoot, 'insp-card-repo-issue-1');
    expect(issueRepoNode).not.toBeNull();
    expect(collectText(issueRepoNode as RecordedNode)).toEqual(['Not reported']);
    expect(issueRepoNode?.tooltipText).toBeNull();
    expect(
      collectText(findById(issueRoot, 'insp-card-station-sub-issue-1') as RecordedNode),
    ).toEqual(['Ready']);
    expect(collectText(issueRoot)).not.toContain('No repository');
  });

  test('Card inspector reddens only what failed, and names a required action beside it', () => {
    const t = uiTokens();
    const card = makeCard({ id: 'issue-41', number: 41, title: 'Keep the lamp lit in fog' });
    const factory = makeFactory([card]);
    const props = makeInspectorProps({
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
    });
    const fIdx = props.index.factoryIndexById.get(factory.id);
    if (!fIdx) throw new Error('the factory has no index');
    const pull = (number: number, failures: number, actions = 0) => ({
      number,
      title: `Pull request ${number}`,
      state: 'OPEN',
      checks: [],
      failures,
      actions,
    });
    const reading = {
      factoryId: factory.id,
      cardId: card.id,
      repository: card.repository,
      number: 41,
      kind: 'ready',
      detail: {
        title: card.title,
        state: 'OPEN',
        body: '',
        labels: [],
        comments: [],
        partial: false,
        pulls: [pull(52, 1), pull(53, 0), pull(54, 0, 1), pull(55, 1, 2)],
      },
    };
    const root = renderCardInspector({ ...props, issue: reading }, factory, fIdx, card, null);
    const colorOf = (node: RecordedNode, word: string): unknown[] => [
      ...(node.texts.includes(word) ? [lastCallArg(node, 'text_color')] : []),
      ...node.childNodes.flatMap((child) => colorOf(child, word)),
    ];
    expect(colorOf(root, '#52 · 1 failed,')).toEqual([t.error]);
    expect(colorOf(root, '#53,')).toEqual([t.textMuted]);
    expect(colorOf(root, '#54 · 1 needs action,')).toEqual([t.text]);
    expect(colorOf(root, '#55 · 1 failed')).toEqual([t.error]);
    expect(colorOf(root, '· 2 need action')).toEqual([t.text]);
  });

  test('Unclassified tray heading uses "Unclassified · 1 card with no matching station" and plural form', () => {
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

  test('Needs you inspector location line uses placed system machine and separates differing host', () => {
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

  test('Body inspector marks unavailable planet and direct moon as Last known, keeps blockedRequest verbatim with null fallback, and highlights deep waiting moons', () => {
    const rawRequest = '**Approve** write to src/**/a.ts and src/**/b.ts?';
    const input: LiveInput = {
      machines: [
        { name: null, layout: 'ready' },
        { name: 'ash', layout: 'unavailable' },
      ],
      spaces: [makeSpace({ id: 'ash/sp-ash', name: 'AshSys', machine: 'ash' })],
      agents: [],
      panes: [],
      terminals: [
        makeTerminal({
          address: 'ash/t1',
          name: 'UnavailableLead',
          status: 'blocked',
          blockedKind: 'permission',
          statusMessage: rawRequest,
          spaceLabel: 'sp-ash',
        }),
        makeTerminal({
          address: 'ash/t2',
          name: 'UnavailableRelay',
          parent: 'ash/t1',
          status: 'working',
        }),
        makeTerminal({
          address: 't3',
          name: 'DeepBlocked',
          parent: 'ash/t2',
          status: 'blocked',
          blockedKind: 'question',
          statusMessage: null,
        }),
      ],
    };
    const snap = buildLiveSnapshot(input, NOW);
    const props = makeInspectorProps(snap);
    const t = uiTokens();
    const lead = snap.bodies.find((b) => b.address === 'ash/t1');
    const relay = snap.bodies.find((b) => b.address === 'ash/t2');
    const deep = snap.bodies.find((b) => b.address === 't3');
    expect(lead).toBeDefined();
    expect(relay).toBeDefined();
    expect(deep).toBeDefined();
    if (!(lead && relay && deep)) return;

    // Unavailable host badge -> 'Needs you · Last known'; verbatim request; direct moon Last known and deep waiting border
    const leadRoot = renderBodyInspector(props, lead);
    const leadTexts = collectText(leadRoot);
    expect(leadTexts.some((txt) => txt.includes('Needs you · Last known'))).toBe(true);
    expect(leadTexts).toContain(rawRequest);

    const moonRow = findById(leadRoot, `insp-moon-${relay.id}`);
    expect(moonRow).not.toBeNull();
    expect(collectText(moonRow as RecordedNode)).toContain('Last known');
    expect(lastCallArg(moonRow as RecordedNode, 'border_color')).toBe(t.blocked);

    // Null blockedRequest fallback renders 'No message reported'
    const deepRoot = renderBodyInspector(props, deep);
    expect(collectText(deepRoot)).toContain('No message reported');
  });

  test('System inspector marks unavailable-hosted planet as Last known and highlights planets with blocked grandchildren', () => {
    const input: LiveInput = {
      machines: [
        { name: null, layout: 'ready' },
        { name: 'ash', layout: 'unavailable' },
      ],
      spaces: [makeSpace({ id: 'ash/sp-ash', name: 'AshSys', machine: 'ash' })],
      agents: [],
      panes: [],
      terminals: [
        makeTerminal({
          address: 'ash/t1',
          name: 'UnavailableLead',
          status: 'working',
          spaceLabel: 'sp-ash',
        }),
        makeTerminal({ address: 't2', name: 'Relay', parent: 'ash/t1', status: 'working' }),
        makeTerminal({
          address: 't3',
          name: 'Scout',
          parent: 't2',
          status: 'blocked',
          blockedKind: 'question',
          statusMessage: 'Confirm?',
        }),
      ],
    };
    const snap = buildLiveSnapshot(input, NOW);
    const sys = snap.systems.find((s) => s.id === 'sys:ash/sp-ash');
    expect(sys).toBeDefined();
    if (!sys) return;

    const t = uiTokens();
    const root = renderSystemInspector(makeInspectorProps(snap), sys);
    const peerRow = findById(root, 'insp-s-peer-planet:ash/t1');
    expect(peerRow).not.toBeNull();
    expect(collectText(peerRow as RecordedNode)).toContain('Last known');
    expect(lastCallArg(peerRow as RecordedNode, 'border_color')).toBe(t.blocked);
  });

  test('Event inspector keeps event title and detail verbatim via formatEventDisplay', () => {
    const rawTitle = '**Lead** checking `src/**/a.ts` and src/**/b.ts';
    const rawDetail = 'This computer / **Alpha** / `t1`';
    const ev: TimelineEvent = {
      id: 'ev-1',
      atMs: NOW - 5_000,
      kind: 'transition',
      title: rawTitle,
      detail: rawDetail,
      bodyId: null,
      cardNumber: null,
      systemId: null,
    };
    const snap: SimianSpaceSnapshot = {
      mode: 'live',
      capturedAtMs: NOW,
      machines: [],
      systems: [],
      bodies: [],
      exchanges: [],
      workstations: [],
      attentionQueue: [],
      factories: [],
      events: [ev],
    };
    const root = renderEventInspector(makeInspectorProps(snap), ev);
    const texts = collectText(root);
    expect(texts).toContain(rawTitle);
    expect(texts).toContain(rawDetail);

    // Live event with detail: null formats linked body location where drawn
    const liveSnap = buildLiveSnapshot(
      {
        machines: [{ name: null, layout: 'ready' }],
        spaces: [makeSpace({ id: 'sp-1', name: 'Harbor', machine: null, active: true })],
        agents: [],
        panes: [],
        terminals: [
          makeTerminal({
            address: 't7',
            name: 'HarborLead',
            status: 'working',
            spaceLabel: 'sp-1',
          }),
        ],
      },
      NOW,
    );
    const liveEv = liveSnap.events[0];
    expect(liveEv?.detail).toBeNull();
    if (liveEv) {
      const liveRoot = renderEventInspector(makeInspectorProps(liveSnap), liveEv);
      expect(collectText(liveRoot)).toContain('This computer / Harbor / t7');
    }
  });

  test('Event inspector shows full current request verbatim, falls back to kind or location, and omits text on older events', () => {
    const rawQuestion = '**Confirm** deploying migration to staging cluster with 3 replicas?';
    const liveSnap = buildLiveSnapshot(
      {
        machines: [{ name: null, layout: 'ready' }],
        spaces: [makeSpace({ id: 'sp-1', name: 'Harbor', machine: null, active: true })],
        agents: [],
        panes: [],
        terminals: [
          makeTerminal({
            address: 't7',
            name: 'HarborLead',
            status: 'blocked',
            blockedKind: 'question',
            statusMessage: rawQuestion,
            statusMs: NOW - 5_000,
            spaceLabel: 'sp-1',
          }),
          makeTerminal({
            address: 't8',
            name: 'AuthHelper',
            status: 'blocked',
            blockedKind: 'auth',
            statusMessage: null,
            statusMs: NOW - 10_000,
            spaceLabel: 'sp-1',
          }),
        ],
      },
      NOW,
    );

    const leadEv = liveSnap.events.find((e) => e.bodyId === 'planet:t7');
    const authEv = liveSnap.events.find((e) => e.bodyId === 'planet:t8');
    expect(leadEv).toBeDefined();
    expect(authEv).toBeDefined();

    if (leadEv) {
      const root = renderEventInspector(makeInspectorProps(liveSnap), leadEv);
      const reqNode = findById(root, 'ev-inspector-request');
      expect(reqNode).not.toBeNull();
      expect(collectText(reqNode as RecordedNode)).toEqual([rawQuestion]);
      expect(collectText(root)).toContain('This computer / Harbor / t7');

      // Older attention event for the same agent must not get the newer question.
      const olderEv: TimelineEvent = { ...leadEv, id: 'old-lead-ev', atMs: NOW - 90_000 };
      const olderRoot = renderEventInspector(makeInspectorProps(liveSnap), olderEv);
      expect(findById(olderRoot, 'ev-inspector-request')).toBeNull();
      expect(collectText(olderRoot)).not.toContain(rawQuestion);
      expect(collectText(olderRoot)).toContain('This computer / Harbor / t7');
    }

    if (authEv) {
      const authRoot = renderEventInspector(makeInspectorProps(liveSnap), authEv);
      const reqNode = findById(authRoot, 'ev-inspector-request');
      expect(reqNode).not.toBeNull();
      expect(collectText(reqNode as RecordedNode)).toEqual(['Asks for a sign-in']);
      expect(collectText(authRoot)).toContain('This computer / Harbor / t8');
    }
  });

  test('Needs you inspector keeps requestSummary verbatim and uses "No message reported" when null', () => {
    const rawRequest = '**Approve** write to src/**/a.ts and src/**/b.ts?';
    const input: LiveInput = {
      machines: [{ name: null, layout: 'ready' }],
      spaces: [makeSpace({ id: 'sp-1', name: 'Alpha', machine: null, active: true })],
      agents: [],
      panes: [],
      terminals: [
        makeTerminal({
          address: 't1',
          name: 'WithMsg',
          status: 'blocked',
          blockedKind: 'permission',
          statusMessage: rawRequest,
          spaceLabel: 'sp-1',
        }),
        makeTerminal({
          address: 't2',
          name: 'NoMsg',
          status: 'blocked',
          blockedKind: 'question',
          statusMessage: null,
          spaceLabel: 'sp-1',
        }),
      ],
    };
    const snap = buildLiveSnapshot(input, NOW);
    const root = renderAttentionInspector(makeInspectorProps(snap), snap.attentionQueue);
    const texts = collectText(root);
    expect(texts).toContain(rawRequest);
    expect(texts).toContain('No message reported');
  });

  test('Machine inspector renders unavailable Working/Needs you values, mixed tooltip, system activity fallback, and remote helper Last known', () => {
    const input: LiveInput = {
      machines: [
        { name: null, layout: 'ready' },
        { name: 'ash', layout: 'unavailable' },
      ],
      spaces: [
        makeSpace({ id: 'sp-local', name: 'Alpha', machine: null, active: true }),
        makeSpace({ id: 'ash/sp-ash', name: 'AshSys', machine: 'ash' }),
        makeSpace({ id: 'ash/sp-req', name: 'AshReq', machine: 'ash' }),
      ],
      agents: [],
      panes: [],
      terminals: [
        // Local system has 1 live blocked + 1 unavailable-hosted blocked helper -> mixed Needs you (1 of 2)
        makeTerminal({
          address: 't1',
          name: 'LocalBlocked',
          status: 'blocked',
          blockedKind: 'question',
          statusMessage: 'Local?',
          spaceLabel: 'sp-local',
        }),
        makeTerminal({
          address: 'ash/t2',
          name: 'AshHelper',
          parent: 't1',
          status: 'blocked',
          blockedKind: 'permission',
          statusMessage: 'Remote?',
        }),
        // Ash own system sp-ash has 2 unavailable working bodies
        makeTerminal({
          address: 'ash/t3',
          name: 'AshW1',
          status: 'working',
          spaceLabel: 'sp-ash',
        }),
        makeTerminal({
          address: 'ash/t4',
          name: 'AshW2',
          status: 'working',
          spaceLabel: 'sp-ash',
        }),
        // Ash own system sp-req has 1 unavailable blocked body
        makeTerminal({
          address: 'ash/t5',
          name: 'AshBlocked',
          status: 'blocked',
          blockedKind: 'question',
          statusMessage: 'Ash?',
          spaceLabel: 'sp-req',
        }),
      ],
    };
    const snap = buildLiveSnapshot(input, NOW);
    const props = makeInspectorProps(snap);
    const localMachine = snap.machines.find((m) => m.id === 'local:');
    const ashMachine = snap.machines.find((m) => m.id === 'machine:ash');
    expect(localMachine).toBeDefined();
    expect(ashMachine).toBeDefined();
    if (!(localMachine && ashMachine)) return;

    // Unavailable ash machine: all-unavailable Working and Needs you rows, activity fallback, and remote helper Last known
    const ashRoot = renderMachineInspector(props, ashMachine);
    const ashTexts = collectText(ashRoot);
    expect(ashTexts).toContain('2 · Last known'); // Working agents on unavailable machine
    expect(ashTexts).toContain('1 · Last known'); // Needs you (all-unavailable)

    const ashWorkSys = findById(ashRoot, 'insp-m-sys-sys:ash/sp-ash');
    const ashReqSys = findById(ashRoot, 'insp-m-sys-sys:ash/sp-req');
    expect(ashWorkSys).not.toBeNull();
    expect(ashReqSys).not.toBeNull();
    expect(collectText(ashWorkSys as RecordedNode)).toContain('2 working · Last known');
    expect(collectText(ashReqSys as RecordedNode)).toContain('1 needs you · Last known');

    const helper = snap.bodies.find((b) => b.address === 'ash/t2');
    expect(helper).toBeDefined();
    const remoteRow = findById(ashRoot, `insp-m-remote-${helper?.id ?? ''}`);
    expect(remoteRow).not.toBeNull();
    expect(collectText(remoteRow as RecordedNode)).toContain('Last known');

    // Mixed hosts: connected local machine has 1 live and 1 unavailable request -> plain '2' with mixed tooltip
    const localRoot = renderMachineInspector(props, localMachine);
    const needsRow = findById(localRoot, 'insp-machine-needs-local:');
    expect(needsRow).not.toBeNull();
    expect(collectText(needsRow as RecordedNode)).toContain('2');
    expect(collectText(needsRow as RecordedNode)).not.toContain('2 · Last known');
    expect(needsRow?.tooltipText).toBe('1 of 2 requests from unavailable hosts');

    // Zero working agents on unavailable machine still carries '0 · Last known'
    const zeroAshRoot = renderMachineInspector(props, {
      ...ashMachine,
      liveWorkingCount: 0,
      lastKnownWorkingCount: 0,
    });
    expect(collectText(zeroAshRoot)).toContain('0 · Last known');

    // Moons count as agents: a system with moons only reads '2 idle', beside an empty one that reads 'no agents'
    const moonsOnlySys: System = {
      id: 'sys-moons-only',
      machineId: 'local:',
      machineName: 'This computer',
      name: 'MoonsOnly',
      named: true,
      unassigned: false,
      folder: null,
      branch: null,
      active: false,
      planetIds: [],
      moonCount: 2,
      liveWorkingCount: 0,
      lastKnownWorkingCount: 0,
      attentionCount: 0,
      unavailableAttentionCount: 0,
    };
    const emptySys: System = {
      ...moonsOnlySys,
      id: 'sys-truly-empty',
      name: 'TrulyEmpty',
      moonCount: 0,
    };
    const moonsSnap: SimianSpaceSnapshot = {
      ...snap,
      systems: [...snap.systems, moonsOnlySys, emptySys],
      bodies: [
        ...snap.bodies,
        ...['moon-a', 'moon-b'].map((id) => ({
          ...(helper as Body),
          id,
          systemId: moonsOnlySys.id,
          machineId: 'local:',
          status: 'idle' as const,
        })),
      ],
    };
    const moonsRoot = renderMachineInspector(makeInspectorProps(moonsSnap), localMachine);
    const moonsRow = findById(moonsRoot, 'insp-m-sys-sys-moons-only');
    const emptyRow = findById(moonsRoot, 'insp-m-sys-sys-truly-empty');
    expect(moonsRow).not.toBeNull();
    expect(emptyRow).not.toBeNull();
    expect(collectText(moonsRow as RecordedNode)).toContain('2 idle');
    expect(collectText(moonsRow as RecordedNode)).not.toContain('no agents');
    expect(collectText(emptyRow as RecordedNode)).toContain('no agents');

    // Empty system on an unavailable machine reads 'no agents reported' (without repeating timestamp), while connected keeps 'no agents'
    const emptyUnavailableSys: System = {
      ...emptySys,
      id: 'sys-empty-ash',
      machineId: 'machine:ash',
      machineName: 'ash',
      name: 'EmptyAsh',
    };
    const e7Snap: SimianSpaceSnapshot = {
      ...snap,
      systems: [...snap.systems, emptyUnavailableSys],
    };
    const e7AshRoot = renderMachineInspector(makeInspectorProps(e7Snap), {
      ...ashMachine,
      lastSeenMs: NOW - 42 * 60_000,
    });
    const emptyAshRow = findById(e7AshRoot, 'insp-m-sys-sys-empty-ash');
    expect(emptyAshRow).not.toBeNull();
    expect(collectText(emptyAshRow as RecordedNode)).toContain('no agents reported');
    expect(collectText(emptyAshRow as RecordedNode)).not.toContain('42m ago');
    expect(collectText(e7AshRoot)).toContain('Unavailable · 42m ago');
  });

  test('Workstation inspector marks unavailable-hosted associated agent badge as Last known', () => {
    const input: LiveInput = {
      machines: [{ name: 'ash', layout: 'unavailable' }],
      spaces: [makeSpace({ id: 'ash/sp-ash', name: 'AshSys', machine: 'ash' })],
      agents: [],
      panes: [],
      terminals: [
        makeTerminal({
          address: 'ash/t1',
          name: 'UnavailableWorker',
          status: 'working',
          spaceLabel: 'sp-ash',
        }),
      ],
    };
    const snap = buildLiveSnapshot(input, NOW);
    const ws: WorkstationItem = {
      id: 'ws-1',
      machineName: 'ash',
      repository: 'example-org/example-repo',
      path: '/work/repo',
      branch: 'main',
      revision: 'abc1234',
      changedFiles: 2,
      hasConflicts: false,
      activeProcesses: [],
      bodyIds: ['planet:ash/t1'],
    };
    const root = renderWorkstationInspector(makeInspectorProps(snap), ws);
    const row = findById(root, 'ws-agent-planet:ash/t1');
    expect(row).not.toBeNull();
    expect(collectText(row as RecordedNode)).toContain('Last known');
  });

  test('requests show final directory component when path reported (none when absent), and Directory keeps the end with a full-path tooltip', () => {
    const pathAlpha = '/home/me/workspace/organization/service-alpha';
    const pathBeta = '/home/me/workspace/organization/service-beta';
    const pathLongSingle = '/work/review-project-shared-infrastructure-2026-maintenance-branch-042';
    const rawRequest = 'Trust this folder? **Keep** `src/**/a.ts`';

    const input: LiveInput = {
      machines: [{ name: null, layout: 'ready' }],
      spaces: [
        makeSpace({
          id: 'sp-1',
          name: 'Alpha',
          folder: pathAlpha,
          machine: null,
          active: true,
        }),
      ],
      agents: [],
      panes: [],
      terminals: [
        makeTerminal({
          address: 't1',
          name: 'AgentA',
          cwd: pathAlpha,
          status: 'blocked',
          blockedKind: 'permission',
          statusMessage: rawRequest,
          spaceLabel: 'sp-1',
        }),
        makeTerminal({
          address: 't2',
          name: 'AgentB',
          cwd: pathBeta,
          status: 'blocked',
          blockedKind: 'permission',
          statusMessage: rawRequest,
          spaceLabel: 'sp-1',
        }),
        makeTerminal({
          address: 't3',
          name: 'AgentNoPath',
          cwd: null,
          status: 'blocked',
          blockedKind: 'permission',
          statusMessage: rawRequest,
          spaceLabel: 'sp-1',
        }),
        makeTerminal({
          address: 't4',
          name: 'AgentLongDir',
          cwd: pathLongSingle,
          status: 'blocked',
          blockedKind: 'permission',
          statusMessage: rawRequest,
          spaceLabel: 'sp-1',
        }),
      ],
    };
    const snap = buildLiveSnapshot(input, NOW);
    const props = makeInspectorProps(snap);

    // 1. Needs you inspector: final directory component under each verbatim request, tooltip with full path,
    // NO line when cwd is null, and long single component keeps its distinguishing end
    const needsRoot = renderAttentionInspector(props, snap.attentionQueue);
    const dirA = findById(needsRoot, 'needs-dir-att:planet:t1');
    const dirB = findById(needsRoot, 'needs-dir-att:planet:t2');
    const dirNone = findById(needsRoot, 'needs-dir-att:planet:t3');
    const dirLong = findById(needsRoot, 'needs-dir-att:planet:t4');
    expect(dirA).not.toBeNull();
    expect(dirB).not.toBeNull();
    expect(dirNone).toBeNull();
    expect(dirLong).not.toBeNull();
    expect(collectText(dirA as RecordedNode)).toEqual(['service-alpha']);
    expect(dirA?.tooltipText).toBe(pathAlpha);
    expect(collectText(dirB as RecordedNode)).toEqual(['service-beta']);
    expect(dirB?.tooltipText).toBe(pathBeta);
    expect(collectText(dirLong as RecordedNode)).toEqual([
      'review-project-shared-infrastructure-2026-maintenance-branch-042',
    ]);
    expect(dirLong?.tooltipText).toBe(pathLongSingle);
    expect(collectText(needsRoot)).toContain(rawRequest);

    // 2. Body inspector: final component under verbatim request, Directory passes full path to tailLine with tooltip;
    // no-path body omits both; long single component passes full folder name to tailLine
    const bodyA = snap.bodies.find((b) => b.address === 't1');
    const bodyNoPath = snap.bodies.find((b) => b.address === 't3');
    const bodyLong = snap.bodies.find((b) => b.address === 't4');
    expect(bodyA).toBeDefined();
    expect(bodyNoPath).toBeDefined();
    expect(bodyLong).toBeDefined();
    if (!(bodyA && bodyNoPath && bodyLong)) return;

    const bodyLongRoot = renderBodyInspector(props, bodyLong);
    const bodyLongReqDir = findById(bodyLongRoot, `body-req-dir-${bodyLong.id}`);
    expect(bodyLongReqDir).not.toBeNull();
    expect(collectText(bodyLongReqDir as RecordedNode)).toEqual([
      'review-project-shared-infrastructure-2026-maintenance-branch-042',
    ]);
    expect(bodyLongReqDir?.tooltipText).toBe(pathLongSingle);

    const bodyAWithProc: Body = {
      ...bodyA,
      processes: [
        {
          address: 't9',
          label: 'dev-server',
          cwd: '/home/me/workspace/organization/very-deep/service-alpha',
        },
      ],
    };
    const bodyARoot = renderBodyInspector(props, bodyAWithProc);
    const bodyReqDir = findById(bodyARoot, `body-req-dir-${bodyA.id}`);
    expect(bodyReqDir).not.toBeNull();
    expect(collectText(bodyReqDir as RecordedNode)).toEqual(['service-alpha']);
    expect(bodyReqDir?.tooltipText).toBe(pathAlpha);
    expect(collectText(bodyARoot)).toContain(rawRequest);

    const dirRow = findById(bodyARoot, `insp-body-dir-${bodyA.id}`);
    expect(dirRow).not.toBeNull();
    expect(collectText(dirRow as RecordedNode)).toContain(pathAlpha);
    expect(dirRow?.tooltipText).toBe(pathAlpha);

    const procCwd = findById(bodyARoot, 'insp-proc-cwd-t9');
    expect(procCwd).not.toBeNull();
    expect(collectText(procCwd as RecordedNode)).toEqual([
      '/home/me/workspace/organization/very-deep/service-alpha',
    ]);
    expect(procCwd?.tooltipText).toBe('/home/me/workspace/organization/very-deep/service-alpha');

    const noPathRoot = renderBodyInspector(props, bodyNoPath);
    expect(findById(noPathRoot, `body-req-dir-${bodyNoPath.id}`)).toBeNull();
    expect(findById(noPathRoot, `insp-body-dir-${bodyNoPath.id}`)).toBeNull();
    // Unknown model stays explicitly stated in the Body inspector
    const noPathTexts = collectText(noPathRoot);
    expect(noPathTexts).toContain('Model');
    expect(noPathTexts).toContain('Unknown');

    // 3. System inspector Folder row passes full path to tailLine with full-path tooltip
    const sys = snap.systems.find((s) => s.id === 'sys:sp-1');
    expect(sys).toBeDefined();
    if (!sys) return;
    const sysRoot = renderSystemInspector(props, sys);
    const folderRow = findById(sysRoot, 'insp-sys-folder-sys:sp-1');
    expect(folderRow).not.toBeNull();
    expect(collectText(folderRow as RecordedNode)).toContain(pathAlpha);
    expect(folderRow?.tooltipText).toBe(pathAlpha);

    // 4. Card Worktree and Workstation Path rows pass full path to tailLine with full-path tooltip
    const wtCard = makeCard({ id: 'c-wt', title: 'Worktree card', worktreePath: pathBeta });
    const fac = makeFactory([wtCard]);
    const facProps = makeInspectorProps({ ...snap, factories: [fac] });
    const fIdx = facProps.index.factoryIndexById.get(fac.id);
    expect(fIdx).toBeDefined();
    if (!fIdx) return;
    const cardRoot = renderCardInspector(facProps, fac, fIdx, wtCard, null);
    const wtRow = findById(cardRoot, 'insp-card-worktree-c-wt');
    expect(wtRow).not.toBeNull();
    expect(collectText(wtRow as RecordedNode)).toContain(pathBeta);
    expect(wtRow?.tooltipText).toBe(pathBeta);

    const ws: WorkstationItem = {
      id: 'ws-p1',
      machineName: 'This computer',
      repository: 'example-org/example-repo',
      path: pathAlpha,
      branch: 'main',
      revision: 'abc1234',
      changedFiles: 0,
      hasConflicts: false,
      activeProcesses: [],
      bodyIds: [],
    };
    const wsRoot = renderWorkstationInspector(props, ws);
    const wsPathRow = findById(wsRoot, 'insp-ws-path-ws-p1');
    expect(wsPathRow).not.toBeNull();
    expect(collectText(wsPathRow as RecordedNode)).toContain(pathAlpha);
    expect(wsPathRow?.tooltipText).toBe(pathAlpha);
  });

  test('Factory Decisions / Station Queue rows carry full reference and title tooltips without changing virtual row heights', () => {
    const c1 = makeCard({
      id: 'dec-1',
      number: 101,
      repository: 'example-org/core',
      title: 'Decision: retention policy for event bodies #1',
      flag: 'decision',
      waitReason: 'Operator policy choice required',
    });
    const c2 = makeCard({
      id: 'dec-2',
      number: 102,
      repository: 'example-org/core',
      title: 'Decision: retention policy for event bodies #2',
      flag: 'decision',
      waitReason: 'Operator policy choice required',
    });
    const c3 = makeCard({
      id: 'dec-3',
      number: 42,
      repository: 'example-org/api',
      title: 'Decision: retention policy for event bodies #3',
      flag: 'decision',
      waitReason: null,
    });
    const cAmbig = makeCard({
      id: 'dec-4',
      number: 42,
      repository: 'example-org/web',
      title: 'Web mirror of decision #42',
      flag: 'decision',
      waitReason: null,
    });
    const cRedacted = makeCard({
      id: 'dec-5',
      number: null,
      itemType: 'redacted',
      repository: null,
      title: 'Not visible to this account',
      flag: 'decision',
      waitReason: null,
    });

    const cards = [c1, c2, c3, cAmbig, cRedacted];
    const fac = makeFactory(cards);
    const st = fac.stations[0];
    expect(st).toBeDefined();
    if (!st) return;

    const snap: SimianSpaceSnapshot = {
      mode: 'demo',
      capturedAtMs: NOW,
      machines: [],
      systems: [],
      bodies: [],
      exchanges: [],
      workstations: [],
      attentionQueue: [],
      factories: [fac],
      events: [],
    };
    const props = makeInspectorProps(snap);
    const fIdx = props.index.factoryIndexById.get(fac.id);
    expect(fIdx).toBeDefined();
    if (!fIdx) return;

    const root = renderStationInspector(props, fac, fIdx, st, cards, false);

    // Every station-queue row carries its full reference + full title tooltip (and redacted never duplicates prefix)
    expect(findById(root, 'lane-row-dec-1')?.tooltipText).toBe(
      '#101 · Decision: retention policy for event bodies #1 (Feature)',
    );
    expect(findById(root, 'lane-row-dec-2')?.tooltipText).toBe(
      '#102 · Decision: retention policy for event bodies #2 (Feature)',
    );
    expect(findById(root, 'lane-row-dec-3')?.tooltipText).toBe(
      'example-org/api#42 · Decision: retention policy for event bodies #3 (Feature)',
    );
    expect(findById(root, 'lane-row-dec-4')?.tooltipText).toBe(
      'example-org/web#42 · Web mirror of decision #42 (Feature)',
    );
    expect(findById(root, 'lane-row-dec-5')?.tooltipText).toBe(
      'Not visible to this account (Feature)',
    );

    // Virtual row heights stay unchanged (66 for detail rows with waitReason, 48 for compact rows)
    const vlist = findById(root, 'station-lane-rows');
    expect(vlist).not.toBeNull();
    const rowOuterHeights = (vlist?.childNodes ?? []).map((n) => lastCallArg(n, 'h'));
    expect(rowOuterHeights).toEqual([66, 66, 48, 48, 48]);

    // Inline card glyphs share formatCardRowTooltip (no duplicated redacted prefix)
    const glyphs = renderInlineCardGlyphs(uiTokens(), fac.id, st.id, [c1, cRedacted], 0, {
      selectedCardId: null,
      familyCardIds: null,
      ambiguousNumbers: fIdx.ambiguousNumbers,
      onSelectIssue: () => {},
    });
    expect(findById(glyphs, 'fg-dec-1')?.tooltipText).toBe(
      '#101 · Decision: retention policy for event bodies #1 (Feature · needs a decision)',
    );
    expect(findById(glyphs, 'fg-dec-5')?.tooltipText).toBe(
      'Not visible to this account (Feature · needs a decision)',
    );
  });

  test('Station inspector sets single-source block heights, uses whole-row paged exits (1 row & 6 rows; first/middle/last; wheel & buttons) with no exit scroll container, and keeps scroll-all floor at 390', () => {
    const cards = [makeCard({ id: 'c1', number: 101, title: 'Decision card 1' })];
    const baseFac = makeFactory(cards);
    const baseSt = baseFac.stations[0];
    expect(baseSt).toBeDefined();
    if (!baseSt) return;

    const makeExits = (n: number) =>
      Array.from({ length: n }, (_, i) => ({
        toStationId: baseSt.id,
        label: `Exit ${i + 1}`,
        condition: `Condition ${i + 1}`,
      }));

    const stOneExit: Station = {
      ...baseSt,
      exits: makeExits(1),
      metrics: { arrivals: 4, departures: 1, retries: 0, waitingShare: '100% wait' },
    };
    const facOne: Factory = { ...baseFac, stations: [stOneExit] };
    const snapOne: SimianSpaceSnapshot = {
      mode: 'demo',
      capturedAtMs: NOW,
      machines: [],
      systems: [],
      bodies: [],
      exchanges: [],
      workstations: [],
      attentionQueue: [],
      factories: [facOne],
      events: [],
    };
    const props650 = { ...makeInspectorProps(snapOne), canvasHeight: 449 };
    const fIdxOne = props650.index.factoryIndexById.get(facOne.id);
    expect(fIdxOne).toBeDefined();
    if (!fIdxOne) return;

    // 1. 1-exit station at 650x535 (canvasHeight = 449): no scroll, no paging controls, single-source heights pinned
    const oneRoot = renderStationInspector(props650, facOne, fIdxOne, stOneExit, cards, false);
    const summaryFit = findById(oneRoot, 'station-summary-fit');
    expect(summaryFit).not.toBeNull();
    expect(lastCallArg(summaryFit as RecordedNode, 'py')).toBe(STATION_SUMMARY_PAD_Y);
    expect(lastCallArg(summaryFit as RecordedNode, 'gap')).toBe(STATION_SUMMARY_BLOCK_GAP);
    expect(findById(oneRoot, 'station-summary-scroll')).toBeNull();
    expect(findById(oneRoot, 'station-exits-range')).toBeNull();
    expect(findById(oneRoot, 'station-exits-prev')).toBeNull();
    expect(findById(oneRoot, 'station-exits-next')).toBeNull();

    const summaryDivider = findById(oneRoot, 'station-summary-divider');
    expect(summaryDivider).not.toBeNull();
    expect(lastCallArg(summaryDivider as RecordedNode, 'h')).toBe(STATION_SUMMARY_DIVIDER_H);

    const metricsSection = findById(oneRoot, 'station-metrics-section');
    expect(lastCallArg(metricsSection as RecordedNode, 'gap')).toBe(STATION_UNAVAILABLE_GAP_H);
    const metricsRow = findById(oneRoot, 'station-metrics-row');
    expect(metricsRow).not.toBeNull();
    expect(lastCallArg(metricsRow as RecordedNode, 'h')).toBe(STATION_METRICS_ROW_H);
    expect(collectText(findById(oneRoot, 'station-metric-flow') as RecordedNode)).toEqual([
      'Arrivals / exits',
      '4 / 1',
    ]);
    expect(collectText(findById(oneRoot, 'station-metric-retries') as RecordedNode)).toEqual([
      'Retries',
      '0',
    ]);
    expect(collectText(findById(oneRoot, 'station-metric-wait-share') as RecordedNode)).toEqual([
      'Wait share',
      '100% wait',
    ]);
    expect(collectText(oneRoot)).not.toContain('Flow (arr / exit)');

    const exitsSection = findById(oneRoot, 'station-exits-section');
    expect(lastCallArg(exitsSection as RecordedNode, 'gap')).toBe(STATION_EXITS_HEADER_GAP_H);
    const exitsHeaderOne = findById(oneRoot, 'station-exits-header');
    expect(lastCallArg(exitsHeaderOne as RecordedNode, 'h')).toBe(STATION_EXITS_HEADER_H);
    const exitsListOne = findById(oneRoot, 'station-exits-list');
    expect(lastCallArg(exitsListOne as RecordedNode, 'gap')).toBe(STATION_EXIT_ROW_GAP_H);
    const exit0 = findById(oneRoot, `exit-link-${stOneExit.id}-0`);
    expect(exit0).not.toBeNull();
    expect(lastCallArg(exit0 as RecordedNode, 'h')).toBe(STATION_EXIT_ROW_H);

    // 2. Board-only station with presence note + unavailable line: pin presence note fixed 4-line height + tooltip & unavailable line height
    const stBoardOnly: Station = {
      ...baseSt,
      presence: 'board-only',
      exits: [],
      metrics: { arrivals: null, departures: null, retries: null, waitingShare: null },
    };
    const facBoardOnly: Factory = { ...baseFac, stations: [stBoardOnly] };
    const propsBoardOnly = {
      ...makeInspectorProps({ ...snapOne, factories: [facBoardOnly] }),
      canvasHeight: 874,
    };
    const fIdxBoardOnly = propsBoardOnly.index.factoryIndexById.get(facBoardOnly.id);
    expect(fIdxBoardOnly).toBeDefined();
    if (!fIdxBoardOnly) return;
    const boardOnlyRoot = renderStationInspector(
      propsBoardOnly,
      facBoardOnly,
      fIdxBoardOnly,
      stBoardOnly,
      cards,
      false,
    );
    const noteNode = findById(boardOnlyRoot, 'station-presence-note');
    const noteTitle = findById(boardOnlyRoot, 'station-presence-note-title');
    const noteDetail = findById(boardOnlyRoot, 'station-presence-note-detail');
    const unavailNode = findById(boardOnlyRoot, 'station-metrics-unavailable');
    expect(lastCallArg(noteNode as RecordedNode, 'h')).toBe(STATION_PRESENCE_NOTE_H);
    expect(lastCallArg(noteNode as RecordedNode, 'py')).toBe(STATION_PRESENCE_NOTE_PAD_Y);
    expect(lastCallArg(noteNode as RecordedNode, 'gap')).toBe(STATION_PRESENCE_NOTE_GAP_H);
    expect(noteNode?.tooltipText).toContain('UNMATCHED BY BLUEPRINT');
    expect(noteNode?.tooltipText).toContain(
      'This board status has no blueprint match. Its role is unknown, so discrepancy checks are skipped.',
    );
    expect(lastCallArg(noteTitle as RecordedNode, 'h')).toBe(STATION_PRESENCE_NOTE_TITLE_H);
    expect(lastCallArg(noteDetail as RecordedNode, 'h')).toBe(STATION_PRESENCE_NOTE_BODY_H);
    expect(lastCallArg(noteDetail as RecordedNode, 'line_height')).toBe(
      `${STATION_PRESENCE_NOTE_BODY_LINE_H}px`,
    );
    expect(lastCallArg(unavailNode as RecordedNode, 'h')).toBe(STATION_UNAVAILABLE_LINE_H);

    // 3. 13 exits at 1 row (650x535, canvasHeight = 449): first (0), middle (6), last (12) + wheel & buttons, NO scroll container
    const stManyExits: Station = { ...stOneExit, exits: makeExits(13) };
    const facMany: Factory = { ...baseFac, stations: [stManyExits] };
    const snapMany: SimianSpaceSnapshot = { ...snapOne, factories: [facMany] };
    const stepCalls: Array<{ direction: number; step: string; visible: number; total: number }> =
      [];
    const propsMany650 = {
      ...makeInspectorProps(snapMany),
      canvasHeight: 449,
      handlers: {
        ...NOOP_INSPECTOR_HANDLERS,
        onStepStationExits: (
          direction: -1 | 1,
          step: 'row' | 'page',
          visible: number,
          total: number,
        ) => {
          stepCalls.push({ direction, step, visible, total });
        },
      },
    };
    const fIdxMany = propsMany650.index.factoryIndexById.get(facMany.id);
    expect(fIdxMany).toBeDefined();
    if (!fIdxMany) return;

    const fakeCx = { stop_propagation: () => {} };
    let stopCount = 0;
    const trackingCx = {
      stop_propagation: () => {
        stopCount += 1;
      },
    };

    // 1 row - FIRST (start 0): '1 to 1 of 13', Prev dimmed/inert, Next live, wheel down steps +1 & stops propagation
    const oneRowFirst = renderStationInspector(
      { ...propsMany650, stationExitStart: 0 },
      facMany,
      fIdxMany,
      stManyExits,
      cards,
      false,
    );
    const exitsListFirst = findById(oneRowFirst, 'station-exits-list');
    expect(exitsListFirst).not.toBeNull();
    expect(exitsListFirst?.calls.some((c) => c.method === 'overflow_y_scrollbar')).toBe(false);
    expect(exitsListFirst?.childNodes).toHaveLength(1);
    expect(findById(oneRowFirst, `exit-link-${stManyExits.id}-0`)).not.toBeNull();
    expect(findById(oneRowFirst, `exit-link-${stManyExits.id}-1`)).toBeNull();
    expect(collectText(findById(oneRowFirst, 'station-exits-range') as RecordedNode)).toEqual([
      '1 to 1 of 13',
    ]);
    const prevFirst = findById(oneRowFirst, 'station-exits-prev');
    const nextFirst = findById(oneRowFirst, 'station-exits-next');
    expect(prevFirst?.onClick).toBeNull();
    expect(lastCallArg(prevFirst as RecordedNode, 'opacity')).toBe(0.4);
    expect(nextFirst?.onClick).not.toBeNull();
    nextFirst?.onClick?.({ click_count: 1 }, fakeCx);
    expect(stepCalls).toEqual([{ direction: 1, step: 'page', visible: 1, total: 13 }]);

    // Wheel over exits steps one row and stops propagation
    stepCalls.length = 0;
    stopCount = 0;
    exitsListFirst?.scrollWheel?.({ delta: { x: 0, y: -78 } }, trackingCx);
    exitsListFirst?.scrollWheel?.({ delta: { x: 0, y: 78 } }, trackingCx);
    exitsListFirst?.scrollWheel?.({ delta: { x: 0, y: 0 } }, trackingCx);
    expect(stepCalls).toEqual([
      { direction: 1, step: 'row', visible: 1, total: 13 },
      { direction: -1, step: 'row', visible: 1, total: 13 },
    ]);
    expect(stopCount).toBe(2);

    // 1 row - MIDDLE (start 6): '7 to 7 of 13', both Prev and Next live
    const oneRowMid = renderStationInspector(
      { ...propsMany650, stationExitStart: 6 },
      facMany,
      fIdxMany,
      stManyExits,
      cards,
      false,
    );
    expect(collectText(findById(oneRowMid, 'station-exits-range') as RecordedNode)).toEqual([
      '7 to 7 of 13',
    ]);
    expect(findById(oneRowMid, `exit-link-${stManyExits.id}-6`)).not.toBeNull();
    expect(findById(oneRowMid, 'station-exits-prev')?.onClick).not.toBeNull();
    expect(findById(oneRowMid, 'station-exits-next')?.onClick).not.toBeNull();
    stepCalls.length = 0;
    findById(oneRowMid, 'station-exits-prev')?.onClick?.({ click_count: 1 }, fakeCx);
    expect(stepCalls).toEqual([{ direction: -1, step: 'page', visible: 1, total: 13 }]);

    // 1 row - LAST (start 12): '13 to 13 of 13', Prev live, Next dimmed/inert
    const oneRowLast = renderStationInspector(
      { ...propsMany650, stationExitStart: 12 },
      facMany,
      fIdxMany,
      stManyExits,
      cards,
      false,
    );
    expect(collectText(findById(oneRowLast, 'station-exits-range') as RecordedNode)).toEqual([
      '13 to 13 of 13',
    ]);
    expect(findById(oneRowLast, `exit-link-${stManyExits.id}-12`)).not.toBeNull();
    expect(findById(oneRowLast, 'station-exits-prev')?.onClick).not.toBeNull();
    const nextLast = findById(oneRowLast, 'station-exits-next');
    expect(nextLast?.onClick).toBeNull();
    expect(lastCallArg(nextLast as RecordedNode, 'opacity')).toBe(0.4);

    // 4. 13 exits at 6 rows (Live unavailableLine-only station at canvasHeight = 535 -> summaryCap = 216 -> 6 rows):
    // first (0 -> '1 to 6 of 13'), middle (6 -> '7 to 12 of 13'), last (7 -> '8 to 13 of 13')
    const stLiveMany: Station = {
      ...baseSt,
      exits: makeExits(13),
      metrics: { arrivals: null, departures: null, retries: null, waitingShare: null },
    };
    const facLiveMany: Factory = { ...baseFac, stations: [stLiveMany] };
    const propsSixRows = {
      ...makeInspectorProps({ ...snapOne, factories: [facLiveMany] }),
      canvasHeight: 535,
      handlers: propsMany650.handlers,
    };
    const fIdxLiveMany = propsSixRows.index.factoryIndexById.get(facLiveMany.id);
    expect(fIdxLiveMany).toBeDefined();
    if (!fIdxLiveMany) return;

    const sixFirst = renderStationInspector(
      { ...propsSixRows, stationExitStart: 0 },
      facLiveMany,
      fIdxLiveMany,
      stLiveMany,
      cards,
      false,
    );
    expect(findById(sixFirst, 'station-exits-list')?.childNodes).toHaveLength(6);
    expect(collectText(findById(sixFirst, 'station-exits-range') as RecordedNode)).toEqual([
      '1 to 6 of 13',
    ]);
    expect(findById(sixFirst, `exit-link-${stLiveMany.id}-0`)).not.toBeNull();
    expect(findById(sixFirst, `exit-link-${stLiveMany.id}-5`)).not.toBeNull();
    expect(findById(sixFirst, `exit-link-${stLiveMany.id}-6`)).toBeNull();
    expect(findById(sixFirst, 'station-exits-prev')?.onClick).toBeNull();
    expect(findById(sixFirst, 'station-exits-next')?.onClick).not.toBeNull();

    // At 6 rows, Next steps by a page ('page', visible 6) while wheel steps by 1 row ('row', visible 6)
    stepCalls.length = 0;
    findById(sixFirst, 'station-exits-next')?.onClick?.({ click_count: 1 }, fakeCx);
    findById(sixFirst, 'station-exits-list')?.scrollWheel?.({ delta: { x: 0, y: -78 } }, fakeCx);
    expect(stepCalls).toEqual([
      { direction: 1, step: 'page', visible: 6, total: 13 },
      { direction: 1, step: 'row', visible: 6, total: 13 },
    ]);

    const sixMid = renderStationInspector(
      { ...propsSixRows, stationExitStart: 6 },
      facLiveMany,
      fIdxLiveMany,
      stLiveMany,
      cards,
      false,
    );
    expect(findById(sixMid, 'station-exits-list')?.childNodes).toHaveLength(6);
    expect(collectText(findById(sixMid, 'station-exits-range') as RecordedNode)).toEqual([
      '7 to 12 of 13',
    ]);
    expect(findById(sixMid, `exit-link-${stLiveMany.id}-6`)).not.toBeNull();
    expect(findById(sixMid, `exit-link-${stLiveMany.id}-11`)).not.toBeNull();
    expect(findById(sixMid, 'station-exits-prev')?.onClick).not.toBeNull();
    expect(findById(sixMid, 'station-exits-next')?.onClick).not.toBeNull();
    stepCalls.length = 0;
    findById(sixMid, 'station-exits-prev')?.onClick?.({ click_count: 1 }, fakeCx);
    expect(stepCalls).toEqual([{ direction: -1, step: 'page', visible: 6, total: 13 }]);

    const sixLast = renderStationInspector(
      { ...propsSixRows, stationExitStart: 10 }, // clamped from 10 to 7
      facLiveMany,
      fIdxLiveMany,
      stLiveMany,
      cards,
      false,
    );
    expect(findById(sixLast, 'station-exits-list')?.childNodes).toHaveLength(6);
    expect(collectText(findById(sixLast, 'station-exits-range') as RecordedNode)).toEqual([
      '8 to 13 of 13',
    ]);
    expect(findById(sixLast, `exit-link-${stLiveMany.id}-7`)).not.toBeNull();
    expect(findById(sixLast, `exit-link-${stLiveMany.id}-12`)).not.toBeNull();
    expect(findById(sixLast, 'station-exits-prev')?.onClick).not.toBeNull();
    expect(findById(sixLast, 'station-exits-next')?.onClick).toBeNull();

    // 5. Scroll-all at 870x390 (canvasHeight = 304, summaryCap = 60):
    // 5a. 13 exits: whole summary scrolls (so metrics stay reachable), while exits are paged at 1 whole row with range/controls/wheel
    const short390Many = renderStationInspector(
      { ...propsMany650, canvasHeight: 304, stationExitStart: 0 },
      facMany,
      fIdxMany,
      stManyExits,
      cards,
      false,
    );
    const summaryScroll390 = findById(short390Many, 'station-summary-scroll');
    expect(summaryScroll390).not.toBeNull();
    expect(lastCallArg(summaryScroll390 as RecordedNode, 'h')).toBe(60);
    expect(summaryScroll390?.scrollWheel).toBeNull();
    expect(collectText(findById(short390Many, 'station-exits-range') as RecordedNode)).toEqual([
      '1 to 1 of 13',
    ]);
    const shortExitsList = findById(short390Many, 'station-exits-list');
    expect(shortExitsList?.childNodes).toHaveLength(1);
    expect(findById(short390Many, `exit-link-${stManyExits.id}-0`)).not.toBeNull();
    expect(findById(short390Many, `exit-link-${stManyExits.id}-1`)).toBeNull();
    expect(findById(short390Many, 'station-exits-prev')?.onClick).toBeNull();
    expect(findById(short390Many, 'station-exits-next')?.onClick).not.toBeNull();
    stepCalls.length = 0;
    stopCount = 0;
    findById(short390Many, 'station-exits-next')?.onClick?.({ click_count: 1 }, fakeCx);
    shortExitsList?.scrollWheel?.({ delta: { x: 0, y: -78 } }, trackingCx);
    expect(stepCalls).toEqual([
      { direction: 1, step: 'page', visible: 1, total: 13 },
      { direction: 1, step: 'row', visible: 1, total: 13 },
    ]);
    expect(stopCount).toBe(1);

    // 5b. 1 exit at 870x390 (summaryCap = 60): stays unpaged (no range, no Prev/Next, no wheel interceptor)
    const short390One = renderStationInspector(
      { ...props650, canvasHeight: 304 },
      facOne,
      fIdxOne,
      stOneExit,
      cards,
      false,
    );
    expect(lastCallArg(findById(short390One, 'station-summary-scroll') as RecordedNode, 'h')).toBe(
      60,
    );
    expect(findById(short390One, 'station-exits-range')).toBeNull();
    expect(findById(short390One, 'station-exits-prev')).toBeNull();
    expect(findById(short390One, 'station-exits-next')).toBeNull();
    const shortOneList = findById(short390One, 'station-exits-list');
    expect(shortOneList?.childNodes).toHaveLength(1);
    expect(shortOneList?.scrollWheel).toBeNull();

    // 5c. Board-only presence note, 3 metrics, and 2 exits at 1600x960 (natural 246, 469px left for queue)
    // raises cap to fit both exits with no range, no Prev/Next controls, and no wheel handler;
    // at 650x535 (only 44px left < 132) it stays in scroll-all fallback with 1 exit paged
    const stNoteTwoExits: Station = {
      ...stOneExit,
      presence: 'board-only',
      exits: makeExits(2),
    };
    const facNoteTwo: Factory = { ...baseFac, stations: [stNoteTwoExits] };
    const propsNoteTwo = {
      ...makeInspectorProps({ ...snapOne, factories: [facNoteTwo] }),
      canvasHeight: 874,
    };
    const fIdxNoteTwo = propsNoteTwo.index.factoryIndexById.get(facNoteTwo.id);
    expect(fIdxNoteTwo).toBeDefined();
    if (!fIdxNoteTwo) return;
    const noteTwoFitRoot = renderStationInspector(
      propsNoteTwo,
      facNoteTwo,
      fIdxNoteTwo,
      stNoteTwoExits,
      cards,
      false,
    );
    expect(findById(noteTwoFitRoot, 'station-summary-fit')).not.toBeNull();
    expect(findById(noteTwoFitRoot, 'station-summary-scroll')).toBeNull();
    expect(findById(noteTwoFitRoot, 'station-exits-range')).toBeNull();
    expect(findById(noteTwoFitRoot, 'station-exits-prev')).toBeNull();
    expect(findById(noteTwoFitRoot, 'station-exits-next')).toBeNull();
    const noteTwoFitList = findById(noteTwoFitRoot, 'station-exits-list');
    expect(noteTwoFitList?.childNodes).toHaveLength(2);
    expect(noteTwoFitList?.scrollWheel).toBeNull();
    expect(findById(noteTwoFitRoot, `exit-link-${stNoteTwoExits.id}-0`)).not.toBeNull();
    expect(findById(noteTwoFitRoot, `exit-link-${stNoteTwoExits.id}-1`)).not.toBeNull();

    const noteTwoShortRoot = renderStationInspector(
      { ...propsNoteTwo, canvasHeight: 449 },
      facNoteTwo,
      fIdxNoteTwo,
      stNoteTwoExits,
      cards,
      false,
    );
    expect(
      lastCallArg(findById(noteTwoShortRoot, 'station-summary-scroll') as RecordedNode, 'h'),
    ).toBe(130);
    expect(collectText(findById(noteTwoShortRoot, 'station-exits-range') as RecordedNode)).toEqual([
      '1 to 1 of 2',
    ]);
    expect(findById(noteTwoShortRoot, 'station-exits-list')?.childNodes).toHaveLength(1);
    expect(findById(noteTwoShortRoot, 'station-exits-list')?.scrollWheel).not.toBeNull();

    // 5d. 4 exits (at many-exits threshold) with tall note and metrics at 1600x960 stays paged (1 of 4, controls and wheel present)
    const stNoteFourExits: Station = {
      ...stOneExit,
      presence: 'board-only',
      exits: makeExits(4),
    };
    const facNoteFour: Factory = { ...baseFac, stations: [stNoteFourExits] };
    const propsNoteFour = {
      ...makeInspectorProps({ ...snapOne, factories: [facNoteFour] }),
      canvasHeight: 874,
    };
    const fIdxNoteFour = propsNoteFour.index.factoryIndexById.get(facNoteFour.id);
    expect(fIdxNoteFour).toBeDefined();
    if (!fIdxNoteFour) return;
    const noteFourRoot = renderStationInspector(
      propsNoteFour,
      facNoteFour,
      fIdxNoteFour,
      stNoteFourExits,
      cards,
      false,
    );
    expect(findById(noteFourRoot, 'station-summary-fit')).not.toBeNull();
    expect(findById(noteFourRoot, 'station-summary-scroll')).toBeNull();
    expect(collectText(findById(noteFourRoot, 'station-exits-range') as RecordedNode)).toEqual([
      '1 to 1 of 4',
    ]);
    expect(findById(noteFourRoot, 'station-exits-prev')).not.toBeNull();
    expect(findById(noteFourRoot, 'station-exits-next')?.onClick).not.toBeNull();
    expect(findById(noteFourRoot, 'station-exits-list')?.childNodes).toHaveLength(1);
    expect(findById(noteFourRoot, 'station-exits-list')?.scrollWheel).not.toBeNull();

    // 6. Cap-raise draw behavior: tall note and metrics (161), tall note, partial metrics, and missing line (184),
    // and 650x535 single exit + partial metrics + missing line (145) all render in fit mode with no summary scroll
    const stTallMetrics: Station = {
      ...baseSt,
      presence: 'board-only',
      exits: [],
      metrics: { arrivals: 4, departures: 1, retries: 0, waitingShare: '100% wait' },
    };
    const facTallMetrics: Factory = { ...baseFac, stations: [stTallMetrics] };
    const propsTallMetrics = {
      ...makeInspectorProps({ ...snapOne, factories: [facTallMetrics] }),
      canvasHeight: 874,
    };
    const fIdxTallMetrics = propsTallMetrics.index.factoryIndexById.get(facTallMetrics.id);
    expect(fIdxTallMetrics).toBeDefined();
    if (!fIdxTallMetrics) return;
    const tallMetricsRoot = renderStationInspector(
      propsTallMetrics,
      facTallMetrics,
      fIdxTallMetrics,
      stTallMetrics,
      cards,
      false,
    );
    expect(findById(tallMetricsRoot, 'station-summary-fit')).not.toBeNull();
    expect(findById(tallMetricsRoot, 'station-summary-scroll')).toBeNull();

    const stTallMissing: Station = {
      ...baseSt,
      presence: 'board-only',
      exits: [],
      metrics: { arrivals: 4, departures: 1, retries: null, waitingShare: null },
    };
    const facTallMissing: Factory = { ...baseFac, stations: [stTallMissing] };
    const propsTallMissing = {
      ...makeInspectorProps({ ...snapOne, factories: [facTallMissing] }),
      canvasHeight: 874,
    };
    const fIdxTallMissing = propsTallMissing.index.factoryIndexById.get(facTallMissing.id);
    expect(fIdxTallMissing).toBeDefined();
    if (!fIdxTallMissing) return;
    const tallMissingRoot = renderStationInspector(
      propsTallMissing,
      facTallMissing,
      fIdxTallMissing,
      stTallMissing,
      cards,
      false,
    );
    expect(findById(tallMissingRoot, 'station-summary-fit')).not.toBeNull();
    expect(findById(tallMissingRoot, 'station-summary-scroll')).toBeNull();

    const stSingleMissing: Station = {
      ...baseSt,
      exits: makeExits(1),
      metrics: { arrivals: 4, departures: 1, retries: null, waitingShare: null },
    };
    const facSingleMissing: Factory = { ...baseFac, stations: [stSingleMissing] };
    const propsSingleMissing650 = {
      ...makeInspectorProps({ ...snapOne, factories: [facSingleMissing] }),
      canvasHeight: 449,
    };
    const fIdxSingleMissing = propsSingleMissing650.index.factoryIndexById.get(facSingleMissing.id);
    expect(fIdxSingleMissing).toBeDefined();
    if (!fIdxSingleMissing) return;
    const singleMissingRoot = renderStationInspector(
      propsSingleMissing650,
      facSingleMissing,
      fIdxSingleMissing,
      stSingleMissing,
      cards,
      false,
    );
    expect(findById(singleMissingRoot, 'station-summary-fit')).not.toBeNull();
    expect(findById(singleMissingRoot, 'station-summary-scroll')).toBeNull();
    expect(findById(singleMissingRoot, 'station-exits-range')).toBeNull();
  });

  test('all ten path sites hand the full unshortened path to tailLine with text_ellipsis_start', () => {
    const findPathLineNode = (root: RecordedNode, expectedText: string): RecordedNode | null => {
      if (
        root.texts.includes(expectedText) &&
        root.calls.some((c) => c.method === 'text_ellipsis_start')
      ) {
        return root;
      }
      for (const child of root.childNodes) {
        const hit = findPathLineNode(child, expectedText);
        if (hit !== null) return hit;
      }
      return null;
    };
    const assertStartEllipsisPath = (root: RecordedNode | null, expectedText: string): void => {
      expect(root).not.toBeNull();
      const node = root ? findPathLineNode(root, expectedText) : null;
      expect(node).not.toBeNull();
      const methods = new Set(node?.calls.map((c) => c.method) ?? []);
      expect(methods.has('text_ellipsis_start')).toBe(true);
      expect(methods.has('overflow_hidden')).toBe(true);
      expect(methods.has('whitespace_nowrap')).toBe(true);
      expect(lastCallArg(node as RecordedNode, 'min_w')).toBe(0);
    };

    const widePath = `R:/projects/${'WM'.repeat(36)}-Z9`;
    const wideFolderName = `${'WM'.repeat(36)}-Z9`;
    const raw: LiveInput = {
      machines: [{ name: null, layout: 'ready' }],
      spaces: [
        makeSpace({
          id: 'sp-p10',
          name: 'Alpha',
          folder: widePath,
          machine: null,
          branch: null,
          active: true,
        }),
      ],
      panes: [],
      terminals: [
        makeTerminal({
          address: 't1',
          status: 'blocked',
          statusMessage: 'Approve step?',
          blockedKind: 'permission',
          name: 'Lead',
          title: 'Lead',
          cwd: widePath,
          spaceLabel: 'sp-p10',
          statusMs: NOW - 1_000,
        }),
      ],
      agents: [],
    };
    const snap = buildLiveSnapshot(raw, NOW);
    const props = makeInspectorProps(snap);
    const body = snap.bodies[0];
    const sys = snap.systems[0];
    expect(body).toBeDefined();
    expect(sys).toBeDefined();
    if (!(body && sys)) return;

    const universeHandlers = {
      onClickMachine: () => {},
      onZoomMachine: () => {},
      onClickSystem: () => {},
      onZoomSystem: () => {},
      onClickPlanet: () => {},
      onSelectPlanet: () => {},
      onZoomPlanet: () => {},
      onSelectExchange: () => {},
      onSelectWorkstation: () => {},
      onJumpToIssue: () => {},
      onToggleExpandedList: () => {},
    };

    // Sites 1, 2, 3: ui/inspector/body.ts (Directory kvTailRow, request dir, process proc.cwd)
    const bodyWithProc: Body = {
      ...body,
      processes: [{ address: 't9', label: 'watcher', cwd: widePath }],
    };
    const bodyRoot = renderBodyInspector(props, bodyWithProc);
    assertStartEllipsisPath(findById(bodyRoot, `insp-body-dir-${body.id}`), widePath);
    assertStartEllipsisPath(findById(bodyRoot, `body-req-dir-${body.id}`), wideFolderName);
    assertStartEllipsisPath(findById(bodyRoot, 'insp-proc-cwd-t9'), widePath);

    // Site 4: ui/inspector/attention.ts (Needs you request dir)
    const needsRoot = renderAttentionInspector(props, snap.attentionQueue);
    const firstAtt = snap.attentionQueue[0];
    expect(firstAtt).toBeDefined();
    if (firstAtt) {
      assertStartEllipsisPath(findById(needsRoot, `needs-dir-${firstAtt.id}`), wideFolderName);
    }

    // Site 5: ui/inspector/system.ts (Folder kvTailRow)
    const sysRoot = renderSystemInspector(props, sys);
    assertStartEllipsisPath(findById(sysRoot, `insp-sys-folder-${sys.id}`), widePath);

    // Site 6: ui/demo/workstation.ts (Path kvTailRow)
    const ws: WorkstationItem = {
      id: 'ws-p10',
      machineName: 'laptop',
      repository: 'example/repo',
      path: widePath,
      branch: 'main',
      revision: 'abc1234',
      changedFiles: 0,
      hasConflicts: false,
      activeProcesses: [],
      bodyIds: [],
    };
    const wsRoot = renderWorkstationInspector(props, ws);
    assertStartEllipsisPath(findById(wsRoot, 'insp-ws-path-ws-p10'), widePath);

    // Site 7: ui/inspector/card.ts (Worktree kvTailRow)
    const card = makeCard({ id: 'card-p10', title: 'Check worktree', worktreePath: widePath });
    const fac = makeFactory([card]);
    const facSnap: SimianSpaceSnapshot = { ...snap, factories: [fac] };
    const facProps = makeInspectorProps(facSnap);
    const fIdx = facProps.index.factoryIndexById.get(fac.id);
    expect(fIdx).toBeDefined();
    if (fIdx) {
      const cardRoot = renderCardInspector(facProps, fac, fIdx, card, fac.stations[0] ?? null);
      assertStartEllipsisPath(findById(cardRoot, 'insp-card-worktree-card-p10'), widePath);
    }

    // Site 8: ui/universe/galaxy.ts (System card folder subline)
    const galaxyRoot = renderGalaxyScale({
      t: uiTokens(),
      snapshot: snap,
      index: props.index,
      scale: 'galaxy',
      scan: 'activity',
      machineId: snap.machines[0]?.id ?? null,
      systemId: null,
      planetId: null,
      selection: { kind: 'none' },
      reducedMotion: false,
      preferDirectoriesWhenEmpty: true,
      expandedLists: new Set(),
      canvasWidth: 870,
      canvasHeight: 535,
      nowMs: NOW,
      handlers: universeHandlers,
    });
    assertStartEllipsisPath(findById(galaxyRoot, `sys-folder-sub-${sys.id}`), widePath);

    // Site 9: ui/universe/system.ts (Working directories card)
    const systemCanvasRoot = renderSystemScale({
      t: uiTokens(),
      snapshot: snap,
      index: props.index,
      scale: 'system',
      scan: 'activity',
      machineId: snap.machines[0]?.id ?? null,
      systemId: sys.id,
      planetId: null,
      selection: { kind: 'none' },
      reducedMotion: false,
      preferDirectoriesWhenEmpty: true,
      expandedLists: new Set(),
      canvasWidth: 870,
      canvasHeight: 535,
      nowMs: NOW,
      handlers: universeHandlers,
    });
    assertStartEllipsisPath(findById(systemCanvasRoot, `directory-${body.id}`), widePath);

    // Site 10: ui/demo/dock.ts (Demo workstation card ws.path)
    const dockRoot = renderSystemDemoDock({
      t: uiTokens(),
      sysExchanges: [],
      assignedPeers: [],
      sysWorkstations: [ws],
      expandedLists: new Set(),
      selection: { kind: 'none' },
      nowMs: NOW,
      handlers: universeHandlers,
    });
    assertStartEllipsisPath(findById(dockRoot, 'dock-ws-ws-p10'), widePath);
  });

  test('machine inspector remote helper row marks a working helper when its descendant helper is blocked', () => {
    const t = uiTokens();
    const raw: LiveInput = {
      machines: [
        { name: null, layout: 'ready' },
        { name: 'ash', layout: 'ready' },
      ],
      spaces: [makeSpace({ id: 'sp-1', name: 'Alpha', machine: null, active: true })],
      agents: [],
      panes: [],
      terminals: [
        makeTerminal({ address: 't1', name: 'Lead', status: 'working', spaceLabel: 'sp-1' }),
        makeTerminal({ address: 'ash/t2', name: 'RemoteRelay', parent: 't1', status: 'working' }),
        makeTerminal({
          address: 'ash/t3',
          name: 'DeepBlocked',
          parent: 'ash/t2',
          status: 'blocked',
          blockedKind: 'permission',
          statusMessage: 'Allow?',
        }),
      ],
    };
    const snap = buildLiveSnapshot(raw, NOW);
    const props = makeInspectorProps(snap);
    const ash = snap.machines.find((m) => m.id === 'machine:ash');
    const relay = snap.bodies.find((b) => b.address === 'ash/t2');
    expect(ash).toBeDefined();
    expect(relay).toBeDefined();
    if (!(ash && relay)) return;

    const root = renderMachineInspector(props, ash);
    const remoteRow = findById(root, `insp-m-remote-${relay.id}`);
    expect(remoteRow).not.toBeNull();
    expect(lastCallArg(remoteRow as RecordedNode, 'border_color')).toBe(t.blocked);
  });

  test('five repository sites and Related Work worktree value preserve their end via tailLine with full tooltips; card subtitle station stays end-cut and dock repo gets its own line above branch', () => {
    const findStartEllipsisNode = (
      root: RecordedNode,
      expectedText: string,
    ): RecordedNode | null => {
      if (
        root.texts.includes(expectedText) &&
        root.calls.some((c) => c.method === 'text_ellipsis_start')
      ) {
        return root;
      }
      for (const child of root.childNodes) {
        const hit = findStartEllipsisNode(child, expectedText);
        if (hit !== null) return hit;
      }
      return null;
    };
    const assertStartEllipsis = (
      container: RecordedNode | null,
      expectedText: string,
      expectedTooltip: string,
    ): RecordedNode => {
      expect(container).not.toBeNull();
      const node = container ? findStartEllipsisNode(container, expectedText) : null;
      expect(node).not.toBeNull();
      const methods = new Set(node?.calls.map((c) => c.method) ?? []);
      expect(methods.has('text_ellipsis_start')).toBe(true);
      expect(methods.has('overflow_hidden')).toBe(true);
      expect(methods.has('whitespace_nowrap')).toBe(true);
      expect(lastCallArg(node as RecordedNode, 'min_w')).toBe(0);
      expect(
        container?.tooltipText === expectedTooltip || node?.tooltipText === expectedTooltip,
      ).toBe(true);
      return node as RecordedNode;
    };

    const longRepo = `very-long-organization-${'WM'.repeat(12)}/simian-space-tail`;
    const longBranch = `feat/${'WM'.repeat(18)}-worktree-branch`;
    const longPath = `R:/projects/${'WM'.repeat(24)}/worktree-end`;
    const raw: LiveInput = {
      machines: [{ name: null, layout: 'ready' }],
      spaces: [
        makeSpace({
          id: 'sp-p11',
          name: 'Alpha',
          folder: longPath,
          machine: null,
          branch: longBranch,
          active: true,
        }),
      ],
      panes: [],
      terminals: [
        makeTerminal({
          address: 't1',
          status: 'working',
          name: 'Lead',
          title: 'Lead',
          cwd: longPath,
          spaceLabel: 'sp-p11',
          statusMs: NOW - 1_000,
        }),
      ],
      agents: [],
    };
    const wsWithBranch: WorkstationItem = {
      id: 'ws-p11',
      machineName: 'laptop',
      repository: longRepo,
      path: longPath,
      branch: longBranch,
      revision: 'abc1234',
      changedFiles: 2,
      hasConflicts: false,
      activeProcesses: [],
      bodyIds: ['planet:t1'],
    };
    const wsPathOnly: WorkstationItem = {
      ...wsWithBranch,
      id: 'ws-p11-path',
      branch: null,
    };
    const cardTitle = 'Keep ordinary issue titles end-cut as before';
    const card = makeCard({
      id: 'card-p11',
      repository: longRepo,
      title: cardTitle,
      worktreePath: longPath,
    });
    const fac: Factory = { ...makeFactory([card]), repository: longRepo };
    const baseSnap = buildLiveSnapshot(raw, NOW);
    const snap: SimianSpaceSnapshot = {
      ...baseSnap,
      workstations: [wsWithBranch, wsPathOnly],
      factories: [fac],
    };
    const props = makeInspectorProps(snap);

    // 1 & 2: Demo workstation Repository row and inspector title both preserve end with full owner/name tooltip
    const wsRoot = renderWorkstationInspector(props, wsWithBranch);
    assertStartEllipsis(findById(wsRoot, 'insp-ws-repo-ws-p11'), longRepo, longRepo);
    const wsTitleNode = assertStartEllipsis(
      findById(wsRoot, 'insp-ws-title-ws-p11'),
      longRepo,
      longRepo,
    );
    expect(wsTitleNode.calls.some((c) => c.method === 'font_semibold')).toBe(true);

    // 3: Demo dock workstation card gives repository its own full-width line directly in the v_flex card,
    // above the branch row (never competing in a shared h_flex with the branch)
    const dockRoot = renderSystemDemoDock({
      t: uiTokens(),
      sysExchanges: [],
      assignedPeers: [],
      sysWorkstations: [wsWithBranch],
      expandedLists: new Set(),
      selection: { kind: 'none' },
      nowMs: NOW,
      handlers: {
        onClickMachine: () => {},
        onZoomMachine: () => {},
        onClickSystem: () => {},
        onZoomSystem: () => {},
        onClickPlanet: () => {},
        onSelectPlanet: () => {},
        onZoomPlanet: () => {},
        onSelectExchange: () => {},
        onSelectWorkstation: () => {},
        onJumpToIssue: () => {},
        onToggleExpandedList: () => {},
      },
    });
    const dockCard = findById(dockRoot, 'dock-ws-ws-p11');
    expect(dockCard).not.toBeNull();
    expect(dockCard?.kind).toBe('v_flex');
    const dockRepoNode = assertStartEllipsis(
      findById(dockRoot, 'dock-ws-repo-ws-p11'),
      longRepo,
      longRepo,
    );
    const dockBranchNode = findById(dockRoot, 'dock-ws-branch-ws-p11');
    expect(dockBranchNode).not.toBeNull();
    expect(dockCard?.childNodes[0]).toBe(dockRepoNode);
    expect(dockCard?.childNodes[1]).toBe(dockBranchNode as RecordedNode);
    expect(dockBranchNode?.calls.some((c) => c.method === 'truncate')).toBe(true);

    // 4: Rail Factory card repository preserves end with full owner/name tooltip
    const railRoot = renderLeftRail({
      t: uiTokens(),
      snapshot: snap,
      index: props.index,
      tab: 'factories',
      scale: 'all',
      scan: 'activity',
      machineId: null,
      systemId: null,
      planetId: null,
      factoryId: fac.id,
      canGoBack: false,
      isOverlay: false,
      narrowWindow: false,
      inspectorOpen: false,
      replayEventId: null,
      reducedMotion: false,
      modePresentation: shellModePresentation('demo'),
      nowMs: NOW,
      handlers: {
        onSelectTab: () => {},
        onAddFactory: () => {},
        onSelectScan: () => {},
        onBack: () => {},
        onCrumbUniverse: () => {},
        onCrumbMachine: () => {},
        onCrumbSystem: () => {},
        onOpenNeedsYou: () => {},
        onOpenFactoryDecisions: () => {},
        onToggleDemo: () => {},
        onCloseOverlay: () => {},
        onPeerPrev: () => {},
        onPeerNext: () => {},
        onSelectFactory: () => {},
        onSelectReplayEvent: () => {},
        onReturnToLive: () => {},
        onToggleReducedMotion: () => {},
      },
    });
    assertStartEllipsis(findById(railRoot, `rail-fac-repo-${fac.id}`), longRepo, longRepo);

    // 5: Card inspector subtitle cuts ONLY repository from start; station keeps flex_shrink(0), max_w, and end-cut truncate
    const fIdx = props.index.factoryIndexById.get(fac.id);
    expect(fIdx).toBeDefined();
    if (fIdx) {
      const cardRoot = renderCardInspector(props, fac, fIdx, card, fac.stations[0] ?? null);
      const cardRepoNode = assertStartEllipsis(
        findById(cardRoot, 'insp-card-repo-card-p11'),
        longRepo,
        longRepo,
      );
      expect(lastCallArg(cardRepoNode, 'flex_shrink')).toBe(1);

      const stationSub = findById(cardRoot, 'insp-card-station-sub-card-p11');
      expect(stationSub).not.toBeNull();
      expect(collectText(stationSub as RecordedNode)).toEqual([fac.stations[0]?.label ?? '']);
      expect(stationSub?.calls.some((c) => c.method === 'truncate')).toBe(true);
      expect(stationSub?.calls.some((c) => c.method === 'text_ellipsis_start')).toBe(false);
      expect(lastCallArg(stationSub as RecordedNode, 'flex_shrink')).toBe(0);
      expect(lastCallArg(stationSub as RecordedNode, 'max_w')).toBe(160);

      // Ordinary card title stays untouched (no start ellipsis)
      expect(findStartEllipsisNode(cardRoot, cardTitle)).toBeNull();
      expect(collectText(cardRoot)).toContain(cardTitle);
    }

    // 6: Related Work workstation link keeps fixed prefix ('Worktree ·') and action ('Details'),
    // cutting ONLY the branch or fallback path value from the start
    const baseBody = snap.bodies[0];
    expect(baseBody).toBeDefined();
    if (baseBody) {
      const bodyWithBranchWs: Body = { ...baseBody, workstationId: wsWithBranch.id };
      const bodyBranchRoot = renderBodyInspector(props, bodyWithBranchWs);
      const prefixNode = findById(bodyBranchRoot, 'insp-ws-link-prefix');
      const actionNode = findById(bodyBranchRoot, 'insp-ws-link-action');
      expect(prefixNode).not.toBeNull();
      expect(actionNode).not.toBeNull();
      expect(collectText(prefixNode as RecordedNode)).toEqual(['Worktree ·']);
      expect(prefixNode?.calls.some((c) => c.method === 'flex_none')).toBe(true);
      expect(collectText(actionNode as RecordedNode)).toEqual(['Details']);
      expect(actionNode?.calls.some((c) => c.method === 'flex_none')).toBe(true);
      assertStartEllipsis(findById(bodyBranchRoot, 'insp-ws-link-value'), longBranch, longBranch);

      const bodyWithPathWs: Body = { ...baseBody, workstationId: wsPathOnly.id };
      const bodyPathRoot = renderBodyInspector(props, bodyWithPathWs);
      assertStartEllipsis(findById(bodyPathRoot, 'insp-ws-link-value'), longPath, longPath);
    }
  });

  test('narrow branch tabs show Done share and gold family badges, zero-match station keeps titles readable while dimming marks, and same-dest exits humanize with raw tooltip', () => {
    const t = uiTokens();
    const mkCard = (
      id: string,
      number: number,
      stationId: string,
      overrides: Partial<Card> = {},
    ): Card => ({
      id,
      itemType: 'issue',
      repository: 'example/fictional',
      number,
      title: `Fictional work item ${number}`,
      kind: 'feature',
      kindSource: 'title-prefix',
      stationId,
      trackerState: 'open',
      discrepancy: null,
      flag: null,
      isParent: false,
      parentRepository: null,
      parentNumber: null,
      childKeys: [],
      childrenReported: null,
      blockedByKeys: [],
      blockedByTotal: null,
      waitReason: null,
      placedAtMs: NOW - 300_000,
      seatLabel: null,
      bodyId: null,
      worktreePath: null,
      prNumber: null,
      prUrl: null,
      url: null,
      latestEvidence: null,
      ...overrides,
    });

    const parentCard = mkCard('card-parent', 400, 'C5', {
      isParent: true,
      childKeys: [
        'example/fictional#401',
        'example/fictional#402',
        'example/fictional#403',
        'example/fictional#404',
      ],
    });
    const doneFamilyCards = Array.from({ length: 4 }, (_, i) =>
      mkCard(`card-fam-done-${i}`, 401 + i, 'T1', {
        trackerState: 'closed',
        parentRepository: 'example/fictional',
        parentNumber: 400,
      }),
    );
    const doneOtherCards = Array.from({ length: 8 }, (_, i) =>
      mkCard(`card-other-done-${i}`, 420 + i, 'T1', { trackerState: 'closed' }),
    );
    const inboxCards = Array.from({ length: 10 }, (_, i) =>
      mkCard(`card-inbox-${i}`, 500 + i, 'A1', {
        ...(i === 0
          ? {
              discrepancy: 'Closed issue in work lane',
              flag: 'discrepancy' as const,
            }
          : {}),
      }),
    );
    const decisionCard = mkCard('card-dec-1', 600, 'H1', { flag: 'decision' });

    const stInbox: Station = {
      id: 'A1',
      code: 'A1',
      label: 'Inbox',
      phaseId: 'phase-appraisal',
      column: 'delivery',
      presence: 'board-and-blueprint',
      role: 'work',
      cardIds: inboxCards.map((c) => c.id),
      oldestPlacedAtMs: NOW - 300_000,
      exits: [],
      metrics: { arrivals: null, departures: null, retries: null, waitingShare: null },
    };
    const stCarve: Station = {
      id: 'C5',
      code: 'C5',
      label: 'Epic: children in flight',
      phaseId: 'phase-carving',
      column: 'carving',
      presence: 'board-and-blueprint',
      role: 'work',
      cardIds: [parentCard.id],
      oldestPlacedAtMs: NOW - 300_000,
      exits: [
        { toStationId: 'C6', label: 'Revisiting', condition: 'FINGERPRINT_CHANGED (lineActive)' },
        { toStationId: 'C6', label: 'Revisiting', condition: 'ALL_CHILDREN_CLOSED (lineActive)' },
        { toStationId: 'P1', label: 'Panel review', condition: 'CUSTOM_UNKNOWN_CODE (rawGuard)' },
      ],
      metrics: { arrivals: null, departures: null, retries: null, waitingShare: null },
    };
    const stRevisit: Station = {
      id: 'C6',
      code: 'C6',
      label: 'Revisiting',
      phaseId: 'phase-carving',
      column: 'carving',
      presence: 'board-and-blueprint',
      role: 'work',
      cardIds: [],
      oldestPlacedAtMs: null,
      exits: [],
      metrics: { arrivals: null, departures: null, retries: null, waitingShare: null },
    };
    const stPanel: Station = {
      id: 'P1',
      code: 'P1',
      label: 'Panel review',
      phaseId: 'phase-panel',
      column: 'decisions',
      presence: 'blueprint-only',
      role: 'decision',
      cardIds: [],
      oldestPlacedAtMs: null,
      exits: [],
      metrics: { arrivals: null, departures: null, retries: null, waitingShare: null },
    };
    const stDecision: Station = {
      id: 'H1',
      code: 'H1',
      label: 'Needs decision',
      phaseId: 'phase-human',
      column: 'decisions',
      presence: 'board-and-blueprint',
      role: 'decision',
      cardIds: [decisionCard.id],
      oldestPlacedAtMs: NOW - 300_000,
      exits: [],
      metrics: { arrivals: null, departures: null, retries: null, waitingShare: null },
    };
    const stMerged: Station = {
      id: 'T1',
      code: 'T1',
      label: 'Merged',
      phaseId: 'phase-terminal',
      column: 'delivery',
      presence: 'board-and-blueprint',
      role: 'done',
      cardIds: [...doneFamilyCards, ...doneOtherCards].map((c) => c.id),
      oldestPlacedAtMs: NOW - 300_000,
      exits: [],
      metrics: { arrivals: null, departures: null, retries: null, waitingShare: null },
    };

    const allCards = [
      parentCard,
      ...doneFamilyCards,
      ...doneOtherCards,
      ...inboxCards,
      decisionCard,
    ];
    const fac: Factory = {
      id: 'fac:h9',
      name: 'Fictional Line',
      repository: 'example/fictional',
      boardLabel: 'Fictional Board',
      blueprintVersion: 'burndown (test)',
      blueprintMismatchNote: null,
      sourceLabel: 'GitHub',
      refreshedAtMs: NOW,
      boardUpdatedAtMs: NOW,
      staleError: null,
      lineState: 'active',
      pauseReason: null,
      driverLabel: null,
      workforceOccupied: null,
      workforceCapacity: null,
      phases: [
        {
          id: 'phase-appraisal',
          label: 'Appraisal',
          column: 'delivery',
          stationIds: ['A1'],
          collapsedByDefault: false,
        },
        {
          id: 'phase-carving',
          label: 'Carving',
          column: 'carving',
          stationIds: ['C5', 'C6'],
          collapsedByDefault: false,
        },
        {
          id: 'phase-panel',
          label: 'Panel',
          column: 'decisions',
          stationIds: ['P1'],
          collapsedByDefault: false,
        },
        {
          id: 'phase-human',
          label: 'Human',
          column: 'decisions',
          stationIds: ['H1'],
          collapsedByDefault: false,
        },
        {
          id: 'phase-terminal',
          label: 'Done',
          column: 'delivery',
          stationIds: ['T1'],
          collapsedByDefault: true,
        },
      ],
      stations: [stInbox, stCarve, stRevisit, stPanel, stDecision, stMerged],
      cards: allCards,
      unclassifiedCardIds: [],
      decisionCount: 1,
      discrepancyCount: 1,
    };

    const snap: SimianSpaceSnapshot = {
      mode: 'live',
      capturedAtMs: NOW,
      machines: [],
      systems: [],
      bodies: [],
      exchanges: [],
      workstations: [],
      attentionQueue: [],
      factories: [fac],
      events: [],
    };
    const index = indexSnapshot(snap);
    const fIdx = index.factoryIndexById.get(fac.id);
    expect(fIdx).toBeDefined();
    if (!fIdx) return;

    const family = computeFamily(fac, 'example/fictional#400');
    expect(family).not.toBeNull();
    if (!family) return;

    // 1 & 3: Narrow branch tabs show Delivery Done share (label + tooltip) and gold family badges
    const narrowWithFamily = renderFactoryCanvas({
      t,
      loadState: { kind: 'ready', current: { factory: fac, fetchedAtMs: NOW } },
      configNotice: null,
      cacheNotice: null,
      index,
      selection: { kind: 'none' },
      collapsedPhases: defaultCollapsedPhases(fac),
      focusedPhaseId: null,
      narrowBranch: 'delivery',
      family,
      canvasWidth: 640,
      canvasHeight: 700,
      nowMs: NOW,
      handlers: NOOP_FACTORY_HANDLERS,
    });

    const deliveryTab = findById(narrowWithFamily, 'branch-tab-delivery');
    expect(deliveryTab).not.toBeNull();
    expect(collectText(deliveryTab as RecordedNode)).toContain('Delivery (10 · 12 Done)');
    expect(deliveryTab?.tooltipText).toBe('10 active · 12 Done');

    const deliveryFamilyBadge = findById(narrowWithFamily, 'branch-tab-delivery-family');
    expect(deliveryFamilyBadge).not.toBeNull();
    expect(collectText(deliveryFamilyBadge as RecordedNode)).toEqual(['4']);
    expect(signsOf(deliveryFamilyBadge as RecordedNode)).toBe('[branch] 4');
    expect(lastCallArg(deliveryFamilyBadge as RecordedNode, 'text_color')).toBe(t.familyHighlight);
    expect(lastCallArg(deliveryFamilyBadge as RecordedNode, 'bg')).toBe(t.familyFill);

    const carvingFamilyBadge = findById(narrowWithFamily, 'branch-tab-carving-family');
    expect(carvingFamilyBadge).not.toBeNull();
    expect(collectText(carvingFamilyBadge as RecordedNode)).toEqual(['parent']);
    expect(lastCallArg(carvingFamilyBadge as RecordedNode, 'text_color')).toBe(t.familyHighlight);

    // Decisions has zero family matches -> no badge drawn
    expect(findById(narrowWithFamily, 'branch-tab-decisions-family')).toBeNull();

    // Without a family active, no family badges appear while Delivery Done share stays visible
    const narrowNoFamily = renderFactoryCanvas({
      t,
      loadState: { kind: 'ready', current: { factory: fac, fetchedAtMs: NOW } },
      configNotice: null,
      cacheNotice: null,
      index,
      selection: { kind: 'none' },
      collapsedPhases: defaultCollapsedPhases(fac),
      focusedPhaseId: null,
      narrowBranch: 'delivery',
      family: null,
      canvasWidth: 640,
      canvasHeight: 700,
      nowMs: NOW,
      handlers: NOOP_FACTORY_HANDLERS,
    });
    expect(findById(narrowNoFamily, 'branch-tab-delivery-family')).toBeNull();
    expect(findById(narrowNoFamily, 'branch-tab-carving-family')).toBeNull();
    expect(findById(narrowNoFamily, 'branch-tab-decisions-family')).toBeNull();
    expect(findById(narrowNoFamily, 'branch-tab-delivery')?.tooltipText).toBe(
      '10 active · 12 Done',
    );

    // 2: Zero-match station with family shown: header says '0 family matches · 10 shown',
    // row titles stay readable (no row opacity(0.42)), and only marks dim
    const baseProps = makeInspectorProps(snap);
    const zeroMatchRoot = renderStationInspector(
      { ...baseProps, family, canvasHeight: 874 },
      fac,
      fIdx,
      stInbox,
      inboxCards,
      false,
    );
    expect(collectText(zeroMatchRoot)).toContain('0 family matches · 10 shown');

    const row0 = findById(zeroMatchRoot, 'lane-row-card-inbox-0') as RecordedNode;
    expect(row0).not.toBeNull();
    // Row container itself is NOT dimmed (readable contrast)
    expect(lastCallArg(row0, 'opacity')).toBeUndefined();
    // Left discrepancy border dims to hairline instead of bright discrepancy accent
    expect(lastCallArg(row0, 'border_color')).toBe(t.hairline);
    // Title node stays at t.text with no opacity dim, while glyph & discrepancy mark dim to 0.42
    const findTextNode = (node: RecordedNode, text: string): RecordedNode | null => {
      if (node.texts.includes(text)) return node;
      for (const ch of node.childNodes) {
        const hit = findTextNode(ch, text);
        if (hit) return hit;
      }
      return null;
    };
    const titleNode = findTextNode(row0, 'Fictional work item 500');
    expect(titleNode).not.toBeNull();
    expect(lastCallArg(titleNode as RecordedNode, 'text_color')).toBe(t.text);
    expect(lastCallArg(titleNode as RecordedNode, 'opacity')).toBeUndefined();
    const findMark = (node: RecordedNode): RecordedNode | null =>
      node.srcPath?.includes('/kind-')
        ? node
        : (node.childNodes.map(findMark).find(Boolean) ?? null);
    const glyphNode = findMark(row0);
    expect(glyphNode).not.toBeNull();
    expect(lastCallArg(glyphNode as RecordedNode, 'opacity')).toBe(0.42);
    const discrepancyNode = findTextNode(row0, 'Board discrepancy');
    expect(discrepancyNode).not.toBeNull();
    expect(lastCallArg(discrepancyNode as RecordedNode, 'opacity')).toBe(0.42);

    // Mixed-match station (Merged: 4 family children + 8 unrelated): normal header, unrelated rows dim
    const mixedRoot = renderStationInspector(
      { ...baseProps, family, canvasHeight: 874 },
      fac,
      fIdx,
      stMerged,
      [...doneFamilyCards, ...doneOtherCards],
      false,
    );
    expect(collectText(mixedRoot)).toContain('12 of 12 shown');
    expect(collectText(mixedRoot)).not.toContain('0 family matches');
    const matchRow = findById(mixedRoot, 'lane-row-card-fam-done-0') as RecordedNode;
    const unrelatedRow = findById(mixedRoot, 'lane-row-card-other-done-0') as RecordedNode;
    expect(lastCallArg(matchRow, 'opacity')).toBeUndefined();
    expect(lastCallArg(matchRow, 'bg')).toBe(t.familyFill);
    expect(lastCallArg(unrelatedRow, 'opacity')).toBe(0.42);

    // 4: Exits to one destination show humanized condition visibly and preserve exact raw expression on hover;
    // unknown codes stay verbatim (never invented)
    const exitsRoot = renderStationInspector(
      { ...baseProps, canvasHeight: 874 },
      fac,
      fIdx,
      stCarve,
      [parentCard],
      false,
    );
    const exit0 = findById(exitsRoot, 'exit-link-C5-0') as RecordedNode;
    const exit1 = findById(exitsRoot, 'exit-link-C5-1') as RecordedNode;
    const exit2 = findById(exitsRoot, 'exit-link-C5-2') as RecordedNode;
    expect(exit0).not.toBeNull();
    expect(exit1).not.toBeNull();
    expect(exit2).not.toBeNull();

    const exit0Cond = exit0.childNodes[1] as RecordedNode;
    const exit1Cond = exit1.childNodes[1] as RecordedNode;
    const exit2Cond = exit2.childNodes[1] as RecordedNode;
    expect(collectText(exit0Cond)).toEqual(['Fingerprint changed · line active']);
    expect(exit0Cond.tooltipText).toBe(
      'Fingerprint changed · line active\nFINGERPRINT_CHANGED (lineActive)',
    );
    expect(collectText(exit1Cond)).toEqual(['All children closed · line active']);
    expect(exit1Cond.tooltipText).toBe(
      'All children closed · line active\nALL_CHILDREN_CLOSED (lineActive)',
    );
    expect(collectText(exit2Cond)).toEqual(['CUSTOM_UNKNOWN_CODE (rawGuard)']);
    expect(exit2Cond.tooltipText).toBe('CUSTOM_UNKNOWN_CODE (rawGuard)');
  });

  test('System inspector shows Needs you row with plain, Last known, and mixed hover split matching Machine inspector', () => {
    const t = uiTokens();
    const liveSnap = buildLiveSnapshot(
      {
        machines: [
          { name: null, layout: 'ready' },
          { name: 'remote-off', layout: 'unavailable' },
        ],
        spaces: [
          {
            id: 'sp-mix',
            name: 'Mixed',
            named: true,
            folder: null,
            machine: null,
            branch: null,
            active: true,
          },
          {
            id: 'remote-off/sp-off',
            name: 'UnavailOnly',
            named: true,
            folder: null,
            machine: 'remote-off',
            branch: null,
            active: false,
          },
          {
            id: 'sp-zero',
            name: 'Quiet',
            named: true,
            folder: null,
            machine: null,
            branch: null,
            active: false,
          },
        ],
        agents: [],
        panes: [],
        terminals: [
          makeTerminal({
            address: 't1',
            name: 'Lead',
            status: 'blocked',
            statusMessage: 'Local req',
            blockedKind: 'permission',
            spaceLabel: 'sp-mix',
          }),
          makeTerminal({
            address: 'remote-off/t2',
            name: 'Helper',
            parent: 't1',
            status: 'blocked',
            statusMessage: 'Remote req',
            blockedKind: 'question',
          }),
          makeTerminal({
            address: 'remote-off/t3',
            name: 'RemoteOnly',
            status: 'blocked',
            statusMessage: 'Unavail req',
            blockedKind: 'auth',
            spaceLabel: 'sp-off',
          }),
        ],
      },
      NOW,
    );
    const liveIdx = indexSnapshot(liveSnap);
    const sysMix = liveSnap.systems.find((s) => s.id === 'sys:sp-mix');
    const sysOff = liveSnap.systems.find((s) => s.id === 'sys:remote-off/sp-off');
    const sysZero = liveSnap.systems.find((s) => s.id === 'sys:sp-zero');
    expect(sysMix && sysOff && sysZero).toBeTruthy();
    if (!(sysMix && sysOff && sysZero)) return;

    const baseInspProps = {
      t,
      snapshot: liveSnap,
      index: liveIdx,
      selection: { kind: 'none' as const },
      expandedLists: new Set<string>(),
      laneSearchInput: makeFakeInputState(),
      laneScrollHandle: null,
      laneFilter: '',
      family: null,
      replayEventId: null,
      nowMs: NOW,
      handlers: NOOP_INSPECTOR_HANDLERS,
    };

    const mixSysRoot = renderSystemInspector(baseInspProps, sysMix);
    const mixNeeds = findById(mixSysRoot, `insp-system-needs-${sysMix.id}`);
    expect(mixNeeds).not.toBeNull();
    expect(mixNeeds?.tooltipText).toBe('1 of 2 requests from unavailable hosts');
    expect(collectText(mixSysRoot)).toContain('Needs you');

    const offSysRoot = renderSystemInspector(baseInspProps, sysOff);
    expect(collectText(offSysRoot)).toContain('1 · Last known');
    expect(findById(offSysRoot, `insp-system-needs-${sysOff.id}`)).toBeNull();

    const zeroSysRoot = renderSystemInspector(baseInspProps, sysZero);
    expect(collectText(zeroSysRoot)).toContain('Needs you');
  });

  test('parent mark renders on station inline glyphs and station queue rows, not only the Unclassified tray', () => {
    const t = uiTokens();
    const parentCard: Card = {
      id: 'card-parent',
      itemType: 'issue',
      repository: 'example/app',
      number: 101,
      title: 'Parent epic',
      kind: 'feature',
      kindSource: 'issue-type',
      stationId: 'A2',
      trackerState: 'open',
      discrepancy: null,
      flag: null,
      isParent: true,
      parentRepository: null,
      parentNumber: null,
      childKeys: ['example/app#102'],
      childrenReported: 1,
      blockedByKeys: [],
      blockedByTotal: null,
      waitReason: null,
      placedAtMs: NOW - 60_000,
      seatLabel: null,
      bodyId: null,
      worktreePath: null,
      prNumber: null,
      prUrl: null,
      url: 'https://github.com/example/app/issues/101',
      latestEvidence: null,
    };
    const leafCard: Card = {
      ...parentCard,
      id: 'card-leaf',
      number: 102,
      title: 'Leaf issue',
      isParent: false,
      parentRepository: 'example/app',
      parentNumber: 101,
      childKeys: [],
      childrenReported: 0,
    };

    const inlineGlyphRoot = renderInlineCardGlyphs(t, 'fac-1', 'A2', [parentCard, leafCard], 0, {
      selectedCardId: null,
      familyCardIds: null,
      onSelectIssue: () => {},
    });
    expect(signsOf(findById(inlineGlyphRoot, 'fg-card-parent') as RecordedNode)).toContain(
      '[branch]',
    );
    expect(signsOf(findById(inlineGlyphRoot, 'fg-card-leaf') as RecordedNode)).not.toContain(
      '[branch]',
    );

    const stA2: Station = {
      id: 'A2',
      code: 'A2',
      label: 'Appraising',
      phaseId: 'phase-intake',
      column: 'delivery',
      presence: 'board-and-blueprint',
      role: 'work',
      cardIds: [parentCard.id, leafCard.id],
      oldestPlacedAtMs: NOW - 60_000,
      exits: [],
      metrics: { arrivals: null, departures: null, retries: null, waitingShare: null },
    };
    const fac: Factory = {
      id: 'fac-1',
      name: 'Core Factory',
      repository: 'example/app',
      boardLabel: 'Core Board',
      blueprintVersion: 'burndown (test)',
      blueprintMismatchNote: null,
      sourceLabel: 'GitHub Projects v2',
      refreshedAtMs: NOW,
      boardUpdatedAtMs: NOW,
      staleError: null,
      lineState: 'unknown',
      pauseReason: null,
      driverLabel: null,
      workforceOccupied: null,
      workforceCapacity: null,
      phases: [
        {
          id: 'phase-intake',
          label: 'Intake',
          column: 'delivery',
          stationIds: ['A2'],
          collapsedByDefault: false,
        },
      ],
      stations: [stA2],
      cards: [parentCard, leafCard],
      unclassifiedCardIds: [],
      decisionCount: 0,
      discrepancyCount: 0,
    };
    const emptyLive = buildLiveSnapshot(
      { machines: [], spaces: [], agents: [], panes: [], terminals: [] },
      NOW,
    );
    const facSnap: SimianSpaceSnapshot = { ...emptyLive, factories: [fac] };
    const facIdx = indexSnapshot(facSnap);
    const fIdx = facIdx.factoryIndexById.get(fac.id);
    expect(fIdx).toBeDefined();
    if (!fIdx) return;

    const stationRoot = renderStationInspector(
      {
        t,
        snapshot: facSnap,
        index: facIdx,
        selection: { kind: 'none' as const },
        expandedLists: new Set<string>(),
        laneSearchInput: makeFakeInputState(),
        laneScrollHandle: null,
        laneFilter: '',
        family: null,
        replayEventId: null,
        bodyActionsFor: (body: Body) => bodyActions(body, 'live', false),
        attentionTerminalFor: (body: Body | undefined) =>
          attentionTerminalAction(body !== undefined, 'live', false),
        externalUrlActionFor: (url: string | null) => externalUrlAction(url, 'live', false),
        eventsPresentation: eventsModePresentation('live'),
        canvasHeight: 874,
        nowMs: NOW,
        handlers: NOOP_INSPECTOR_HANDLERS,
      },
      fac,
      fIdx,
      stA2,
      [parentCard, leafCard],
      false,
    );
    expect(signsOf(findById(stationRoot, 'lane-row-card-parent') as RecordedNode)).toContain(
      '[branch]',
    );
    expect(signsOf(findById(stationRoot, 'lane-row-card-leaf') as RecordedNode)).not.toContain(
      '[branch]',
    );
  });

  test('selected flagged and discrepancy cards in Unclassified tray keep their status color inside the cyan border', () => {
    const t = uiTokens();
    const baseCard: Card = {
      id: 'card-flag',
      itemType: 'issue',
      repository: 'example/app',
      number: 102,
      title: 'Flagged item',
      kind: 'feature',
      kindSource: 'issue-type',
      stationId: null,
      trackerState: 'open',
      discrepancy: null,
      flag: 'decision',
      isParent: false,
      parentRepository: null,
      parentNumber: null,
      childKeys: [],
      childrenReported: 0,
      blockedByKeys: [],
      blockedByTotal: null,
      waitReason: null,
      placedAtMs: NOW - 60_000,
      seatLabel: null,
      bodyId: null,
      worktreePath: null,
      prNumber: null,
      prUrl: null,
      url: 'https://github.com/example/app/issues/102',
      latestEvidence: null,
    };
    const discCard: Card = {
      ...baseCard,
      id: 'card-disc',
      discrepancy: 'Closed outside Done',
      flag: 'discrepancy',
    };
    const fac: Factory = {
      id: 'fac-1',
      name: 'Core Factory',
      repository: 'example/app',
      boardLabel: 'Core Board',
      blueprintVersion: 'burndown (test)',
      blueprintMismatchNote: null,
      sourceLabel: 'GitHub Projects v2',
      refreshedAtMs: NOW,
      boardUpdatedAtMs: NOW,
      staleError: null,
      lineState: 'unknown',
      pauseReason: null,
      driverLabel: null,
      workforceOccupied: null,
      workforceCapacity: null,
      phases: [],
      stations: [],
      cards: [baseCard, discCard],
      unclassifiedCardIds: [baseCard.id, discCard.id],
      decisionCount: 0,
      discrepancyCount: 1,
    };

    const trayFlagRoot = renderUnclassifiedTray(t, fac, [baseCard, discCard], {
      selectedCardId: baseCard.id,
      familyCardIds: null,
      onSelectIssue: () => {},
      onOpenUnclassified: () => {},
    });
    const selFlagChip = findById(trayFlagRoot, 'glyph-card-flag') as RecordedNode;
    expect(lastCallArg(selFlagChip, 'border_color')).toBe(t.cyan);
    expect(lastCallArg(selFlagChip, 'bg')).toBe(t.cyanFill);
    expect(lastCallArg(selFlagChip, 'text_color')).toBe(t.cardFlag);

    const trayDiscRoot = renderUnclassifiedTray(t, fac, [baseCard, discCard], {
      selectedCardId: discCard.id,
      familyCardIds: null,
      onSelectIssue: () => {},
      onOpenUnclassified: () => {},
    });
    const selDiscChip = findById(trayDiscRoot, 'glyph-card-disc') as RecordedNode;
    expect(lastCallArg(selDiscChip, 'border_color')).toBe(t.cyan);
    expect(lastCallArg(selDiscChip, 'bg')).toBe(t.cyanFill);
    expect(lastCallArg(selDiscChip, 'text_color')).toBe(t.discrepancy);
  });

  test('glossary casing for Needs you, Unknown (kind/model/context), and Not reported (Events row)', async () => {
    const t = uiTokens();
    const { contextMeter } = await importMod<{
      contextMeter: (
        tokens: Record<string, string>,
        used: number | null,
        capacity: number | null,
        compact?: boolean,
      ) => RecordedNode;
    }>('marks/context-meter.ts');
    const { formatEventRowTime } = await import(
      '../../../../../src/mods/simian-space/model/format/time.ts'
    );

    const liveSnap = buildLiveSnapshot(
      {
        machines: [{ name: null, layout: 'ready' }],
        spaces: [
          {
            id: 'sp-1',
            name: 'Core',
            named: true,
            folder: null,
            machine: null,
            branch: null,
            active: true,
          },
        ],
        agents: [],
        panes: [],
        terminals: [
          makeTerminal({
            address: 't1',
            name: 'Lead',
            status: 'blocked',
            statusMessage: 'Approve?',
            blockedKind: 'permission',
            spaceLabel: 'sp-1',
          }),
        ],
      },
      NOW,
    );
    const liveIdx = indexSnapshot(liveSnap);
    const baseInspProps = {
      t,
      snapshot: liveSnap,
      index: liveIdx,
      selection: { kind: 'none' as const },
      expandedLists: new Set<string>(),
      laneSearchInput: makeFakeInputState(),
      laneScrollHandle: null,
      laneFilter: '',
      family: null,
      replayEventId: null,
      bodyActionsFor: (body: Body) => bodyActions(body, 'live', false),
      attentionTerminalFor: (body: Body | undefined) =>
        attentionTerminalAction(body !== undefined, 'live', false),
      externalUrlActionFor: (url: string | null) => externalUrlAction(url, 'live', false),
      eventsPresentation: eventsModePresentation('live'),
      nowMs: NOW,
      handlers: NOOP_INSPECTOR_HANDLERS,
    };

    const attnRoot = renderAttentionInspector(baseInspProps, liveSnap.attentionQueue);
    expect(collectText(attnRoot)).toContain('Needs you (1)');
    expect(collectText(attnRoot).join(' ')).not.toContain('Needs You');

    const unkCard: Card = {
      id: 'card-unk',
      itemType: 'issue',
      repository: null,
      number: 109,
      title: 'Mystery item',
      kind: 'unknown',
      kindSource: null,
      stationId: null,
      trackerState: 'open',
      discrepancy: null,
      flag: null,
      isParent: false,
      parentRepository: null,
      parentNumber: null,
      childKeys: [],
      childrenReported: 0,
      blockedByKeys: [],
      blockedByTotal: null,
      waitReason: null,
      placedAtMs: NOW - 60_000,
      seatLabel: null,
      bodyId: null,
      worktreePath: null,
      prNumber: null,
      prUrl: null,
      url: null,
      latestEvidence: null,
    };
    const fac: Factory = {
      id: 'fac-1',
      name: 'Core Factory',
      repository: 'example/app',
      boardLabel: 'Core Board',
      blueprintVersion: 'burndown (test)',
      blueprintMismatchNote: null,
      sourceLabel: 'GitHub Projects v2',
      refreshedAtMs: NOW,
      boardUpdatedAtMs: NOW,
      staleError: null,
      lineState: 'unknown',
      pauseReason: null,
      driverLabel: null,
      workforceOccupied: null,
      workforceCapacity: null,
      phases: [],
      stations: [],
      cards: [unkCard],
      unclassifiedCardIds: [unkCard.id],
      decisionCount: 0,
      discrepancyCount: 0,
    };
    const facSnap: SimianSpaceSnapshot = { ...liveSnap, factories: [fac] };
    const facIdx = indexSnapshot(facSnap);
    const fIdx = facIdx.factoryIndexById.get(fac.id);
    expect(fIdx).toBeDefined();
    if (!fIdx) return;

    const cardRoot = renderCardInspector(
      { ...baseInspProps, snapshot: facSnap, index: facIdx },
      fac,
      fIdx,
      unkCard,
      null,
    );
    expect(collectText(cardRoot)).toContain('Unknown');
    expect(collectText(cardRoot)).not.toContain('○ unknown');

    expect(collectText(contextMeter(t, null, null))).toContain('Unknown');
    expect(collectText(contextMeter(t, null, null))).not.toContain('unknown');
    expect(formatEventRowTime(null, NOW, 'State since')).toBe('State since: Not reported');
  });

  test('exit condition hover carries full wording then exact raw expression (unknown kept verbatim once)', () => {
    const t = uiTokens();
    const stA2: Station = {
      id: 'A2',
      code: 'A2',
      label: 'Appraising',
      phaseId: 'phase-intake',
      column: 'delivery',
      presence: 'board-and-blueprint',
      role: 'work',
      cardIds: [],
      oldestPlacedAtMs: null,
      exits: [
        {
          toStationId: 'T2',
          label: 'Closed without code',
          condition: 'APPRAISED (verdictIsClose and closesUnconfirmed)',
        },
        {
          toStationId: 'P1',
          label: 'Panel review',
          condition: 'APPRAISED (verdictNeedsDecision)',
        },
        {
          toStationId: 'routing.next',
          label: 'Internal route',
          condition: 'MERGED (prMergedIssueOpen)',
        },
        {
          toStationId: 'UNKNOWN_TARGET',
          label: 'Unfamiliar exit',
          condition: 'CUSTOM_UNKNOWN_CODE (rawGuard)',
        },
      ],
      metrics: { arrivals: null, departures: null, retries: null, waitingShare: null },
    };
    const stT2: Station = {
      ...stA2,
      id: 'T2',
      code: 'T2',
      label: 'Closed without code',
      exits: [],
    };
    const stP1: Station = {
      ...stA2,
      id: 'P1',
      code: 'P1',
      label: 'Panel review',
      presence: 'blueprint-only',
      exits: [],
    };
    const fac: Factory = {
      id: 'fac-1',
      name: 'Core Factory',
      repository: 'example/app',
      boardLabel: 'Core Board',
      blueprintVersion: 'burndown (test)',
      blueprintMismatchNote: null,
      sourceLabel: 'GitHub Projects v2',
      refreshedAtMs: NOW,
      boardUpdatedAtMs: NOW,
      staleError: null,
      lineState: 'unknown',
      pauseReason: null,
      driverLabel: null,
      workforceOccupied: null,
      workforceCapacity: null,
      phases: [
        {
          id: 'phase-intake',
          label: 'Intake',
          column: 'delivery',
          stationIds: ['A2', 'T2', 'P1'],
          collapsedByDefault: false,
        },
      ],
      stations: [stA2, stT2, stP1],
      cards: [],
      unclassifiedCardIds: [],
      decisionCount: 0,
      discrepancyCount: 0,
    };
    const emptyLive = buildLiveSnapshot(
      { machines: [], spaces: [], agents: [], panes: [], terminals: [] },
      NOW,
    );
    const facSnap: SimianSpaceSnapshot = { ...emptyLive, factories: [fac] };
    const facIdx = indexSnapshot(facSnap);
    const fIdx = facIdx.factoryIndexById.get(fac.id);
    expect(fIdx).toBeDefined();
    if (!fIdx) return;

    const stationRoot = renderStationInspector(
      {
        t,
        snapshot: facSnap,
        index: facIdx,
        selection: { kind: 'none' as const },
        expandedLists: new Set<string>(),
        laneSearchInput: makeFakeInputState(),
        laneScrollHandle: null,
        laneFilter: '',
        family: null,
        replayEventId: null,
        bodyActionsFor: (body: Body) => bodyActions(body, 'live', false),
        attentionTerminalFor: (body: Body | undefined) =>
          attentionTerminalAction(body !== undefined, 'live', false),
        externalUrlActionFor: (url: string | null) => externalUrlAction(url, 'live', false),
        eventsPresentation: eventsModePresentation('live'),
        canvasHeight: 874,
        nowMs: NOW,
        handlers: NOOP_INSPECTOR_HANDLERS,
      },
      fac,
      fIdx,
      stA2,
      [],
      false,
    );

    // Station target, unavailable target, and routing-step target all carry full wording then raw expression
    const exit0 = findById(stationRoot, 'exit-link-A2-0') as RecordedNode;
    expect((exit0.childNodes[1] as RecordedNode).tooltipText).toBe(
      'Appraised · close verdict and no confirmation required\nAPPRAISED (verdictIsClose and closesUnconfirmed)',
    );
    const exit1 = findById(stationRoot, 'exit-link-A2-1') as RecordedNode;
    expect((exit1.childNodes[1] as RecordedNode).tooltipText).toBe(
      'Appraised · needs decision\nAPPRAISED (verdictNeedsDecision)',
    );
    const exit2 = findById(stationRoot, 'exit-link-A2-2') as RecordedNode;
    expect((exit2.childNodes[1] as RecordedNode).tooltipText).toBe(
      'Merged · PR merged, issue open\nMERGED (prMergedIssueOpen)',
    );
    // Unfamiliar expression stays verbatim without duplication
    const exit3 = findById(stationRoot, 'exit-link-A2-3') as RecordedNode;
    expect((exit3.childNodes[1] as RecordedNode).tooltipText).toBe(
      'CUSTOM_UNKNOWN_CODE (rawGuard)',
    );
  });

  test('dead-letter phase heading reads Recovery in Live and Demo with "Dead letters" tooltip while preserving blueprint ids and station names', async () => {
    const { buildFactorySnapshot } = await import(
      '../../../../../src/mods/simian-space/model/factory/snapshot.ts'
    );
    const { BURNDOWN_BLUEPRINT } = await import(
      '../../../../../src/mods/simian-space/model/blueprint.data.ts'
    );
    const { buildDemoSnapshot } = await import(
      '../../../../../src/mods/simian-space/model/demo.ts'
    );
    const t = uiTokens();

    const q1Label = BURNDOWN_BLUEPRINT.lanes.find((l) => l.key === 'Q1')?.label ?? 'Carve DLQ';
    const livePage = {
      data: {
        organization: {
          projectV2: {
            title: 'Live Board',
            url: 'https://github.com/orgs/example/projects/1',
            updatedAt: '2026-10-10T10:00:00Z',
            fields: {
              nodes: [
                {
                  name: 'Status',
                  options: BURNDOWN_BLUEPRINT.lanes.map((l) => ({ id: l.key, name: l.label })),
                },
              ],
            },
            items: {
              totalCount: 1,
              pageInfo: { hasNextPage: false, endCursor: null },
              nodes: [
                {
                  id: 'PVTI_q1',
                  status: { name: q1Label, updatedAt: '2026-10-09T12:00:00Z' },
                  content: {
                    __typename: 'Issue',
                    number: 77,
                    title: 'fix: retry failure',
                    url: 'https://github.com/example/app/issues/77',
                    state: 'OPEN',
                    labels: { nodes: [] },
                  },
                },
              ],
            },
          },
        },
      },
    };
    const liveFac = buildFactorySnapshot([livePage], BURNDOWN_BLUEPRINT, NOW);
    const dlqPhase = liveFac.phases.find((p) => p.id === 'phase-dead-letters');
    expect(dlqPhase?.label).toBe('Recovery');
    expect(liveFac.stations.find((s) => s.id === 'Q1')?.label).toBe('Appraisal DLQ');

    const emptyLive = buildLiveSnapshot(
      { machines: [], spaces: [], agents: [], panes: [], terminals: [] },
      NOW,
    );
    const liveSnap: SimianSpaceSnapshot = { ...emptyLive, factories: [liveFac] };
    const liveCanvas = renderFactoryCanvas({
      t,
      loadState: { kind: 'ready', current: { factory: liveFac, fetchedAtMs: NOW } },
      configNotice: null,
      cacheNotice: null,
      index: indexSnapshot(liveSnap),
      selection: { kind: 'none' },
      collapsedPhases: defaultCollapsedPhases(liveFac),
      focusedPhaseId: null,
      narrowBranch: 'decisions',
      family: null,
      canvasWidth: 1368,
      canvasHeight: 874,
      nowMs: NOW,
      handlers: NOOP_FACTORY_HANDLERS,
    });
    const liveHeader = findById(liveCanvas, 'phase-header-phase-dead-letters') as RecordedNode;
    expect(liveHeader).not.toBeNull();
    expect(collectText(liveHeader)).toContain('RECOVERY');
    expect(liveHeader.tooltipText).toBe('Dead letters');

    const demoSnap = buildDemoSnapshot(NOW);
    const demoFac = demoSnap.factories[0];
    expect(demoFac).toBeDefined();
    if (!demoFac) return;
    const demoCanvas = renderFactoryCanvas({
      t,
      loadState: { kind: 'ready', current: { factory: demoFac, fetchedAtMs: NOW } },
      configNotice: null,
      cacheNotice: null,
      index: indexSnapshot(demoSnap),
      selection: { kind: 'none' },
      collapsedPhases: defaultCollapsedPhases(demoFac),
      focusedPhaseId: null,
      narrowBranch: 'decisions',
      family: null,
      canvasWidth: 1368,
      canvasHeight: 874,
      nowMs: NOW,
      handlers: NOOP_FACTORY_HANDLERS,
    });
    const demoHeader = findById(demoCanvas, 'phase-header-phase-dlq') as RecordedNode;
    expect(demoHeader).not.toBeNull();
    expect(collectText(demoHeader)).toContain('RECOVERY');
    expect(demoHeader.tooltipText).toBe('Dead letters');
  });

  test('oldest placement appears beside count in station inspector and in station hover, shows unknown when missing timestamp, omits for empty, and keeps small diagram rows free of age text', () => {
    const t = uiTokens();
    const cardAged: Card = {
      id: 'card-aged',
      itemType: 'issue',
      repository: 'example/app',
      number: 301,
      title: 'Aged card',
      kind: 'feature',
      kindSource: 'issue-type',
      stationId: 'A1',
      trackerState: 'open',
      discrepancy: null,
      flag: null,
      isParent: false,
      parentRepository: null,
      parentNumber: null,
      childKeys: [],
      childrenReported: null,
      blockedByKeys: [],
      blockedByTotal: null,
      waitReason: null,
      placedAtMs: NOW - 3 * 86_400_000,
      seatLabel: null,
      bodyId: null,
      worktreePath: null,
      prNumber: null,
      prUrl: null,
      url: null,
      latestEvidence: null,
    };
    const cardNoTime: Card = {
      ...cardAged,
      id: 'card-notime',
      number: 302,
      stationId: 'A2',
      placedAtMs: null,
    };
    const stAged: Station = {
      id: 'A1',
      code: 'A1',
      label: 'Inbox',
      phaseId: 'phase-intake',
      column: 'delivery',
      presence: 'board-and-blueprint',
      role: 'work',
      cardIds: [cardAged.id],
      oldestPlacedAtMs: NOW - 3 * 86_400_000,
      exits: [],
      metrics: { arrivals: null, departures: null, retries: null, waitingShare: null },
    };
    const stNoTime: Station = {
      ...stAged,
      id: 'A2',
      code: 'A2',
      label: 'Appraising',
      cardIds: [cardNoTime.id],
      oldestPlacedAtMs: null,
    };
    const stEmpty: Station = {
      ...stAged,
      id: 'B1',
      code: 'B1',
      label: 'Ready',
      cardIds: [],
      oldestPlacedAtMs: null,
    };
    const fac: Factory = {
      id: 'fac-a3',
      name: 'Core Factory',
      repository: 'example/app',
      boardLabel: 'Core Board',
      blueprintVersion: 'burndown (test)',
      blueprintMismatchNote: null,
      sourceLabel: 'GitHub Projects v2',
      refreshedAtMs: NOW,
      boardUpdatedAtMs: NOW,
      staleError: null,
      lineState: 'unknown',
      pauseReason: null,
      driverLabel: null,
      workforceOccupied: null,
      workforceCapacity: null,
      phases: [
        {
          id: 'phase-intake',
          label: 'Intake',
          column: 'delivery',
          stationIds: ['A1', 'A2', 'B1'],
          collapsedByDefault: false,
        },
      ],
      stations: [stAged, stNoTime, stEmpty],
      cards: [cardAged, cardNoTime],
      unclassifiedCardIds: [],
      decisionCount: 0,
      discrepancyCount: 0,
    };
    const emptyLive = buildLiveSnapshot(
      { machines: [], spaces: [], agents: [], panes: [], terminals: [] },
      NOW,
    );
    const snap: SimianSpaceSnapshot = { ...emptyLive, factories: [fac] };
    const idx = indexSnapshot(snap);
    const fIdx = idx.factoryIndexById.get(fac.id);
    expect(fIdx).toBeDefined();
    if (!fIdx) return;

    const inspBase = {
      t,
      snapshot: snap,
      index: idx,
      selection: { kind: 'none' as const },
      expandedLists: new Set<string>(),
      laneSearchInput: makeFakeInputState(),
      laneScrollHandle: null,
      laneFilter: '',
      family: null,
      replayEventId: null,
      bodyActionsFor: (body: Body) => bodyActions(body, 'live', false),
      attentionTerminalFor: (body: Body | undefined) =>
        attentionTerminalAction(body !== undefined, 'live', false),
      externalUrlActionFor: (url: string | null) => externalUrlAction(url, 'live', false),
      eventsPresentation: eventsModePresentation('live'),
      canvasHeight: 874,
      nowMs: NOW,
      handlers: NOOP_INSPECTOR_HANDLERS,
    };

    const agedInsp = renderStationInspector(inspBase, fac, fIdx, stAged, [cardAged], false);
    const agedSub = findById(agedInsp, 'station-inspector-subtitle') as RecordedNode;
    expect(agedSub).not.toBeNull();
    expect(collectText(agedSub)).toEqual(['1 card · Oldest placement 3d']);
    expect(collectText(agedSub)[0]?.startsWith('1 card · Oldest placement 3d')).toBe(true);
    expect(agedSub.tooltipText).toContain(fac.name);

    const tray = renderStationInspector(inspBase, fac, fIdx, null, [cardNoTime, cardAged], true);
    expect(
      collectText(findById(tray, 'station-inspector-subtitle') as RecordedNode).join(' '),
    ).toContain('Oldest placement 3d');
    const noTimeInsp = renderStationInspector(inspBase, fac, fIdx, stNoTime, [cardNoTime], false);
    const noTimeSub = findById(noTimeInsp, 'station-inspector-subtitle') as RecordedNode;
    expect(noTimeSub).not.toBeNull();
    expect(collectText(noTimeSub)).toEqual(['1 card · Oldest placement unknown']);
    expect(noTimeSub.tooltipText).toContain(fac.name);

    const emptyInsp = renderStationInspector(inspBase, fac, fIdx, stEmpty, [], false);
    const emptySub = findById(emptyInsp, 'station-inspector-subtitle') as RecordedNode;
    expect(emptySub).not.toBeNull();
    expect(collectText(emptySub)).toEqual(['0 cards']);
    expect(collectText(emptySub).join(' ')).not.toContain('Oldest placement');
    expect(emptySub.tooltipText).toContain(fac.name);

    // Diagram rows: hover carries Oldest placement for nonempty queues, omitted for empty, and row text has no age
    const canvasRoot = renderFactoryCanvas({
      t,
      loadState: { kind: 'ready', current: { factory: fac, fetchedAtMs: NOW } },
      configNotice: null,
      cacheNotice: null,
      index: idx,
      selection: { kind: 'none' },
      collapsedPhases: new Set(),
      focusedPhaseId: null,
      narrowBranch: 'delivery',
      family: null,
      canvasWidth: 1368,
      canvasHeight: 874,
      nowMs: NOW,
      handlers: NOOP_FACTORY_HANDLERS,
    });
    const rowAged = findById(canvasRoot, 'station-A1') as RecordedNode;
    expect(rowAged.tooltipText).toContain('Oldest placement 3d');
    expect(collectText(rowAged).join(' ')).not.toContain('3d');
    expect(collectText(rowAged).join(' ')).not.toContain('Oldest placement');

    const rowNoTime = findById(canvasRoot, 'station-A2') as RecordedNode;
    expect(rowNoTime.tooltipText).toContain('Oldest placement unknown');

    const rowEmpty = findById(canvasRoot, 'station-B1') as RecordedNode;
    expect(rowEmpty.tooltipText ?? '').not.toContain('Oldest placement');
  });

  test('overview stays forward-only; Review focus draws dashed cyan uphill return for real Review->Work edge (never inferred) and labels destination "Rework" in exit list', async () => {
    const { buildFactorySnapshot } = await import(
      '../../../../../src/mods/simian-space/model/factory/snapshot.ts'
    );
    const { selectDiagramEdges } = await import(
      '../../../../../src/mods/simian-space/model/factory/routes.ts'
    );
    const { layoutFactoryDiagram } = await import(
      '../../../../../src/mods/simian-space/model/geometry.ts'
    );
    const { BURNDOWN_BLUEPRINT } = await import(
      '../../../../../src/mods/simian-space/model/blueprint.data.ts'
    );
    const { renderDiagramConnectors } = await importMod<{
      renderDiagramConnectors: (
        tokens: Record<string, string>,
        routes: readonly unknown[],
        edgeByKey: ReadonlyMap<string, unknown>,
        phaseById: ReadonlyMap<string, unknown>,
        focused: boolean,
      ) => RecordedNode[];
    }>('views/factory/parts/connectors.ts');
    const t = uiTokens();

    const livePage = {
      data: {
        organization: {
          projectV2: {
            title: 'Live Board',
            url: 'https://github.com/orgs/example/projects/1',
            updatedAt: '2026-10-10T10:00:00Z',
            fields: {
              nodes: [
                {
                  name: 'Status',
                  options: BURNDOWN_BLUEPRINT.lanes.map((l) => ({ id: l.key, name: l.label })),
                },
              ],
            },
            items: { totalCount: 0, pageInfo: { hasNextPage: false, endCursor: null }, nodes: [] },
          },
        },
      },
    };
    const fac = buildFactorySnapshot([livePage], BURNDOWN_BLUEPRINT, NOW);

    // 1. Overview stays forward-only (no phase-review -> phase-work)
    const overviewEdges = selectDiagramEdges(fac);
    expect(overviewEdges.some((e) => e.from === 'phase-review' && e.to === 'phase-work')).toBe(
      false,
    );

    // 2. Focusing Review phase (or E2) produces real Review->Work rework edge, routed uphill and painted dashed cyan
    const reviewEdges = selectDiagramEdges(fac, { focusPhaseId: 'phase-review' });
    const reworkEdge = reviewEdges.find((e) => e.from === 'phase-review' && e.to === 'phase-work');
    expect(reworkEdge).toBeDefined();
    expect((reworkEdge as { rework?: boolean } | undefined)?.rework).toBe(true);

    const blocks = fac.phases.map((p) => ({ id: p.id, column: p.column, height: 80 }));
    const diagram = layoutFactoryDiagram(blocks, 1200, reviewEdges);
    const reworkRoute = diagram.routes.find(
      (r) => r.from === 'phase-review' && r.to === 'phase-work',
    );
    expect(reworkRoute).toBeDefined();
    const endPt = reworkRoute?.points.at(-1);
    const priorPt = reworkRoute?.points.at(-2);
    expect(endPt && priorPt && endPt[1] < priorPt[1]).toBe(true);

    const edgeByKey = new Map(reviewEdges.map((e) => [`${e.from}->${e.to}`, e]));
    const phaseById = new Map(fac.phases.map((p) => [p.id, p]));
    const layers = renderDiagramConnectors(t, diagram.routes, edgeByKey, phaseById, true);
    expect(
      layers.some((layer) => {
        const pathArg = (layer as unknown as { paintPathArg?: { dashed?: number[] } }).paintPathArg;
        return Array.isArray(pathArg?.dashed) && pathArg.dashed.length > 0;
      }),
    ).toBe(true);

    // 3. Never infer a reverse edge when Review has no exit to Work
    const noReworkFac: Factory = {
      ...fac,
      stations: fac.stations.map((s) => (s.phaseId === 'phase-review' ? { ...s, exits: [] } : s)),
    };
    expect(selectDiagramEdges(noReworkFac, { focusPhaseId: 'phase-review' })).toEqual([]);

    // 4. Station inspector for E2 labels Review->Work exits as "Rework" beside destination name, and not F1 (Approved)
    const emptyLive = buildLiveSnapshot(
      { machines: [], spaces: [], agents: [], panes: [], terminals: [] },
      NOW,
    );
    const snap: SimianSpaceSnapshot = { ...emptyLive, factories: [fac] };
    const idx = indexSnapshot(snap);
    const fIdx = idx.factoryIndexById.get(fac.id);
    const stE2 = fac.stations.find((s) => s.id === 'E2');
    expect(fIdx && stE2).toBeTruthy();
    if (!(fIdx && stE2)) return;

    const e2Root = renderStationInspector(
      {
        t,
        snapshot: snap,
        index: idx,
        selection: { kind: 'station', factoryId: fac.id, stationId: stE2.id },
        expandedLists: new Set<string>(),
        laneSearchInput: makeFakeInputState(),
        laneScrollHandle: null,
        laneFilter: '',
        family: null,
        replayEventId: null,
        bodyActionsFor: (body: Body) => bodyActions(body, 'live', false),
        attentionTerminalFor: (body: Body | undefined) =>
          attentionTerminalAction(body !== undefined, 'live', false),
        externalUrlActionFor: (url: string | null) => externalUrlAction(url, 'live', false),
        eventsPresentation: eventsModePresentation('live'),
        canvasHeight: 874,
        nowMs: NOW,
        handlers: NOOP_INSPECTOR_HANDLERS,
      },
      fac,
      fIdx,
      stE2,
      [],
      false,
    );
    const d2Idx = stE2.exits.findIndex((ex) => ex.toStationId === 'D2');
    const f1Idx = stE2.exits.findIndex((ex) => ex.toStationId === 'F1');
    expect(d2Idx).toBeGreaterThanOrEqual(0);
    expect(f1Idx).toBeGreaterThanOrEqual(0);
    // Page to the rework exit and verify Rework label is present beside Proving, absent beside Approved
    const reworkRow = findById(e2Root, `exit-link-E2-${d2Idx}`);
    const approvedRow = findById(e2Root, `exit-link-E2-${f1Idx}`);
    expect(reworkRow).not.toBeNull();
    expect(collectText(reworkRow as RecordedNode)).toContain('Rework');
    if (approvedRow !== null) {
      expect(collectText(approvedRow)).not.toContain('Rework');
    }
  });

  test('narrow factory branch tab names panel when Panel review holds cards and stays unchanged when Panel is empty', async () => {
    const { buildFactorySnapshot } = await import(
      '../../../../../src/mods/simian-space/model/factory/snapshot.ts'
    );
    const { BURNDOWN_BLUEPRINT } = await import(
      '../../../../../src/mods/simian-space/model/blueprint.data.ts'
    );
    const t = uiTokens();
    const labelOf = (key: string): string =>
      BURNDOWN_BLUEPRINT.lanes.find((l) => l.key === key)?.label ?? key;
    const mkItem = (id: string, num: number, statusName: string) => ({
      id,
      status: { name: statusName, updatedAt: '2026-10-09T12:00:00Z' },
      content: {
        __typename: 'Issue',
        number: num,
        title: `feat: item ${num}`,
        url: `https://github.com/example/app/issues/${num}`,
        state: 'OPEN',
        labels: { nodes: [] },
      },
    });
    const makeCanvas = (items: unknown[]) => {
      const page = {
        data: {
          organization: {
            projectV2: {
              title: 'Panel Branch Board',
              url: 'https://github.com/orgs/example/projects/1',
              updatedAt: '2026-10-10T10:00:00Z',
              fields: {
                nodes: [
                  {
                    name: 'Status',
                    options: BURNDOWN_BLUEPRINT.lanes.map((l) => ({ id: l.key, name: l.label })),
                  },
                ],
              },
              items: {
                totalCount: items.length,
                pageInfo: { hasNextPage: false, endCursor: null },
                nodes: items,
              },
            },
          },
        },
      };
      const fac = buildFactorySnapshot([page], BURNDOWN_BLUEPRINT, NOW);
      const emptyLive = buildLiveSnapshot(
        { machines: [], spaces: [], agents: [], panes: [], terminals: [] },
        NOW,
      );
      const snap: SimianSpaceSnapshot = { ...emptyLive, factories: [fac] };
      return renderFactoryCanvas({
        t,
        loadState: { kind: 'ready', current: { factory: fac, fetchedAtMs: NOW } },
        configNotice: null,
        cacheNotice: null,
        index: indexSnapshot(snap),
        selection: { kind: 'none' },
        collapsedPhases: new Set(),
        focusedPhaseId: null,
        narrowBranch: 'decisions',
        family: null,
        canvasWidth: 674,
        canvasHeight: 760,
        nowMs: NOW,
        handlers: NOOP_FACTORY_HANDLERS,
      });
    };

    // Populated Panel review (3) + Decisions (3) = 6 -> names panel in tab label
    const withPanel = makeCanvas([
      mkItem('p1', 1, labelOf('P1')),
      mkItem('p2', 2, labelOf('P1')),
      mkItem('p3', 3, labelOf('P1')),
      mkItem('h1', 4, labelOf('H1')),
      mkItem('h2', 5, labelOf('H2')),
      mkItem('h3', 6, labelOf('H2')),
    ]);
    const tabWithPanel = findById(withPanel, 'branch-tab-decisions') as RecordedNode;
    expect(tabWithPanel).not.toBeNull();
    expect(collectText(tabWithPanel)).toEqual(['Decisions, panel, parked + recovery (6)']);

    // Empty Panel review + Decisions (3) -> unchanged wording without panel
    const withoutPanel = makeCanvas([
      mkItem('h1', 4, labelOf('H1')),
      mkItem('h2', 5, labelOf('H2')),
      mkItem('h3', 6, labelOf('H2')),
    ]);
    const tabWithoutPanel = findById(withoutPanel, 'branch-tab-decisions') as RecordedNode;
    expect(tabWithoutPanel).not.toBeNull();
    expect(collectText(tabWithoutPanel)).toEqual(['Decisions, parked + recovery (3)']);
  });
});

test('issue text suppresses linked and reference images and hides template notes outside code', () => {
  for (const prefix of ['!', '!!', '!!!']) expect(issueMarkdown(`${prefix}[x](b)`)).toBe('[x](b)');
  expect(issueMarkdown('![a][b]')).toBe('[a][b]');
  expect(issueMarkdown('[![a](b)](c)')).toBe('[[a](b)](c)');
  expect(issueMarkdown('!<!-- hidden -->![x](b)')).toBe('[x](b)');
  expect(issueMarkdown('<!-- start\n\nend -->\nBody')).toBe('Body');
  expect(issueMarkdown('Body<!--unfinished\nline\n\nMore')).toBe('Body\n\nMore');
  for (const block of [
    '~~~\n<!-- note -->\n~~~',
    '```html\n<!-- example -->\n```',
    '    <!-- example -->',
  ])
    expect(issueMarkdown(block)).toBe(block);
});

test('render issue Markdown as escaped selectable text', () => {
  const card = makeCard({ id: 'selected', title: 'Demo issue' });
  const factory = makeFactory([card]);
  const props = makeInspectorProps({
    ...buildLiveSnapshot({ machines: [], spaces: [], panes: [], terminals: [], agents: [] }, NOW),
    factories: [factory],
  });
  const index = props.index.factoryIndexById.get(factory.id);
  if (!index) throw new Error('Missing fixture');
  const root = renderCardInspector(
    {
      ...props,
      issue: {
        factoryId: factory.id,
        cardId: card.id,
        number: 101,
        repository: 'example-org/example-repo',
        kind: 'ready',
        detail: {
          title: card.title,
          state: 'OPEN',
          body: '<!-- hidden -->\n!![Image](b)<img src=x>',
          labels: [],
          comments: [],
          pulls: [],
          partial: false,
        },
      },
    },
    factory,
    index,
    card,
    null,
  );
  const body = findById(root, 'issue-selected-description') as RecordedNode;
  expect(collectText(body).join('')).toContain('[Image](b)&lt;img src=x&gt;');
  expect(lastCallArg(body.childNodes[0] as RecordedNode, 'selectable')).toBe(true);
});

test('keep negation visible in inline, indented, and fenced code, without enabling images', () => {
  for (const source of [
    '`![a, b].includes(x)`',
    '    ![a, b].includes(x)',
    '~~~js\n![a, b].includes(x)\n~~~',
    '```js\n![a, b].includes(x)\n```',
  ]) {
    expect(issueMarkdown(source)).toBe(source.replace('![', '!\u2060['));
  }
  expect(issueMarkdown('![x](a) and `!![b]`')).toBe('[x](a) and `!!\u2060[b]`');
});
