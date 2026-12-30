import { describe, expect, test } from 'bun:test';
import {
  activeFactory,
  areAllHostsOffline,
  blockedHelpersBelow,
  contextBand,
  countLiveWorkingBodies,
  hasWaitingInSubtree,
  indexSnapshot,
  isAttentionItemHostOffline,
  isHostOffline,
  isMachineAttentionLastKnown,
  isSystemAttentionLastKnown,
  orderedBodies,
  resolveColdStartSystem,
  resolveSelection,
  sameLiveInput,
  sampleBodiesWithCap,
  sampleWithPriority,
  scanEmphasis,
  summarizeBodies,
  summarizeHelpersBelow,
  summarizeMachineAttentionOffline,
} from '../../../src/mods/spaces-plus/model/select.ts';
import type {
  AttentionItem,
  Body,
  Card,
  ExchangeItem,
  Factory,
  LiveInput,
  Machine,
  RawAgent,
  RawMachine,
  RawPane,
  RawSpace,
  RawTerminal,
  SpacesPlusSnapshot,
  Station,
  System,
  TimelineEvent,
  WorkstationItem,
} from '../../../src/mods/spaces-plus/model/types.ts';

function makeBody(overrides: Partial<Body> & Pick<Body, 'id' | 'address'>): Body {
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

function makeSnapshot(): SpacesPlusSnapshot {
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

function makeLiveInput(): LiveInput {
  const machines: RawMachine[] = [
    { name: null, layout: 'ready' },
    { name: 'desk', layout: 'loading' },
  ];
  const spaces: RawSpace[] = [
    {
      id: 's1',
      name: 'Alpha',
      named: true,
      folder: '/home/me/alpha',
      machine: null,
      branch: 'main',
      active: true,
    },
  ];
  const agents: RawAgent[] = [
    {
      address: 't1',
      pane: 'p1',
      space: 's1',
      spaceName: 'Alpha',
      tab: 'tab-1',
      status: 'working',
      sinceMs: 1_500,
      app: 'runner',
      programName: 'runner',
      title: 'Building',
      paneName: 'worker-1',
      pinned: false,
      focused: true,
    },
  ];
  const panes: RawPane[] = [
    {
      pane: 'p1',
      terminal: 't1',
      tab: 'tab-1',
      title: 'Building',
      name: 'worker-1',
      cwd: '/home/me/alpha',
      branch: 'main',
      focused: true,
    },
  ];
  const terminals: RawTerminal[] = [
    {
      address: 't1',
      state: 'live',
      name: 'worker-1',
      template: 'agent',
      title: 'Building',
      parent: null,
      cwd: '/home/me/alpha',
      foregroundCwd: null,
      status: 'working',
      app: 'runner',
      statusMessage: 'Running checks',
      blockedKind: null,
      statusMs: 1_500,
      programName: 'runner',
      spaceLabel: 's1',
      tabLabel: 'tab-1',
      argv: ['runner', '--model', 'nova-2'],
      foregroundArgv: [],
    },
  ];
  return { machines, spaces, agents, panes, terminals };
}

describe('summarizeBodies', () => {
  test('counts total, working, attention (blocked), and moons in one pass', () => {
    const bodies: Body[] = [
      makeBody({ id: 'b1', address: 't1', status: 'working', role: 'planet' }),
      makeBody({ id: 'b2', address: 't2', status: 'blocked', role: 'planet' }),
      makeBody({ id: 'b3', address: 't3', status: 'working', role: 'moon', parentId: 'b1' }),
      makeBody({ id: 'b4', address: 't4', status: 'blocked', role: 'moon', parentId: 'b1' }),
      makeBody({ id: 'b5', address: 't5', status: 'error', role: 'planet' }),
      makeBody({ id: 'b6', address: 't6', status: 'done', role: 'planet' }),
      makeBody({ id: 'b7', address: 't7', status: 'idle', role: 'moon', parentId: 'b2' }),
    ];

    expect(summarizeBodies(bodies)).toEqual({
      total: 7,
      working: 2,
      attention: 2,
      moons: 3,
    });
  });

  test('returns zeros for empty input', () => {
    expect(summarizeBodies([])).toEqual({
      total: 0,
      working: 0,
      attention: 0,
      moons: 0,
    });
  });
});

describe('orderedBodies', () => {
  test('orders pinned first, then status priority, then oldest sinceMs, then address', () => {
    const input: Body[] = [
      makeBody({ id: 'idle-b', address: 't9', status: 'idle', sinceMs: 100 }),
      makeBody({ id: 'work-null', address: 't8', status: 'working', sinceMs: null }),
      makeBody({ id: 'work-new', address: 't7', status: 'working', sinceMs: 500 }),
      makeBody({ id: 'work-old-b', address: 't6', status: 'working', sinceMs: 200 }),
      makeBody({ id: 'work-old-a', address: 't2', status: 'working', sinceMs: 200 }),
      makeBody({ id: 'done-1', address: 't5', status: 'done', sinceMs: 900 }),
      makeBody({ id: 'err-1', address: 't4', status: 'error', sinceMs: 800 }),
      makeBody({ id: 'blk-new', address: 't3', status: 'blocked', sinceMs: 400 }),
      makeBody({ id: 'blk-old', address: 't1', status: 'blocked', sinceMs: 150 }),
      makeBody({ id: 'pin-idle', address: 't10', status: 'idle', pinned: true, sinceMs: 999 }),
      makeBody({ id: 'pin-blk', address: 't11', status: 'blocked', pinned: true, sinceMs: 999 }),
      makeBody({
        id: 'null-pin-blk',
        address: 't0',
        status: 'blocked',
        pinned: null,
        sinceMs: 100,
      }),
    ];

    const result = orderedBodies(input);
    expect(result.map((b) => b.id)).toEqual([
      'pin-blk',
      'pin-idle',
      'null-pin-blk',
      'blk-old',
      'blk-new',
      'err-1',
      'done-1',
      'work-old-a',
      'work-old-b',
      'work-new',
      'work-null',
      'idle-b',
    ]);
    // Input array is not mutated.
    expect(input[0]?.id).toBe('idle-b');
  });
});

describe('sampleWithPriority', () => {
  test('keeps priority items at positions 10..15 in membership while preserving stable display order', () => {
    const items = Array.from({ length: 16 }, (_, idx) => ({
      id: idx,
      blocked: idx >= 10 && idx <= 15,
    }));

    const { shown, remainder } = sampleWithPriority(items, 9, (item) => item.blocked);

    // 3 regular slots (0, 1, 2) + 6 priority slots (10..15), emitted in stable input order
    expect(shown.map((i) => i.id)).toEqual([0, 1, 2, 10, 11, 12, 13, 14, 15]);
    expect(remainder).toBe(7);
    expect(shown.length + remainder).toBe(items.length);
  });

  test('grows cap to keep all protected items when selected + priority exceed limit while preserving stable order', () => {
    const items = Array.from({ length: 12 }, (_, idx) => ({
      id: idx,
      priority: idx >= 2 && idx <= 9,
      selected: idx === 11,
    }));

    const { shown, remainder } = sampleWithPriority(items, 5, (item) => item.priority, {
      isSelected: (item) => item.selected,
    });
    expect(shown.map((i) => i.id)).toEqual([2, 3, 4, 5, 6, 7, 8, 9, 11]);
    expect(remainder).toBe(3);
    expect(shown.length + remainder).toBe(items.length);
  });

  test('display order is identical before and after selecting each member or changing status', () => {
    const bodies: Body[] = [
      makeBody({ id: 'b-0', address: 't0', status: 'working', sinceMs: 30_000 }),
      makeBody({ id: 'b-1', address: 't1', status: 'blocked', sinceMs: 10_000 }),
      makeBody({ id: 'b-2', address: 't2', status: 'idle', sinceMs: 20_000 }),
      makeBody({ id: 'b-3', address: 't3', status: 'done', sinceMs: 5_000 }),
    ];

    const baselineOrder = sampleBodiesWithCap(bodies, 12, null).shown.map((b) => b.id);
    expect(baselineOrder).toEqual(['b-0', 'b-1', 'b-2', 'b-3']);

    // Selecting any member never changes display order
    for (const body of bodies) {
      expect(sampleBodiesWithCap(bodies, 12, body.id).shown.map((b) => b.id)).toEqual(
        baselineOrder,
      );
    }

    // Status change (b-2 goes blocked) never changes display order either
    const mutatedStatus = bodies.map((b) =>
      b.id === 'b-2' ? { ...b, status: 'blocked' as const } : b,
    );
    expect(sampleBodiesWithCap(mutatedStatus, 12, 'b-3').shown.map((b) => b.id)).toEqual(
      baselineOrder,
    );
  });

  test('sampleBodiesWithCap protects selected, blocked, and error membership in stable order, growing past cap when needed', () => {
    const bodies: Body[] = Array.from({ length: 22 }, (_, idx) =>
      makeBody({
        id: `b-${idx}`,
        address: `t${idx}`,
        status: idx < 15 ? 'blocked' : idx === 15 ? 'error' : 'working',
        sinceMs: idx === 0 ? null : 10_000 + (22 - idx) * 1_000,
      }),
    );

    // Selected working body at index 20 with 16 blocked/error bodies (including null sinceMs at b-0) and cap 12:
    // cap grows to 17 so neither selected nor any blocked/error body is dropped, in stable input order.
    const overflow = sampleBodiesWithCap(bodies, 12, 'b-20');
    expect(overflow.shown).toHaveLength(17);
    expect(overflow.remainder).toBe(5);
    expect(overflow.shown.map((b) => b.id)).toEqual([
      ...Array.from({ length: 16 }, (_, k) => `b-${k}`),
      'b-20',
    ]);

    // Within cap: 3 blocked + 1 selected working body + earliest regular bodies up to limit 12, all in stable order.
    const subset: Body[] = Array.from({ length: 20 }, (_, idx) =>
      makeBody({
        id: `s-${idx}`,
        address: `u${idx}`,
        status: idx === 12 || idx === 14 || idx === 16 ? 'blocked' : 'working',
        sinceMs: idx === 12 ? null : 10_000 + (20 - idx) * 1_000,
      }),
    );
    const bounded = sampleBodiesWithCap(subset, 12, 's-19');
    expect(bounded.shown).toHaveLength(12);
    expect(bounded.remainder).toBe(8);
    expect(bounded.shown.map((b) => b.id)).toEqual([
      's-0',
      's-1',
      's-2',
      's-3',
      's-4',
      's-5',
      's-6',
      's-7',
      's-12',
      's-14',
      's-16',
      's-19',
    ]);
    // Selecting an already-visible member keeps the exact same shown list and order
    expect(sampleBodiesWithCap(subset, 12, 's-14').shown.map((b) => b.id)).toEqual([
      's-0',
      's-1',
      's-2',
      's-3',
      's-4',
      's-5',
      's-6',
      's-7',
      's-8',
      's-12',
      's-14',
      's-16',
    ]);
  });

  test('preserves original order when all items fit within limit', () => {
    const items = ['a', 'b', 'c', 'd'];
    const { shown, remainder } = sampleWithPriority(items, 10, (x) => x === 'd');
    expect(shown).toEqual(['a', 'b', 'c', 'd']);
    expect(remainder).toBe(0);
  });

  test('handles limit <= 0 and empty arrays', () => {
    expect(sampleWithPriority([1, 2, 3], 0, () => true)).toEqual({ shown: [], remainder: 3 });
    expect(sampleWithPriority([1, 2, 3], -5, () => true)).toEqual({ shown: [], remainder: 3 });
    expect(sampleWithPriority([], 9, () => true)).toEqual({ shown: [], remainder: 0 });
  });
});

describe('contextBand', () => {
  test('classifies ok, warm, and full at exact 0.65 and 0.85 boundaries', () => {
    expect(contextBand(0, 100)).toBe('ok');
    expect(contextBand(64, 100)).toBe('ok');
    expect(contextBand(649, 1000)).toBe('ok');
    expect(contextBand(65, 100)).toBe('warm');
    expect(contextBand(84, 100)).toBe('warm');
    expect(contextBand(849, 1000)).toBe('warm');
    expect(contextBand(85, 100)).toBe('full');
    expect(contextBand(100, 100)).toBe('full');
    expect(contextBand(120, 100)).toBe('full');
  });

  test('returns unknown for null, non-positive capacity, negative used, or non-finite values', () => {
    expect(contextBand(null, 100)).toBe('unknown');
    expect(contextBand(50, null)).toBe('unknown');
    expect(contextBand(null, null)).toBe('unknown');
    expect(contextBand(50, 0)).toBe('unknown');
    expect(contextBand(50, -10)).toBe('unknown');
    expect(contextBand(-1, 100)).toBe('unknown');
    expect(contextBand(Number.NaN, 100)).toBe('unknown');
    expect(contextBand(50, Number.POSITIVE_INFINITY)).toBe('unknown');
  });
});

describe('scanEmphasis', () => {
  test('emphasizes blocked, error, or blocked-moon bodies in attention scan', () => {
    const working = makeBody({ id: 'w', address: 't1', status: 'working' });
    const blocked = makeBody({ id: 'b', address: 't2', status: 'blocked' });
    const errored = makeBody({ id: 'e', address: 't3', status: 'error' });

    expect(scanEmphasis('attention', working, false)).toBe(0.34);
    expect(scanEmphasis('attention', working, true)).toBe(1);
    expect(scanEmphasis('attention', blocked, false)).toBe(1);
    expect(scanEmphasis('attention', errored, false)).toBe(1);
  });

  test('emphasizes high-context bodies (>= 0.7) and softens unknown/low in context scan', () => {
    const unknown = makeBody({ id: 'u', address: 't1', contextUsed: null, contextCapacity: null });
    const zeroCap = makeBody({ id: 'z', address: 't2', contextUsed: 10, contextCapacity: 0 });
    const low = makeBody({ id: 'l', address: 't3', contextUsed: 69, contextCapacity: 100 });
    const high = makeBody({ id: 'h', address: 't4', contextUsed: 70, contextCapacity: 100 });

    expect(scanEmphasis('context', unknown, false)).toBe(0.55);
    expect(scanEmphasis('context', zeroCap, false)).toBe(0.55);
    expect(scanEmphasis('context', low, false)).toBe(0.5);
    expect(scanEmphasis('context', high, false)).toBe(1);
  });

  test('returns 1 for non-filtering scan modes', () => {
    const body = makeBody({ id: 'w', address: 't1', status: 'idle' });
    expect(scanEmphasis('activity', body, false)).toBe(1);
    expect(scanEmphasis('communication', body, false)).toBe(1);
    expect(scanEmphasis('consumption', body, false)).toBe(1);
    expect(scanEmphasis('ownership', body, false)).toBe(1);
  });
});

describe('indexSnapshot', () => {
  test('builds O(1) maps, groupings, pre-resolved station cards, search text, and sorted lists', () => {
    const snapshot = makeSnapshot();
    const index = indexSnapshot(snapshot);

    expect(index.machineById.get('mach-local')?.displayName).toBe('laptop');
    expect(index.machineById.get('mach-desk')?.displayName).toBe('desk');
    expect(index.systemById.get('sys-alpha')?.name).toBe('Alpha');
    expect(index.systemsByMachine.get('mach-local')?.map((s) => s.id)).toEqual([
      'sys-alpha',
      'sys-beta',
    ]);
    expect(index.systemsByMachine.get('mach-desk')?.map((s) => s.id)).toEqual(['sys-gamma']);

    expect(index.bodyById.get('body-p2')?.status).toBe('blocked');
    expect(index.moonsByParent.get('body-p1')?.map((b) => b.id)).toEqual(['body-m1']);
    expect(index.moonsByParent.get('body-p2')).toBeUndefined();
    expect(index.peersBySystem.get('sys-alpha')?.map((b) => b.id)).toEqual(['body-p1', 'body-p2']);
    expect(index.peersBySystem.get('sys-beta')?.map((b) => b.id)).toEqual(['body-p3']);

    expect(index.exchangeById.get('ex-1')?.summary).toBe('Handed off schema diff');
    expect(index.workstationById.get('ws-1')?.revision).toBe('abc1234');
    expect(index.eventById.get('ev-mid')?.title).toBe('Mid event');

    // Factory index
    expect(index.factoryById.get('fac-1')?.name).toBe('Primary Line');
    const fi = index.factoryIndexById.get('fac-1');
    expect(fi).toBeDefined();
    expect(fi?.stationById.get('st-build')?.label).toBe('Build');
    expect(fi?.cardById.get('card-1')?.number).toBe(101);
    expect(fi?.cardByKey.get('#102')?.id).toBe('card-2');
    // Dangling card ids are filtered out cleanly
    expect(fi?.cardsByStation.get('st-build')?.map((c) => c.id)).toEqual(['card-1', 'card-2']);
    expect(fi?.cardsByStation.get('st-empty')).toEqual([]);
    expect(fi?.unclassifiedCards.map((c) => c.id)).toEqual(['card-draft']);

    // Pre-lowercased card search text includes number/draft, title, waitReason, and discrepancy
    expect(fi?.cardSearchText.get('card-1')).toBe(
      '#101 implement orbital index waiting on review queue',
    );
    expect(fi?.cardSearchText.get('card-2')).toBe(
      '#102 fix telemetry drift closed in tracker while in build',
    );
    expect(fi?.cardSearchText.get('card-draft')).toBe(
      'draft unassigned draft idea no status recorded',
    );

    // Ordered bodies: pinned first (p3), then blocked (p2), done (m1), working (p1), idle (p4)
    expect(index.orderedBodies.map((b) => b.id)).toEqual([
      'body-p3',
      'body-p2',
      'body-m1',
      'body-p1',
      'body-p4',
    ]);

    // Events sorted descending and ascending with deterministic id tiebreaker
    expect(index.eventsDesc.map((e) => e.id)).toEqual(['ev-new-a', 'ev-new-b', 'ev-mid', 'ev-old']);
    expect(index.eventsAsc.map((e) => e.id)).toEqual(['ev-old', 'ev-mid', 'ev-new-a', 'ev-new-b']);
  });
});

describe('activeFactory', () => {
  test('resolves matching factoryId, falls back to first factory, or returns null when empty', () => {
    const snapshot = makeSnapshot();
    const index = indexSnapshot(snapshot);

    expect(activeFactory(snapshot, index, 'fac-2')?.id).toBe('fac-2');
    expect(activeFactory(snapshot, index, null)?.id).toBe('fac-1');
    expect(activeFactory(snapshot, index, 'fac-unknown')?.id).toBe('fac-1');

    const emptySnap: SpacesPlusSnapshot = { ...snapshot, factories: [] };
    const emptyIdx = indexSnapshot(emptySnap);
    expect(activeFactory(emptySnap, emptyIdx, 'fac-1')).toBeNull();
    expect(activeFactory(emptySnap, emptyIdx, null)).toBeNull();
  });
});

describe('resolveColdStartSystem', () => {
  test('prefers the active system with its machine name, falls back honestly to system with agents, or returns null when empty', () => {
    const snapshot = makeSnapshot();
    const activePick = resolveColdStartSystem(snapshot);
    expect(activePick?.heading).toBe('Current system');
    expect(activePick?.system.id).toBe('sys-alpha');
    expect(activePick?.machineName).toBe(activePick?.system.machineName);

    // No system marked active -> picks system with highest attention/working count labeled honestly
    const inactiveSystems = snapshot.systems.map((s) => ({ ...s, active: false }));
    const fallbackPick = resolveColdStartSystem({ ...snapshot, systems: inactiveSystems });
    expect(fallbackPick?.heading).toBe('System with agents');
    expect(fallbackPick?.system.id).toBe('sys-alpha');
    expect(fallbackPick?.machineName).toBe(fallbackPick?.system.machineName);

    // When a secondary inactive system has higher attentionCount, picks that system with its machine name
    const elevatedBeta = inactiveSystems.map((s) =>
      s.id === 'sys-beta' ? { ...s, attentionCount: 5 } : s,
    );
    const betaPick = resolveColdStartSystem({ ...snapshot, systems: elevatedBeta });
    expect(betaPick?.heading).toBe('System with agents');
    expect(betaPick?.system.id).toBe('sys-beta');
    expect(betaPick?.machineName).toBe(betaPick?.system.machineName);

    // S6 + SF2: indexSnapshot lists both cross-machine moons AND cross-machine planets placed in another machine's system
    const remoteMoon = makeBody({
      id: 'body-remote-moon',
      address: 'desk/t9',
      machineId: 'mach-desk',
      machineName: 'desk',
      systemId: 'sys-alpha',
      role: 'moon',
      parentId: 'body-p1',
      status: 'blocked',
      sinceMs: 6_000,
    });
    const remotePlanetInLocalSys = makeBody({
      id: 'body-remote-planet',
      address: 'desk/t10',
      machineId: 'mach-desk',
      machineName: 'desk',
      systemId: 'sys-alpha',
      role: 'planet',
      parentId: null,
      status: 'blocked',
      sinceMs: 5_000,
    });
    const withRemoteBodies = indexSnapshot({
      ...snapshot,
      bodies: [...snapshot.bodies, remoteMoon, remotePlanetInLocalSys],
    });
    const deskRemote = withRemoteBodies.remoteHelpersByMachine.get('mach-desk') ?? [];
    expect(deskRemote.map((e) => [e.helper.id, e.planet.id, e.system?.id ?? null])).toEqual([
      ['body-remote-moon', 'body-p1', 'sys-alpha'],
      ['body-remote-planet', 'body-remote-planet', 'sys-alpha'],
    ]);
    expect(withRemoteBodies.remoteHelpersByMachine.get('mach-local')).toBeUndefined();

    // Empty systems (zero agents anywhere) -> returns null
    const emptySystems = inactiveSystems.map((s) => ({
      ...s,
      planetIds: [],
      moonCount: 0,
      workingCount: 0,
      attentionCount: 0,
    }));
    expect(resolveColdStartSystem({ ...snapshot, systems: emptySystems })).toBeNull();
  });
});

describe('resolveSelection', () => {
  test('resolves every valid SelectionTarget kind via O(1) index lookups', () => {
    const snapshot = makeSnapshot();
    const index = indexSnapshot(snapshot);

    expect(resolveSelection({ kind: 'none' }, snapshot, index)).toEqual({ kind: 'none' });

    const mach = resolveSelection({ kind: 'machine', machineId: 'mach-local' }, snapshot, index);
    expect(mach.kind === 'machine' && mach.machine.id).toBe('mach-local');

    const sys = resolveSelection({ kind: 'system', systemId: 'sys-alpha' }, snapshot, index);
    expect(sys.kind === 'system' && sys.system.id).toBe('sys-alpha');

    const body = resolveSelection({ kind: 'body', bodyId: 'body-p1' }, snapshot, index);
    expect(body.kind === 'body' && body.body.id).toBe('body-p1');

    const ex = resolveSelection({ kind: 'exchange', exchangeId: 'ex-1' }, snapshot, index);
    expect(ex.kind === 'exchange' && ex.exchange.id).toBe('ex-1');

    const ws = resolveSelection({ kind: 'workstation', workstationId: 'ws-1' }, snapshot, index);
    expect(ws.kind === 'workstation' && ws.workstation.id).toBe('ws-1');

    const st = resolveSelection(
      { kind: 'station', factoryId: 'fac-1', stationId: 'st-build' },
      snapshot,
      index,
    );
    expect(st.kind).toBe('station');
    if (st.kind === 'station') {
      expect(st.unclassified).toBe(false);
      expect(st.station?.id).toBe('st-build');
      expect(st.cards.map((c) => c.id)).toEqual(['card-1', 'card-2']);
    }

    const unclass = resolveSelection(
      { kind: 'station', factoryId: 'fac-1', stationId: 'UNCLASSIFIED' },
      snapshot,
      index,
    );
    expect(unclass.kind).toBe('station');
    if (unclass.kind === 'station') {
      expect(unclass.unclassified).toBe(true);
      expect(unclass.station).toBeNull();
      expect(unclass.cards.map((c) => c.id)).toEqual(['card-draft']);
    }

    const unclassTarget = resolveSelection(
      { kind: 'unclassified', factoryId: 'fac-1' },
      snapshot,
      index,
    );
    expect(unclassTarget.kind).toBe('unclassified');
    if (unclassTarget.kind === 'unclassified') {
      expect(unclassTarget.factory.id).toBe('fac-1');
      expect(unclassTarget.cards.map((c) => c.id)).toEqual(['card-draft']);
    }

    const card = resolveSelection(
      { kind: 'card', factoryId: 'fac-1', cardId: 'card-1', fromStationId: 'st-build' },
      snapshot,
      index,
    );
    expect(card.kind).toBe('card');
    if (card.kind === 'card') {
      expect(card.card.id).toBe('card-1');
      expect(card.fromStation?.id).toBe('st-build');
    }

    const cardNullFrom = resolveSelection(
      { kind: 'card', factoryId: 'fac-1', cardId: 'card-2', fromStationId: null },
      snapshot,
      index,
    );
    expect(cardNullFrom.kind === 'card' && cardNullFrom.fromStation).toBeNull();

    const att = resolveSelection({ kind: 'attention' }, snapshot, index);
    expect(att.kind === 'attention' && att.items.length).toBe(1);

    const decisions = resolveSelection({ kind: 'decisions', factoryId: 'fac-1' }, snapshot, index);
    expect(decisions.kind).toBe('decisions');
    if (decisions.kind === 'decisions') {
      expect(decisions.factory.id).toBe('fac-1');
      expect(decisions.stations.every((s) => s.role === 'decision')).toBe(true);
    }

    const ev = resolveSelection({ kind: 'event', eventId: 'ev-old' }, snapshot, index);
    expect(ev.kind === 'event' && ev.event.id).toBe('ev-old');
  });

  test('returns { kind: "gone", what } for every missing id', () => {
    const snapshot = makeSnapshot();
    const index = indexSnapshot(snapshot);

    expect(resolveSelection({ kind: 'machine', machineId: 'missing' }, snapshot, index)).toEqual({
      kind: 'gone',
      what: 'Machine',
    });
    expect(resolveSelection({ kind: 'system', systemId: 'missing' }, snapshot, index)).toEqual({
      kind: 'gone',
      what: 'System',
    });
    expect(resolveSelection({ kind: 'body', bodyId: 'missing' }, snapshot, index)).toEqual({
      kind: 'gone',
      what: 'Agent',
    });
    expect(resolveSelection({ kind: 'exchange', exchangeId: 'missing' }, snapshot, index)).toEqual({
      kind: 'gone',
      what: 'Exchange',
    });
    expect(
      resolveSelection({ kind: 'workstation', workstationId: 'missing' }, snapshot, index),
    ).toEqual({
      kind: 'gone',
      what: 'Workstation',
    });
    expect(resolveSelection({ kind: 'decisions', factoryId: 'missing' }, snapshot, index)).toEqual({
      kind: 'gone',
      what: 'Factory',
    });
    expect(
      resolveSelection(
        { kind: 'station', factoryId: 'missing', stationId: 'st-build' },
        snapshot,
        index,
      ),
    ).toEqual({
      kind: 'gone',
      what: 'Station',
    });
    expect(
      resolveSelection(
        { kind: 'station', factoryId: 'fac-1', stationId: 'missing' },
        snapshot,
        index,
      ),
    ).toEqual({
      kind: 'gone',
      what: 'Station',
    });
    expect(
      resolveSelection(
        { kind: 'card', factoryId: 'missing', cardId: 'card-1', fromStationId: null },
        snapshot,
        index,
      ),
    ).toEqual({
      kind: 'gone',
      what: 'Card',
    });
    expect(
      resolveSelection(
        { kind: 'card', factoryId: 'fac-1', cardId: 'missing', fromStationId: null },
        snapshot,
        index,
      ),
    ).toEqual({
      kind: 'gone',
      what: 'Card',
    });
    expect(
      resolveSelection({ kind: 'unclassified', factoryId: 'missing' }, snapshot, index),
    ).toEqual({
      kind: 'gone',
      what: 'Factory',
    });
    expect(resolveSelection({ kind: 'event', eventId: 'missing' }, snapshot, index)).toEqual({
      kind: 'gone',
      what: 'Event',
    });
  });
});

describe('sameLiveInput', () => {
  test('returns true for identical reference and deep-equal clones', () => {
    const a = makeLiveInput();
    const b = makeLiveInput();
    expect(sameLiveInput(a, a)).toBe(true);
    expect(sameLiveInput(a, b)).toBe(true);
  });

  test('detects single-field changes in machines', () => {
    const base = makeLiveInput();

    const diffLayout = makeLiveInput();
    if (diffLayout.machines[1]) diffLayout.machines[1].layout = 'ready';
    expect(sameLiveInput(base, diffLayout)).toBe(false);

    const diffName = makeLiveInput();
    if (diffName.machines[0]) diffName.machines[0].name = 'laptop';
    expect(sameLiveInput(base, diffName)).toBe(false);

    const diffLen = makeLiveInput();
    diffLen.machines.pop();
    expect(sameLiveInput(base, diffLen)).toBe(false);
  });

  test('SF4 (S04): detects when any of the five LiveInput lists grows by one item', () => {
    const base = makeLiveInput();

    const moreMachines = makeLiveInput();
    moreMachines.machines.push({ name: 'vps', layout: 'ready' });
    expect(sameLiveInput(base, moreMachines)).toBe(false);
    expect(sameLiveInput(moreMachines, base)).toBe(false);

    const moreSpaces = makeLiveInput();
    moreSpaces.spaces.push({
      id: 'sp-extra',
      name: 'Extra',
      named: true,
      folder: '/work/extra',
      machine: null,
      branch: 'main',
      active: false,
    });
    expect(sameLiveInput(base, moreSpaces)).toBe(false);
    expect(sameLiveInput(moreSpaces, base)).toBe(false);

    const moreAgents = makeLiveInput();
    moreAgents.agents.push({
      address: 't-new',
      pane: 'p-new',
      space: 'sp-1',
      spaceName: 'Alpha',
      tab: 'tab-new',
      status: 'working',
      sinceMs: 9_000,
      app: 'claude',
      programName: 'claude',
      title: 'New Agent',
      paneName: 'New',
      pinned: false,
      focused: false,
    });
    expect(sameLiveInput(base, moreAgents)).toBe(false);
    expect(sameLiveInput(moreAgents, base)).toBe(false);

    const morePanes = makeLiveInput();
    morePanes.panes.push({
      pane: 'p-extra',
      terminal: 't-extra',
      tab: 'tab-extra',
      title: 'Extra Pane',
      name: 'Extra',
      cwd: '/work/extra',
      branch: 'main',
      focused: false,
    });
    expect(sameLiveInput(base, morePanes)).toBe(false);
    expect(sameLiveInput(morePanes, base)).toBe(false);

    const moreTerminals = makeLiveInput();
    const firstTerm = moreTerminals.terminals[0];
    expect(firstTerm).toBeDefined();
    if (firstTerm) {
      moreTerminals.terminals.push({ ...firstTerm, address: 't-extra' });
    }
    expect(sameLiveInput(base, moreTerminals)).toBe(false);
    expect(sameLiveInput(moreTerminals, base)).toBe(false);
  });

  test('detects single-field changes in spaces', () => {
    const base = makeLiveInput();

    const diffBranch = makeLiveInput();
    if (diffBranch.spaces[0]) diffBranch.spaces[0].branch = 'feat/next';
    expect(sameLiveInput(base, diffBranch)).toBe(false);

    const diffActive = makeLiveInput();
    if (diffActive.spaces[0]) diffActive.spaces[0].active = false;
    expect(sameLiveInput(base, diffActive)).toBe(false);
  });

  test('detects single-field changes in agents', () => {
    const base = makeLiveInput();

    const diffStatus = makeLiveInput();
    if (diffStatus.agents[0]) diffStatus.agents[0].status = 'blocked';
    expect(sameLiveInput(base, diffStatus)).toBe(false);

    const diffPinned = makeLiveInput();
    if (diffPinned.agents[0]) diffPinned.agents[0].pinned = true;
    expect(sameLiveInput(base, diffPinned)).toBe(false);

    const diffSince = makeLiveInput();
    if (diffSince.agents[0]) diffSince.agents[0].sinceMs = 1_501;
    expect(sameLiveInput(base, diffSince)).toBe(false);
  });

  test('detects single-field changes in panes', () => {
    const base = makeLiveInput();

    const diffCwd = makeLiveInput();
    if (diffCwd.panes[0]) diffCwd.panes[0].cwd = '/home/me/beta';
    expect(sameLiveInput(base, diffCwd)).toBe(false);

    const diffFocused = makeLiveInput();
    if (diffFocused.panes[0]) diffFocused.panes[0].focused = false;
    expect(sameLiveInput(base, diffFocused)).toBe(false);
  });

  test('detects single-field and argv changes in terminals', () => {
    const base = makeLiveInput();

    const diffMsg = makeLiveInput();
    if (diffMsg.terminals[0]) diffMsg.terminals[0].statusMessage = 'Waiting for approval';
    expect(sameLiveInput(base, diffMsg)).toBe(false);

    const diffBlocked = makeLiveInput();
    if (diffBlocked.terminals[0]) diffBlocked.terminals[0].blockedKind = 'question';
    expect(sameLiveInput(base, diffBlocked)).toBe(false);

    const diffArgvItem = makeLiveInput();
    if (diffArgvItem.terminals[0]) diffArgvItem.terminals[0].argv = ['runner', '--model', 'nova-3'];
    expect(sameLiveInput(base, diffArgvItem)).toBe(false);

    const diffArgvLen = makeLiveInput();
    if (diffArgvLen.terminals[0]) diffArgvLen.terminals[0].argv = ['runner'];
    expect(sameLiveInput(base, diffArgvLen)).toBe(false);

    const diffFgCwd = makeLiveInput();
    if (diffFgCwd.terminals[0]) diffFgCwd.terminals[0].foregroundCwd = '/home/me/alpha/sub';
    expect(sameLiveInput(base, diffFgCwd)).toBe(false);

    const diffFgArgv = makeLiveInput();
    if (diffFgArgv.terminals[0])
      diffFgArgv.terminals[0].foregroundArgv = ['claude', '--model', 'm'];
    expect(sameLiveInput(base, diffFgArgv)).toBe(false);
  });

  test('S3: table-driven field sweep flips every key of every Raw* record and asserts sameLiveInput returns false', () => {
    const baseMachine: RawMachine = { name: 'node-a', layout: 'ready' };
    const altMachine: RawMachine = { name: 'node-b', layout: 'unavailable' };

    const baseSpace: RawSpace = {
      id: 'sp-1',
      name: 'Alpha',
      named: true,
      folder: '/work/alpha',
      machine: 'node-a',
      branch: 'main',
      active: true,
    };
    const altSpace: RawSpace = {
      id: 'sp-2',
      name: 'Beta',
      named: false,
      folder: '/work/beta',
      machine: 'node-b',
      branch: 'feat/next',
      active: false,
    };

    const baseAgent: RawAgent = {
      address: 'node-a/t1',
      pane: 'p1',
      space: 'sp-1',
      spaceName: 'Alpha',
      tab: 'tab-1',
      status: 'working',
      sinceMs: 10_000,
      app: 'claude',
      programName: 'claude-code',
      title: 'Initial title',
      paneName: 'Lead',
      pinned: false,
      focused: true,
    };
    const altAgent: RawAgent = {
      address: 'node-a/t2',
      pane: 'p2',
      space: 'sp-2',
      spaceName: 'Beta',
      tab: 'tab-2',
      status: 'blocked',
      sinceMs: 20_000,
      app: 'codex',
      programName: 'codex-cli',
      title: 'Updated title',
      paneName: 'Reviewer',
      pinned: true,
      focused: false,
    };

    const basePane: RawPane = {
      pane: 'p1',
      terminal: 'node-a/t1',
      tab: 'tab-1',
      title: 'Pane title',
      name: 'Pane name',
      cwd: '/work/alpha',
      branch: 'main',
      focused: true,
    };
    const altPane: RawPane = {
      pane: 'p2',
      terminal: 'node-a/t2',
      tab: 'tab-2',
      title: 'Other pane title',
      name: 'Other pane name',
      cwd: '/work/beta',
      branch: 'dev',
      focused: false,
    };

    const baseTerminal: RawTerminal = {
      address: 'node-a/t1',
      state: 'live',
      name: 'Lead',
      template: 'agent',
      title: 'Running tests',
      parent: 'node-a/t0',
      cwd: '/work/alpha',
      foregroundCwd: '/work/alpha/sub',
      status: 'working',
      app: 'claude',
      statusMessage: 'Checking build',
      blockedKind: 'permission',
      statusMs: 15_000,
      programName: 'claude-code',
      spaceLabel: 'sp-1',
      tabLabel: 'tab-1',
      argv: ['claude', '--model', 'm1'],
      foregroundArgv: ['node', 'test.ts'],
    };
    const altTerminal: RawTerminal = {
      address: 'node-a/t2',
      state: 'finished',
      name: 'Helper',
      template: 'shell',
      title: 'Idle shell',
      parent: 'node-a/t9',
      cwd: '/work/beta',
      foregroundCwd: '/work/beta/sub',
      status: 'done',
      app: 'codex',
      statusMessage: 'Done',
      blockedKind: 'question',
      statusMs: 25_000,
      programName: 'codex-cli',
      spaceLabel: 'sp-2',
      tabLabel: 'tab-2',
      argv: ['claude', '--model', 'm2'],
      foregroundArgv: ['bun', 'test'],
    };

    const makeFull = (): LiveInput => ({
      machines: [{ ...baseMachine }],
      spaces: [{ ...baseSpace }],
      agents: [{ ...baseAgent }],
      panes: [{ ...basePane }],
      terminals: [
        {
          ...baseTerminal,
          argv: [...baseTerminal.argv],
          foregroundArgv: [...baseTerminal.foregroundArgv],
        },
      ],
    });

    const base = makeFull();
    expect(sameLiveInput(base, makeFull())).toBe(true);

    let fieldsChecked = 0;

    function sweepSection<K extends keyof LiveInput, T extends LiveInput[K][number]>(
      section: K,
      sample: T,
      alt: T,
    ): void {
      const keys = Object.keys(sample) as (keyof T)[];
      expect(keys.length).toBeGreaterThan(0);
      for (const key of keys) {
        const mutated = makeFull();
        const record = mutated[section][0] as T;
        record[key] = alt[key];
        expect(sameLiveInput(base, mutated)).toBe(false);
        fieldsChecked += 1;
      }
    }

    sweepSection('machines', baseMachine, altMachine);
    sweepSection('spaces', baseSpace, altSpace);
    sweepSection('agents', baseAgent, altAgent);
    sweepSection('panes', basePane, altPane);
    sweepSection('terminals', baseTerminal, altTerminal);

    // 2 + 7 + 13 + 8 + 18 = 48 fields across all five Raw* interfaces
    expect(fieldsChecked).toBe(48);
  });
});

describe('hasWaitingInSubtree and blockedHelpersBelow', () => {
  test('turns the waiting mark on for a planet when a helper of a helper (or any descendant) is blocked, and off when none are blocked', () => {
    const planet = makeBody({ id: 'p-1', address: 't1', role: 'planet', status: 'working' });
    const helper = makeBody({
      id: 'm-1',
      address: 't2',
      role: 'moon',
      parentId: 'p-1',
      status: 'working',
    });
    const grandchildBlocked = makeBody({
      id: 'm-2',
      address: 't3',
      role: 'moon',
      parentId: 'm-1',
      status: 'blocked',
    });
    const quietPlanet = makeBody({ id: 'p-2', address: 't4', role: 'planet', status: 'working' });
    const quietHelper = makeBody({
      id: 'm-3',
      address: 't5',
      role: 'moon',
      parentId: 'p-2',
      status: 'working',
    });
    const quietGrandchild = makeBody({
      id: 'm-4',
      address: 't6',
      role: 'moon',
      parentId: 'm-3',
      status: 'idle',
    });
    const blockedPlanetAlone = makeBody({
      id: 'p-3',
      address: 't7',
      role: 'planet',
      status: 'blocked',
    });

    const snap = {
      ...makeSnapshot(),
      bodies: [
        planet,
        helper,
        grandchildBlocked,
        quietPlanet,
        quietHelper,
        quietGrandchild,
        blockedPlanetAlone,
      ],
    };
    const idx = indexSnapshot(snap);

    // Grandchild blocked: planet, intermediate helper, and grandchild all report waiting = true
    expect(hasWaitingInSubtree(planet, idx)).toBe(true);
    expect(hasWaitingInSubtree(helper, idx)).toBe(true);
    expect(hasWaitingInSubtree(grandchildBlocked, idx)).toBe(true);
    expect(blockedHelpersBelow(planet.id, idx).map((b) => b.id)).toEqual(['m-2']);
    expect(blockedHelpersBelow(helper.id, idx).map((b) => b.id)).toEqual(['m-2']);
    expect(blockedHelpersBelow(grandchildBlocked.id, idx)).toEqual([]);

    // None blocked in subtree: mark off at every level
    expect(hasWaitingInSubtree(quietPlanet, idx)).toBe(false);
    expect(hasWaitingInSubtree(quietHelper, idx)).toBe(false);
    expect(hasWaitingInSubtree(quietGrandchild, idx)).toBe(false);
    expect(blockedHelpersBelow(quietPlanet.id, idx)).toEqual([]);

    // Blocked planet with no helpers: mark on, no blocked helpers below
    expect(hasWaitingInSubtree(blockedPlanetAlone, idx)).toBe(true);
    expect(blockedHelpersBelow(blockedPlanetAlone.id, idx)).toEqual([]);

    // sampleBodiesWithCap protects a working planet past the cap when its grandchild helper is blocked
    const filler = Array.from({ length: 14 }, (_, i) =>
      makeBody({ id: `fill-${i}`, address: `tf-${i}`, role: 'planet', status: 'working' }),
    );
    const capped = sampleBodiesWithCap([...filler, planet], 12, null, idx);
    expect(capped.shown.some((b) => b.id === 'p-1')).toBe(true);

    // Cycle safety: cyclic moonsByParent terminates cleanly without infinite loop
    const cycleA = makeBody({
      id: 'cyc-a',
      address: 'tc-a',
      role: 'moon',
      parentId: 'cyc-b',
      status: 'working',
    });
    const cycleB = makeBody({
      id: 'cyc-b',
      address: 'tc-b',
      role: 'moon',
      parentId: 'cyc-a',
      status: 'working',
    });
    const cycleIdx = {
      moonsByParent: new Map<string, readonly Body[]>([
        ['cyc-a', [cycleB]],
        ['cyc-b', [cycleA]],
      ]),
    };
    expect(hasWaitingInSubtree(cycleA, cycleIdx)).toBe(false);
    expect(blockedHelpersBelow('cyc-a', cycleIdx)).toEqual([]);
    expect(summarizeHelpersBelow('cyc-a', cycleIdx)).toEqual({
      total: 1,
      direct: 1,
      blocked: [],
    });
  });

  test('Review 8 step 5 (S5): summarizeHelpersBelow counts every descendant once for planets and intermediate moons so planet totals sum to system moonCount', () => {
    const planetA = makeBody({ id: 'p-a', address: 't1', role: 'planet', status: 'working' });
    const moonA1 = makeBody({
      id: 'm-a1',
      address: 't2',
      role: 'moon',
      parentId: 'p-a',
      status: 'working',
    });
    const grandchildA2 = makeBody({
      id: 'm-a2',
      address: 't3',
      role: 'moon',
      parentId: 'm-a1',
      status: 'blocked',
    });
    const greatGrandchildA3 = makeBody({
      id: 'm-a3',
      address: 't4',
      role: 'moon',
      parentId: 'm-a2',
      status: 'idle',
    });
    const planetB = makeBody({ id: 'p-b', address: 't5', role: 'planet', status: 'idle' });
    const moonB1 = makeBody({
      id: 'm-b1',
      address: 't6',
      role: 'moon',
      parentId: 'p-b',
      status: 'working',
    });

    const baseSnap = makeSnapshot();
    const firstSys = baseSnap.systems[0];
    if (!firstSys) throw new Error('expected base system');
    const sysAlpha: System = {
      ...firstSys,
      planetIds: ['p-a', 'p-b'],
      moonCount: 4,
    };
    const snap: SpacesPlusSnapshot = {
      ...baseSnap,
      systems: [sysAlpha],
      bodies: [planetA, moonA1, grandchildA2, greatGrandchildA3, planetB, moonB1],
    };
    const idx = indexSnapshot(snap);

    // Planet A: 3 total descendants (m-a1, m-a2, m-a3), 1 direct (m-a1), 1 blocked (m-a2)
    const sumA = summarizeHelpersBelow('p-a', idx);
    expect(sumA.total).toBe(3);
    expect(sumA.direct).toBe(1);
    expect(sumA.blocked.map((b) => b.id)).toEqual(['m-a2']);

    // Intermediate moon m-a1: 2 total descendants (m-a2, m-a3), 1 direct (m-a2), 1 blocked (m-a2)
    const sumA1 = summarizeHelpersBelow('m-a1', idx);
    expect(sumA1.total).toBe(2);
    expect(sumA1.direct).toBe(1);
    expect(sumA1.blocked.map((b) => b.id)).toEqual(['m-a2']);

    // Planet B: 1 total, 1 direct, 0 blocked
    const sumB = summarizeHelpersBelow('p-b', idx);
    expect(sumB).toEqual({ total: 1, direct: 1, blocked: [] });

    // Sum of all planets' descendant helper counts equals sys.moonCount
    const peers = idx.peersBySystem.get(sysAlpha.id) ?? [];
    const summedMoons = peers.reduce((acc, p) => acc + summarizeHelpersBelow(p.id, idx).total, 0);
    expect(summedMoons).toBe(sysAlpha.moonCount);
  });

  test('Review 9 step 2 (S1 + M3): countLiveWorkingBodies excludes offline-hosted bodies in both rail and system pills, and Last known follows host everywhere regardless of badge machine state', () => {
    const onlineMachine: Machine = {
      id: 'm-online',
      machineKey: null,
      displayName: 'Online',
      connection: 'connected',
      lastSeenMs: 1000,
      gpuUtilization: null,
      systemIds: ['sys-online'],
      workingCount: 1,
      attentionCount: 1,
      totalAgents: 1,
    };
    const offlineMachine: Machine = {
      id: 'm-offline',
      machineKey: 'offline',
      displayName: 'Offline',
      connection: 'offline',
      lastSeenMs: 500,
      gpuUtilization: null,
      systemIds: ['sys-offline', 'sys-offline-b'],
      workingCount: 2,
      attentionCount: 1,
      totalAgents: 3,
    };
    const loadingMachine: Machine = {
      id: 'm-loading',
      machineKey: 'loading',
      displayName: 'Loading',
      connection: 'loading',
      lastSeenMs: null,
      gpuUtilization: null,
      systemIds: ['sys-loading'],
      workingCount: 1,
      attentionCount: 1,
      totalAgents: 1,
    };
    const unknownMachine: Machine = {
      id: 'm-unknown',
      machineKey: 'unknown',
      displayName: 'Unknown',
      connection: 'unknown',
      lastSeenMs: null,
      gpuUtilization: null,
      systemIds: ['sys-unknown'],
      workingCount: 1,
      attentionCount: 1,
      totalAgents: 1,
    };
    const machines: Machine[] = [onlineMachine, offlineMachine, loadingMachine, unknownMachine];
    const sysOnline: System = {
      id: 'sys-online',
      machineId: 'm-online',
      machineName: 'Online',
      name: 'OnlineSys',
      named: true,
      unassigned: false,
      folder: null,
      branch: null,
      active: true,
      planetIds: ['b-online-work'],
      moonCount: 1,
      workingCount: 2,
      attentionCount: 1,
      recentActivity: null,
    };
    const sysOffline: System = {
      id: 'sys-offline',
      machineId: 'm-offline',
      machineName: 'Offline',
      name: 'OfflineSys',
      named: true,
      unassigned: false,
      folder: null,
      branch: null,
      active: false,
      planetIds: [],
      moonCount: 0,
      workingCount: 0,
      attentionCount: 1,
      recentActivity: null,
    };
    const sysOfflineB: System = {
      id: 'sys-offline-b',
      machineId: 'm-offline',
      machineName: 'Offline',
      name: 'OfflineSysB',
      named: true,
      unassigned: false,
      folder: null,
      branch: null,
      active: false,
      planetIds: [],
      moonCount: 0,
      workingCount: 0,
      attentionCount: 1,
      recentActivity: null,
    };
    const sysLoading: System = {
      id: 'sys-loading',
      machineId: 'm-loading',
      machineName: 'Loading',
      name: 'LoadingSys',
      named: true,
      unassigned: false,
      folder: null,
      branch: null,
      active: false,
      planetIds: [],
      moonCount: 0,
      workingCount: 0,
      attentionCount: 1,
      recentActivity: null,
    };
    const sysUnknown: System = {
      id: 'sys-unknown',
      machineId: 'm-unknown',
      machineName: 'Unknown',
      name: 'UnknownSys',
      named: true,
      unassigned: false,
      folder: null,
      branch: null,
      active: false,
      planetIds: [],
      moonCount: 0,
      workingCount: 0,
      attentionCount: 1,
      recentActivity: null,
    };
    const systems: System[] = [sysOnline, sysOffline, sysOfflineB, sysLoading, sysUnknown];

    // Working bodies: connected planet + offline-hosted helper placed in sys-online, plus loading + unknown
    const bodies: Body[] = [
      makeBody({
        id: 'b-online-work',
        address: 't1',
        machineId: 'm-online',
        systemId: 'sys-online',
        status: 'working',
      }),
      makeBody({
        id: 'b-offline-helper',
        address: 'offline/t2',
        machineId: 'm-offline',
        systemId: 'sys-online',
        role: 'moon',
        parentId: 'b-online-work',
        status: 'working',
      }),
      makeBody({
        id: 'b-loading-work',
        address: 'loading/t1',
        machineId: 'm-loading',
        systemId: 'sys-loading',
        status: 'working',
      }),
      makeBody({
        id: 'b-unknown-work',
        address: 'unknown/t1',
        machineId: 'm-unknown',
        systemId: 'sys-unknown',
        status: 'working',
      }),
    ];
    const idx = indexSnapshot({ ...makeSnapshot(), machines, systems, bodies });

    // Shared countLiveWorkingBodies excludes offline-hosted bodies in BOTH rail total and system pill
    expect(countLiveWorkingBodies(bodies, idx)).toBe(3);
    expect(countLiveWorkingBodies(idx.bodiesBySystem.get('sys-online') ?? [], idx)).toBe(1);
    expect(isHostOffline({ machineId: 'm-online' }, idx)).toBe(false);
    expect(isHostOffline({ machineId: 'm-offline' }, idx)).toBe(true);

    // Step 2d: areAllHostsOffline for planet helper pill (all offline -> true; mixed or empty -> false)
    expect(areAllHostsOffline([], idx)).toBe(false);
    expect(areAllHostsOffline([{ machineId: 'm-offline' }], idx)).toBe(true);
    expect(areAllHostsOffline([{ machineId: 'm-offline' }, { machineId: 'm-online' }], idx)).toBe(
      false,
    );
    expect(areAllHostsOffline([{ machineId: 'm-loading' }], idx)).toBe(false);
    expect(areAllHostsOffline([{ machineId: 'm-unknown' }], idx)).toBe(false);

    // S1 mirror case: Host offline, placed on CONNECTED machine/system -> Last known on item, machine, AND system!
    const hostOfflineOnOnline = { machineId: 'm-offline', systemId: 'sys-online' };
    expect(isAttentionItemHostOffline(hostOfflineOnOnline, idx)).toBe(true);
    expect(isMachineAttentionLastKnown(onlineMachine, [hostOfflineOnOnline], idx)).toBe(true);
    expect(isSystemAttentionLastKnown(sysOnline, [hostOfflineOnOnline], idx)).toBe(true);
    expect(summarizeMachineAttentionOffline(onlineMachine, [hostOfflineOnOnline], idx)).toEqual({
      counted: 1,
      offlineHostCount: 1,
      allOffline: true,
      mixed: false,
    });

    // Case 2: Host connected, placed system on offline machine -> LIVE on item, plain on offline machine + system
    const hostOnlineOnOffline = { machineId: 'm-online', systemId: 'sys-offline' };
    expect(isAttentionItemHostOffline(hostOnlineOnOffline, idx)).toBe(false);
    expect(isMachineAttentionLastKnown(offlineMachine, [hostOnlineOnOffline], idx)).toBe(false);
    expect(isSystemAttentionLastKnown(sysOffline, [hostOnlineOnOffline], idx)).toBe(false);

    // Case 3: Both host and placed system offline -> Last known on item, machine, and system
    const bothOffline = { machineId: 'm-offline', systemId: 'sys-offline' };
    expect(isAttentionItemHostOffline(bothOffline, idx)).toBe(true);
    expect(isMachineAttentionLastKnown(offlineMachine, [bothOffline], idx)).toBe(true);
    expect(isSystemAttentionLastKnown(sysOffline, [bothOffline], idx)).toBe(true);

    // Mixed (1 offline host + 2 live hosts): badge stays plain, summary reports mixed 1 of 3
    const mixedQueue = [
      bothOffline,
      hostOnlineOnOffline,
      { machineId: 'm-loading', systemId: 'sys-offline' },
    ];
    expect(
      summarizeMachineAttentionOffline({ ...offlineMachine, attentionCount: 3 }, mixedQueue, idx),
    ).toEqual({
      counted: 3,
      offlineHostCount: 1,
      allOffline: false,
      mixed: true,
    });
    expect(
      isMachineAttentionLastKnown({ ...offlineMachine, attentionCount: 3 }, mixedQueue, idx),
    ).toBe(false);
    expect(isSystemAttentionLastKnown({ ...sysOffline, attentionCount: 3 }, mixedQueue, idx)).toBe(
      false,
    );

    // Offline machine with zero attentionCount is never Last known
    expect(
      summarizeMachineAttentionOffline({ ...offlineMachine, attentionCount: 0 }, [], idx),
    ).toEqual({
      counted: 0,
      offlineHostCount: 0,
      allOffline: false,
      mixed: false,
    });

    // Review 9 gap 5: a live-hosted request in sys-offline-b must NOT flip sys-offline's Last known off
    const liveInOtherSys = { machineId: 'm-online', systemId: 'sys-offline-b' };
    expect(isSystemAttentionLastKnown(sysOffline, [bothOffline, liveInOtherSys], idx)).toBe(true);
    expect(isSystemAttentionLastKnown(sysOfflineB, [bothOffline, liveInOtherSys], idx)).toBe(false);

    // Host online, placed system on unknown machine -> live on item and plain on unknown machine
    const hostOnlineOnUnknown = { machineId: 'm-online', systemId: 'sys-unknown' };
    expect(isAttentionItemHostOffline(hostOnlineOnUnknown, idx)).toBe(false);
    expect(isMachineAttentionLastKnown(unknownMachine, [hostOnlineOnUnknown], idx)).toBe(false);

    // Loading and unknown hosts are NOT offline / NOT Last known
    const hostLoading = { machineId: 'm-loading', systemId: 'sys-loading' };
    const hostUnknown = { machineId: 'm-unknown', systemId: 'sys-unknown' };
    const hostLoadingOnOffline = { machineId: 'm-loading', systemId: 'sys-offline' };
    const hostUnknownOnOffline = { machineId: 'm-unknown', systemId: 'sys-offline' };
    expect(isAttentionItemHostOffline(hostLoading, idx)).toBe(false);
    expect(isAttentionItemHostOffline(hostUnknown, idx)).toBe(false);
    expect(isAttentionItemHostOffline(hostLoadingOnOffline, idx)).toBe(false);
    expect(isAttentionItemHostOffline(hostUnknownOnOffline, idx)).toBe(false);
    expect(isMachineAttentionLastKnown(loadingMachine, [hostLoading], idx)).toBe(false);
    expect(isMachineAttentionLastKnown(unknownMachine, [hostUnknown], idx)).toBe(false);
    expect(isMachineAttentionLastKnown(offlineMachine, [hostLoadingOnOffline], idx)).toBe(false);
    expect(isMachineAttentionLastKnown(offlineMachine, [hostUnknownOnOffline], idx)).toBe(false);
    expect(isSystemAttentionLastKnown(sysOffline, [hostLoadingOnOffline], idx)).toBe(false);
    expect(isSystemAttentionLastKnown(sysOffline, [hostUnknownOnOffline], idx)).toBe(false);
  });
});
