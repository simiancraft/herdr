import { MoonRings } from '../../../../src/mods/simian-space/model/body/moon-rings.ts';
/**
 * Shared ledger runner, stand-in bindings, and fictional fixtures for render budget suites.
 *
 * Ledger policy (applies to every `tests/mods/simian-space/budgets/*.test.ts` file):
 * - `measured`: exact current cost, asserted with `toBe`. Any change (up or down) fails until
 *   updated in the same commit, so every commit that changes a view's draw cost shows it as a
 *   one-line diff a reviewer reads.
 * - `ceiling`: hard limit written as a literal (`ceil(measured * 1.1)`). It does not move when
 *   `measured` moves. Raising a ceiling requires an explicit budget review and is never part of a routine feature
 *   commit.
 */

import { describe, expect, test } from 'bun:test';
import {
  attentionTerminalAction,
  bodyActions,
  externalUrlAction,
} from '../../../../src/mods/simian-space/model/actions.ts';
import { ART, planetArtPath } from '../../../../src/mods/simian-space/model/assets.ts';
import { BURNDOWN_BLUEPRINT } from '../../../../src/mods/simian-space/model/blueprint.data.ts';
import { buildDemoSnapshot } from '../../../../src/mods/simian-space/model/demo.ts';
import { buildFactorySnapshot } from '../../../../src/mods/simian-space/model/factory/snapshot.ts';
import { INSPECTOR_W } from '../../../../src/mods/simian-space/model/geometry.ts';
import { buildLiveSnapshot } from '../../../../src/mods/simian-space/model/live/snapshot.ts';
import {
  eventsModePresentation,
  shellModePresentation,
} from '../../../../src/mods/simian-space/model/mode.ts';
import { KeptLens, lensQuestion } from '../../../../src/mods/simian-space/model/select/lens.ts';
import {
  indexSnapshot,
  type SnapshotIndex,
} from '../../../../src/mods/simian-space/model/select/snapshot-index.ts';
import type {
  AttentionItem,
  Body,
  Card,
  EventFilter,
  Factory,
  LiveInput,
  ScanMode,
  SelectionTarget,
  SimianSpaceSnapshot,
  TimelineEvent,
  UniverseScale,
} from '../../../../src/mods/simian-space/model/types.ts';
import {
  importMod,
  installKitStandin,
  makeFakeInputState,
  measureRender,
  type RecordedNode,
  resetHerdrMock,
  type VirtualListViewport,
} from '../kit-standin.ts';
import { planetStage } from '../views/universe/planet/stage.ts';

await installKitStandin();
resetHerdrMock();

