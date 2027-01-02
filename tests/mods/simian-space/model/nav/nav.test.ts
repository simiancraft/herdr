import { describe, expect, test } from 'bun:test';
import { buildDemoSnapshot } from '../../../../../src/mods/simian-space/model/demo.ts';
import {
  matchSamePositionDoubleClick,
  resolveRepeatClick,
  SAME_POSITION_CLICK_RADIUS_PX,
} from '../../../../../src/mods/simian-space/model/nav/click.ts';
import {
  navigate,
  refreshInspectedMoon,
} from '../../../../../src/mods/simian-space/model/nav/reduce.ts';
import {
  attentionCardChildIndex,
  cameraFields,
  canNavigateBack,
  captureAttentionScrollAnchor,
  collapsedPhasesFor,
  createInitialNavState,
  isListInspectorOpen,
  MAX_ATTENTION_ITEMS,
  resolveAttentionAnchorIndex,
  resolveAttentionScrollRestore,
  resolveEscape,
  selectionSubjectKey,
} from '../../../../../src/mods/simian-space/model/nav/state.ts';
import type { SnapshotIndex } from '../../../../../src/mods/simian-space/model/select/snapshot-index.ts';
import { indexSnapshot } from '../../../../../src/mods/simian-space/model/select/snapshot-index.ts';
import type {
  Body,
  Card,
  Factory,
  Machine,
  Phase,
  SimianSpaceSnapshot,
  Station,
  System,
} from '../../../../../src/mods/simian-space/model/types.ts';
import { makeBody as makeAnyBody, makeCard, makeStation } from '../select/fixtures.ts';

/** An agent in the system Alpha on the laptop. */
function makeBody(overrides: Partial<Body> & Pick<Body, 'id' | 'address'>): Body {
  return makeAnyBody({
    machineId: 'mach-1',
    systemId: 'sys-1',
    cwd: '/work/alpha',
    ...overrides,
  });
}

