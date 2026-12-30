import { describe, expect, test } from 'bun:test';
import {
  bodyStatusRank,
  buildHelperSummaries,
  countAgentsSummary,
  indexSnapshot,
  orderedBodies,
  recentEventsAsc,
} from '../../../../../src/mods/simian-space/model/select/snapshot-index.ts';
import type { Body } from '../../../../../src/mods/simian-space/model/types.ts';
import { makeBody, makeSnapshot } from './fixtures.ts';

describe('orderedBodies', () => {
  test('orders pinned first, then blocked > error > working > unseen/unreported done (newest first) > seen done/idle > unknown, with nulls last and address tiebreak', () => {
    const input: Body[] = [
      makeBody({ id: 'idle-b', address: 't9', status: 'idle', sinceMs: 100 }),
      makeBody({ id: 'work-null', address: 't8', status: 'working', sinceMs: null }),
      makeBody({ id: 'work-new', address: 't7', status: 'working', sinceMs: 500 }),
      makeBody({ id: 'work-old-b', address: 't6', status: 'working', sinceMs: 200 }),
      makeBody({ id: 'work-old-a', address: 't2', status: 'working', sinceMs: 200 }),
      makeBody({
        id: 'done-unseen',
        address: 't5',
        status: 'done',
        unreadCompletion: true,
        sinceMs: 900,
      }),
      makeBody({
        id: 'done-seen',
        address: 't5b',
        status: 'done',
        unreadCompletion: false,
        sinceMs: 50,
      }),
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
      'work-old-a',
      'work-old-b',
      'work-new',
      'work-null',
      'done-unseen',
      'done-seen',
      'idle-b',
    ]);
    // Input array is not mutated.
    expect(input[0]?.id).toBe('idle-b');

    // E3 T4.9: idle ranks above unknown
    const idleVsUnknown = orderedBodies([
      makeBody({ id: 'unk-1', address: 't1', status: 'unknown', sinceMs: 50 }),
      makeBody({ id: 'idle-1', address: 't2', status: 'idle', sinceMs: 500 }),
    ]);
    expect(idleVsUnknown.map((b) => b.id)).toEqual(['idle-1', 'unk-1']);
  });

  test('E4 (F5) & E6: working ranks above unseen/unreported completions (newest first, missing time last), while seen completions rank with idle (oldest first)', () => {
    const working = makeBody({ id: 'work', address: 't3', status: 'working', sinceMs: 300 });
    const idleOlder = makeBody({ id: 'idle-old', address: 't1', status: 'idle', sinceMs: 100 });
    const idleNewer = makeBody({ id: 'idle-new', address: 't5', status: 'idle', sinceMs: 500 });
    const doneUnseenOld = makeBody({
      id: 'done-true-old',
      address: 't6',
      status: 'done',
      unreadCompletion: true,
      sinceMs: 100,
    });
    const doneUnseenNew = makeBody({
      id: 'done-true-new',
      address: 't7',
      status: 'done',
      unreadCompletion: true,
      sinceMs: 500,
    });
    const doneUnseenMidB = makeBody({
      id: 'done-true-mid-b',
      address: 't6b',
      status: 'done',
      unreadCompletion: true,
      sinceMs: 300,
    });
    const doneUnreportedMidA = makeBody({
      id: 'done-null-mid-a',
      address: 't4',
      status: 'done',
      unreadCompletion: null,
      sinceMs: 300,
    });
    const doneUnseenMissing = makeBody({
      id: 'done-true-nulltime',
      address: 't0',
      status: 'done',
      unreadCompletion: true,
      sinceMs: null,
    });
    const doneSeen = makeBody({
      id: 'done-false',
      address: 't2',
      status: 'done',
      unreadCompletion: false,
      sinceMs: 250,
    });
    const pinnedSeenDone = makeBody({
      id: 'pin-done-false',
      address: 't9',
      status: 'done',
      unreadCompletion: false,
      pinned: true,
      sinceMs: 900,
    });
    const error = makeBody({ id: 'err', address: 't8b', status: 'error', sinceMs: 900 });
    const blocked = makeBody({ id: 'blk', address: 't8', status: 'blocked', sinceMs: 900 });
    const unknown = makeBody({ id: 'unk', address: 't9b', status: 'unknown', sinceMs: 10 });

    // One ranking function decides all ranks: blocked < error < working < unseen/unreported done < seen done == idle < unknown
    expect(bodyStatusRank(blocked)).toBeLessThan(bodyStatusRank(error));
    expect(bodyStatusRank(error)).toBeLessThan(bodyStatusRank(working));
    expect(bodyStatusRank(working)).toBeLessThan(bodyStatusRank(doneUnseenOld));
    expect(bodyStatusRank(doneUnseenOld)).toBe(bodyStatusRank(doneUnreportedMidA));
    expect(bodyStatusRank(doneUnseenOld)).toBeLessThan(bodyStatusRank(doneSeen));
    expect(bodyStatusRank(doneSeen)).toBe(bodyStatusRank(idleOlder));
    expect(bodyStatusRank(idleOlder)).toBeLessThan(bodyStatusRank(unknown));

    // Full ladder + unseen/unreported newest first with missing time last and address tiebreak
    expect(
      orderedBodies([
        unknown,
        idleNewer,
        doneSeen,
        doneUnseenMissing,
        doneUnseenOld,
        working,
        doneUnseenMidB,
        doneUnseenNew,
        idleOlder,
        doneUnreportedMidA,
        error,
        blocked,
        pinnedSeenDone,
      ]).map((b) => b.id),
    ).toEqual([
      'pin-done-false',
      'blk',
      'err',
      'work',
      'done-true-new',
      'done-null-mid-a',
      'done-true-mid-b',
      'done-true-old',
      'done-true-nulltime',
      'idle-old',
      'done-false',
      'idle-new',
      'unk',
    ]);

    // Designer's live-store shape: 2 blocked requests, 21 unseen completions, working after -> first working at row 3 (index 2)
    const fleet: Body[] = [
      makeBody({ id: 'req-1', address: 't1', status: 'blocked', sinceMs: 100 }),
      makeBody({ id: 'req-2', address: 't2', status: 'blocked', sinceMs: 200 }),
      ...Array.from({ length: 21 }, (_, idx) =>
        makeBody({
          id: `unseen-${idx + 1}`,
          address: `t${idx + 10}`,
          status: 'done',
          unreadCompletion: true,
          sinceMs: 1_000 + idx * 100,
        }),
      ),
      makeBody({ id: 'first-working', address: 't99', status: 'working', sinceMs: 5_000 }),
    ];
    const orderedFleet = orderedBodies(fleet);
    expect(orderedFleet[0]?.id).toBe('req-1');
    expect(orderedFleet[1]?.id).toBe('req-2');
    expect(orderedFleet[2]?.id).toBe('first-working');
    expect(orderedFleet[3]?.id).toBe('unseen-21');
    expect(orderedFleet[23]?.id).toBe('unseen-1');

    // Missing time sorts last in BOTH input orders, and two missing-time completions tiebreak by address
    const doneUnseenMissingB = makeBody({
      id: 'done-true-nulltime-b',
      address: 't99',
      status: 'done',
      unreadCompletion: true,
      sinceMs: null,
    });
    expect(orderedBodies([doneUnseenMissing, doneUnseenOld]).map((b) => b.id)).toEqual([
      'done-true-old',
      'done-true-nulltime',
    ]);
    expect(orderedBodies([doneUnseenOld, doneUnseenMissing]).map((b) => b.id)).toEqual([
      'done-true-old',
      'done-true-nulltime',
    ]);
    expect(orderedBodies([doneUnseenMissingB, doneUnseenMissing]).map((b) => b.id)).toEqual([
      'done-true-nulltime',
      'done-true-nulltime-b',
    ]);
  });

  test('E6 invariant: indexSnapshot preserves map planet positions, attentionQueue order, and Events chronology', () => {
    const base = makeSnapshot();
    const snap = {
      ...base,
      bodies: [
        makeBody({
          id: 'p-unseen',
          address: 't1',
          systemId: 'sys-alpha',
          status: 'done',
          unreadCompletion: true,
          sinceMs: 5_000,
        }),
        makeBody({
          id: 'p-working',
          address: 't2',
          systemId: 'sys-alpha',
          status: 'working',
          sinceMs: 1_000,
        }),
      ],
    };
    const index = indexSnapshot(snap);
    // Agents list puts working before unseen completion
    expect(index.orderedBodies.map((b) => b.id)).toEqual(['p-working', 'p-unseen']);
    // System map planet order preserves snapshot input order (p-unseen stays first)
    expect(index.peersBySystem.get('sys-alpha')?.map((b) => b.id)).toEqual([
      'p-unseen',
      'p-working',
    ]);
    // Events chronology and attention queue stay untouched
    expect(index.eventsDesc.map((e) => e.id)).toEqual(['ev-new-a', 'ev-new-b', 'ev-mid', 'ev-old']);
    expect(snap.attentionQueue.map((a) => a.id)).toEqual(['att-1']);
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

    // Ordered bodies: pinned first (p3), then blocked (p2), working (p1), then idle (p4 @ 1000) & seen done (m1 @ 4000) by sinceMs
    expect(index.orderedBodies.map((b) => b.id)).toEqual([
      'body-p3',
      'body-p2',
      'body-p1',
      'body-p4',
      'body-m1',
    ]);

    // Events sorted descending; footer strip derives ascending latest-6 directly from eventsDesc
    expect(index.eventsDesc.map((e) => e.id)).toEqual(['ev-new-a', 'ev-new-b', 'ev-mid', 'ev-old']);
    expect(recentEventsAsc(index.eventsDesc, 6).map((e) => e.id)).toEqual([
      'ev-old',
      'ev-mid',
      'ev-new-a',
      'ev-new-b',
    ]);
    expect(index.hasUnknownStatus).toBe(false);
  });

  test('H3: buildHelperSummaries precomputes BFS helper summaries (nearest level first), handles cycles/self-loops/duplicates/diamonds safely, and SnapshotIndex exposes helperSummaryByBody and hasUnknownStatus', () => {
    const makeBoundedMoonsMap = (
      entries: readonly [string, readonly Body[]][],
      maxGets = 20,
    ): { map: ReadonlyMap<string, readonly Body[]>; gets: () => number } => {
      const inner = new Map<string, readonly Body[]>(entries);
      let count = 0;
      const map = new Proxy(inner, {
        get(target, prop) {
          if (prop === 'get') {
            return (key: string) => {
              count += 1;
              if (count > maxGets) {
                throw new Error(`Cycle walk exceeded step bound (${maxGets})`);
              }
              return target.get(key);
            };
          }
          const value = Reflect.get(target, prop, target);
          return typeof value === 'function' ? value.bind(target) : value;
        },
      });
      return { map, gets: () => count };
    };

    // 1. Breadth-first (nearest level first) order on P -> [A (working), B (blocked)], A -> [A1 (blocked)]:
    // level-1 B MUST precede level-2 A1 (DFS would wrongly return [A1, B]).
    const p = makeBody({ id: 'P', address: 'tp', role: 'planet', status: 'working' });
    const a = makeBody({ id: 'A', address: 'ta', role: 'moon', parentId: 'P', status: 'working' });
    const b = makeBody({ id: 'B', address: 'tb', role: 'moon', parentId: 'P', status: 'blocked' });
    const a1 = makeBody({
      id: 'A1',
      address: 'ta1',
      role: 'moon',
      parentId: 'A',
      status: 'blocked',
    });
    const bfsTwoLevel = indexSnapshot({
      ...makeSnapshot(),
      bodies: [p, a, b, a1],
    });
    expect(bfsTwoLevel.helperSummaryByBody.get('P')).toEqual({
      total: 3,
      direct: 2,
      blocked: [b, a1],
    });
    expect(bfsTwoLevel.helperSummaryByBody.get('A')).toEqual({
      total: 1,
      direct: 1,
      blocked: [a1],
    });

    // 2. Three-level breadth-first order: level-2 blocked (A2, B1) precede level-3 blocked (A1a),
    // and indexSnapshot also sets hasUnknownStatus when any body reports status === 'unknown'.
    const p3 = makeBody({ id: 'P3', address: 'tp3', role: 'planet', status: 'working' });
    const l1A = makeBody({
      id: 'L1A',
      address: 't1a',
      role: 'moon',
      parentId: 'P3',
      status: 'working',
    });
    const l1B = makeBody({
      id: 'L1B',
      address: 't1b',
      role: 'moon',
      parentId: 'P3',
      status: 'unknown',
    });
    const l2A1 = makeBody({
      id: 'L2A1',
      address: 't2a1',
      role: 'moon',
      parentId: 'L1A',
      status: 'working',
    });
    const l2A2 = makeBody({
      id: 'L2A2',
      address: 't2a2',
      role: 'moon',
      parentId: 'L1A',
      status: 'blocked',
    });
    const l2B1 = makeBody({
      id: 'L2B1',
      address: 't2b1',
      role: 'moon',
      parentId: 'L1B',
      status: 'blocked',
    });
    const l3A1a = makeBody({
      id: 'L3A1a',
      address: 't3a1a',
      role: 'moon',
      parentId: 'L2A1',
      status: 'blocked',
    });
    const idxThreeLevel = indexSnapshot({
      ...makeSnapshot(),
      bodies: [p3, l1A, l1B, l2A1, l2A2, l2B1, l3A1a],
    });
    expect(idxThreeLevel.hasUnknownStatus).toBe(true);
    expect(idxThreeLevel.helperSummaryByBody.get('P3')?.blocked.map((m) => m.id)).toEqual([
      'L2A2',
      'L2B1',
      'L3A1a',
    ]);
    expect(idxThreeLevel.helperSummaryByBody.get('P3')?.total).toBe(6);
    expect(idxThreeLevel.helperSummaryByBody.get('P3')?.direct).toBe(2);
    expect(idxThreeLevel.helperSummaryByBody.get('L1A')?.blocked.map((m) => m.id)).toEqual([
      'L2A2',
      'L3A1a',
    ]);

    // 3. E3 cycle pin moved to the one pass: bounded map fails instead of hanging if guard breaks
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
    const boundedCycle = makeBoundedMoonsMap([
      ['cyc-a', [cycleB]],
      ['cyc-b', [cycleA]],
    ]);
    const cycleSummaries = buildHelperSummaries(boundedCycle.map);
    expect(cycleSummaries.get('cyc-a')).toEqual({ total: 1, direct: 1, blocked: [] });
    expect(cycleSummaries.get('cyc-b')).toEqual({ total: 1, direct: 1, blocked: [] });

    const cycleBlockedB = { ...cycleB, status: 'blocked' as const };
    const boundedBlockedCycle = makeBoundedMoonsMap([
      ['cyc-a', [cycleBlockedB]],
      ['cyc-b', [cycleA]],
    ]);
    const blockedCycleSummaries = buildHelperSummaries(boundedBlockedCycle.map);
    expect(blockedCycleSummaries.get('cyc-a')).toEqual({
      total: 1,
      direct: 1,
      blocked: [cycleBlockedB],
    });

    // 4. E4 self-loop & duplicate direct moon pin moved to the one pass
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
    const boundedDirect = makeBoundedMoonsMap([
      ['p-self', [selfParent, dupDirectMoon, dupDirectMoon]],
    ]);
    expect(buildHelperSummaries(boundedDirect.map).get('p-self')).toEqual({
      total: 1,
      direct: 1,
      blocked: [dupDirectMoon],
    });

    // 5. Shared diamond counts each descendant once without double-counting
    const dA = makeBody({ id: 'd-a', address: 'td-a', role: 'moon', parentId: 'd-p' });
    const dB = makeBody({ id: 'd-b', address: 'td-b', role: 'moon', parentId: 'd-p' });
    const dC = makeBody({
      id: 'd-c',
      address: 'td-c',
      role: 'moon',
      parentId: 'd-a',
      status: 'blocked',
    });
    const boundedDiamond = makeBoundedMoonsMap([
      ['d-p', [dA, dB]],
      ['d-a', [dC]],
      ['d-b', [dC]],
    ]);
    expect(buildHelperSummaries(boundedDiamond.map).get('d-p')).toEqual({
      total: 3,
      direct: 2,
      blocked: [dC],
    });
  });

  test('H3: recentEventsAsc derives the footer strip latest-6 in oldest-to-newest order from eventsDesc', () => {
    const mkEv = (id: string, atMs: number | null) => ({
      id,
      atMs,
      kind: 'transition' as const,
      title: id,
      detail: null,
      bodyId: null,
      cardNumber: null,
      systemId: null,
    });
    const desc = [
      mkEv('e8', 800),
      mkEv('e7', 700),
      mkEv('e6', 600),
      mkEv('e5', 500),
      mkEv('e4', 400),
      mkEv('e3', 300),
      mkEv('e2', 200),
      mkEv('e1', null),
    ];
    expect(recentEventsAsc(desc, 6).map((e) => e.id)).toEqual(['e3', 'e4', 'e5', 'e6', 'e7', 'e8']);
    // With fewer than 6 timed events, nulls sit to the left of timed events
    expect(
      recentEventsAsc([mkEv('t2', 200), mkEv('n1', null), mkEv('n2', null)], 6).map((e) => e.id),
    ).toEqual(['n1', 'n2', 't2']);
    expect(recentEventsAsc([], 6)).toEqual([]);
    expect(recentEventsAsc(desc, 0)).toEqual([]);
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