export interface ChainableNode extends RecordedNode {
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

export { div };

export const { v_flex, v_virtual_list } = (await import('gpui-base' as string)) as {
  v_flex: () => ChainableNode;
  v_virtual_list: (
    id: string,
    count: number,
    itemSizes: number | readonly number[],
    getKey: (index: number) => string,
    renderRange: (range: { start: number; end: number }) => unknown[],
  ) => ChainableNode;
};

const { uiTokens } = await importMod<{ uiTokens: () => Record<string, string> }>('ui/tokens.ts');
const { computeCanvasBudget, workspaceLayout } = await importMod<{
  computeCanvasBudget: (
    w: number,
    h: number,
    inspectorOpen: boolean,
    panelInspectorWidth: number,
  ) => { canvasWidth: number; canvasHeight: number; narrowWindow: boolean };
  workspaceLayout: (props: Record<string, unknown>) => RecordedNode;
}>('views/shell/layout.ts');

function computeFixtureSkyCover(
  w: number,
  h: number,
): { left: number; top: number; width: number; height: number } {
  const aspect = 1456 / 816;
  const width = Math.max(w, Math.ceil(h * aspect));
  const height = Math.max(h, Math.ceil(w / aspect));
  return {
    left: Math.round((w - width) / 2),
    top: Math.round((h - height) / 2),
    width,
    height,
  };
}
const { renderTopBar } = await importMod<{
  renderTopBar: (props: Record<string, unknown>) => RecordedNode;
}>('views/shell/top-bar.ts');
export const { renderLeftRail } = await importMod<{
  renderLeftRail: (props: Record<string, unknown>) => RecordedNode;
}>('views/shell/rail.ts');
export const { renderActionNoticeBar, renderBottomBar } = await importMod<{
  renderActionNoticeBar: (
    t: Record<string, string>,
    message: string,
    onDismiss: () => void,
  ) => RecordedNode;
  renderBottomBar: (props: Record<string, unknown>) => RecordedNode;
}>('views/shell/bottom-bar.ts');
export const { renderSettingsScreen } = await importMod<{
  renderSettingsScreen: (props: Record<string, unknown>) => RecordedNode;
}>('views/settings/index.ts');
export const { renderUniverseCanvas } = await importMod<{
  renderUniverseCanvas: (props: Record<string, unknown>) => RecordedNode;
}>('views/universe/index.ts');
export const { renderFactoryCanvas } = await importMod<{
  renderFactoryCanvas: (props: Record<string, unknown>) => RecordedNode;
}>('views/factory/index.ts');
export const { renderAgentStrip } = await importMod<{
  renderAgentStrip: (props: Record<string, unknown>) => RecordedNode;
}>('views/agents/parts/agent-strip.ts');
export const { renderAgentTiles } = await importMod<{
  renderAgentTiles: (props: Record<string, unknown>) => RecordedNode;
}>('views/agents/parts/agent-tiles.ts');
export const { StillParts } = await importMod<{ StillParts: new () => object }>(
  'runtime/still-parts.ts',
);
export const { TileScroll } = await importMod<{ TileScroll: new () => object }>(
  'runtime/tile-scroll.ts',
);

export const { renderAgentsTab } = await importMod<{
  renderAgentsTab: (props: {
    agentsView?: import('../../../../src/mods/simian-space/views/agents/roster-view.ts').AgentRosterView;
    stripZone?: RecordedNode | null;
    t: Record<string, string>;
    index: SnapshotIndex;
    selection: SelectionTarget;
    nowMs: number;
    handlers: Record<string, () => void>;
    canvasWidth: number;
    canvasHeight: number;
  }) => RecordedNode;
}>('views/agents/index.ts');
export const { renderEventsTab } = await importMod<{
  renderEventsTab: (props: {
    t: Record<string, string>;
    index: SnapshotIndex;
    selection: SelectionTarget;
    filterKind: EventFilter;
    presentation: ReturnType<typeof eventsModePresentation>;
    nowMs: number;
    handlers: Record<string, () => void>;
    canvasWidth: number;
  }) => RecordedNode;
}>('views/events/index.ts');
export const { RetainedPictures } = await import(
  '../../../../src/lib/simian-herdr-ui/adapter/retained-pictures.ts'
);
export const { SIMIAN_SPACE_SKIN } = await import(
  '../../../../src/lib/simian-herdr-ui/skins/simian-space/skin.ts'
);
export const { createKitHost } = await import(
  '../../../../src/lib/simian-herdr-ui/adapter/host.ts'
);
export const { simianSpaceTokens } = await import(
  '../../../../src/lib/simian-herdr-ui/skins/tokens.ts'
);
export const { renderActivity } = await importMod<
  typeof import('../../../../src/mods/simian-space/views/events/activity/screen.ts')
>('views/events/activity/screen.ts');
export const { EventsScreenState } = await importMod<
  typeof import('../../../../src/mods/simian-space/views/events/activity/screen-state.ts')
>('views/events/activity/screen-state.ts');
const { makePlanet } = await importMod<{
  makePlanet: (
    worlds: { lookup: (body: Body) => { path: string } },
    tokens: Record<string, string>,
    zone: string,
    animated: boolean,
  ) => (body: Body, size: number) => RecordedNode;
}>('views/universe/spatial-stage.ts');
const { renderInspector } = await importMod<{
  renderInspector: (props: Record<string, unknown>) => RecordedNode | null;
}>('views/inspector/index.ts');

export const FACTORY_NOW_MS = Date.parse('2026-10-10T12:00:00Z');
export const LIVE_NOW_MS = 1_760_000_000_000;
export const LIST_NOW_MS = 1_798_600_000_000;
export const LIST_VIEWPORT: VirtualListViewport = { height: 760, overscan: 2 };

export const noop = () => {};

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
  const snapshot: SimianSpaceSnapshot = {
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

function buildLiveFleetFixture(): { snapshot: SimianSpaceSnapshot; index: SnapshotIndex } {
  const machines: LiveInput['machines'] = [
    { name: null, layout: 'ready' },
    { name: 'node-b', layout: 'ready' },
    { name: 'node-c', layout: 'ready' },
    { name: 'node-d', layout: 'ready' },
  ];
  const spaces: LiveInput['spaces'] = Array.from({ length: 12 }, (_, i) => {
    const machine = machines[i % 4]?.name ?? null;
    return {
      id: machine !== null ? `${machine}/sp-${i}` : `sp-${i}`,
      name: `Space ${i}`,
      named: true,
      folder: `/work/sp-${i}`,
      machine,
      branch: 'main',
      active: i === 0,
    };
  });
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
      spaceLabel: `sp-${i % 12}`,
      argv: ['claude'],
      foregroundArgv: ['claude'],
    };
  });
  const agents: LiveInput['agents'] = terminals.map((term, i) => {
    const machine = machines[i % 4]?.name ?? null;
    return {
      address: term.address,
      pane: `p-${i}`,
      space: machine !== null ? `${machine}/sp-${i % 12}` : `sp-${i % 12}`,
      tab: `tab-${i}`,
      status: term.status === 'done' || term.status === null ? 'idle' : term.status,
      sinceMs: LIVE_NOW_MS - i * 1_000,
      app: 'claude',
      programName: 'claude',
      title: term.title,
      paneName: term.name,
      pinned: i === 0,
      focused: i === 0,
    };
  });
  const snapshot = buildLiveSnapshot(
    { machines, spaces, agents, panes: [], terminals },
    LIVE_NOW_MS,
  );
  return { snapshot, index: indexSnapshot(snapshot) };
}

