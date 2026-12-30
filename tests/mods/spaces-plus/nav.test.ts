import { describe, expect, test } from 'bun:test';
import {
  matchSamePositionDoubleClick,
  resolveRepeatClick,
  SAME_POSITION_CLICK_RADIUS_PX,
} from '../../../src/mods/spaces-plus/model/nav/click.ts';
import { navigate } from '../../../src/mods/spaces-plus/model/nav/reduce.ts';
import {
  cameraFields,
  collapsedPhasesFor,
  createInitialNavState,
  resolveEscape,
  selectionSubjectKey,
} from '../../../src/mods/spaces-plus/model/nav/state.ts';
import type { SnapshotIndex } from '../../../src/mods/spaces-plus/model/select.ts';
import { indexSnapshot } from '../../../src/mods/spaces-plus/model/select.ts';
import type {
  Body,
  Card,
  Factory,
  Machine,
  Phase,
  SpacesPlusSnapshot,
  Station,
  System,
} from '../../../src/mods/spaces-plus/model/types.ts';

function makeBody(overrides: Partial<Body> & Pick<Body, 'id' | 'address'>): Body {
  return {
    machineId: 'mach-1',
    machineName: 'laptop',
    systemId: 'sys-1',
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
    cwd: '/work/alpha',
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
    column: 'delivery',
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

function makeFixture(): { snapshot: SpacesPlusSnapshot; index: SnapshotIndex } {
  const machines: Machine[] = [
    {
      id: 'mach-1',
      machineKey: null,
      displayName: 'laptop',
      connection: 'connected',
      lastSeenMs: 10_000,
      systemIds: ['sys-1'],
      workingCount: 3,
      attentionCount: 0,
      totalAgents: 5,
      gpuUtilization: null,
    },
    {
      id: 'mach-2',
      machineKey: 'rig',
      displayName: 'rig',
      connection: 'connected',
      lastSeenMs: 10_000,
      systemIds: ['sys-2'],
      workingCount: 1,
      attentionCount: 0,
      totalAgents: 1,
      gpuUtilization: null,
    },
  ];

  const systems: System[] = [
    {
      id: 'sys-1',
      machineId: 'mach-1',
      machineName: 'laptop',
      name: 'Alpha',
      named: true,
      unassigned: false,
      folder: '/work/alpha',
      branch: 'main',
      active: true,
      planetIds: ['p1', 'p2', 'p3'],
      moonCount: 2,
      workingCount: 3,
      attentionCount: 0,
      recentActivity: null,
    },
    {
      id: 'sys-2',
      machineId: 'mach-2',
      machineName: 'rig',
      name: 'Beta',
      named: true,
      unassigned: false,
      folder: '/work/beta',
      branch: 'main',
      active: false,
      planetIds: ['p4'],
      moonCount: 0,
      workingCount: 1,
      attentionCount: 0,
      recentActivity: null,
    },
  ];

  const bodies: Body[] = [
    makeBody({ id: 'p1', address: 't1', systemId: 'sys-1', moonIds: ['m1', 'm2'] }),
    makeBody({ id: 'p2', address: 't2', systemId: 'sys-1' }),
    makeBody({ id: 'p3', address: 't3', systemId: 'sys-1' }),
    makeBody({ id: 'm1', address: 't1-m1', systemId: 'sys-1', role: 'moon', parentId: 'p1' }),
    makeBody({ id: 'm2', address: 't1-m2', systemId: 'sys-1', role: 'moon', parentId: 'p1' }),
    makeBody({
      id: 'p4',
      address: 'rig/t4',
      machineId: 'mach-2',
      machineName: 'rig',
      systemId: 'sys-2',
      systemName: 'Beta',
    }),
  ];

  const phases: Phase[] = [
    {
      id: 'phase-carving',
      label: 'Carving',
      column: 'carving',
      stationIds: ['st-parked'],
      collapsedByDefault: false,
    },
    {
      id: 'phase-human',
      label: 'Human Decisions',
      column: 'decisions',
      stationIds: ['st-human-1', 'st-human-2'],
      collapsedByDefault: false,
    },
    {
      id: 'phase-terminal',
      label: 'Terminal',
      column: 'delivery',
      stationIds: ['st-done'],
      collapsedByDefault: true,
    },
  ];

  const stations: Station[] = [
    makeStation({
      id: 'st-parked',
      code: 'P',
      label: 'Parked',
      phaseId: 'phase-carving',
      column: 'carving',
      role: 'parked',
      cardIds: ['card-10'],
    }),
    makeStation({
      id: 'st-human-1',
      code: 'H1',
      label: 'Human Review',
      phaseId: 'phase-human',
      column: 'decisions',
      role: 'decision',
      cardIds: ['card-42', 'card-43'],
    }),
    makeStation({
      id: 'st-human-2',
      code: 'H2',
      label: 'Human Merge',
      phaseId: 'phase-human',
      column: 'decisions',
      role: 'decision',
      cardIds: [],
    }),
    makeStation({
      id: 'st-done',
      code: 'D',
      label: 'Done',
      phaseId: 'phase-terminal',
      column: 'delivery',
      role: 'done',
      cardIds: [],
    }),
  ];

  const cards: Card[] = [
    makeCard({ id: 'card-10', number: 10, title: 'Parked spec', stationId: 'st-parked' }),
    makeCard({ id: 'card-42', number: 42, title: 'Auth flow', stationId: 'st-human-1' }),
    makeCard({ id: 'card-43', number: 43, title: 'Retry policy', stationId: 'st-human-1' }),
  ];

  const factory1: Factory = {
    id: 'fac-1',
    name: 'Core Factory',
    repository: 'org/core',
    boardLabel: 'Core Board',
    blueprintVersion: 'v1',
    blueprintMismatchNote: null,
    sourceLabel: 'GitHub',
    refreshedAtMs: 10_000,
    boardUpdatedAtMs: 9_000,
    staleError: null,
    lineState: 'active',
    pauseReason: null,
    driverLabel: null,
    workforceOccupied: 2,
    workforceCapacity: 4,
    phases,
    stations,
    cards,
    unclassifiedCardIds: [],
    decisionCount: 2,
    discrepancyCount: 0,
  };

  const factory2: Factory = {
    ...factory1,
    id: 'fac-2',
    name: 'No Decisions Factory',
    stations: [
      makeStation({
        id: 'st-only-parked',
        code: 'P',
        label: 'Parked',
        phaseId: 'phase-carving',
        column: 'carving',
        role: 'parked',
        cardIds: [],
      }),
    ],
    cards: [],
    decisionCount: 0,
  };

  const snapshot: SpacesPlusSnapshot = {
    mode: 'demo',
    capturedAtMs: 10_000,
    machines,
    systems,
    bodies,
    exchanges: [],
    workstations: [],
    attentionQueue: [],
    factories: [factory1, factory2],
    events: [
      {
        id: 'ev-1',
        atMs: 9_000,
        kind: 'attention',
        title: 'Blocked',
        detail: 'Needs approval',
        bodyId: 'p1',
        cardNumber: 42,
        systemId: 'sys-1',
      },
    ],
  };

  return { snapshot, index: indexSnapshot(snapshot) };
}

describe('createInitialNavState & cameraFields', () => {
  test('defaults to universe all scale with clean state', () => {
    const state = createInitialNavState({ demo: false, initialTab: null, initialScale: null });
    expect(state.demoMode).toBe(false);
    expect(state.camera).toEqual({ tab: 'universe', scale: 'all' });
    expect(state.scan).toBe('activity');
    expect(state.selection).toEqual({ kind: 'none' });
    expect(state.familyKey).toBeNull();
    expect(state.laneFilter).toBe('');
    expect(state.laneScrollAnchorId).toBeNull();
    expect(state.eventFilter).toBe('all');
    expect(state.replayEventId).toBeNull();
    expect(state.reducedMotion).toBe(false);
    expect(state.expandedLists).toEqual([]);
    expect(state.collapsedPhasesByFactory).toEqual({});
    expect(state.history).toEqual([]);
  });

  test('respects demo flag and initialTab props; keeps universe camera safe when initialScale has no id', () => {
    const factories = createInitialNavState({
      demo: true,
      initialTab: 'factories',
      initialScale: null,
    });
    expect(factories.demoMode).toBe(true);
    expect(factories.camera).toEqual({ tab: 'factories', factoryId: null });
    expect(cameraFields(factories.camera)).toEqual({
      tab: 'factories',
      scale: 'all',
      machineId: null,
      systemId: null,
      planetId: null,
      factoryId: null,
    });

    const agents = createInitialNavState({ demo: false, initialTab: 'agents', initialScale: null });
    expect(agents.camera).toEqual({ tab: 'agents' });

    const events = createInitialNavState({ demo: false, initialTab: 'events', initialScale: null });
    expect(events.camera).toEqual({ tab: 'events' });

    const withScale = createInitialNavState({
      demo: false,
      initialTab: 'universe',
      initialScale: 'galaxy',
    });
    expect(withScale.camera).toEqual({ tab: 'universe', scale: 'all' });
  });

  test('cameraFields projects all universe camera scales accurately', () => {
    expect(cameraFields({ tab: 'universe', scale: 'all' })).toEqual({
      tab: 'universe',
      scale: 'all',
      machineId: null,
      systemId: null,
      planetId: null,
      factoryId: null,
    });
    expect(cameraFields({ tab: 'universe', scale: 'galaxy', machineId: 'mach-1' })).toEqual({
      tab: 'universe',
      scale: 'galaxy',
      machineId: 'mach-1',
      systemId: null,
      planetId: null,
      factoryId: null,
    });
    expect(
      cameraFields({ tab: 'universe', scale: 'system', machineId: 'mach-1', systemId: 'sys-1' }),
    ).toEqual({
      tab: 'universe',
      scale: 'system',
      machineId: 'mach-1',
      systemId: 'sys-1',
      planetId: null,
      factoryId: null,
    });
    expect(
      cameraFields({
        tab: 'universe',
        scale: 'planet',
        machineId: 'mach-1',
        systemId: 'sys-1',
        bodyId: 'p1',
      }),
    ).toEqual({
      tab: 'universe',
      scale: 'planet',
      machineId: 'mach-1',
      systemId: 'sys-1',
      planetId: 'p1',
      factoryId: null,
    });
  });
});

describe('switch-tab & expandedLists', () => {
  test('clears stale selection and expandedLists on tab switch, and is a no-op on same tab', () => {
    const { snapshot, index } = makeFixture();
    let state = createInitialNavState({ demo: true, initialTab: 'universe', initialScale: null });
    state = navigate(state, { type: 'select-body', bodyId: 'p1' }, snapshot, index);
    state = navigate(state, { type: 'toggle-expanded-list', key: 'system-peers' }, snapshot, index);
    state = navigate(state, { type: 'toggle-expanded-list', key: 'insp-moons' }, snapshot, index);

    expect(state.expandedLists).toEqual(['system-peers', 'insp-moons']);

    // Same tab is a referential no-op
    const same = navigate(state, { type: 'switch-tab', tab: 'universe' }, snapshot, index);
    expect(same).toBe(state);

    // Switching tab pushes history and clears selection + expandedLists
    const switched = navigate(state, { type: 'switch-tab', tab: 'factories' }, snapshot, index);
    expect(switched.camera).toEqual({ tab: 'factories', factoryId: null });
    expect(switched.selection).toEqual({ kind: 'none' });
    expect(switched.expandedLists).toEqual([]);
    expect(switched.history).toHaveLength(1);
  });

  test('toggle-expanded-list adds and removes keys immutably', () => {
    const { snapshot, index } = makeFixture();
    const s0 = createInitialNavState({ demo: false, initialTab: null, initialScale: null });
    const s1 = navigate(
      s0,
      { type: 'toggle-expanded-list', key: 'dock-exchanges' },
      snapshot,
      index,
    );
    const s2 = navigate(s1, { type: 'toggle-expanded-list', key: 'insp-moons' }, snapshot, index);
    const s3 = navigate(
      s2,
      { type: 'toggle-expanded-list', key: 'dock-exchanges' },
      snapshot,
      index,
    );

    expect(s0.expandedLists).toEqual([]);
    expect(s1.expandedLists).toEqual(['dock-exchanges']);
    expect(s2.expandedLists).toEqual(['dock-exchanges', 'insp-moons']);
    expect(s3.expandedLists).toEqual(['insp-moons']);
  });

  test('close-inspector clears inspector keys while preserving canvas expanded lists', () => {
    const { snapshot, index } = makeFixture();
    let state = createInitialNavState({ demo: false, initialTab: null, initialScale: null });
    state = navigate(state, { type: 'select-body', bodyId: 'p1' }, snapshot, index);
    state = navigate(state, { type: 'toggle-expanded-list', key: 'system-peers' }, snapshot, index);
    state = navigate(state, { type: 'toggle-expanded-list', key: 'insp-moons' }, snapshot, index);
    state = navigate(state, { type: 'toggle-expanded-list', key: 'attention' }, snapshot, index);

    const closed = navigate(state, { type: 'close-inspector' }, snapshot, index);
    expect(closed.selection).toEqual({ kind: 'none' });
    expect(closed.expandedLists).toEqual(['system-peers']);
  });
});

describe('history, back, and laneScrollAnchorId', () => {
  test('back restores full state including filters, scan, family, anchor, and collapsed phases', () => {
    const { snapshot, index } = makeFixture();
    let state = createInitialNavState({ demo: true, initialTab: 'factories', initialScale: null });
    state = navigate(state, { type: 'select-scan', scan: 'attention' }, snapshot, index);
    state = navigate(state, { type: 'filter-event-kind', kind: 'exchange' }, snapshot, index);
    state = navigate(
      state,
      { type: 'toggle-family', familyKey: 'example/repo#99' },
      snapshot,
      index,
    );
    state = navigate(
      state,
      { type: 'select-station', factoryId: 'fac-1', stationId: 'st-human-1' },
      snapshot,
      index,
    );
    state = navigate(state, { type: 'set-lane-filter', value: 'auth' }, snapshot, index);
    // Toggle phase-carving collapsed (initializes from defaultCollapsedPhases -> includes phase-terminal too)
    state = navigate(
      state,
      { type: 'toggle-phase', factoryId: 'fac-1', phaseId: 'phase-carving' },
      snapshot,
      index,
    );

    const beforeDrill = state;
    expect(beforeDrill.collapsedPhasesByFactory['fac-1']).toEqual([
      'phase-terminal',
      'phase-carving',
    ]);

    // Drill into card-42
    state = navigate(
      state,
      {
        type: 'select-card',
        factoryId: 'fac-1',
        cardId: 'card-42',
        fromStationId: 'st-human-1',
      },
      snapshot,
      index,
    );
    expect(state.selection).toEqual({
      kind: 'card',
      factoryId: 'fac-1',
      cardId: 'card-42',
      fromStationId: 'st-human-1',
    });

    // Mutate everything after drill-down
    state = navigate(state, { type: 'set-lane-filter', value: 'something-else' }, snapshot, index);
    state = navigate(state, { type: 'select-scan', scan: 'context' }, snapshot, index);
    state = navigate(state, { type: 'filter-event-kind', kind: 'gap' }, snapshot, index);
    state = navigate(state, { type: 'clear-family' }, snapshot, index);
    state = navigate(
      state,
      { type: 'toggle-phase', factoryId: 'fac-1', phaseId: 'phase-human' },
      snapshot,
      index,
    );
    state = navigate(state, { type: 'toggle-expanded-list', key: 'insp-moons' }, snapshot, index);

    // Back restores exact snapshot before drill-down, with laneScrollAnchorId set to card-42
    const restored = navigate(state, { type: 'back' }, snapshot, index);
    expect(restored.camera).toEqual({ tab: 'factories', factoryId: 'fac-1' });
    expect(restored.selection).toEqual({
      kind: 'station',
      factoryId: 'fac-1',
      stationId: 'st-human-1',
    });
    expect(restored.scan).toBe('attention');
    expect(restored.eventFilter).toBe('exchange');
    expect(restored.familyKey).toBe('example/repo#99');
    expect(restored.laneFilter).toBe('auth');
    expect(restored.laneScrollAnchorId).toBe('card-42');
    expect(restored.collapsedPhasesByFactory).toEqual({
      'fac-1': ['phase-terminal', 'phase-carving'],
    });
    expect(restored.expandedLists).toEqual([]);
    expect(restored.history).toEqual([]);

    // Switching to another station resets laneScrollAnchorId
    const otherStation = navigate(
      restored,
      { type: 'select-station', factoryId: 'fac-1', stationId: 'st-human-2' },
      snapshot,
      index,
    );
    expect(otherStation.laneScrollAnchorId).toBeNull();
  });

  test('caps history at 40 entries, dropping oldest on overflow', () => {
    const { snapshot, index } = makeFixture();
    let state = createInitialNavState({ demo: true, initialTab: 'universe', initialScale: null });

    for (let i = 1; i <= 45; i += 1) {
      state = navigate(state, { type: 'zoom-machine', machineId: `mach-${i}` }, snapshot, index);
    }

    expect(state.history).toHaveLength(40);
    // Entry 0 was initial universe(all), entries 1..5 were mach-1..mach-5; all 5 oldest dropped,
    // so oldest remaining history entry should be mach-5 (pushed when zooming to mach-6).
    expect(state.history[0]?.camera).toEqual({
      tab: 'universe',
      scale: 'galaxy',
      machineId: 'mach-5',
    });
    expect(state.history[39]?.camera).toEqual({
      tab: 'universe',
      scale: 'galaxy',
      machineId: 'mach-44',
    });
    expect(state.camera).toEqual({ tab: 'universe', scale: 'galaxy', machineId: 'mach-45' });
  });

  test('back on empty history is a no-op', () => {
    const { snapshot, index } = makeFixture();
    const state = createInitialNavState({ demo: false, initialTab: null, initialScale: null });
    expect(navigate(state, { type: 'back' }, snapshot, index)).toBe(state);
  });
});

describe('universe navigation, crumbs, and step-peer', () => {
  test('crumb-system resolves machineId from index.systemById', () => {
    const { snapshot, index } = makeFixture();
    const initial = createInitialNavState({ demo: true, initialTab: 'events', initialScale: null });

    const sys2 = navigate(initial, { type: 'crumb-system', systemId: 'sys-2' }, snapshot, index);
    expect(sys2.camera).toEqual({
      tab: 'universe',
      scale: 'system',
      machineId: 'mach-2',
      systemId: 'sys-2',
    });
    expect(sys2.selection).toEqual({ kind: 'none' });
    expect(sys2.history).toHaveLength(1);

    const unknownSys = navigate(
      initial,
      { type: 'crumb-system', systemId: 'sys-missing' },
      snapshot,
      index,
    );
    expect(unknownSys.camera).toEqual({
      tab: 'universe',
      scale: 'system',
      machineId: null,
      systemId: 'sys-missing',
    });
  });

  test('step-peer wraps through planets in system and sibling moons under parent without pushing history', () => {
    const { snapshot, index } = makeFixture();
    let state = createInitialNavState({ demo: true, initialTab: 'universe', initialScale: null });

    // No-op when not at planet scale
    expect(navigate(state, { type: 'step-peer', delta: 1 }, snapshot, index)).toBe(state);

    // Zoom into planet p1 (peers in sys-1: p1, p2, p3)
    state = navigate(state, { type: 'zoom-body', bodyId: 'p1' }, snapshot, index);
    expect(state.camera).toEqual({
      tab: 'universe',
      scale: 'planet',
      machineId: 'mach-1',
      systemId: 'sys-1',
      bodyId: 'p1',
    });
    const historyLen = state.history.length;

    // Wrap backwards p1 -> p3
    state = navigate(state, { type: 'step-peer', delta: -1 }, snapshot, index);
    expect(state.camera).toMatchObject({ scale: 'planet', bodyId: 'p3' });
    expect(state.selection).toEqual({ kind: 'body', bodyId: 'p3' });
    expect(state.history).toHaveLength(historyLen);

    // Wrap forwards p3 -> p1 -> p2
    state = navigate(state, { type: 'step-peer', delta: 1 }, snapshot, index);
    expect(state.camera).toMatchObject({ scale: 'planet', bodyId: 'p1' });
    state = navigate(state, { type: 'step-peer', delta: 1 }, snapshot, index);
    expect(state.camera).toMatchObject({ scale: 'planet', bodyId: 'p2' });
    expect(state.history).toHaveLength(historyLen);

    // Zoom into moon m1 (sibling moons under p1: m1, m2)
    state = navigate(state, { type: 'zoom-body', bodyId: 'm1' }, snapshot, index);
    const moonHistoryLen = state.history.length;

    state = navigate(state, { type: 'step-peer', delta: 1 }, snapshot, index);
    expect(state.camera).toMatchObject({ scale: 'planet', bodyId: 'm2' });
    expect(state.selection).toEqual({ kind: 'body', bodyId: 'm2' });

    state = navigate(state, { type: 'step-peer', delta: 1 }, snapshot, index);
    expect(state.camera).toMatchObject({ scale: 'planet', bodyId: 'm1' });
    expect(state.history).toHaveLength(moonHistoryLen);

    // Solo planet in sys-2 is a no-op
    state = navigate(state, { type: 'zoom-body', bodyId: 'p4' }, snapshot, index);
    const solo = navigate(state, { type: 'step-peer', delta: 1 }, snapshot, index);
    expect(solo).toBe(state);

    // SF2: zooming a remote body placed in a local system sets camera.machineId to the placed system's machine
    const remotePlaced = makeBody({
      id: 'remote-in-sys1',
      address: 'vps/t8',
      machineId: 'mach-2',
      machineName: 'vps',
      systemId: 'sys-1',
      systemName: 'Alpha',
    });
    const crossSnap: SpacesPlusSnapshot = {
      ...snapshot,
      bodies: [...snapshot.bodies, remotePlaced],
    };
    const crossIndex = indexSnapshot(crossSnap);
    const zoomedCross = navigate(
      state,
      { type: 'zoom-body', bodyId: 'remote-in-sys1' },
      crossSnap,
      crossIndex,
    );
    expect(zoomedCross.camera).toEqual({
      tab: 'universe',
      scale: 'planet',
      machineId: 'mach-1',
      systemId: 'sys-1',
      bodyId: 'remote-in-sys1',
    });

    // Review 8 gap 6: step-peer onto a cross-machine planet in sys-1 keeps camera.machineId === 'mach-1'
    const atP3 = navigate(state, { type: 'zoom-body', bodyId: 'p3' }, crossSnap, crossIndex);
    const steppedToRemote = navigate(atP3, { type: 'step-peer', delta: 1 }, crossSnap, crossIndex);
    expect(steppedToRemote.camera).toEqual({
      tab: 'universe',
      scale: 'planet',
      machineId: 'mach-1',
      systemId: 'sys-1',
      bodyId: 'remote-in-sys1',
    });
  });

  test('zoom-system, crumbs, and entity selection actions update camera and selection', () => {
    const { snapshot, index } = makeFixture();
    let state = createInitialNavState({ demo: true, initialTab: 'universe', initialScale: null });

    state = navigate(state, { type: 'select-machine', machineId: 'mach-1' }, snapshot, index);
    expect(state.selection).toEqual({ kind: 'machine', machineId: 'mach-1' });

    state = navigate(state, { type: 'crumb-machine', machineId: 'mach-1' }, snapshot, index);
    expect(state.camera).toEqual({ tab: 'universe', scale: 'galaxy', machineId: 'mach-1' });
    expect(state.selection).toEqual({ kind: 'none' });

    state = navigate(state, { type: 'select-system', systemId: 'sys-1' }, snapshot, index);
    expect(state.selection).toEqual({ kind: 'system', systemId: 'sys-1' });

    // zoom-system with unknown system falls back to current machineId
    state = navigate(state, { type: 'zoom-system', systemId: 'sys-unindexed' }, snapshot, index);
    expect(state.camera).toEqual({
      tab: 'universe',
      scale: 'system',
      machineId: 'mach-1',
      systemId: 'sys-unindexed',
    });

    // zoom-system with indexed system resolves its own machineId
    state = navigate(state, { type: 'zoom-system', systemId: 'sys-2' }, snapshot, index);
    expect(state.camera).toEqual({
      tab: 'universe',
      scale: 'system',
      machineId: 'mach-2',
      systemId: 'sys-2',
    });

    state = navigate(state, { type: 'select-exchange', exchangeId: 'ex-1' }, snapshot, index);
    expect(state.selection).toEqual({ kind: 'exchange', exchangeId: 'ex-1' });

    state = navigate(state, { type: 'select-workstation', workstationId: 'ws-1' }, snapshot, index);
    expect(state.selection).toEqual({ kind: 'workstation', workstationId: 'ws-1' });

    state = navigate(state, { type: 'crumb-universe' }, snapshot, index);
    expect(state.camera).toEqual({ tab: 'universe', scale: 'all' });
    expect(state.selection).toEqual({ kind: 'none' });

    state = navigate(state, { type: 'select-unclassified', factoryId: 'fac-1' }, snapshot, index);
    expect(state.selection).toEqual({ kind: 'unclassified', factoryId: 'fac-1' });

    state = navigate(state, { type: 'select-event', eventId: 'ev-1' }, snapshot, index);
    expect(state.selection).toEqual({ kind: 'event', eventId: 'ev-1' });
    expect(state.replayEventId).toBe('ev-1');

    // Clicking the active footer pip toggles inspection off cleanly
    state = navigate(state, { type: 'toggle-replay-event', eventId: 'ev-1' }, snapshot, index);
    expect(state.replayEventId).toBeNull();
    expect(state.selection).toEqual({ kind: 'none' });

    // Re-opening from the footer enters the identical inspection state; return-to-live exits cleanly
    state = navigate(state, { type: 'toggle-replay-event', eventId: 'ev-1' }, snapshot, index);
    expect(state.replayEventId).toBe('ev-1');
    expect(state.selection).toEqual({ kind: 'event', eventId: 'ev-1' });
    state = navigate(state, { type: 'return-to-live' }, snapshot, index);
    expect(state.replayEventId).toBeNull();
    expect(state.selection).toEqual({ kind: 'none' });
  });
});

describe('factory actions: open-factory-decisions, toggle-phase, jump-to-card', () => {
  test('open-factory-decisions opens the decisions picker for all decision stations, toggles closed on repeat, and Back returns from a chosen station', () => {
    const { snapshot, index } = makeFixture();
    const initial = createInitialNavState({
      demo: true,
      initialTab: 'universe',
      initialScale: null,
    });

    const next = navigate(initial, { type: 'open-factory-decisions' }, snapshot, index);
    expect(next.camera).toEqual({ tab: 'factories', factoryId: 'fac-1' });
    expect(next.narrowFactoryBranch).toBe('decisions');
    expect(next.selection).toEqual({ kind: 'decisions', factoryId: 'fac-1' });
    expect(selectionSubjectKey(next.selection)).toBe('decisions:fac-1');
    expect(next.history).toHaveLength(1);

    // Choosing a decision station pushes the decisions picker onto history so Back returns to it
    const openedStation = navigate(
      next,
      { type: 'follow-station-exit', factoryId: 'fac-1', stationId: 'st-human-1' },
      snapshot,
      index,
    );
    expect(openedStation.selection).toEqual({
      kind: 'station',
      factoryId: 'fac-1',
      stationId: 'st-human-1',
    });
    const backToDecisions = navigate(openedStation, { type: 'back' }, snapshot, index);
    expect(backToDecisions.selection).toEqual({ kind: 'decisions', factoryId: 'fac-1' });

    // Repeat click on Decisions toggles the picker closed
    const closed = navigate(backToDecisions, { type: 'open-factory-decisions' }, snapshot, index);
    expect(closed.selection).toEqual({ kind: 'none' });

    // Factory with only a parked station still opens the decisions picker (which shows 0 decision stations, never Parked)
    const onFac2 = navigate(
      initial,
      { type: 'select-factory', factoryId: 'fac-2' },
      snapshot,
      index,
    );
    const fac2Decisions = navigate(onFac2, { type: 'open-factory-decisions' }, snapshot, index);
    expect(fac2Decisions.camera).toEqual({ tab: 'factories', factoryId: 'fac-2' });
    expect(fac2Decisions.selection).toEqual({ kind: 'decisions', factoryId: 'fac-2' });

    // No factories in snapshot -> no-op
    const emptySnapshot: SpacesPlusSnapshot = { ...snapshot, factories: [] };
    const emptyIndex = indexSnapshot(emptySnapshot);
    expect(navigate(initial, { type: 'open-factory-decisions' }, emptySnapshot, emptyIndex)).toBe(
      initial,
    );
  });

  test('toggle-phase initializes from defaultCollapsedPhases and toggles immutably', () => {
    const { snapshot, index } = makeFixture();
    const fac1 = snapshot.factories[0];
    expect(fac1).toBeDefined();

    const s0 = createInitialNavState({ demo: true, initialTab: 'factories', initialScale: null });
    expect([...collapsedPhasesFor(s0, fac1 ?? null)]).toEqual(['phase-terminal']);
    expect([...collapsedPhasesFor(s0, null)]).toEqual([]);

    // Toggling non-default phase adds it alongside default-collapsed phase-terminal
    const s1 = navigate(
      s0,
      { type: 'toggle-phase', factoryId: 'fac-1', phaseId: 'phase-carving' },
      snapshot,
      index,
    );
    expect(s0.collapsedPhasesByFactory).toEqual({});
    expect([...collapsedPhasesFor(s1, fac1 ?? null)]).toEqual(['phase-terminal', 'phase-carving']);

    // Toggling phase-terminal expands it without mutating s1
    const s2 = navigate(
      s1,
      { type: 'toggle-phase', factoryId: 'fac-1', phaseId: 'phase-terminal' },
      snapshot,
      index,
    );
    expect(s1.collapsedPhasesByFactory['fac-1']).toEqual(['phase-terminal', 'phase-carving']);
    expect(s2.collapsedPhasesByFactory['fac-1']).toEqual(['phase-carving']);

    // Toggling the last remaining collapsed phase yields an explicit empty set (not default!)
    const s3 = navigate(
      s2,
      { type: 'toggle-phase', factoryId: 'fac-1', phaseId: 'phase-carving' },
      snapshot,
      index,
    );
    expect([...collapsedPhasesFor(s3, fac1 ?? null)]).toEqual([]);
  });

  test('jump-to-card resolves card by repository+number key and is a no-op when missing', () => {
    const { snapshot, index } = makeFixture();
    const s0 = createInitialNavState({ demo: true, initialTab: 'universe', initialScale: null });

    expect(
      navigate(s0, { type: 'jump-to-card', factoryId: 'fac-1', cardKey: '#999' }, snapshot, index),
    ).toBe(s0);

    const jumped = navigate(
      s0,
      { type: 'jump-to-card', factoryId: 'fac-1', cardKey: '#42' },
      snapshot,
      index,
    );
    expect(jumped.camera).toEqual({ tab: 'factories', factoryId: 'fac-1' });
    expect(jumped.selection).toEqual({
      kind: 'card',
      factoryId: 'fac-1',
      cardId: 'card-42',
      fromStationId: null,
    });
    expect(jumped.history).toHaveLength(1);
  });
});

describe('resolveEscape, attention, replay, and toggle-demo', () => {
  test('resolveEscape follows priority order: replay -> selection -> overlay close', () => {
    const { snapshot, index } = makeFixture();
    let state = createInitialNavState({ demo: true, initialTab: 'events', initialScale: null });
    state = navigate(state, { type: 'toggle-replay-event', eventId: 'ev-1' }, snapshot, index);
    state = navigate(state, { type: 'select-body', bodyId: 'p1' }, snapshot, index);
    state = navigate(state, { type: 'toggle-expanded-list', key: 'insp-moons' }, snapshot, index);
    expect(state.replayEventId).toBe('ev-1');
    expect(state.selection).toEqual({ kind: 'body', bodyId: 'p1' });

    // Step 1: exits replay first, preserves non-event selection so user stays on the agent in live
    const step1 = resolveEscape(state);
    expect(step1.shouldCloseOverlay).toBe(false);
    expect(step1.nextState.replayEventId).toBeNull();
    expect(step1.nextState.selection).toEqual({ kind: 'body', bodyId: 'p1' });

    // Step 2: clears selection and inspector expanded keys
    const step2 = resolveEscape(step1.nextState);
    expect(step2.shouldCloseOverlay).toBe(false);
    expect(step2.nextState.selection).toEqual({ kind: 'none' });
    expect(step2.nextState.expandedLists).toEqual([]);

    // Step 3: signals overlay close without changing state
    const step3 = resolveEscape(step2.nextState);
    expect(step3.shouldCloseOverlay).toBe(true);
    expect(step3.nextState).toBe(step2.nextState);

    // Directly inspecting an event exits inspection AND closes the event inspector in one Escape
    const onEvent = navigate(
      createInitialNavState({ demo: false, initialTab: 'events', initialScale: null }),
      { type: 'select-event', eventId: 'ev-1' },
      snapshot,
      index,
    );
    const escFromEvent = resolveEscape(onEvent);
    expect(escFromEvent.shouldCloseOverlay).toBe(false);
    expect(escFromEvent.nextState.replayEventId).toBeNull();
    expect(escFromEvent.nextState.selection).toEqual({ kind: 'none' });
  });

  test('Audit 4: opening an event from its row and from the footer enter the exact same inspection state with identical exits', () => {
    const { snapshot, index } = makeFixture();
    const base = createInitialNavState({ demo: false, initialTab: 'events', initialScale: null });

    const fromRow = navigate(base, { type: 'select-event', eventId: 'ev-1' }, snapshot, index);
    const fromFooter = navigate(
      base,
      { type: 'toggle-replay-event', eventId: 'ev-1' },
      snapshot,
      index,
    );
    expect(fromRow).toEqual(fromFooter);
    expect(fromRow.replayEventId).toBe('ev-1');
    expect(fromRow.selection).toEqual({ kind: 'event', eventId: 'ev-1' });

    // Inspecting the agent from either route stays in inspection mode until Back to live
    const agentFromRow = navigate(fromRow, { type: 'select-body', bodyId: 'p1' }, snapshot, index);
    const agentFromFooter = navigate(
      fromFooter,
      { type: 'select-body', bodyId: 'p1' },
      snapshot,
      index,
    );
    expect(agentFromRow).toEqual(agentFromFooter);
    expect(agentFromRow.replayEventId).toBe('ev-1');

    // Back to live from the agent preserves the agent selection and clears replayEventId
    const liveAgent = navigate(agentFromRow, { type: 'return-to-live' }, snapshot, index);
    expect(liveAgent.replayEventId).toBeNull();
    expect(liveAgent.selection).toEqual({ kind: 'body', bodyId: 'p1' });

    // Closing the event inspector via X also exits event inspection
    const closedEvent = navigate(fromRow, { type: 'close-inspector' }, snapshot, index);
    expect(closedEvent.replayEventId).toBeNull();
    expect(closedEvent.selection).toEqual({ kind: 'none' });
  });

  test('open-needs-you toggles attention selection and clears attention expanded key on close', () => {
    const { snapshot, index } = makeFixture();
    let state = createInitialNavState({ demo: false, initialTab: null, initialScale: null });
    state = navigate(state, { type: 'open-needs-you' }, snapshot, index);
    expect(state.selection).toEqual({ kind: 'attention' });

    state = navigate(state, { type: 'toggle-expanded-list', key: 'attention' }, snapshot, index);
    state = navigate(state, { type: 'toggle-expanded-list', key: 'system-peers' }, snapshot, index);

    state = navigate(state, { type: 'open-needs-you' }, snapshot, index);
    expect(state.selection).toEqual({ kind: 'none' });
    expect(state.expandedLists).toEqual(['system-peers']);
  });

  test('toggle-demo flips demoMode and resets history, filters, expandedLists, camera, and collapsed phases', () => {
    const { snapshot, index } = makeFixture();
    let state = createInitialNavState({ demo: false, initialTab: 'universe', initialScale: null });
    state = navigate(state, { type: 'zoom-machine', machineId: 'mach-1' }, snapshot, index);
    state = navigate(state, { type: 'switch-tab', tab: 'factories' }, snapshot, index);
    state = navigate(state, { type: 'set-lane-filter', value: 'bug' }, snapshot, index);
    state = navigate(state, { type: 'filter-event-kind', kind: 'completion' }, snapshot, index);
    state = navigate(
      state,
      { type: 'toggle-family', familyKey: 'example/repo#12' },
      snapshot,
      index,
    );
    state = navigate(state, { type: 'toggle-replay-event', eventId: 'ev-1' }, snapshot, index);
    state = navigate(state, { type: 'toggle-expanded-list', key: 'system-peers' }, snapshot, index);
    state = navigate(
      state,
      { type: 'toggle-phase', factoryId: 'fac-1', phaseId: 'phase-carving' },
      snapshot,
      index,
    );
    state = navigate(state, { type: 'toggle-reduced-motion' }, snapshot, index);

    const toggled = navigate(state, { type: 'toggle-demo' }, snapshot, index);
    expect(toggled.demoMode).toBe(true);
    expect(toggled.camera).toEqual({ tab: 'universe', scale: 'all' });
    expect(toggled.selection).toEqual({ kind: 'none' });
    expect(toggled.familyKey).toBeNull();
    expect(toggled.laneFilter).toBe('');
    expect(toggled.laneScrollAnchorId).toBeNull();
    expect(toggled.eventFilter).toBe('all');
    expect(toggled.replayEventId).toBeNull();
    expect(toggled.expandedLists).toEqual([]);
    expect(toggled.collapsedPhasesByFactory).toEqual({});
    expect(toggled.history).toEqual([]);
    expect(toggled.reducedMotion).toBe(true);
  });

  test('back-to-station restores station selection with clicked card scroll anchor and preserves filter', () => {
    const { snapshot, index } = makeFixture();
    let state = createInitialNavState({ demo: true, initialTab: 'factories', initialScale: null });
    state = navigate(
      state,
      { type: 'select-station', factoryId: 'fac-1', stationId: 'st-inbox' },
      snapshot,
      index,
    );
    state = navigate(state, { type: 'set-lane-filter', value: 'retry' }, snapshot, index);
    state = navigate(
      state,
      { type: 'select-card', factoryId: 'fac-1', cardId: 'card-172', fromStationId: 'st-inbox' },
      snapshot,
      index,
    );
    expect(state.selection.kind).toBe('card');

    const returned = navigate(
      state,
      {
        type: 'back-to-station',
        factoryId: 'fac-1',
        stationId: 'st-inbox',
        anchorCardId: 'card-172',
      },
      snapshot,
      index,
    );
    expect(returned.selection).toEqual({
      kind: 'station',
      factoryId: 'fac-1',
      stationId: 'st-inbox',
    });
    expect(returned.laneScrollAnchorId).toBe('card-172');
    expect(returned.laneFilter).toBe('retry');
  });

  test('selectionSubjectKey stays identical when toggling expanded lists on the same subject', () => {
    const { snapshot, index } = makeFixture();
    let state = createInitialNavState({ demo: true, initialTab: 'universe', initialScale: null });
    state = navigate(state, { type: 'select-body', bodyId: 'p1' }, snapshot, index);
    const keyBefore = selectionSubjectKey(state.selection);

    const expanded = navigate(
      state,
      { type: 'toggle-expanded-list', key: 'insp-moons' },
      snapshot,
      index,
    );
    expect(selectionSubjectKey(expanded.selection)).toBe(keyBefore);

    const differentBody = navigate(
      expanded,
      { type: 'select-body', bodyId: 'p2' },
      snapshot,
      index,
    );
    expect(selectionSubjectKey(differentBody.selection)).not.toBe(keyBefore);
  });

  test('narrowFactoryBranch switches via select-factory-branch, follows selected stations, and restores on back', () => {
    const { snapshot, index } = makeFixture();
    let state = createInitialNavState({ demo: true, initialTab: 'factories', initialScale: null });
    expect(state.narrowFactoryBranch).toBe('delivery');

    state = navigate(state, { type: 'select-factory-branch', branch: 'carving' }, snapshot, index);
    expect(state.narrowFactoryBranch).toBe('carving');

    // Selecting a station in the decisions column auto-switches narrowFactoryBranch
    state = navigate(
      state,
      { type: 'select-station', factoryId: 'fac-1', stationId: 'st-human-1' },
      snapshot,
      index,
    );
    expect(state.narrowFactoryBranch).toBe('decisions');

    // Drill into a card, change branch, then Back restores previous branch
    state = navigate(
      state,
      { type: 'select-card', factoryId: 'fac-1', cardId: 'card-42', fromStationId: 'st-human-1' },
      snapshot,
      index,
    );
    state = navigate(state, { type: 'select-factory-branch', branch: 'delivery' }, snapshot, index);
    expect(state.narrowFactoryBranch).toBe('delivery');

    const back = navigate(state, { type: 'back' }, snapshot, index);
    expect(back.narrowFactoryBranch).toBe('decisions');
  });

  test('focus-phase toggles phase route focus, clears on Escape and station select, and restores on back', () => {
    const { snapshot, index } = makeFixture();
    let state = createInitialNavState({ demo: true, initialTab: 'factories', initialScale: null });
    expect(state.focusedPhaseId).toBeNull();

    // Focus a phase
    state = navigate(
      state,
      { type: 'focus-phase', factoryId: 'fac-1', phaseId: 'phase-intake' },
      snapshot,
      index,
    );
    expect(state.focusedPhaseId).toBe('phase-intake');

    // Escape clears phase focus without closing the overlay
    const esc = resolveEscape(state);
    expect(esc.shouldCloseOverlay).toBe(false);
    expect(esc.nextState.focusedPhaseId).toBeNull();

    // Focusing again, then selecting a station clears focusedPhaseId; Back restores it
    state = navigate(
      state,
      { type: 'focus-phase', factoryId: 'fac-1', phaseId: 'phase-carving' },
      snapshot,
      index,
    );
    expect(state.focusedPhaseId).toBe('phase-carving');

    // Back restores the previous focused phase ('phase-intake')
    const backToPrev = navigate(state, { type: 'back' }, snapshot, index);
    expect(backToPrev.focusedPhaseId).toBe('phase-intake');

    // Selecting a station clears focusedPhaseId
    const withStation = navigate(
      state,
      { type: 'select-station', factoryId: 'fac-1', stationId: 'st-inbox' },
      snapshot,
      index,
    );
    expect(withStation.focusedPhaseId).toBeNull();

    // Toggling the same focused phase clears it
    const toggledOff = navigate(
      state,
      { type: 'focus-phase', factoryId: 'fac-1', phaseId: 'phase-carving' },
      snapshot,
      index,
    );
    expect(toggledOff.focusedPhaseId).toBeNull();
  });

  test('follow-station-exit pushes source station onto history so Back returns to it, while select-station does not', () => {
    const { snapshot, index } = makeFixture();
    let state = createInitialNavState({ demo: true, initialTab: 'factories', initialScale: null });

    // Ordinary station clicks do not push history
    state = navigate(
      state,
      { type: 'select-station', factoryId: 'fac-1', stationId: 'st-human-1' },
      snapshot,
      index,
    );
    expect(state.history).toHaveLength(0);
    expect(state.narrowFactoryBranch).toBe('decisions');

    state = navigate(state, { type: 'set-lane-filter', value: 'urgent' }, snapshot, index);

    // Following an exit link pushes the source station (with branch and filter) and switches target
    const followed = navigate(
      state,
      { type: 'follow-station-exit', factoryId: 'fac-1', stationId: 'st-parked' },
      snapshot,
      index,
    );
    expect(followed.selection).toEqual({
      kind: 'station',
      factoryId: 'fac-1',
      stationId: 'st-parked',
    });
    expect(followed.narrowFactoryBranch).toBe('carving');
    expect(followed.laneFilter).toBe('');
    expect(followed.history).toHaveLength(1);

    // Following to the currently selected station is a no-op
    expect(
      navigate(
        followed,
        { type: 'follow-station-exit', factoryId: 'fac-1', stationId: 'st-parked' },
        snapshot,
        index,
      ),
    ).toBe(followed);

    // Back returns to the source station with its branch and filter intact
    const back = navigate(followed, { type: 'back' }, snapshot, index);
    expect(back.selection).toEqual({
      kind: 'station',
      factoryId: 'fac-1',
      stationId: 'st-human-1',
    });
    expect(back.narrowFactoryBranch).toBe('decisions');
    expect(back.laneFilter).toBe('urgent');
    expect(back.history).toHaveLength(0);
  });

  test('resolveRepeatClick targets the first click id on double click even when layout shifted to a neighbor', () => {
    // First click on planet-2 selects it and records click state
    const first = resolveRepeatClick(null, 'body', 'planet-2', 1, 1_000, 350, { x: 1301, y: 455 });
    expect(first).toEqual({
      targetId: 'planet-2',
      shouldZoom: false,
      nextState: { kind: 'body', id: 'planet-2', atMs: 1_000, position: { x: 1301, y: 455 } },
    });

    // Inspector opened and resized the canvas so click 2 (click_count=2) landed on planet-1:
    // repeat click MUST zoom planet-2 (first click's id), never planet-1.
    const secondAfterShift = resolveRepeatClick(first.nextState, 'body', 'planet-1', 2, 1_180, 350);
    expect(secondAfterShift).toEqual({
      targetId: 'planet-2',
      shouldZoom: true,
      nextState: null,
    });

    // Two fast single clicks (click_count=1) on the same id zoom that id (virtual list repeat-click)
    const repeatSame = resolveRepeatClick(first.nextState, 'body', 'planet-2', 1, 1_200, 350);
    expect(repeatSame).toEqual({
      targetId: 'planet-2',
      shouldZoom: true,
      nextState: null,
    });

    // A deliberate single click (click_count=1) on a different id selects the new id
    const clickOther = resolveRepeatClick(first.nextState, 'body', 'planet-3', 1, 1_200, 350);
    expect(clickOther).toEqual({
      targetId: 'planet-3',
      shouldZoom: false,
      nextState: { kind: 'body', id: 'planet-3', atMs: 1_200, position: null },
    });

    // After the double-click window expires, click_count=2 targets the newly clicked id
    const expired = resolveRepeatClick(first.nextState, 'body', 'planet-1', 2, 1_500, 350);
    expect(expired).toEqual({
      targetId: 'planet-1',
      shouldZoom: true,
      nextState: null,
    });

    // Different entity kind never cross-triggers
    const diffKind = resolveRepeatClick(first.nextState, 'machine', 'mach-1', 2, 1_100, 350);
    expect(diffKind).toEqual({
      targetId: 'mach-1',
      shouldZoom: true,
      nextState: null,
    });
  });

  test('matchSamePositionDoubleClick captures second press under newly opened inspector within radius and window', () => {
    const first = resolveRepeatClick(null, 'machine', 'mach-4', 1, 1_000, 350, { x: 1412, y: 453 });

    // Exact same position within 350ms matches the first click's target
    expect(matchSamePositionDoubleClick(first.nextState, { x: 1412, y: 453 }, 1_150, 350)).toEqual({
      kind: 'machine',
      targetId: 'mach-4',
    });

    // Small hand jitter inside SAME_POSITION_CLICK_RADIUS_PX (distance ~7.81 <= 8) still matches
    expect(
      matchSamePositionDoubleClick(
        first.nextState,
        { x: 1412 + 5, y: 453 - 6 },
        1_350,
        350,
        SAME_POSITION_CLICK_RADIUS_PX,
      ),
    ).toEqual({
      kind: 'machine',
      targetId: 'mach-4',
    });

    // Pointer moved outside radius (e.g. intentionally clicking an inspector button) does NOT match
    expect(
      matchSamePositionDoubleClick(
        first.nextState,
        { x: 1412 + SAME_POSITION_CLICK_RADIUS_PX + 1, y: 453 },
        1_150,
        350,
      ),
    ).toBeNull();
    expect(
      matchSamePositionDoubleClick(first.nextState, { x: 1412 + 6, y: 453 + 6 }, 1_150, 350),
    ).toBeNull();

    // Past the double-click window does NOT match (clicking under the cursor later hits inspector normally)
    expect(
      matchSamePositionDoubleClick(first.nextState, { x: 1412, y: 453 }, 1_351, 350),
    ).toBeNull();

    // Missing prior state, missing position, or negative elapsed returns null
    expect(matchSamePositionDoubleClick(null, { x: 1412, y: 453 }, 1_150, 350)).toBeNull();
    expect(
      matchSamePositionDoubleClick(
        { kind: 'machine', id: 'mach-4', atMs: 1_000, position: null },
        { x: 1412, y: 453 },
        1_150,
        350,
      ),
    ).toBeNull();
    expect(matchSamePositionDoubleClick(first.nextState, { x: 1412, y: 453 }, 999, 350)).toBeNull();
  });

  test('jumping from a blocked card to a blocker card pushes history and restores source scroll index on Back', () => {
    const { snapshot, index } = makeFixture();
    let state = createInitialNavState({ demo: false, initialTab: 'factories', initialScale: null });
    state = navigate(
      state,
      { type: 'select-card', factoryId: 'fac-1', cardId: 'card-1', fromStationId: 'st-h1' },
      snapshot,
      index,
    );
    expect(state.selection).toEqual({
      kind: 'card',
      factoryId: 'fac-1',
      cardId: 'card-1',
      fromStationId: 'st-h1',
    });
    expect(state.inspectorScrollIndex).toBeNull();

    // Follow blocker link at direct-child index 7 -> target card opens at top (scroll index null)
    state = navigate(
      state,
      {
        type: 'select-card',
        factoryId: 'fac-1',
        cardId: 'card-2',
        fromStationId: null,
        sourceScrollIndex: 7,
      },
      snapshot,
      index,
    );
    expect(state.selection).toEqual({
      kind: 'card',
      factoryId: 'fac-1',
      cardId: 'card-2',
      fromStationId: null,
    });
    expect(state.inspectorScrollIndex).toBeNull();

    // Follow nested blocker link at index 5 on card-2 -> card-3 opens at top
    state = navigate(
      state,
      {
        type: 'select-card',
        factoryId: 'fac-1',
        cardId: 'card-3',
        fromStationId: null,
        sourceScrollIndex: 5,
      },
      snapshot,
      index,
    );
    expect(state.inspectorScrollIndex).toBeNull();

    // First Back restores card-2 at scroll index 5
    state = navigate(state, { type: 'back' }, snapshot, index);
    expect(state.selection).toEqual({
      kind: 'card',
      factoryId: 'fac-1',
      cardId: 'card-2',
      fromStationId: null,
    });
    expect(state.inspectorScrollIndex).toBe(5);

    // Second Back restores card-1 with original station context and scroll index 7
    state = navigate(state, { type: 'back' }, snapshot, index);
    expect(state.selection).toEqual({
      kind: 'card',
      factoryId: 'fac-1',
      cardId: 'card-1',
      fromStationId: 'st-h1',
    });
    expect(state.inspectorScrollIndex).toBe(7);

    // Switching to another subject via a non-back action clears inspectorScrollIndex
    const switched = navigate(
      state,
      { type: 'select-station', factoryId: 'fac-1', stationId: 'st-h1' },
      snapshot,
      index,
    );
    expect(switched.inspectorScrollIndex).toBeNull();
  });
});
