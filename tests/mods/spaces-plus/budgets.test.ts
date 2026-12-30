/**
 * Render budgets for Spaces Plus views measured through the in-repository GPUI stand-in.
 *
 * Each row in `RENDER_BUDGETS` fixes one fictional scene, records its measured element and
 * host-call counts, and pins a literal ceiling (`ceil(measured * 1.05)`). Raising a budget
 * requires editing that literal in review; a floor assertion (`>= floor(measured * 0.9)`)
 * catches views that silently stop drawing part of their tree (such as skipped `when()` paths).
 */

import { describe, expect, test } from 'bun:test';
import { ART } from '../../../src/mods/spaces-plus/model/assets.ts';
import { BURNDOWN_BLUEPRINT } from '../../../src/mods/spaces-plus/model/blueprint.data.ts';
import { buildDemoSnapshot } from '../../../src/mods/spaces-plus/model/demo.ts';
import { defaultCollapsedPhases } from '../../../src/mods/spaces-plus/model/factory/routes.ts';
import { buildFactorySnapshot } from '../../../src/mods/spaces-plus/model/factory/snapshot.ts';
import { buildLiveSnapshot } from '../../../src/mods/spaces-plus/model/live/snapshot.ts';
import {
  attentionAssistAction,
  bodyActions,
  eventsModePresentation,
  externalUrlAction,
  shellModePresentation,
} from '../../../src/mods/spaces-plus/model/mode.ts';
import {
  indexSnapshot,
  type SnapshotIndex,
} from '../../../src/mods/spaces-plus/model/select/snapshot-index.ts';
import type {
  AttentionItem,
  Body,
  Card,
  EventFilter,
  Factory,
  LiveInput,
  SelectionTarget,
  SpacesPlusSnapshot,
  TimelineEvent,
  UniverseScale,
} from '../../../src/mods/spaces-plus/model/types.ts';
import {
  importMod,
  installKitStandin,
  makeFakeInputState,
  measureRender,
  type RecordedNode,
  type VirtualListViewport,
} from './kit-standin.ts';

await installKitStandin();

interface ChainableNode extends RecordedNode {
  id(name: string): ChainableNode;
  absolute(): ChainableNode;
  left(px: number): ChainableNode;
  top(px: number): ChainableNode;
  w(px: number): ChainableNode;
  h(px: number): ChainableNode;
  tooltip(text: string): ChainableNode;
  on_click(fn: () => void): ChainableNode;
  on_scroll_wheel(fn: () => void): ChainableNode;
  when(cond: boolean, fn: (el: ChainableNode) => ChainableNode): ChainableNode;
  when_some<T>(val: T | null, fn: (el: ChainableNode, v: T) => ChainableNode): ChainableNode;
  child(c: unknown): ChainableNode;
  children(cs: readonly unknown[]): ChainableNode;
}