function buildScaledListsFixture(): {
  snapshot: SimianSpaceSnapshot;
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
      placedMachineId: b.placedMachineId,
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
  const snapshot: SimianSpaceSnapshot = {
    ...base,
    bodies,
    attentionQueue,
    events,
    factories: [factory],
  };
  return { snapshot, index: indexSnapshot(snapshot), factory, bigStationId: bigStation.id };
}

export const t = uiTokens();
export const routedFactory = buildRouted415FactoryFixture();
export const liveFleet = buildLiveFleetFixture();
const liveContextSnapshot: SimianSpaceSnapshot = {
  ...liveFleet.snapshot,
  bodies: liveFleet.snapshot.bodies.map((body, idx) => ({
    ...body,
    contextUsed: body.role === 'planet' ? 128_000 + (idx % 3) * 20_000 : null,
    contextCapacity: body.role === 'planet' ? 200_000 : null,
  })),
};
export const liveContextFleet = {
  snapshot: liveContextSnapshot,
  index: indexSnapshot(liveContextSnapshot),
};
export const scaledLists = buildScaledListsFixture();
const missingMetricsFactory: Factory = {
  ...scaledLists.factory,
  stations: scaledLists.factory.stations.map((station) =>
    station.id === scaledLists.bigStationId
      ? {
          ...station,
          metrics: {
            arrivals: 14,
            departures: 11,
            retries: null,
            waitingShare: null,
          },
        }
      : station,
  ),
};
const missingMetricsSnapshot: SimianSpaceSnapshot = {
  ...scaledLists.snapshot,
  factories: [missingMetricsFactory],
};
export const missingMetrics = {
  factory: missingMetricsFactory,
  snapshot: missingMetricsSnapshot,
  index: indexSnapshot(missingMetricsSnapshot),
};
const demoSnapshot = buildDemoSnapshot(LIST_NOW_MS);
export const demoFixture = {
  snapshot: demoSnapshot,
  index: indexSnapshot(demoSnapshot),
};

function buildRemoteHelperFixture(): { snapshot: SimianSpaceSnapshot; index: SnapshotIndex } {
  const snapshot = buildLiveSnapshot(
    {
      machines: [
        { name: null, layout: 'ready' },
        { name: 'node-b', layout: 'ready' },
      ],
      spaces: [
        {
          id: 'sp-0',
          name: 'Space 0',
          named: true,
          folder: '/work/sp-0',
          machine: null,
          branch: 'main',
          active: true,
        },
        {
          id: 'node-b/sp-1',
          name: 'Space 1',
          named: true,
          folder: '/work/sp-1',
          machine: 'node-b',
          branch: 'main',
          active: false,
        },
      ],
      agents: [],
      panes: [],
      terminals: [
        {
          address: 't1',
          state: 'live',
          name: 'Lead',
          template: null,
          title: 'Primary task',
          parent: null,
          cwd: '/work/sp-0',
          foregroundCwd: '/work/sp-0',
          status: 'working',
          app: 'claude',
          statusMessage: 'Coordinating helpers',
          blockedKind: null,
          statusMs: LIVE_NOW_MS - 1_000,
          programName: 'claude',
          spaceLabel: 'sp-0',
          argv: ['claude'],
          foregroundArgv: ['claude'],
        },
        {
          address: 'node-b/t2',
          state: 'live',
          name: 'Remote Helper',
          template: null,
          title: 'Remote check',
          parent: 't1',
          cwd: '/work/sp-0',
          foregroundCwd: '/work/sp-0',
          status: 'blocked',
          app: 'claude',
          statusMessage: 'Approve remote step?',
          blockedKind: 'permission',
          statusMs: LIVE_NOW_MS - 2_000,
          programName: 'claude',
          spaceLabel: null,
          argv: ['claude'],
          foregroundArgv: ['claude'],
        },
      ],
    },
    LIVE_NOW_MS,
  );
  return { snapshot, index: indexSnapshot(snapshot) };
}

