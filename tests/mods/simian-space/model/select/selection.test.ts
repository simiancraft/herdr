import { describe, expect, test } from 'bun:test';
import {
  activeFactory,
  resolveColdStartSystem,
  resolveSelection,
} from '../../../../../src/mods/simian-space/model/select/selection.ts';
import { indexSnapshot } from '../../../../../src/mods/simian-space/model/select/snapshot-index.ts';
import type { SimianSpaceSnapshot } from '../../../../../src/mods/simian-space/model/types.ts';
import { makeBody, makeSnapshot } from './fixtures.ts';

describe('activeFactory', () => {
  test('resolves matching factoryId, falls back to first factory, or returns null when empty', () => {
    const snapshot = makeSnapshot();
    const index = indexSnapshot(snapshot);

    expect(activeFactory(snapshot, index, 'fac-2')?.id).toBe('fac-2');
    expect(activeFactory(snapshot, index, null)?.id).toBe('fac-1');
    expect(activeFactory(snapshot, index, 'fac-unknown')?.id).toBe('fac-1');

    const emptySnap: SimianSpaceSnapshot = { ...snapshot, factories: [] };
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

    // S6 + SF2 + G3: indexSnapshot lists cross-machine moons, planets, and missing-system bodies using builder-stamped placedMachineId & rootPlanetId
    const remoteMoon = makeBody({
      id: 'body-remote-moon',
      address: 'desk/t9',
      machineId: 'mach-desk',
      machineName: 'desk',
      placedMachineId: 'mach-local',
      systemId: 'sys-alpha',
      role: 'moon',
      parentId: 'body-p1',
      rootPlanetId: 'body-p1',
      status: 'blocked',
      sinceMs: 6_000,
    });
    const remotePlanetInLocalSys = makeBody({
      id: 'body-remote-planet',
      address: 'desk/t10',
      machineId: 'mach-desk',
      machineName: 'desk',
      placedMachineId: 'mach-local',
      systemId: 'sys-alpha',
      role: 'planet',
      parentId: null,
      rootPlanetId: 'body-remote-planet',
      status: 'blocked',
      sinceMs: 5_000,
    });
    const remoteMoonMissingSys = makeBody({
      id: 'body-remote-missing-sys',
      address: 'desk/t11',
      machineId: 'mach-desk',
      machineName: 'desk',
      placedMachineId: 'mach-local',
      systemId: 'sys-missing',
      role: 'moon',
      parentId: 'body-m1',
      rootPlanetId: 'body-p1',
      status: 'working',
      sinceMs: 4_000,
    });
    const withRemoteBodies = indexSnapshot({
      ...snapshot,
      bodies: [...snapshot.bodies, remoteMoon, remotePlanetInLocalSys, remoteMoonMissingSys],
    });
    const deskRemote = withRemoteBodies.remoteHelpersByMachine.get('mach-desk') ?? [];
    expect(deskRemote.map((e) => [e.helper.id, e.planet.id, e.system?.id ?? null])).toEqual([
      ['body-remote-moon', 'body-p1', 'sys-alpha'],
      ['body-remote-planet', 'body-remote-planet', 'sys-alpha'],
      ['body-remote-missing-sys', 'body-p1', null],
    ]);
    expect(withRemoteBodies.remoteHelpersByMachine.get('mach-local')).toBeUndefined();

    // Empty systems (zero agents anywhere) -> returns null
    const emptySystems = inactiveSystems.map((s) => ({
      ...s,
      planetIds: [],
      moonCount: 0,
      liveWorkingCount: 0,
      lastKnownWorkingCount: 0,
      attentionCount: 0,
      unavailableAttentionCount: 0,
    }));
    expect(resolveColdStartSystem({ ...snapshot, systems: emptySystems })).toBeNull();
  });

  test('E3 T4.8: resolveColdStartSystem picks the first active system when multiple are active, and breaks inactive ties by liveWorkingCount then total bodies', () => {
    const base = makeSnapshot();
    const first = base.systems[0];
    const second = base.systems[1];
    if (!(first && second)) throw new Error('expected baseline systems');

    // Multiple active systems: first active wins (not last active)
    const twoActive = resolveColdStartSystem({
      ...base,
      systems: [
        { ...first, id: 'sys-first-active', active: true },
        { ...second, id: 'sys-second-active', active: true },
      ],
    });
    expect(twoActive?.heading).toBe('Current system');
    expect(twoActive?.system.id).toBe('sys-first-active');

    // Equal attentionCount -> higher liveWorkingCount wins (both orders tested)
    const lowWork = {
      ...first,
      id: 'sys-low-work',
      active: false,
      attentionCount: 1,
      liveWorkingCount: 1,
      planetIds: ['p1', 'p2', 'p3'],
      moonCount: 2,
    };
    const highWork = {
      ...second,
      id: 'sys-high-work',
      active: false,
      attentionCount: 1,
      liveWorkingCount: 3,
      planetIds: ['p4'],
      moonCount: 0,
    };
    expect(resolveColdStartSystem({ ...base, systems: [lowWork, highWork] })?.system.id).toBe(
      'sys-high-work',
    );
    expect(resolveColdStartSystem({ ...base, systems: [highWork, lowWork] })?.system.id).toBe(
      'sys-high-work',
    );

    // Equal attentionCount and liveWorkingCount -> higher total bodies (planetIds.length + moonCount) wins
    const fewerBodies = {
      ...first,
      id: 'sys-fewer',
      active: false,
      attentionCount: 1,
      liveWorkingCount: 2,
      planetIds: ['p1'],
      moonCount: 0,
    };
    const moreBodies = {
      ...second,
      id: 'sys-more',
      active: false,
      attentionCount: 1,
      liveWorkingCount: 2,
      planetIds: ['p2'],
      moonCount: 2,
    };
    expect(resolveColdStartSystem({ ...base, systems: [fewerBodies, moreBodies] })?.system.id).toBe(
      'sys-more',
    );
    expect(resolveColdStartSystem({ ...base, systems: [moreBodies, fewerBodies] })?.system.id).toBe(
      'sys-more',
    );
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