const { div, image } = (await import('gpui-kit' as string)) as {
  div: () => ChainableNode;
  image: (src: string) => ChainableNode;
};
const { v_virtual_list } = (await import('gpui-base' as string)) as {
  v_virtual_list: (
    id: string,
    count: number,
    itemSizes: number | readonly number[],
    getKey: (index: number) => string,
    renderRange: (range: { start: number; end: number }) => unknown[],
  ) => ChainableNode;
};
const { uiTokens } = await importMod<{ uiTokens: () => Record<string, string> }>('ui/theme.ts');
const { computeCanvasBudget, computeSkyCover, workspaceLayout } = await importMod<{
  computeCanvasBudget: (
    w: number,
    h: number,
    inspectorOpen: boolean,
  ) => { canvasWidth: number; canvasHeight: number; narrowWindow: boolean };
  computeSkyCover: (
    w: number,
    h: number,
  ) => { left: number; top: number; width: number; height: number };
  workspaceLayout: (props: Record<string, unknown>) => RecordedNode;
}>('ui/layout.ts');
const { renderTopBar } = await importMod<{
  renderTopBar: (props: Record<string, unknown>) => RecordedNode;
}>('ui/shell/top-bar.ts');
const { renderLeftRail } = await importMod<{
  renderLeftRail: (props: Record<string, unknown>) => RecordedNode;
}>('ui/shell/rail.ts');
const { renderBottomBar } = await importMod<{
  renderBottomBar: (props: Record<string, unknown>) => RecordedNode;
}>('ui/shell/bottom-bar.ts');
const { renderUniverseCanvas } = await importMod<{
  renderUniverseCanvas: (props: Record<string, unknown>) => RecordedNode;
}>('ui/universe/index.ts');
const { renderFactoryCanvas } = await importMod<{
  renderFactoryCanvas: (props: Record<string, unknown>) => RecordedNode;
}>('ui/factory/index.ts');
const { renderAgentsTab } = await importMod<{
  renderAgentsTab: (
    t: Record<string, string>,
    index: SnapshotIndex,
    selection: SelectionTarget,
    nowMs: number,
    handlers: Record<string, () => void>,
    canvasWidth: number,
    canvasHeight: number,
  ) => RecordedNode;
}>('ui/agents.ts');
const { renderEventsTab } = await importMod<{
  renderEventsTab: (
    t: Record<string, string>,
    index: SnapshotIndex,
    selection: SelectionTarget,
    eventFilter: EventFilter,
    presentation: ReturnType<typeof eventsModePresentation>,
    nowMs: number,
    handlers: Record<string, () => void>,
    canvasWidth: number,
    canvasHeight: number,
  ) => RecordedNode;
}>('ui/events.ts');
const { renderInspector } = await importMod<{
  renderInspector: (props: Record<string, unknown>) => RecordedNode | null;
}>('ui/inspector/index.ts');

const FACTORY_NOW_MS = Date.parse('2026-10-10T12:00:00Z');
const LIVE_NOW_MS = 1_760_000_000_000;
const LIST_NOW_MS = 1_798_600_000_000;
const LIST_VIEWPORT: VirtualListViewport = { height: 760, overscan: 2 };

const noop = () => {};