function buildLinkedCardFixture(): {
  snapshot: SimianSpaceSnapshot;
  index: SnapshotIndex;
  factoryId: string;
  cardId: string;
  stationId: string | null;
} {
  const baseFac = demoSnapshot.factories[0];
  const card0 = baseFac?.cards[0];
  const parentCard = baseFac?.cards[1];
  const blockerCard = baseFac?.cards[2];
  if (
    !(
      baseFac &&
      card0 &&
      parentCard &&
      blockerCard &&
      parentCard.repository !== null &&
      parentCard.number !== null &&
      blockerCard.repository !== null &&
      blockerCard.number !== null
    )
  ) {
    throw new Error('Demo fixture missing cards for linked card budget scene');
  }
  const blockerKey = `${blockerCard.repository.trim().toLowerCase()}#${blockerCard.number}`;
  const linkedFactory: Factory = {
    ...baseFac,
    cards: baseFac.cards.map((c) =>
      c.id === card0.id
        ? {
            ...c,
            parentRepository: parentCard.repository,
            parentNumber: parentCard.number,
            blockedByKeys: [blockerKey],
            blockedByTotal: 1,
          }
        : c,
    ),
  };
  const snapshot: SimianSpaceSnapshot = {
    ...demoSnapshot,
    factories: [linkedFactory, ...demoSnapshot.factories.slice(1)],
  };
  return {
    snapshot,
    index: indexSnapshot(snapshot),
    factoryId: linkedFactory.id,
    cardId: card0.id,
    stationId: card0.stationId,
  };
}

export const remoteHelperFleet = buildRemoteHelperFixture();
export const linkedCardFixture = buildLinkedCardFixture();
export const evPres = eventsModePresentation('demo', { hasUnknownStatus: false });

export const SHELL_HANDLERS = {
  onSelectTab: noop,
  onAddFactory: noop,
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
  onOpenAbout: noop,
};

