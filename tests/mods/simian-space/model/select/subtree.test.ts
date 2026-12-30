import { describe, expect, test } from 'bun:test';
import { sampleBodiesWithCap } from '../../../../../src/mods/simian-space/model/select/sample.ts';
import {
  buildHelperSummaries,
  indexSnapshot,
} from '../../../../../src/mods/simian-space/model/select/snapshot-index.ts';
import {
  hasWaitingInSubtree,
  summarizeHelpersBelow,
} from '../../../../../src/mods/simian-space/model/select/subtree.ts';
import type {
  Body,
  SimianSpaceSnapshot,
  System,
} from '../../../../../src/mods/simian-space/model/types.ts';
import { makeBody, makeSnapshot } from './fixtures.ts';

describe('hasWaitingInSubtree and summarizeHelpersBelow', () => {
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
    expect(summarizeHelpersBelow(planet.id, idx).blocked.map((b) => b.id)).toEqual(['m-2']);
    expect(summarizeHelpersBelow(helper.id, idx).blocked.map((b) => b.id)).toEqual(['m-2']);
    expect(summarizeHelpersBelow(grandchildBlocked.id, idx).blocked).toEqual([]);

    // None blocked in subtree: mark off at every level
    expect(hasWaitingInSubtree(quietPlanet, idx)).toBe(false);
    expect(hasWaitingInSubtree(quietHelper, idx)).toBe(false);
    expect(hasWaitingInSubtree(quietGrandchild, idx)).toBe(false);
    expect(summarizeHelpersBelow(quietPlanet.id, idx).blocked).toEqual([]);

    // Planet with no moons: blocked stays true, non-blocked stays false, subtree counts all zero
    expect(hasWaitingInSubtree(blockedPlanetAlone, idx)).toBe(true);
    expect(summarizeHelpersBelow(blockedPlanetAlone.id, idx).blocked).toEqual([]);
    expect(hasWaitingInSubtree(quietPlanetNoMoons, idx)).toBe(false);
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
        get(target, prop) {
          if (prop === 'get') {
            return (key: string) => {
              gets += 1;
              if (gets > maxGets) {
                throw new Error(`Cycle walk exceeded step bound (${maxGets})`);
              }
              return target.get(key);
            };
          }
          const value = Reflect.get(target, prop, target);
          return typeof value === 'function' ? value.bind(target) : value;
        },
      });
    };
    const cycleIdx = {
      helperSummaryByBody: buildHelperSummaries(
        makeBoundedMoonsMap([
          ['cyc-a', [cycleB]],
          ['cyc-b', [cycleA]],
        ]),
      ),
    };
    expect(hasWaitingInSubtree(cycleA, cycleIdx)).toBe(false);
    expect(summarizeHelpersBelow('cyc-a', cycleIdx)).toEqual({
      total: 1,
      direct: 1,
      blocked: [],
    });

    const cycleBlockedB = { ...cycleB, status: 'blocked' as const };
    const blockedCycleIdx = {
      helperSummaryByBody: buildHelperSummaries(
        makeBoundedMoonsMap([
          ['cyc-a', [cycleBlockedB]],
          ['cyc-b', [cycleA]],
        ]),
      ),
    };
    expect(hasWaitingInSubtree(cycleA, blockedCycleIdx)).toBe(true);
    expect(summarizeHelpersBelow('cyc-a', blockedCycleIdx)).toEqual({
      total: 1,
      direct: 1,
      blocked: [cycleBlockedB],
    });

    // Owed E3 pin (self-loop and duplicate direct moon guard in buildHelperSummaries):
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
      helperSummaryByBody: buildHelperSummaries(
        makeBoundedMoonsMap([['p-self', [selfParent, dupDirectMoon, dupDirectMoon]]]),
      ),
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
    const snap: SimianSpaceSnapshot = {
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
});
