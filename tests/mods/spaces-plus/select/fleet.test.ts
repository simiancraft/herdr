import { describe, expect, test } from 'bun:test';
import {
  areAllHostsUnavailable,
  blockedHelpersBelow,
  contextBand,
  countAgentsSummary,
  hasWaitingInSubtree,
  isHostUnavailable,
  isMachineAttentionLastKnown,
  isSystemAttentionLastKnown,
  sampleBodiesWithCap,
  sampleWithPriority,
  scanEmphasis,
  summarizeBodies,
  summarizeHelpersBelow,
  summarizeMachineAttentionUnavailable,
} from '../../../../src/mods/spaces-plus/model/select/fleet.ts';
import { indexSnapshot } from '../../../../src/mods/spaces-plus/model/select/snapshot-index.ts';
import type {
  Body,
  Machine,
  SpacesPlusSnapshot,
  System,
} from '../../../../src/mods/spaces-plus/model/types.ts';
import { makeBody, makeSnapshot } from './fixtures.ts';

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

describe('countAgentsSummary (E6)', () => {
  test('counts total, blocked, unseen (only done with unreadCompletion === true, pinned included), and pinned in one pass', () => {
    const bodies: Body[] = [
      makeBody({ id: 'blk-1', address: 't1', status: 'blocked', pinned: false }),
      makeBody({
        id: 'pin-unseen',
        address: 't2',
        status: 'done',
        unreadCompletion: true,
        pinned: true,
      }),
      makeBody({
        id: 'unseen-2',
        address: 't3',
        status: 'done',
        unreadCompletion: true,
        pinned: false,
      }),
      makeBody({
        id: 'unreported',
        address: 't4',
        status: 'done',
        unreadCompletion: null,
        pinned: false,
      }),
      makeBody({
        id: 'seen',
        address: 't5',
        status: 'done',
        unreadCompletion: false,
        pinned: false,
      }),
      makeBody({
        id: 'working-stray-flag',
        address: 't6',
        status: 'working',
        unreadCompletion: true,
        pinned: false,
      }),
      makeBody({ id: 'pin-idle', address: 't7', status: 'idle', pinned: true }),
    ];

    expect(countAgentsSummary(bodies)).toEqual({
      total: 7,
      blocked: 1,
      unseen: 2,
      pinned: 2,
    });

    expect(countAgentsSummary([])).toEqual({
      total: 0,
      blocked: 0,
      unseen: 0,
      pinned: 0,
    });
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
    const quietPlanetNoMoons = makeBody({
      id: 'p-4',
      address: 't8',
      role: 'planet',
      status: 'working',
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
        quietPlanetNoMoons,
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

    // Planet with no moons: blocked stays true, non-blocked stays false, subtree counts all zero
    expect(hasWaitingInSubtree(blockedPlanetAlone, idx)).toBe(true);
    expect(blockedHelpersBelow(blockedPlanetAlone.id, idx)).toEqual([]);
    expect(hasWaitingInSubtree(quietPlanetNoMoons, idx)).toBe(false);
    expect(blockedHelpersBelow(quietPlanetNoMoons.id, idx)).toEqual([]);
    expect(summarizeHelpersBelow(quietPlanetNoMoons.id, idx)).toEqual({
      total: 0,
      direct: 0,
      blocked: [],
    });

    // sampleBodiesWithCap protects a working planet past the cap when its grandchild helper is blocked
    const filler = Array.from({ length: 14 }, (_, i) =>
      makeBody({ id: `fill-${i}`, address: `tf-${i}`, role: 'planet', status: 'working' }),
    );
    const capped = sampleBodiesWithCap([...filler, planet], 12, null, idx);
    expect(capped.shown.some((b) => b.id === 'p-1')).toBe(true);

    // Cycle safety (E3 T4.10): bounded lookup map fails immediately instead of hanging if visited guard is removed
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
    const makeBoundedMoonsMap = (
      entries: readonly [string, readonly Body[]][],
      maxGets = 20,
    ): ReadonlyMap<string, readonly Body[]> => {
      const inner = new Map<string, readonly Body[]>(entries);
      let gets = 0;
      return new Proxy(inner, {
        get(target, prop, receiver) {
          if (prop === 'get') {
            return (key: string) => {
              gets += 1;
              if (gets > maxGets) {
                throw new Error(`Cycle walk exceeded step bound (${maxGets})`);
              }
              return target.get(key);
            };
          }
          const value = Reflect.get(target, prop, receiver);
          return typeof value === 'function' ? value.bind(target) : value;
        },
      });
    };
    const cycleIdx = {
      moonsByParent: makeBoundedMoonsMap([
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

    const cycleBlockedB = { ...cycleB, status: 'blocked' as const };
    const blockedCycleIdx = {
      moonsByParent: makeBoundedMoonsMap([
        ['cyc-a', [cycleBlockedB]],
        ['cyc-b', [cycleA]],
      ]),
    };
    expect(hasWaitingInSubtree(cycleA, blockedCycleIdx)).toBe(true);
    expect(summarizeHelpersBelow('cyc-a', blockedCycleIdx)).toEqual({
      total: 1,
      direct: 1,
      blocked: [cycleBlockedB],
    });

    // Owed E3 pin (first-loop visited guard in summarizeHelpersBelow):
    // a body listed among its own direct moons, or a direct moon listed twice under one parent,
    // is counted at most once in direct, total, and blocked.
    const selfParent = makeBody({
      id: 'p-self',
      address: 't-self',
      role: 'planet',
      status: 'working',
    });
    const dupDirectMoon = makeBody({
      id: 'm-dup',
      address: 't-dup',
      role: 'moon',
      parentId: 'p-self',
      status: 'blocked',
    });
    const directGuardIdx = {
      moonsByParent: makeBoundedMoonsMap([['p-self', [selfParent, dupDirectMoon, dupDirectMoon]]]),
    };
    expect(summarizeHelpersBelow('p-self', directGuardIdx)).toEqual({
      total: 1,
      direct: 1,
      blocked: [dupDirectMoon],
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

  test('Review 9 step 2 (S1 + M3) & G2: isSystemAttentionLastKnown reads system counts directly, and Last known follows host everywhere regardless of badge machine state', () => {
    const onlineMachine: Machine = {
      id: 'm-online',
      machineKey: null,
      displayName: 'Online',
      connection: 'connected',
      lastSeenMs: 1000,
      gpuUtilization: null,
      systemIds: ['sys-online'],
      liveWorkingCount: 1,
      lastKnownWorkingCount: 0,
      attentionCount: 1,
      totalAgents: 1,
    };
    const unavailableMachine: Machine = {
      id: 'm-unavailable',
      machineKey: 'unavailable',
      displayName: 'Unavailable',
      connection: 'unavailable',
      lastSeenMs: 500,
      gpuUtilization: null,
      systemIds: ['sys-unavailable', 'sys-unavailable-b'],
      liveWorkingCount: 0,
      lastKnownWorkingCount: 2,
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
      liveWorkingCount: 1,
      lastKnownWorkingCount: 0,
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
      liveWorkingCount: 1,
      lastKnownWorkingCount: 0,
      attentionCount: 1,
      totalAgents: 1,
    };
    const machines: Machine[] = [onlineMachine, unavailableMachine, loadingMachine, unknownMachine];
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
      liveWorkingCount: 1,
      lastKnownWorkingCount: 1,
      attentionCount: 1,
      unavailableAttentionCount: 1,
    };
    const sysUnavailable: System = {
      id: 'sys-unavailable',
      machineId: 'm-unavailable',
      machineName: 'Unavailable',
      name: 'UnavailableSys',
      named: true,
      unassigned: false,
      folder: null,
      branch: null,
      active: false,
      planetIds: [],
      moonCount: 0,
      liveWorkingCount: 0,
      lastKnownWorkingCount: 0,
      attentionCount: 1,
      unavailableAttentionCount: 1,
    };
    const sysUnavailableB: System = {
      id: 'sys-unavailable-b',
      machineId: 'm-unavailable',
      machineName: 'Unavailable',
      name: 'UnavailableSysB',
      named: true,
      unassigned: false,
      folder: null,
      branch: null,
      active: false,
      planetIds: [],
      moonCount: 0,
      liveWorkingCount: 0,
      lastKnownWorkingCount: 0,
      attentionCount: 1,
      unavailableAttentionCount: 0,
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
      liveWorkingCount: 0,
      lastKnownWorkingCount: 0,
      attentionCount: 1,
      unavailableAttentionCount: 0,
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
      liveWorkingCount: 0,
      lastKnownWorkingCount: 0,
      attentionCount: 1,
      unavailableAttentionCount: 0,
    };
    const systems: System[] = [sysOnline, sysUnavailable, sysUnavailableB, sysLoading, sysUnknown];

    const bodies: Body[] = [
      makeBody({
        id: 'b-online-work',
        address: 't1',
        machineId: 'm-online',
        systemId: 'sys-online',
        status: 'working',
      }),
      makeBody({
        id: 'b-unavailable-helper',
        address: 'unavailable/t2',
        machineId: 'm-unavailable',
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

    // Sum of machine.liveWorkingCount excludes unavailable machines (matches rail total)
    expect(machines.reduce((sum, m) => sum + m.liveWorkingCount, 0)).toBe(3);
    expect(isHostUnavailable({ machineId: 'm-online' }, idx)).toBe(false);
    expect(isHostUnavailable({ machineId: 'm-unavailable' }, idx)).toBe(true);

    // Step 2d: areAllHostsUnavailable for planet helper pill (all unavailable -> true; mixed or empty -> false)
    expect(areAllHostsUnavailable([], idx)).toBe(false);
    expect(areAllHostsUnavailable([{ machineId: 'm-unavailable' }], idx)).toBe(true);
    expect(
      areAllHostsUnavailable([{ machineId: 'm-unavailable' }, { machineId: 'm-online' }], idx),
    ).toBe(false);
    expect(areAllHostsUnavailable([{ machineId: 'm-loading' }], idx)).toBe(false);
    expect(areAllHostsUnavailable([{ machineId: 'm-unknown' }], idx)).toBe(false);

    // G2: isSystemAttentionLastKnown reads system counts directly (zero queue scan)
    expect(isSystemAttentionLastKnown({ attentionCount: 0, unavailableAttentionCount: 0 })).toBe(
      false,
    );
    expect(isSystemAttentionLastKnown({ attentionCount: 1, unavailableAttentionCount: 1 })).toBe(
      true,
    );
    expect(isSystemAttentionLastKnown({ attentionCount: 3, unavailableAttentionCount: 1 })).toBe(
      false,
    );
    expect(isSystemAttentionLastKnown({ attentionCount: 2, unavailableAttentionCount: 0 })).toBe(
      false,
    );

    // S1 mirror case: Host unavailable, placed on CONNECTED machine/system -> Last known on item, machine, AND system!
    const hostUnavailableOnOnline = { machineId: 'm-unavailable', placedMachineId: 'm-online' };
    expect(isHostUnavailable(hostUnavailableOnOnline, idx)).toBe(true);
    expect(isMachineAttentionLastKnown(onlineMachine, [hostUnavailableOnOnline], idx)).toBe(true);
    expect(isSystemAttentionLastKnown(sysOnline)).toBe(true);
    expect(
      summarizeMachineAttentionUnavailable(onlineMachine, [hostUnavailableOnOnline], idx),
    ).toEqual({
      counted: 1,
      unavailableHostCount: 1,
      allUnavailable: true,
      mixed: false,
    });

    // Case 2: Host connected, placed system on unavailable machine -> LIVE on item, plain on unavailable machine + system
    const hostOnlineOnUnavailable = { machineId: 'm-online', placedMachineId: 'm-unavailable' };
    expect(isHostUnavailable(hostOnlineOnUnavailable, idx)).toBe(false);
    expect(isMachineAttentionLastKnown(unavailableMachine, [hostOnlineOnUnavailable], idx)).toBe(
      false,
    );
    expect(isSystemAttentionLastKnown({ ...sysUnavailable, unavailableAttentionCount: 0 })).toBe(
      false,
    );

    // Case 3: Both host and placed system unavailable -> Last known on item, machine, and system
    const bothUnavailable = { machineId: 'm-unavailable', placedMachineId: 'm-unavailable' };
    expect(isHostUnavailable(bothUnavailable, idx)).toBe(true);
    expect(isMachineAttentionLastKnown(unavailableMachine, [bothUnavailable], idx)).toBe(true);
    expect(isSystemAttentionLastKnown(sysUnavailable)).toBe(true);

    // Mixed (1 unavailable host + 2 live hosts): badge stays plain, summary reports mixed 1 of 3
    const mixedQueue = [
      bothUnavailable,
      hostOnlineOnUnavailable,
      { machineId: 'm-loading', placedMachineId: 'm-unavailable' },
    ];
    expect(
      summarizeMachineAttentionUnavailable(
        { ...unavailableMachine, attentionCount: 3 },
        mixedQueue,
        idx,
      ),
    ).toEqual({
      counted: 3,
      unavailableHostCount: 1,
      allUnavailable: false,
      mixed: true,
    });
    expect(
      isMachineAttentionLastKnown({ ...unavailableMachine, attentionCount: 3 }, mixedQueue, idx),
    ).toBe(false);
    expect(
      isSystemAttentionLastKnown({
        ...sysUnavailable,
        attentionCount: 3,
        unavailableAttentionCount: 1,
      }),
    ).toBe(false);

    // Unavailable machine with zero attentionCount is never Last known
    expect(
      summarizeMachineAttentionUnavailable({ ...unavailableMachine, attentionCount: 0 }, [], idx),
    ).toEqual({
      counted: 0,
      unavailableHostCount: 0,
      allUnavailable: false,
      mixed: false,
    });

    // Review 9 gap 5: a live-hosted request in sys-unavailable-b must NOT flip sys-unavailable's Last known off
    expect(isSystemAttentionLastKnown(sysUnavailable)).toBe(true);
    expect(isSystemAttentionLastKnown(sysUnavailableB)).toBe(false);

    // Host online, placed system on unknown machine -> live on item and plain on unknown machine
    const hostOnlineOnUnknown = { machineId: 'm-online', placedMachineId: 'm-unknown' };
    expect(isHostUnavailable(hostOnlineOnUnknown, idx)).toBe(false);
    expect(isMachineAttentionLastKnown(unknownMachine, [hostOnlineOnUnknown], idx)).toBe(false);

    // Loading and unknown hosts are NOT unavailable / NOT Last known
    const hostLoading = { machineId: 'm-loading', placedMachineId: 'm-loading' };
    const hostUnknown = { machineId: 'm-unknown', placedMachineId: 'm-unknown' };
    const hostLoadingOnUnavailable = { machineId: 'm-loading', placedMachineId: 'm-unavailable' };
    const hostUnknownOnUnavailable = { machineId: 'm-unknown', placedMachineId: 'm-unavailable' };
    expect(isHostUnavailable(hostLoading, idx)).toBe(false);
    expect(isHostUnavailable(hostUnknown, idx)).toBe(false);
    expect(isHostUnavailable(hostLoadingOnUnavailable, idx)).toBe(false);
    expect(isHostUnavailable(hostUnknownOnUnavailable, idx)).toBe(false);
    expect(isMachineAttentionLastKnown(loadingMachine, [hostLoading], idx)).toBe(false);
    expect(isMachineAttentionLastKnown(unknownMachine, [hostUnknown], idx)).toBe(false);
    expect(isMachineAttentionLastKnown(unavailableMachine, [hostLoadingOnUnavailable], idx)).toBe(
      false,
    );
    expect(isMachineAttentionLastKnown(unavailableMachine, [hostUnknownOnUnavailable], idx)).toBe(
      false,
    );
    expect(isSystemAttentionLastKnown(sysLoading)).toBe(false);
    expect(isSystemAttentionLastKnown(sysUnknown)).toBe(false);
  });
});