export const UNIVERSE_HANDLERS = {
  onClickMachine: noop,
  onZoomMachine: noop,
  onZoomUniverse: noop,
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

export const FACTORY_HANDLERS = {
  onSelectStation: noop,
  onSelectUnclassified: noop,
  onSelectIssue: noop,
  onTogglePhase: noop,
  onFocusPhase: noop,
  onSelectBranch: noop,
  onClearFamily: noop,
  onRefreshBoard: noop,
};

export const LIST_HANDLERS = {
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
  onOpenTerminal: noop,
  onFocusAgent: noop,
  onTogglePinAgent: noop,
  onOpenExternalUrl: noop,
  onToggleExpandedList: noop,
};

export function renderLiveWorkspace(
  scale: UniverseScale,
  systemId: string | null,
  opts?: {
    fleet?: { snapshot: SimianSpaceSnapshot; index: SnapshotIndex };
    scan?: ScanMode;
    mode?: 'live' | 'demo';
    planetId?: string | null;
  },
): RecordedNode {
  const fleet = opts?.fleet ?? liveFleet;
  const scan: ScanMode = opts?.scan ?? 'activity';
  const mode = opts?.mode ?? 'live';
  const planetId = opts?.planetId ?? null;
  const budget = computeCanvasBudget(870, 535, false, INSPECTOR_W);
  const sky = computeFixtureSkyCover(870, 535);
  const machineId =
    scale === 'galaxy' || scale === 'system' || scale === 'planet'
      ? (fleet.snapshot.machines[0]?.id ?? null)
      : null;
  const lens =
    scale === 'system'
      ? new KeptLens().ask(
          lensQuestion(scan, false),
          fleet.snapshot,
          fleet.index,
          LIVE_NOW_MS,
          systemId,
        )
      : null;
  const shellProps = {
    t,
    snapshot: fleet.snapshot,
    index: fleet.index,
    lens,
    tab: 'universe',
    scale,
    scan,
    machineId,
    systemId,
    planetId,
    factoryId: null,
    canGoBack: false,
    isOverlay: false,
    narrowWindow: budget.narrowWindow,
    inspectorOpen: false,
    replayEventId: null,
    reducedMotion: false,
    modePresentation: shellModePresentation(mode, scale),
    nowMs: LIVE_NOW_MS,
    handlers: SHELL_HANDLERS,
  };
  const canvas = renderUniverseCanvas({
    canvasWidth: budget.canvasWidth,
    canvasHeight: budget.canvasHeight,
    expandedLists: new Set(),
    t,
    snapshot: fleet.snapshot,
    index: fleet.index,
    scale,
    scan,
    machineId,
    systemId,
    planetId,
    lens,
    selection: { kind: 'none' },
    reducedMotion: false,
    preferDirectoriesWhenEmpty: true,
    nowMs: LIVE_NOW_MS,
    handlers: UNIVERSE_HANDLERS,
    ...(scale === 'planet' ? planetStage({ ...fleet, nowMs: LIVE_NOW_MS }) : {}),
  });
  return workspaceLayout({
    t,
    narrowWindow: budget.narrowWindow,
    inspectorWidth: INSPECTOR_W,
    skyZone: image(ART.sky).absolute().left(sky.left).top(sky.top).w(sky.width).h(sky.height),
    topBarZone: renderTopBar(shellProps),
    railZone: renderLeftRail(shellProps),
    canvasZone: canvas,
    inspectorZone: null,
    bottomBarZone: renderBottomBar(shellProps),
  });
}

const { readout } = await importMod<{
  readout: (
    tokens: typeof t,
    summary: ReturnType<typeof demoFlow>,
    id: string,
    style: string,
    change: typeof noop,
  ) => RecordedNode;
}>('views/flow/readouts.ts');

import { demoFlow } from '../../../../src/mods/simian-space/model/flow/demo.ts';
export function budgetFlow(body: { id: string }, style: 'detail' | 'cell' | 'card') {
  return readout(
    t,
    demoFlow('planet-arch', '30m', LIST_NOW_MS),
    `flow-${style}-${body.id}`,
    style,
    noop,
  );
}
export function renderInspectorScene(
  fixture: { snapshot: SimianSpaceSnapshot; index: SnapshotIndex },
  selection: SelectionTarget,
  opts?: { mode?: 'live' | 'demo'; nowMs?: number; isZoomed?: boolean },
): RecordedNode | null {
  const mode = opts?.mode ?? 'demo';
  const nowMs = opts?.nowMs ?? LIST_NOW_MS;
  return renderInspector({
    flow: (body: Body) => budgetFlow(body, 'detail'),
    t,
    // Measure the populated orbit at a fixed instant, using the production picture renderer.
    pictures: {
      rings: new MoonRings(),
      still: makePlanet({ lookup: (body) => ({ path: planetArtPath(body.id) }) }, t, 'line', false),
      planet: makePlanet(
        { lookup: (body) => ({ path: planetArtPath(body.id) }) },
        t,
        'detail',
        true,
      ),
      phase: () => 0,
    },
    snapshot: fixture.snapshot,
    index: fixture.index,
    selection,
    bodyActionsFor: (body: Body) => bodyActions(body, mode, false),
    attentionTerminalFor: (body: Body | undefined) =>
      attentionTerminalAction(body !== undefined, mode, false),
    externalUrlActionFor: (url: string | null) => externalUrlAction(url, mode, false),
    eventsPresentation: eventsModePresentation(mode, { hasUnknownStatus: false }),
    isZoomed: opts?.isZoomed ?? false,
    nowMs,
    canvasHeight: 874,
    expandedLists: new Set(),
    laneFilter: '',
    laneSearchInput: makeFakeInputState(),
    stationExitStart: 0,
    familyKey: null,
    family: null,
    handlers: INSPECTOR_HANDLERS,
  });
}

export interface BudgetRow {
  name: string;
  scene: string;
  measuredElements: number;
  ceilingElements: number;
  measuredHostCalls: number;
  ceilingHostCalls: number;
  virtualViewport: VirtualListViewport | null;
  render: () => unknown;
}

export function registerBudgetSuite(title: string, rows: readonly BudgetRow[]): void {
  describe(title, () => {
    for (const row of rows) {
      test(`${row.name}: matches ledger and stays within ceiling`, () => {
        const { elements, hostCalls } = measureRender(row.render, {
          virtualViewport: row.virtualViewport,
        });
        // Ledger: exact match catches any silent growth or dropped when() branch
        expect(elements).toBe(row.measuredElements);
        expect(hostCalls).toBe(row.measuredHostCalls);
        // Hard ceiling: +10% limit raised only on explicit budget review
        expect(elements).toBeLessThanOrEqual(row.ceilingElements);
        expect(hostCalls).toBeLessThanOrEqual(row.ceilingHostCalls);
      });
    }
  });
}
