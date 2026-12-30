import type {
  AttentionItem,
  Body,
  Card,
  ExchangeItem,
  Factory,
  Machine,
  SpacesPlusSnapshot,
  Station,
  System,
  TimelineEvent,
  WorkstationItem,
} from '../../../../src/mods/spaces-plus/model/types.ts';

export function makeBody(overrides: Partial<Body> & Pick<Body, 'id' | 'address'>): Body {
  return {
    machineId: 'mach-local',
    machineName: 'laptop',
    systemId: 'sys-alpha',
    systemName: 'Alpha',
    ownSpaceName: null,
    paneId: 'p1',
    tabId: 'tab-1',
    role: 'planet',
    parentId: null,
    label: overrides.id,
    labelKind: 'name',
    title: null,
    software: 'runner',
    modelName: null,
    modelSource: null,
    modelSizeLabel: null,
    sizeBand: 'unknown',
    account: null,
    accountInferred: false,
    status: 'working',
    sinceMs: 1_000,
    sinceSource: 'agent',
    pinned: false,
    focused: false,
    unreadCompletion: false,
    currentTask: null,
    lastAction: null,
    lastActionAtMs: null,
    blockedKind: null,
    blockedRequest: null,
    rateLabel: null,
    intensity: null,
    contextUsed: null,
    contextCapacity: null,
    cwd: '/home/me/work',
    branch: 'main',
    workstationId: null,
    cardKey: null,
    cardNumber: null,
    cardTitle: null,
    factoryId: null,
    moonIds: [],
    processes: [],
    history: [],
    ...overrides,
  };
}

function makeCard(overrides: Partial<Card> & Pick<Card, 'id' | 'title'>): Card {
  return {
    itemType: overrides.number !== undefined && overrides.number !== null ? 'issue' : 'draft',
    repository: null,
    number: null,
    kind: 'feature',
    kindSource: 'label',
    stationId: null,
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
    placedAtMs: 2_000,
    seatLabel: null,
    bodyId: null,
    worktreePath: null,
    prNumber: null,
    prUrl: null,
    url: null,
    latestEvidence: null,
    ...overrides,
  };
}

function makeStation(
  overrides: Partial<Station> & Pick<Station, 'id' | 'code' | 'label'>,
): Station {
  return {
    phaseId: 'phase-work',
    column: 'carving',
    presence: 'board-and-blueprint',
    role: 'work',
    cardIds: [],
    oldestPlacedAtMs: null,
    exits: [],
    metrics: {
      arrivals: null,
      departures: null,
      retries: null,
      waitingShare: null,
    },
    ...overrides,
  };
}

function makeFactory(overrides: Partial<Factory> & Pick<Factory, 'id' | 'name'>): Factory {
  return {
    repository: 'example/widget',
    boardLabel: 'Widget Board',
    blueprintVersion: 'v1',
    blueprintMismatchNote: null,
    sourceLabel: 'Fixture',
    refreshedAtMs: 5_000,
    boardUpdatedAtMs: null,
    staleError: null,
    lineState: 'active',
    pauseReason: null,
    driverLabel: null,
    workforceOccupied: null,
    workforceCapacity: null,
    phases: [],
    stations: [],
    cards: [],
    unclassifiedCardIds: [],
    decisionCount: 0,
    discrepancyCount: 0,
    ...overrides,
  };
}