function buildRouted415FactoryFixture(): { factory: Factory; index: SnapshotIndex } {
  const countsByKey: Record<string, number> = {
    A1: 11,
    B1: 7,
    C1: 1,
    C5: 25,
    W1: 18,
    W2: 3,
    F1: 2,
    F3: 1,
    H1: 15,
    H2: 14,
    H3: 74,
    Q2: 1,
    Q5: 2,
    T1: 172,
    T2: 64,
  };
  const presentLanes = BURNDOWN_BLUEPRINT.lanes.filter((lane) => lane.key !== 'P1');
  const items: unknown[] = [];
  let num = 1000;
  let closedOut = 0;
  for (const [key, count] of Object.entries(countsByKey)) {
    const lane = presentLanes.find((l) => l.key === key);
    for (let i = 0; i < count; i += 1) {
      num += 1;
      const isDone = key === 'T1' || key === 'T2';
      let isClosed = isDone;
      if (!isClosed && key === 'H3' && closedOut < 31) {
        closedOut += 1;
        isClosed = true;
      }
      items.push({
        id: `PVTI_${num}`,
        status: { name: lane?.label ?? key, updatedAt: '2026-10-09T12:00:00Z' },
        content: {
          __typename: 'Issue',
          number: num,
          title:
            i % 3 === 0 ? `fix: issue ${num}` : i % 3 === 1 ? `feat: issue ${num}` : `task ${num}`,
          url: `https://github.com/example/repo/issues/${num}`,
          state: isClosed ? 'CLOSED' : 'OPEN',
          labels: { nodes: [] },
        },
      });
    }
  }
  for (let i = 0; i < 5; i += 1) {
    num += 1;
    items.push({
      id: `PVTI_un_${i}`,
      status: null,
      content: {
        __typename: 'Issue',
        number: num,
        title: `task ${num}`,
        url: `https://github.com/example/repo/issues/${num}`,
        state: 'OPEN',
        labels: { nodes: [] },
      },
    });
  }
  const page = {
    data: {
      organization: {
        projectV2: {
          title: 'Synthetic 415 Board',
          url: 'https://github.com/orgs/example/projects/1',
          updatedAt: '2026-10-10T10:00:00Z',
          fields: {
            nodes: [
              {
                name: 'Status',
                options: presentLanes.map((l) => ({ id: l.key, name: l.label })),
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
  const factory = buildFactorySnapshot([page], BURNDOWN_BLUEPRINT, FACTORY_NOW_MS);
  const snapshot: SpacesPlusSnapshot = {
    mode: 'live',
    capturedAtMs: FACTORY_NOW_MS,
    machines: [],
    systems: [],
    bodies: [],
    exchanges: [],
    workstations: [],
    factories: [factory],
    attentionQueue: [],
    events: [],
  };
  return { factory, index: indexSnapshot(snapshot) };
}

function buildLiveFleetFixture(): { snapshot: SpacesPlusSnapshot; index: SnapshotIndex } {
  const machines: LiveInput['machines'] = [
    { name: null, layout: 'ready' },
    { name: 'node-b', layout: 'ready' },
    { name: 'node-c', layout: 'ready' },
    { name: 'node-d', layout: 'ready' },
  ];
  const spaces: LiveInput['spaces'] = Array.from({ length: 12 }, (_, i) => ({
    id: `sp-${i}`,
    name: `Space ${i}`,
    named: true,
    folder: `/work/sp-${i}`,
    machine: machines[i % 4]?.name ?? null,
    branch: 'main',
    active: i === 0,
  }));
  const terminals: LiveInput['terminals'] = Array.from({ length: 48 }, (_, i) => {
    const machine = machines[i % 4]?.name ?? null;
    const address = machine ? `${machine}/t${i}` : `t${i}`;
    const isMoon = i >= 36;
    const parent = isMoon ? (machine ? `${machine}/t${i % 4}` : `t${i % 4}`) : null;
    return {
      address,
      state: 'live',
      name: `Agent ${i}`,
      template: null,
      title: `Task ${i}`,
      parent,
      cwd: `/work/sp-${i % 12}`,
      foregroundCwd: `/work/sp-${i % 12}`,
      status: i % 15 === 0 ? 'blocked' : i % 3 === 0 ? 'working' : 'done',
      app: 'claude',
      statusMessage: `Working on step ${i}`,
      blockedKind: i % 15 === 0 ? 'permission' : null,
      statusMs: LIVE_NOW_MS - i * 1_000,
      programName: 'claude',
      spaceLabel: `Space ${i % 12}`,
      tabLabel: null,
      argv: ['claude'],
      foregroundArgv: ['claude'],
    };
  });
  const agents: LiveInput['agents'] = terminals.map((term, i) => ({
    address: term.address,
    pane: `p-${i}`,
    space: `sp-${i % 12}`,
    spaceName: `Space ${i % 12}`,
    tab: `tab-${i}`,
    status: term.status === 'done' || term.status === null ? 'idle' : term.status,
    sinceMs: LIVE_NOW_MS - i * 1_000,
    app: 'claude',
    programName: 'claude',
    title: term.title,
    paneName: term.name,
    pinned: i === 0,
    focused: i === 0,
  }));
  const snapshot = buildLiveSnapshot(
    { machines, spaces, agents, panes: [], terminals },
    LIVE_NOW_MS,
  );
  return { snapshot, index: indexSnapshot(snapshot) };
}

function buildScaledListsFixture(): {
  snapshot: SpacesPlusSnapshot;
  index: SnapshotIndex;
  factory: Factory;
  bigStationId: string;
} {
  const base = buildDemoSnapshot(LIST_NOW_MS);
  const templateBody = base.bodies[0];
  const baseMach = base.machines[0];
  const sys0 = base.systems[0];
  const sys1 = base.systems[1];
  const baseFac = base.factories[0];
  const bigStation = baseFac?.stations[0];
  if (!(templateBody && baseMach && sys0 && sys1 && baseFac && bigStation)) {
    throw new Error('Demo fixture missing expected baseline items');
  }
  const bodies: Body[] = Array.from({ length: 48 }, (_, i) => {
    const inFirstSys = i < 24;
    const blocked = i < 30;
    return {
      ...templateBody,
      id: `body-${i}`,
      address: `t${100 + i}`,
      label: `agent-${i}`,
      role: 'planet',
      parentId: null,
      machineId: baseMach.id,
      machineName: baseMach.displayName,
      systemId: inFirstSys ? sys0.id : sys1.id,
      systemName: inFirstSys ? sys0.name : sys1.name,
      status: blocked ? 'blocked' : 'working',
      sinceMs: LIST_NOW_MS - (i + 1) * 60_000,
      blockedKind: blocked ? 'question' : null,
      blockedRequest: blocked ? `Approval needed for task ${i}` : null,
      currentTask: `Working on synthetic task ${i}`,
      pinned: i < 3,
    };
  });
  const attentionQueue: AttentionItem[] = bodies
    .filter((b) => b.status === 'blocked')
    .map((b, idx) => ({
      id: `att-${idx}`,
      bodyId: b.id,
      address: b.address,
      name: b.label,
      role: b.role,
      parentName: null,
      machineId: b.machineId,
      machineName: b.machineName,
      systemId: b.systemId,
      systemName: b.systemName,
      cwd: '/work/repo',
      waitingSinceMs: b.sinceMs,
      blockedKind: b.blockedKind,
      requestSummary: b.blockedRequest,
      lastExchange: null,
    }));
  const events: TimelineEvent[] = Array.from({ length: 50 }, (_, i) => ({
    id: `ev-${i}`,
    atMs: LIST_NOW_MS - i * 30_000,
    kind: i % 4 === 0 ? 'attention' : 'transition',
    title: `Synthetic event ${i}`,
    detail: `Observed synthetic change #${i} across workspace`,
    bodyId: bodies[i % bodies.length]?.id ?? null,
    systemId: sys0.id,
    cardNumber: null,
  }));
  const kinds = ['feature', 'fix', 'test', 'refactor', 'docs', 'unknown'] as const;
  const cards: Card[] = Array.from({ length: 415 }, (_, i) => {
    const inBigLane = i < 172;
    const station = inBigLane
      ? bigStation
      : (baseFac.stations[1 + (i % (baseFac.stations.length - 1))] ?? bigStation);
    const isUnclassified = i >= 410;
    const isDiscrepancy = i < 40;
    return {
      id: `card-${i}`,
      itemType: 'issue',
      repository: 'example-org/example-repo',
      number: 1000 + i,
      title: `Synthetic card ${i} for budget verification`,
      url: null,
      kind: kinds[i % 6] ?? 'unknown',
      kindSource: 'label',
      trackerState: isDiscrepancy ? 'closed' : 'open',
      stationId: isUnclassified ? null : station.id,
      placedAtMs: LIST_NOW_MS - i * 60_000,
      parentRepository: null,
      parentNumber: null,
      isParent: false,
      childKeys: [],
      childrenReported: 0,
      blockedByKeys: [],
      blockedByTotal: 0,
      waitReason: isDiscrepancy ? 'Closed in tracker while still in active station' : null,
      flag: isDiscrepancy ? 'discrepancy' : i % 15 === 0 ? 'decision' : null,
      discrepancy: isDiscrepancy ? 'Closed in tracker while recorded outside Done' : null,
      bodyId: null,
      seatLabel: null,
      worktreePath: null,
      prNumber: null,
      prUrl: null,
      latestEvidence: null,
    };
  });
  const stationCardIds = new Map<string, string[]>();
  for (const card of cards) {
    if (card.stationId !== null) {
      const list = stationCardIds.get(card.stationId) ?? [];
      list.push(card.id);
      stationCardIds.set(card.stationId, list);
    }
  }
  const factory: Factory = {
    ...baseFac,
    cards,
    stations: baseFac.stations.map((s) => ({
      ...s,
      cardIds: stationCardIds.get(s.id) ?? [],
    })),
    unclassifiedCardIds: cards.filter((c) => c.stationId === null).map((c) => c.id),
  };
  const snapshot: SpacesPlusSnapshot = {
    ...base,
    bodies,
    attentionQueue,
    events,
    factories: [factory],
  };
  return { snapshot, index: indexSnapshot(snapshot), factory, bigStationId: bigStation.id };
}

const t = uiTokens();
const routedFactory = buildRouted415FactoryFixture();
const liveFleet = buildLiveFleetFixture();
const scaledLists = buildScaledListsFixture();
const evPres = eventsModePresentation('demo', { hasUnknownStatus: false });

const SHELL_HANDLERS = {
  onSelectTab: noop,
  onSelectScan: noop,
  onBack: noop,
  onCrumbUniverse: noop,
  onCrumbMachine: noop,
  onCrumbSystem: noop,
  onOpenNeedsYou: noop,
  onOpenFactoryDecisions: noop,
  onToggleDemo: noop,
  onCloseOverlay: noop,
  onPeerPrev: noop,
  onPeerNext: noop,
  onSelectFactory: noop,
  onSelectReplayEvent: noop,
  onReturnToLive: noop,
  onToggleReducedMotion: noop,
};

const UNIVERSE_HANDLERS = {
  onClickMachine: noop,
  onZoomMachine: noop,
  onClickSystem: noop,
  onZoomSystem: noop,
  onClickPlanet: noop,
  onSelectPlanet: noop,
  onZoomPlanet: noop,
  onSelectExchange: noop,
  onSelectWorkstation: noop,
  onJumpToIssue: noop,
  onToggleExpandedList: noop,
};

const FACTORY_HANDLERS = {
  onSelectStation: noop,
  onSelectUnclassified: noop,
  onSelectIssue: noop,
  onTogglePhase: noop,
  onFocusPhase: noop,
  onSelectBranch: noop,
  onClearFamily: noop,
  onRefreshBoard: noop,
  onOpenBoardConfig: noop,
  onSelectConfigMachine: noop,
  onSaveBoardConfig: noop,
  onCancelBoardConfig: noop,
};

const LIST_HANDLERS = {
  onSelectPlanet: noop,
  onZoomPlanet: noop,
  onSelectEvent: noop,
  onFilterEventKind: noop,
  onClickAgentRow: noop,
};

const INSPECTOR_HANDLERS = {
  onCloseInspector: noop,
  onZoomMachine: noop,
  onZoomSystem: noop,
  onZoomPlanet: noop,
  onSelectPlanet: noop,
  onSelectExchange: noop,
  onSelectWorkstation: noop,
  onSelectIssue: noop,
  onFollowStationExit: noop,
  onStepStationExits: noop,
  onBackToStation: noop,
  onJumpToIssue: noop,
  onShowFamily: noop,
  onPeekAgent: noop,
  onAssistAgent: noop,
  onFocusAgent: noop,
  onTogglePinAgent: noop,
  onOpenExternalUrl: noop,
  onToggleExpandedList: noop,
};

function renderLiveWorkspace(scale: UniverseScale, systemId: string | null): RecordedNode {
  const budget = computeCanvasBudget(870, 535, false);
  const sky = computeSkyCover(870, 535);
  const machineId = scale === 'system' ? (liveFleet.snapshot.machines[0]?.id ?? null) : null;
  const shellProps = {
    t,
    snapshot: liveFleet.snapshot,
    index: liveFleet.index,
    tab: 'universe',
    scale,
    scan: 'activity',
    machineId,
    systemId,
    planetId: null,
    factoryId: null,
    canGoBack: false,
    isOverlay: false,
    narrowWindow: budget.narrowWindow,
    inspectorOpen: false,
    factoryBoardConfigured: false,
    replayEventId: null,
    reducedMotion: false,
    modePresentation: shellModePresentation('live'),
    nowMs: LIVE_NOW_MS,
    handlers: SHELL_HANDLERS,
  };
  const canvas = renderUniverseCanvas({
    canvasWidth: budget.canvasWidth,
    canvasHeight: budget.canvasHeight,
    expandedLists: new Set(),
    t,
    snapshot: liveFleet.snapshot,
    index: liveFleet.index,
    scale,
    scan: 'activity',
    machineId,
    systemId,
    planetId: null,
    selection: { kind: 'none' },
    reducedMotion: false,
    preferDirectoriesWhenEmpty: true,
    nowMs: LIVE_NOW_MS,
    handlers: UNIVERSE_HANDLERS,
  });
  return workspaceLayout({
    t,
    narrowWindow: budget.narrowWindow,
    skyZone: image(ART.sky).absolute().left(sky.left).top(sky.top).w(sky.width).h(sky.height),
    topBarZone: renderTopBar(shellProps),
    railZone: renderLeftRail(shellProps),
    canvasZone: canvas,
    inspectorZone: null,
    bottomBarZone: renderBottomBar(shellProps),
  });
}

interface BudgetRow {
  name: string;
  scene: string;
  measuredElements: number;
  ceilingElements: number;
  measuredHostCalls: number;
  ceilingHostCalls: number;
  virtualViewport: VirtualListViewport | null;
  render: () => unknown;
}

const RENDER_BUDGETS: readonly BudgetRow[] = [
  {
    name: 'Routed Factory canvas (415 cards, wide 1368px)',
    scene: '415 synthetic board items across 15 lanes + 5 unclassified, Done collapsed, 1368x874',
    measuredElements: 344,
    ceilingElements: 362,
    measuredHostCalls: 3268,
    ceilingHostCalls: 3432,
    virtualViewport: null,
    render: () =>
      renderFactoryCanvas({
        t,
        loadState: {
          kind: 'ready',
          current: { factory: routedFactory.factory, fetchedAtMs: FACTORY_NOW_MS },
        },
        configNotice: null,
        cacheNotice: null,
        boardConfigControls: null,
        index: routedFactory.index,
        selection: { kind: 'none' },
        collapsedPhases: defaultCollapsedPhases(routedFactory.factory),
        focusedPhaseId: null,
        narrowBranch: 'delivery',
        familyKey: null,
        canvasWidth: 1368,
        canvasHeight: 874,
        nowMs: FACTORY_NOW_MS,
        handlers: FACTORY_HANDLERS,
      }),
  },
  {
    name: 'Live narrow Universe workspace (870x535)',
    scene:
      '4 machines, 12 systems, 48 agents (36 planets + 12 moons), full shell + Universe canvas',
    measuredElements: 246,
    ceilingElements: 259,
    measuredHostCalls: 1569,
    ceilingHostCalls: 1648,
    virtualViewport: null,
    render: () => renderLiveWorkspace('all', null),
  },
  {
    name: 'Live narrow System workspace (870x535)',
    scene: '4 machines, 12 systems, 48 agents, full shell + System canvas on Space 0',
    measuredElements: 171,
    ceilingElements: 180,
    measuredHostCalls: 1221,
    ceilingHostCalls: 1283,
    virtualViewport: null,
    render: () => renderLiveWorkspace('system', liveFleet.snapshot.systems[0]?.id ?? null),
  },
  {
    name: 'Agents tab wide (1280px, 48 rows)',
    scene: '48 synthetic bodies (30 blocked, 18 working, 3 pinned), virtualized 760px + 2 overscan',
    measuredElements: 340,
    ceilingElements: 357,
    measuredHostCalls: 1997,
    ceilingHostCalls: 2097,
    virtualViewport: LIST_VIEWPORT,
    render: () =>
      renderAgentsTab(
        t,
        scaledLists.index,
        { kind: 'none' },
        LIST_NOW_MS,
        LIST_HANDLERS,
        1280,
        874,
      ),
  },
  {
    name: 'Agents tab compact (760px, 48 rows)',
    scene: '48 synthetic bodies at compact 760px width, virtualized 760px + 2 overscan',
    measuredElements: 121,
    ceilingElements: 128,
    measuredHostCalls: 853,
    ceilingHostCalls: 896,
    virtualViewport: LIST_VIEWPORT,
    render: () =>
      renderAgentsTab(t, scaledLists.index, { kind: 'none' }, LIST_NOW_MS, LIST_HANDLERS, 760, 874),
  },
  {
    name: 'Events tab wide (1280px, 50 rows)',
    scene: '50 synthetic events at 1280px width, virtualized 760px + 2 overscan',
    measuredElements: 120,
    ceilingElements: 126,
    measuredHostCalls: 877,
    ceilingHostCalls: 921,
    virtualViewport: LIST_VIEWPORT,
    render: () =>
      renderEventsTab(
        t,
        scaledLists.index,
        { kind: 'none' },
        'all',
        evPres,
        LIST_NOW_MS,
        LIST_HANDLERS,
        1280,
        874,
      ),
  },
  {
    name: 'Events tab compact (650px, 50 rows)',
    scene: '50 synthetic events at compact 650px width, virtualized 760px + 2 overscan',
    measuredElements: 133,
    ceilingElements: 140,
    measuredHostCalls: 968,
    ceilingHostCalls: 1017,
    virtualViewport: LIST_VIEWPORT,
    render: () =>
      renderEventsTab(
        t,
        scaledLists.index,
        { kind: 'none' },
        'all',
        evPres,
        LIST_NOW_MS,
        LIST_HANDLERS,
        650,
        874,
      ),
  },
  {
    name: 'Station inspector lane (172 cards)',
    scene:
      '172 synthetic cards in one station lane (40 discrepancies), virtualized 760px + 2 overscan',
    measuredElements: 166,
    ceilingElements: 175,
    measuredHostCalls: 1048,
    ceilingHostCalls: 1101,
    virtualViewport: LIST_VIEWPORT,
    render: () =>
      renderInspector({
        t,
        snapshot: scaledLists.snapshot,
        index: scaledLists.index,
        selection: {
          kind: 'station',
          factoryId: scaledLists.factory.id,
          stationId: scaledLists.bigStationId,
        },
        bodyActionsFor: (body: Body) => bodyActions(body, 'demo', false),
        attentionAssistFor: (present: boolean) => attentionAssistAction(present, 'demo', false),
        externalUrlActionFor: (url: string | null) => externalUrlAction(url, 'demo', false),
        eventsPresentation: evPres,
        isZoomed: false,
        nowMs: LIST_NOW_MS,
        canvasHeight: 874,
        expandedLists: new Set(),
        laneFilter: '',
        laneSearchInput: makeFakeInputState(),
        stationExitStart: 0,
        familyKey: null,
        handlers: INSPECTOR_HANDLERS,
      }),
  },
];

describe('kit stand-in render metering', () => {
  test('counts every proxy method call including early-return handlers as host calls', () => {
    const measured = measureRender(() =>
      div()
        .id('root')
        .absolute()
        .tooltip('tip')
        .on_click(noop)
        .on_scroll_wheel(noop)
        .when(true, (el: ChainableNode) => el.child(div().id('nested').child('hi')))
        .when_some('val', (el: ChainableNode) => el.children([div()])),
    );
    // Elements: root div + nested div + children div = 3
    expect(measured.elements).toBe(3);
    // Host calls on root: id, absolute, tooltip, on_click, on_scroll_wheel, when, child, when_some, children = 9
    // Host calls on nested: id, child = 2 -> total 11
    expect(measured.hostCalls).toBe(11);
  });

  test('v_virtual_list renders only viewport + overscan rows when virtualViewport is set', () => {
    let renderedCount = 0;
    const bounded = measureRender(
      () =>
        v_virtual_list(
          'vl-bounded',
          100,
          50,
          (i) => `k-${i}`,
          (range) => {
            renderedCount = range.end - range.start;
            return Array.from({ length: renderedCount }, () => div());
          },
        ),
      { virtualViewport: { height: 200, overscan: 2 } },
    );
    // 200 / 50 = 4 visible rows + 2 overscan = 6 rows (plus 1 v_virtual_list node = 7 elements)
    expect(renderedCount).toBe(6);
    expect(bounded.elements).toBe(7);

    // Default (null viewport) preserves existing 50-row stand-in behavior
    let defaultCount = 0;
    measureRender(() =>
      v_virtual_list(
        'vl-default',
        100,
        50,
        (i) => `k-${i}`,
        (range) => {
          defaultCount = range.end - range.start;
          return [];
        },
      ),
    );
    expect(defaultCount).toBe(50);
  });
});

describe('render budgets', () => {
  for (const row of RENDER_BUDGETS) {
    test(`${row.name}: stays within ceiling and above floor`, () => {
      const { elements, hostCalls } = measureRender(row.render, {
        virtualViewport: row.virtualViewport,
      });
      // Ceiling: fails if view grows past measured + 5% (rounded up)
      expect(elements).toBeLessThanOrEqual(row.ceilingElements);
      expect(hostCalls).toBeLessThanOrEqual(row.ceilingHostCalls);
      // Floor: fails if view drops more than 10% below measured (catches silently skipped when() trees)
      expect(elements).toBeGreaterThanOrEqual(row.measuredElements * 0.9);
      expect(hostCalls).toBeGreaterThanOrEqual(row.measuredHostCalls * 0.9);
    });
  }
});