function makeFixture(): { snapshot: SimianSpaceSnapshot; index: SnapshotIndex } {
  const machines: Machine[] = [
    {
      id: 'mach-1',
      machineKey: null,
      displayName: 'laptop',
      connection: 'connected',
      lastSeenMs: 10_000,
      systemIds: ['sys-1'],
      liveWorkingCount: 3,
      lastKnownWorkingCount: 0,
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
      liveWorkingCount: 1,
      lastKnownWorkingCount: 0,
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
      liveWorkingCount: 3,
      lastKnownWorkingCount: 0,
      attentionCount: 0,
      unavailableAttentionCount: 0,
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
      liveWorkingCount: 1,
      lastKnownWorkingCount: 0,
      attentionCount: 0,
      unavailableAttentionCount: 0,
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

  const snapshot: SimianSpaceSnapshot = {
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
      settingsSection: null,
    });

    const agents = createInitialNavState({ demo: false, initialTab: 'agents', initialScale: null });
    expect(agents.camera).toEqual({ tab: 'agents' });

    const events = createInitialNavState({ demo: false, initialTab: 'events', initialScale: null });
    expect(events.camera).toEqual({ tab: 'events' });

    const settings = createInitialNavState({
      demo: false,
      initialTab: 'settings',
      initialSettingsSection: 'about',
      initialScale: null,
    });
    expect(settings.camera).toEqual({ tab: 'settings', section: 'about' });
    expect(cameraFields(settings.camera)).toEqual({
      tab: 'settings',
      scale: 'all',
      machineId: null,
      systemId: null,
      planetId: null,
      factoryId: null,
      settingsSection: 'about',
    });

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
      settingsSection: null,
    });
    expect(cameraFields({ tab: 'universe', scale: 'galaxy', machineId: 'mach-1' })).toEqual({
      tab: 'universe',
      scale: 'galaxy',
      machineId: 'mach-1',
      systemId: null,
      planetId: null,
      factoryId: null,
      settingsSection: null,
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
      settingsSection: null,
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
      settingsSection: null,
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

  test('a helper request several levels down is inspected without moving the camera', () => {
    const { snapshot } = makeFixture();
    const deep = makeBody({
      id: 'deep',
      address: 't1-deep',
      role: 'moon',
      parentId: 'm1',
      rootPlanetId: 'p1',
      status: 'blocked',
    });
    const withHelper = { ...snapshot, bodies: [...snapshot.bodies, deep] };
    const index = indexSnapshot(withHelper);
    const start = createInitialNavState({ demo: true, initialTab: 'universe', initialScale: null });
    const planet = navigate(start, { type: 'zoom-body', bodyId: 'p1' }, withHelper, index);
    const selected = navigate(planet, { type: 'select-body', bodyId: deep.id }, withHelper, index);
    expect(selected.camera).toBe(planet.camera);
    expect(selected.inspectedMoon?.id).toBe(deep.id);
    expect(selected.history).toBe(planet.history);
  });

  test('the last observed name survives an ended moon and the choice clears if its planet goes away', () => {
    const { snapshot, index } = makeFixture();
    const start = createInitialNavState({ demo: true, initialTab: 'universe', initialScale: null });
    const planet = navigate(start, { type: 'zoom-body', bodyId: 'p1' }, snapshot, index);
    const chosen = navigate(planet, { type: 'select-body', bodyId: 'm1' }, snapshot, index);
    const renamed = refreshInspectedMoon(
      chosen,
      indexSnapshot({
        ...snapshot,
        bodies: snapshot.bodies.map((b) =>
          b.id === 'm1' ? { ...b, label: 'Finch', machineId: 'mach-2' } : b,
        ),
      }),
    );
    const ended = refreshInspectedMoon(
      renamed,
      indexSnapshot({ ...snapshot, bodies: snapshot.bodies.filter((b) => b.id !== 'm1') }),
    );
    expect(ended.inspectedMoon).toEqual({ id: 'm1', label: 'Finch', machineId: 'mach-2' });
    expect(ended).toBe(renamed);
    const gone = refreshInspectedMoon(ended, indexSnapshot({ ...snapshot, bodies: [] }));
    expect(gone.inspectedMoon).toBeUndefined();
    expect(resolveEscape(gone).nextState).toBe(gone);
  });

  test('inspecting a moon leaves the planet and history in place until an explicit zoom', () => {
    const { snapshot, index } = makeFixture();
    const start = createInitialNavState({ demo: true, initialTab: 'universe', initialScale: null });
    const zoom = navigate(start, { type: 'zoom-body', bodyId: 'p1' }, snapshot, index);
    expect(zoom.camera).toMatchObject({ scale: 'planet', bodyId: 'p1' });
    expect(zoom.selection.kind).toBe('none');
    expect(navigate(zoom, { type: 'select-body', bodyId: 'p1' }, snapshot, index)).toBe(zoom);
    const other = navigate(zoom, { type: 'select-body', bodyId: 'm1' }, snapshot, index);
    expect(other.camera).toBe(zoom.camera);
    expect(other.history).toBe(zoom.history);
    expect(other.selection.kind).toBe('none');
    expect(other.inspectedMoon?.id).toBe('m1');
    const sibling = navigate(other, { type: 'select-body', bodyId: 'm2' }, snapshot, index);
    expect(sibling.inspectedMoon?.id).toBe('m2');
    expect(resolveEscape(sibling).nextState).toEqual(zoom);
    expect(navigate(other, { type: 'select-body', bodyId: 'p1' }, snapshot, index)).toEqual(zoom);
    const closer = navigate(other, { type: 'zoom-body', bodyId: 'm1' }, snapshot, index);
    expect(closer.inspectedMoon).toBeUndefined();
    expect(closer.camera).toMatchObject({ scale: 'planet', bodyId: 'm1' });
    expect(
      navigate(other, { type: 'select-body', bodyId: 'p2' }, snapshot, index).camera,
    ).toMatchObject({ bodyId: 'p2' });
    const back = navigate(closer, { type: 'back' }, snapshot, index);
    expect(back.camera).toMatchObject({ scale: 'planet', bodyId: 'p1' });
    // Elsewhere the same action opens the column.
    expect(
      navigate(start, { type: 'select-body', bodyId: 'p1' }, snapshot, index).selection,
    ).toEqual({ kind: 'body', bodyId: 'p1' });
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
    expect(state.selection).toEqual({ kind: 'none' });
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
    expect(state.selection).toEqual({ kind: 'none' });

    state = navigate(state, { type: 'step-peer', delta: 1 }, snapshot, index);
    expect(state.camera).toMatchObject({ scale: 'planet', bodyId: 'm1' });
    expect(state.history).toHaveLength(moonHistoryLen);

    // Solo planet in sys-2 is a no-op
    state = navigate(state, { type: 'zoom-body', bodyId: 'p4' }, snapshot, index);
    const solo = navigate(state, { type: 'step-peer', delta: 1 }, snapshot, index);
    expect(solo).toBe(state);

    // Zooming a remote body placed in a local system sets camera.machineId to the placed system's machine
    const remotePlaced = makeBody({
      id: 'remote-in-sys1',
      address: 'vps/t8',
      machineId: 'mach-2',
      machineName: 'vps',
      placedMachineId: 'mach-1',
      systemId: 'sys-1',
      systemName: 'Alpha',
    });
    const crossSnap: SimianSpaceSnapshot = {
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

    // Step-peer onto a cross-machine planet in sys-1 keeps camera.machineId === 'mach-1'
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

    // Outside a factory the count covers all of them, so the click leads to the list
    const all = navigate(initial, { type: 'open-factory-decisions' }, snapshot, index);
    expect(all.camera).toEqual({ tab: 'factories', factoryId: null });
    expect(all.selection).toEqual({ kind: 'none' });
    expect(navigate(all, { type: 'back' }, snapshot, index).camera).toEqual(initial.camera);

    // With a single factory it opens that one
    const single: SimianSpaceSnapshot = { ...snapshot, factories: snapshot.factories.slice(0, 1) };
    expect(
      navigate(initial, { type: 'open-factory-decisions' }, single, indexSnapshot(single))
        .selection,
    ).toEqual({ kind: 'decisions', factoryId: 'fac-1' });

    const onFac1 = navigate(
      initial,
      { type: 'select-factory', factoryId: 'fac-1' },
      snapshot,
      index,
    );
    const next = navigate(onFac1, { type: 'open-factory-decisions' }, snapshot, index);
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
    const emptySnapshot: SimianSpaceSnapshot = { ...snapshot, factories: [] };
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

describe('Needs you scroll anchor and unified list Back rule', () => {
  test('captureAttentionScrollAnchor selects first visible address, visible span, and exact atEnd from scroll metrics', () => {
    const addrs = ['t1', 't2', 't3', 't4', 't5'];

    // Unmeasured scroll (contentHeight = 0) falls back to clicked address with zero span and atEnd = false
    expect(
      captureAttentionScrollAnchor(addrs, 't4', {
        offsetY: 0,
        contentHeight: 0,
        viewportHeight: 0,
      }),
    ).toEqual({
      anchorAddress: 't4',
      previousAddresses: addrs,
      inspectedAddress: 't4',
      visibleSpan: 0,
      atEnd: false,
      expanded: false,
    });

    // Scrolled down past intro (74px) + 2 cards (320px) so t3 sits at top and t4 is fully in view
    // (offsetY 394 + viewport 370 = 764 < contentHeight 874 - 1 = 873 -> not at end)
    expect(
      captureAttentionScrollAnchor(addrs, 't4', {
        offsetY: 394,
        contentHeight: 74 + 5 * 160,
        viewportHeight: 370,
      }),
    ).toEqual({
      anchorAddress: 't3',
      previousAddresses: addrs,
      inspectedAddress: 't4',
      visibleSpan: 1,
      atEnd: false,
      expanded: false,
    });

    // At top (offsetY = 0), first visible is t1 and t1..t2 fit in 370px (span 1)
    expect(
      captureAttentionScrollAnchor(addrs, 't2', {
        offsetY: 0,
        contentHeight: 74 + 5 * 160,
        viewportHeight: 370,
      }),
    ).toEqual({
      anchorAddress: 't1',
      previousAddresses: addrs,
      inspectedAddress: 't2',
      visibleSpan: 1,
      atEnd: false,
      expanded: false,
    });

    // When scroll estimate lands past the clicked card (e.g. earlier cards are taller
    // than average, estimate = index 2 't3' while clicked = index 1 't2'), anchor clamps to 't2'
    expect(
      captureAttentionScrollAnchor(addrs, 't2', {
        offsetY: 394,
        contentHeight: 74 + 5 * 160,
        viewportHeight: 370,
      }),
    ).toEqual({
      anchorAddress: 't2',
      previousAddresses: addrs,
      inspectedAddress: 't2',
      visibleSpan: 2,
      atEnd: false,
      expanded: false,
    });

    // Exact atEnd boundary: offsetY + viewportHeight >= contentHeight - 1 is true; -2 is false;
    // unmeasured viewportHeight = 0 never claims atEnd and yields visibleSpan = 0
    expect(
      captureAttentionScrollAnchor(addrs, 't5', {
        offsetY: 503,
        contentHeight: 874,
        viewportHeight: 370,
      })?.atEnd,
    ).toBe(true);
    expect(
      captureAttentionScrollAnchor(addrs, 't5', {
        offsetY: 502,
        contentHeight: 874,
        viewportHeight: 370,
      })?.atEnd,
    ).toBe(false);
    expect(
      captureAttentionScrollAnchor(addrs, 't5', {
        offsetY: 874,
        contentHeight: 874,
        viewportHeight: 0,
      }),
    ).toEqual({
      anchorAddress: 't5',
      previousAddresses: addrs,
      inspectedAddress: 't5',
      visibleSpan: 0,
      atEnd: false,
      expanded: false,
    });

    // When viewport height estimate lands short of clickedIdx (e.g. compact cards below),
    // visibleSpan still extends to clickedIdx to err toward keeping the inspected card in view
    expect(
      captureAttentionScrollAnchor(addrs, 't5', {
        offsetY: 394,
        contentHeight: 74 + 5 * 160,
        viewportHeight: 120,
      }),
    ).toEqual({
      anchorAddress: 't3',
      previousAddresses: addrs,
      inspectedAddress: 't5',
      visibleSpan: 2,
      atEnd: false,
      expanded: false,
    });

    // Empty queue returns null
    expect(captureAttentionScrollAnchor([], null, null)).toBeNull();
  });

  test('resolveAttentionAnchorIndex keeps surviving anchor despite new arrivals, falls back to next surviving in previous order, or nearest preceding survivor at the end', () => {
    const prev = ['t1', 't2', 't3', 't4'];
    const makeAnchor = (anchorAddress: string) => ({
      anchorAddress,
      previousAddresses: prev,
      inspectedAddress: null,
      visibleSpan: 0,
      atEnd: false,
      expanded: false,
    });

    // Case 1: Anchor survives, and a newly arrived request 't0' at index 0 MUST NOT displace it
    expect(resolveAttentionAnchorIndex(makeAnchor('t2'), ['t0', 't1', 't2', 't3', 't4'])).toBe(2);

    // Case 2: Anchored request 't2' cleared -> next surviving address in PREVIOUS queue order ('t3'),
    // even when a brand-new 't9' arrived at the front and 't3' also cleared -> picks 't4'
    expect(resolveAttentionAnchorIndex(makeAnchor('t2'), ['t9', 't1', 't3', 't4'])).toBe(2);
    expect(resolveAttentionAnchorIndex(makeAnchor('t2'), ['t9', 't1', 't4'])).toBe(2);

    // Case 3: Anchored request 't4' was at the end and cleared -> nearest preceding survivor ('t3', or 't2' if 't3' also cleared)
    expect(resolveAttentionAnchorIndex(makeAnchor('t4'), ['t9', 't1', 't2', 't3'])).toBe(3);
    expect(resolveAttentionAnchorIndex(makeAnchor('t4'), ['t9', 't1', 't2'])).toBe(2);

    // Case 4: Every previous request cleared -> null (caller falls back to top index 0)
    expect(resolveAttentionAnchorIndex(makeAnchor('t2'), ['t9', 't10'])).toBeNull();
    expect(resolveAttentionAnchorIndex(makeAnchor('t2'), [])).toBeNull();
    expect(attentionCardChildIndex(0)).toBe(0);
    expect(attentionCardChildIndex(2)).toBe(3);
  });

  test('resolveAttentionScrollRestore reveals last fully visible or end child across wide and narrow viewports, lower bound, and span across clears and arrivals', () => {
    const addrs12 = Array.from({ length: 12 }, (_, i) => `t${String(i + 1).padStart(2, '0')}`);
    const addrs20 = Array.from({ length: 20 }, (_, i) => `t${String(i + 1).padStart(2, '0')}`);

    // 1. Wide 1600px viewport: 12 requests, 08 first in view, 10 inspected,
    // offsetY = 1169, contentHeight = 1976, viewportHeight = 807 -> reveals child 12 (t12 / last child), NOT 8 (t08)
    const codex1600Anchor = captureAttentionScrollAnchor(
      addrs12,
      't10',
      { offsetY: 1169, contentHeight: 1976, viewportHeight: 807 },
      12,
      false,
    );
    expect(codex1600Anchor).toEqual({
      anchorAddress: 't08',
      previousAddresses: addrs12,
      inspectedAddress: 't10',
      visibleSpan: 4,
      atEnd: true,
      expanded: false,
    });
    expect(resolveAttentionScrollRestore(codex1600Anchor, addrs12)).toEqual({
      childIndex: 12,
      expandAttention: false,
    });

    // 2. Narrow 650px viewport: 3 requests, scrolled to end, inspected 3rd -> reveals child 3 (last child)
    const addrs3 = ['t01', 't02', 't03'];
    const codex650ThreeAnchor = captureAttentionScrollAnchor(
      addrs3,
      't03',
      { offsetY: 220, contentHeight: 580, viewportHeight: 360 },
      3,
      false,
    );
    expect(codex650ThreeAnchor?.atEnd).toBe(true);
    expect(resolveAttentionScrollRestore(codex650ThreeAnchor, addrs3)).toEqual({
      childIndex: 3,
      expandAttention: false,
    });

    // 3. Narrow 650px viewport expanded to 20 at end: 19 and 20 fully in view at end (Show top 12 button at child 21) ->
    // reveals child 21 and stays expanded so 19 and 20 remain in view
    const codex650ExpandedAnchor = captureAttentionScrollAnchor(
      addrs20,
      't20',
      { offsetY: 2954, contentHeight: 3314, viewportHeight: 360 },
      20,
      true,
    );
    expect(codex650ExpandedAnchor?.atEnd).toBe(true);
    expect(codex650ExpandedAnchor?.expanded).toBe(true);
    expect(resolveAttentionScrollRestore(codex650ExpandedAnchor, addrs20)).toEqual({
      childIndex: 21,
      expandAttention: true,
    });

    // 4. Wide 1600px viewport expanded to 20 at end: 16..20 in view, 18 inspected ->
    // reveals child 21 (Show top 12 button after 20) and stays expanded, leaving 18 in view
    const codex1600ExpandedAnchor = captureAttentionScrollAnchor(
      addrs20,
      't18',
      { offsetY: 2507, contentHeight: 3314, viewportHeight: 807 },
      20,
      true,
    );
    expect(codex1600ExpandedAnchor?.atEnd).toBe(true);
    expect(resolveAttentionScrollRestore(codex1600ExpandedAnchor, addrs20)).toEqual({
      childIndex: 21,
      expandAttention: true,
    });

    // Collapsed 20-item list at end (showing 1..12 + Show all at child 13) reveals child 13 without expanding
    const collapsed20EndAnchor = captureAttentionScrollAnchor(
      addrs20,
      't12',
      { offsetY: 1654, contentHeight: 2014, viewportHeight: 360 },
      12,
      false,
    );
    expect(collapsed20EndAnchor?.atEnd).toBe(true);
    expect(collapsed20EndAnchor?.expanded).toBe(false);
    expect(resolveAttentionScrollRestore(collapsed20EndAnchor, addrs20)).toEqual({
      childIndex: 13,
      expandAttention: false,
    });

    // 5. Narrow 650px viewport mid-list: 04 first in view, 05 inspected, not at end
    // Assumed geometry: 12 requests at 160px avg + 74px intro = 1994px content, 360px viewport, offsetY = 554px
    const codex650MidAnchor = captureAttentionScrollAnchor(
      addrs12,
      't05',
      { offsetY: 554, contentHeight: 1994, viewportHeight: 360 },
      12,
      false,
    );
    expect(codex650MidAnchor).toEqual({
      anchorAddress: 't04',
      previousAddresses: addrs12,
      inspectedAddress: 't05',
      visibleSpan: 1,
      atEnd: false,
      expanded: false,
    });
    expect(resolveAttentionScrollRestore(codex650MidAnchor, addrs12)).toEqual({
      childIndex: 5, // request t05 (index 4 -> child 5), leaving t05 in view
      expandAttention: false,
    });

    // 6. Lower bound: when inspected request survives past anchor + visibleSpan, reveal never drops below inspected
    const tightSpanAnchor = {
      anchorAddress: 't04',
      previousAddresses: addrs12,
      inspectedAddress: 't06',
      visibleSpan: 1,
      atEnd: false,
      expanded: false,
    };
    expect(resolveAttentionScrollRestore(tightSpanAnchor, addrs12)).toEqual({
      childIndex: 6, // t06 (index 5 -> child 6) wins over anchor(3) + span(1) = 4
      expandAttention: false,
    });
    // When inspected t06 cleared while away, lower bound does not apply -> uses anchor(3) + span(1) = 4 (child 5)
    expect(
      resolveAttentionScrollRestore(
        tightSpanAnchor,
        addrs12.filter((a) => a !== 't06'),
      ),
    ).toEqual({
      childIndex: 5,
      expandAttention: false,
    });

    // 7. Cleared anchor with a span: t04 clears -> next surviving anchor is t05 (index 3), + span 2 -> index 5 (child 6)
    const spanAnchor = {
      anchorAddress: 't04',
      previousAddresses: addrs12,
      inspectedAddress: 't05',
      visibleSpan: 2,
      atEnd: false,
      expanded: false,
    };
    expect(
      resolveAttentionScrollRestore(
        spanAnchor,
        addrs12.filter((a) => a !== 't04'),
      ),
    ).toEqual({
      childIndex: 6,
      expandAttention: false,
    });

    // 8. New arrival ahead of anchor with a span: t00 arrives at front -> t04 shifts to index 4, + span 1 -> index 5 (child 6)
    expect(resolveAttentionScrollRestore(codex650MidAnchor, ['t00', ...addrs12])).toEqual({
      childIndex: 6,
      expandAttention: false,
    });

    // 9. Collapsed-at-end anchor pushed past MAX_ATTENTION_ITEMS by new arrivals auto-expands to the anchored span (not the unseen tail)
    const newFront = ['n1', 'n2', 'n3', 'n4', 'n5'];
    expect(resolveAttentionScrollRestore(collapsed20EndAnchor, [...newFront, ...addrs20])).toEqual({
      childIndex: 17, // anchor t10 (idx 9+5=14) + span 2 = idx 16 -> child 17 (t12), NOT child 26
      expandAttention: true,
    });

    // 10. Anchor below MAX_ATTENTION_ITEMS whose span reaches past MAX_ATTENTION_ITEMS auto-expands so the revealed card is mounted
    const crossCapAnchor = {
      anchorAddress: 't11',
      previousAddresses: addrs20,
      inspectedAddress: 't11',
      visibleSpan: 3,
      atEnd: false,
      expanded: false,
    };
    expect(resolveAttentionScrollRestore(crossCapAnchor, addrs20)).toEqual({
      childIndex: 14, // anchor idx 10 + span 3 = idx 13 -> child 14
      expandAttention: true,
    });

    // 11. Explicit expanded = true on a 12-item list is preserved if the list grows past 12 while away
    const expandedAt12 = captureAttentionScrollAnchor(addrs12, 't05', null, 12, true);
    expect(expandedAt12?.expanded).toBe(true);
    expect(resolveAttentionScrollRestore(expandedAt12, [...addrs12, 't13'])).toEqual({
      childIndex: 5,
      expandAttention: true,
    });

    // 12. All previous items cleared -> null (caller scrolls to 0)
    expect(resolveAttentionScrollRestore(codex1600Anchor, ['brand-new'])).toBeNull();
    expect(resolveAttentionScrollRestore(codex1600Anchor, [])).toBeNull();
  });

  test('Back from an inspected Needs you request restores Needs you at the resolved anchor child index and re-expands past MAX_ATTENTION_ITEMS', () => {
    const { snapshot: base } = makeFixture();
    const makeAtt = (addr: string, i: number) => ({
      id: `att-${addr}`,
      bodyId: `b-${addr}`,
      address: addr,
      name: `Agent ${addr}`,
      role: 'planet' as const,
      parentName: null,
      machineId: 'mach-1',
      machineName: 'laptop',
      placedMachineId: 'mach-1',
      systemId: 'sys-1',
      systemName: 'Alpha',
      waitingSinceMs: 1_000 + i * 1_000,
      blockedKind: 'question' as const,
      requestSummary: `Question ${addr}?`,
      lastExchange: null,
    });

    const addrs15 = Array.from({ length: 15 }, (_, i) => `t${i + 1}`);
    const snap15: SimianSpaceSnapshot = {
      ...base,
      attentionQueue: addrs15.map((addr, i) => makeAtt(addr, i)),
    };
    const idx15 = indexSnapshot(snap15);

    let state = createInitialNavState({ demo: false, initialTab: 'universe', initialScale: null });
    state = navigate(state, { type: 'open-needs-you' }, snap15, idx15);
    state = navigate(
      state,
      {
        type: 'zoom-body',
        bodyId: 'b-t14',
        attentionScrollAnchor: {
          anchorAddress: 't14',
          previousAddresses: addrs15,
          inspectedAddress: 't14',
          visibleSpan: 0,
          atEnd: false,
          expanded: true,
        },
      },
      snap15,
      idx15,
    );
    expect(state.camera).toMatchObject({ scale: 'planet', bodyId: 'b-t14' });
    expect(state.selection).toEqual({ kind: 'none' });

    // t14 cleared, t15 survives at index 13 (>= MAX_ATTENTION_ITEMS = 12) -> child index 14 and 'attention' re-expanded
    const snapAfterClear: SimianSpaceSnapshot = {
      ...base,
      attentionQueue: addrs15.filter((a) => a !== 't14').map((addr, i) => makeAtt(addr, i)),
    };
    const backState = navigate(
      state,
      { type: 'back' },
      snapAfterClear,
      indexSnapshot(snapAfterClear),
    );
    expect(backState.selection).toEqual({ kind: 'attention' });
    expect(backState.inspectorScrollIndex).toBe(14);
    expect(13 >= MAX_ATTENTION_ITEMS).toBe(true);
    expect(backState.expandedLists).toContain('attention');
  });

  test('Back closes a row/list inspector first in Agents, Events, and Needs you before popping prior tabs', () => {
    const { snapshot, index } = makeFixture();

    // 1. Agents list: Universe -> Agents -> select row -> Back #1 closes body inspector (stays on Agents) -> Back #2 returns to Universe
    let agentsState = createInitialNavState({
      demo: false,
      initialTab: 'universe',
      initialScale: null,
    });
    agentsState = navigate(agentsState, { type: 'switch-tab', tab: 'agents' }, snapshot, index);
    agentsState = navigate(agentsState, { type: 'select-body', bodyId: 'p1' }, snapshot, index);
    expect(isListInspectorOpen(agentsState)).toBe(true);
    expect(canNavigateBack(agentsState)).toBe(true);

    const agentsBack1 = navigate(agentsState, { type: 'back' }, snapshot, index);
    expect(agentsBack1.camera).toEqual({ tab: 'agents' });
    expect(agentsBack1.selection).toEqual({ kind: 'none' });
    expect(agentsBack1.history).toHaveLength(1);
    expect(isListInspectorOpen(agentsBack1)).toBe(false);
    expect(canNavigateBack(agentsBack1)).toBe(true);

    const agentsBack2 = navigate(agentsBack1, { type: 'back' }, snapshot, index);
    expect(agentsBack2.camera).toEqual({ tab: 'universe', scale: 'all' });
    expect(agentsBack2.history).toHaveLength(0);

    // Agents list with empty history: Back is STILL enabled while row inspector is open, then disabled once closed
    let agentsDirect = createInitialNavState({
      demo: false,
      initialTab: 'agents',
      initialScale: null,
    });
    expect(canNavigateBack(agentsDirect)).toBe(false);
    agentsDirect = navigate(agentsDirect, { type: 'select-body', bodyId: 'p1' }, snapshot, index);
    expect(canNavigateBack(agentsDirect)).toBe(true);
    agentsDirect = navigate(agentsDirect, { type: 'back' }, snapshot, index);
    expect(agentsDirect.camera).toEqual({ tab: 'agents' });
    expect(agentsDirect.selection).toEqual({ kind: 'none' });
    expect(canNavigateBack(agentsDirect)).toBe(false);

    // 2. Events list: Universe -> Events -> filter + select event -> Back #1 closes event inspector & clears replayEventId (keeps Events & filter) -> Back #2 returns to Universe
    let eventsState = createInitialNavState({
      demo: false,
      initialTab: 'universe',
      initialScale: null,
    });
    eventsState = navigate(eventsState, { type: 'switch-tab', tab: 'events' }, snapshot, index);
    eventsState = navigate(
      eventsState,
      { type: 'filter-event-kind', kind: 'attention' },
      snapshot,
      index,
    );
    eventsState = navigate(eventsState, { type: 'select-event', eventId: 'ev-1' }, snapshot, index);
    expect(isListInspectorOpen(eventsState)).toBe(true);
    expect(eventsState.replayEventId).toBe('ev-1');

    const eventsBack1 = navigate(eventsState, { type: 'back' }, snapshot, index);
    expect(eventsBack1.camera).toEqual({ tab: 'events' });
    expect(eventsBack1.selection).toEqual({ kind: 'none' });
    expect(eventsBack1.replayEventId).toBeNull();
    expect(eventsBack1.eventFilter).toBe('attention');
    expect(eventsBack1.history).toHaveLength(1);

    const eventsBack2 = navigate(eventsBack1, { type: 'back' }, snapshot, index);
    expect(eventsBack2.camera).toEqual({ tab: 'universe', scale: 'all' });

    // 3. Needs you: Universe -> Agents -> open Needs you -> Inspect request -> Back #1 returns to Needs you -> Back #2 closes Needs you (stays on Agents) -> Back #3 returns to Universe
    let needsState = createInitialNavState({
      demo: false,
      initialTab: 'universe',
      initialScale: null,
    });
    needsState = navigate(needsState, { type: 'switch-tab', tab: 'agents' }, snapshot, index);
    needsState = navigate(needsState, { type: 'open-needs-you' }, snapshot, index);
    expect(isListInspectorOpen(needsState)).toBe(true);
    needsState = navigate(needsState, { type: 'zoom-body', bodyId: 'p1' }, snapshot, index);
    expect(isListInspectorOpen(needsState)).toBe(false);

    const needsBack1 = navigate(needsState, { type: 'back' }, snapshot, index);
    expect(needsBack1.camera).toEqual({ tab: 'agents' });
    expect(needsBack1.selection).toEqual({ kind: 'attention' });
    expect(isListInspectorOpen(needsBack1)).toBe(true);

    const needsBack2 = navigate(needsBack1, { type: 'back' }, snapshot, index);
    expect(needsBack2.camera).toEqual({ tab: 'agents' });
    expect(needsBack2.selection).toEqual({ kind: 'none' });
    expect(needsBack2.history).toHaveLength(1);

    const needsBack3 = navigate(needsBack2, { type: 'back' }, snapshot, index);
    expect(needsBack3.camera).toEqual({ tab: 'universe', scale: 'all' });
  });

  test('step-station-exits steps by page (Prev/Next) or row (wheel), clamps at ends, and resets to 0 when station changes or Escape closes it', () => {
    const { snapshot, index } = makeFixture();
    let state = createInitialNavState({ demo: true, initialTab: 'factories', initialScale: null });

    // No-op when selection is not a station
    expect(
      navigate(
        state,
        {
          type: 'step-station-exits',
          direction: 1,
          step: 'page',
          visibleCount: 6,
          totalExits: 13,
        },
        snapshot,
        index,
      ),
    ).toBe(state);

    state = navigate(
      state,
      { type: 'select-station', factoryId: 'fac-1', stationId: 'st-h1' },
      snapshot,
      index,
    );
    expect(state.stationExitStart).toBe(0);

    // Stepping backward at 0 is a no-op
    expect(
      navigate(
        state,
        {
          type: 'step-station-exits',
          direction: -1,
          step: 'page',
          visibleCount: 6,
          totalExits: 13,
        },
        snapshot,
        index,
      ),
    ).toBe(state);

    // Page stepping on 13 exits at 6 rows: 0 -> 6 (7 to 12) -> 7 (8 to 13, full last page)
    state = navigate(
      state,
      { type: 'step-station-exits', direction: 1, step: 'page', visibleCount: 6, totalExits: 13 },
      snapshot,
      index,
    );
    expect(state.stationExitStart).toBe(6);
    state = navigate(
      state,
      { type: 'step-station-exits', direction: 1, step: 'page', visibleCount: 6, totalExits: 13 },
      snapshot,
      index,
    );
    expect(state.stationExitStart).toBe(7);

    // Row stepping backward moves by 1 (7 -> 6)
    state = navigate(
      state,
      { type: 'step-station-exits', direction: -1, step: 'row', visibleCount: 6, totalExits: 13 },
      snapshot,
      index,
    );
    expect(state.stationExitStart).toBe(6);

    // Changing to another station resets stationExitStart to 0
    const otherStation = navigate(
      state,
      { type: 'follow-station-exit', factoryId: 'fac-1', stationId: 'st-work' },
      snapshot,
      index,
    );
    expect(otherStation.stationExitStart).toBe(0);

    // Inspect a card in st-work (pushes st-work onto history) and return via back-to-station,
    // then step exits on st-work to 6:
    const fromCard = navigate(
      navigate(
        otherStation,
        {
          type: 'select-card',
          factoryId: 'fac-1',
          cardId: 'card-1',
          fromStationId: 'st-work',
        },
        snapshot,
        index,
      ),
      {
        type: 'back-to-station',
        factoryId: 'fac-1',
        stationId: 'st-work',
        anchorCardId: 'card-1',
      },
      snapshot,
      index,
    );
    const otherStepped = navigate(
      fromCard,
      { type: 'step-station-exits', direction: 1, step: 'page', visibleCount: 6, totalExits: 13 },
      snapshot,
      index,
    );
    expect(otherStepped.stationExitStart).toBe(6);

    // First Back pops st-work (same subject) -> keeps stationExitStart (6)
    const backSameSubject = navigate(otherStepped, { type: 'back' }, snapshot, index);
    expect(backSameSubject.selection).toEqual({
      kind: 'station',
      factoryId: 'fac-1',
      stationId: 'st-work',
    });
    expect(backSameSubject.stationExitStart).toBe(6);

    // Second Back pops st-h1 (different subject) with stationExitStart = 6 -> resets to 0
    const backState = navigate(backSameSubject, { type: 'back' }, snapshot, index);
    expect(backState.selection).toEqual({
      kind: 'station',
      factoryId: 'fac-1',
      stationId: 'st-h1',
    });
    expect(backState.stationExitStart).toBe(0);

    // Escape closing the station resets stationExitStart to 0
    const stepped = navigate(
      backState,
      { type: 'step-station-exits', direction: 1, step: 'row', visibleCount: 1, totalExits: 13 },
      snapshot,
      index,
    );
    expect(stepped.stationExitStart).toBe(1);
    expect(resolveEscape(stepped).nextState.stationExitStart).toBe(0);
  });

  test('collapsedPhasesFor and toggle-phase treat Object.prototype factory ids as own keys without throwing', () => {
    const prototypeIds = [
      'constructor',
      '__proto__',
      'toString',
      'valueOf',
      'hasOwnProperty',
    ] as const;
    const { snapshot: baseSnapshot } = makeFixture();
    const templateFactory = baseSnapshot.factories[0];
    expect(templateFactory).toBeDefined();
    if (!templateFactory) return;

    for (const protoId of prototypeIds) {
      const factory: Factory = { ...templateFactory, id: protoId };
      const snapshot: SimianSpaceSnapshot = { ...baseSnapshot, factories: [factory] };
      const index = indexSnapshot(snapshot);
      const initial = createInitialNavState({
        demo: true,
        initialTab: 'factories',
        initialScale: null,
      });

      // Reading before any toggle falls back cleanly to default collapsed phases (never inherits prototype)
      expect([...collapsedPhasesFor(initial, factory)].sort()).toEqual(
        factory.phases
          .filter((p) => p.collapsedByDefault)
          .map((p) => p.id)
          .sort(),
      );

      // Toggling a phase records it as an own property without mutating Object.prototype
      const toggled = navigate(
        initial,
        { type: 'toggle-phase', factoryId: protoId, phaseId: 'phase-carving' },
        snapshot,
        index,
      );
      expect(collapsedPhasesFor(toggled, factory).has('phase-carving')).toBe(true);
      expect(Object.hasOwn(toggled.collapsedPhasesByFactory, protoId)).toBe(true);

      // Toggling back removes it cleanly
      const restored = navigate(
        toggled,
        { type: 'toggle-phase', factoryId: protoId, phaseId: 'phase-carving' },
        snapshot,
        index,
      );
      expect(collapsedPhasesFor(restored, factory).has('phase-carving')).toBe(false);
    }
  });
});

describe('opening something from Activity in Events', () => {
  const snapshot = buildDemoSnapshot(Date.parse('2026-06-16T09:00:00Z'));
  const index = indexSnapshot(snapshot);
  const events = createInitialNavState({ demo: true, initialTab: 'events', initialScale: null });

  test('Back from a factory opened there returns to Events', () => {
    const factoryId = snapshot.factories[0]?.id ?? '';
    const opened = navigate(events, { type: 'select-factory', factoryId }, snapshot, index);
    expect(opened.camera).toEqual({ tab: 'factories', factoryId });
    const back = navigate(opened, { type: 'back' }, snapshot, index);
    expect(back.camera).toEqual({ tab: 'events' });
    expect(back.history).toEqual([]);
  });

  test('Back from an agent opened there closes the agent and stays in Events', () => {
    const bodyId = snapshot.bodies[0]?.id ?? '';
    const opened = navigate(events, { type: 'select-body', bodyId }, snapshot, index);
    expect(opened.camera).toEqual({ tab: 'events' });
    expect(isListInspectorOpen(opened)).toBe(true);
    const back = navigate(opened, { type: 'back' }, snapshot, index);
    expect(back.camera).toEqual({ tab: 'events' });
    expect(back.selection).toEqual({ kind: 'none' });
    expect(isListInspectorOpen(back)).toBe(false);
  });
});