export function makeSnapshot(): SpacesPlusSnapshot {
  const machines: Machine[] = [
    {
      id: 'mach-local',
      machineKey: null,
      displayName: 'laptop',
      connection: 'connected',
      lastSeenMs: 10_000,
      systemIds: ['sys-alpha', 'sys-beta'],
      workingCount: 2,
      attentionCount: 1,
      totalAgents: 4,
      gpuUtilization: null,
    },
    {
      id: 'mach-desk',
      machineKey: 'desk',
      displayName: 'desk',
      connection: 'connected',
      lastSeenMs: 10_000,
      systemIds: ['sys-gamma'],
      workingCount: 0,
      attentionCount: 0,
      totalAgents: 1,
      gpuUtilization: null,
    },
  ];

  const systems: System[] = [
    {
      id: 'sys-alpha',
      machineId: 'mach-local',
      machineName: 'laptop',
      name: 'Alpha',
      named: true,
      unassigned: false,
      folder: '/home/me/alpha',
      branch: 'main',
      active: true,
      planetIds: ['body-p1', 'body-p2'],
      moonCount: 1,
      workingCount: 1,
      attentionCount: 1,
      recentActivity: null,
    },
    {
      id: 'sys-beta',
      machineId: 'mach-local',
      machineName: 'laptop',
      name: 'Beta',
      named: true,
      unassigned: false,
      folder: '/home/me/beta',
      branch: 'feat/ui',
      active: false,
      planetIds: ['body-p3'],
      moonCount: 0,
      workingCount: 1,
      attentionCount: 0,
      recentActivity: null,
    },
    {
      id: 'sys-gamma',
      machineId: 'mach-desk',
      machineName: 'desk',
      name: 'Gamma',
      named: true,
      unassigned: false,
      folder: '/home/me/gamma',
      branch: 'main',
      active: false,
      planetIds: ['body-p4'],
      moonCount: 0,
      workingCount: 0,
      attentionCount: 0,
      recentActivity: null,
    },
  ];

  const bodies: Body[] = [
    makeBody({
      id: 'body-p1',
      address: 't1',
      systemId: 'sys-alpha',
      status: 'working',
      sinceMs: 3_000,
      moonIds: ['body-m1'],
    }),
    makeBody({
      id: 'body-p2',
      address: 't2',
      systemId: 'sys-alpha',
      status: 'blocked',
      sinceMs: 2_000,
      blockedKind: 'permission',
      blockedRequest: 'Approve deploy step',
    }),
    makeBody({
      id: 'body-m1',
      address: 't3',
      systemId: 'sys-alpha',
      role: 'moon',
      parentId: 'body-p1',
      status: 'done',
      sinceMs: 4_000,
    }),
    makeBody({
      id: 'body-p3',
      address: 't4',
      systemId: 'sys-beta',
      status: 'working',
      pinned: true,
      sinceMs: 5_000,
    }),
    makeBody({
      id: 'body-p4',
      address: 'desk/t1',
      machineId: 'mach-desk',
      machineName: 'desk',
      systemId: 'sys-gamma',
      status: 'idle',
      sinceMs: 1_000,
    }),
  ];

  const card1 = makeCard({
    id: 'card-1',
    number: 101,
    title: 'Implement Orbital Index',
    stationId: 'st-build',
    waitReason: 'Waiting on Review Queue',
  });
  const card2 = makeCard({
    id: 'card-2',
    number: 102,
    title: 'Fix Telemetry Drift',
    stationId: 'st-build',
    discrepancy: 'Closed in tracker while in Build',
  });
  const cardDraft = makeCard({
    id: 'card-draft',
    number: null,
    title: 'Unassigned Draft Idea',
    stationId: null,
    waitReason: 'No status recorded',
  });

  const stations: Station[] = [
    makeStation({
      id: 'st-build',
      code: 'B1',
      label: 'Build',
      cardIds: ['card-1', 'card-2', 'card-dangling'],
    }),
    makeStation({
      id: 'st-empty',
      code: 'E1',
      label: 'Empty',
      cardIds: [],
    }),
  ];

  const factories: Factory[] = [
    makeFactory({
      id: 'fac-1',
      name: 'Primary Line',
      stations,
      cards: [card1, card2, cardDraft],
      unclassifiedCardIds: ['card-draft', 'card-missing'],
    }),
    makeFactory({
      id: 'fac-2',
      name: 'Secondary Line',
    }),
  ];

  const exchanges: ExchangeItem[] = [
    {
      id: 'ex-1',
      atMs: 8_000,
      fromId: 'body-p1',
      fromLabel: 'p1',
      toId: 'body-p2',
      toLabel: 'p2',
      systemId: 'sys-alpha',
      summary: 'Handed off schema diff',
      body: 'Details here',
    },
  ];

  const workstations: WorkstationItem[] = [
    {
      id: 'ws-1',
      machineName: 'laptop',
      repository: 'example/widget',
      path: '/home/me/alpha',
      branch: 'main',
      revision: 'abc1234',
      changedFiles: 2,
      hasConflicts: false,
      activeProcesses: ['test'],
      bodyIds: ['body-p1'],
    },
  ];

  const attentionQueue: AttentionItem[] = [
    {
      id: 'att-1',
      bodyId: 'body-p2',
      address: 't2',
      name: 'body-p2',
      role: 'planet',
      parentName: null,
      machineId: 'mach-local',
      machineName: 'laptop',
      systemId: 'sys-alpha',
      systemName: 'Alpha',
      waitingSinceMs: 2_000,
      blockedKind: 'permission',
      requestSummary: 'Approve deploy step',
      lastExchange: null,
    },
  ];

  const events: TimelineEvent[] = [
    {
      id: 'ev-mid',
      atMs: 5_000,
      kind: 'transition',
      title: 'Mid event',
      detail: 'Mid detail',
      bodyId: 'body-p1',
      cardNumber: 101,
      systemId: 'sys-alpha',
    },
    {
      id: 'ev-old',
      atMs: 2_000,
      kind: 'attention',
      title: 'Old event',
      detail: 'Old detail',
      bodyId: 'body-p2',
      cardNumber: null,
      systemId: 'sys-alpha',
    },
    {
      id: 'ev-new-b',
      atMs: 9_000,
      kind: 'completion',
      title: 'New B',
      detail: 'Tie B',
      bodyId: 'body-m1',
      cardNumber: null,
      systemId: 'sys-alpha',
    },
    {
      id: 'ev-new-a',
      atMs: 9_000,
      kind: 'exchange',
      title: 'New A',
      detail: 'Tie A',
      bodyId: null,
      cardNumber: null,
      systemId: 'sys-alpha',
    },
  ];

  return {
    mode: 'demo',
    capturedAtMs: 10_000,
    machines,
    systems,
    bodies,
    exchanges,
    workstations,
    attentionQueue,
    factories,
    events,
  };
}
