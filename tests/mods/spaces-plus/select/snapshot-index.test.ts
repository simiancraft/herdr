import { describe, expect, test } from 'bun:test';
import {
  bodyStatusRank,
  indexSnapshot,
  orderedBodies,
} from '../../../../src/mods/spaces-plus/model/select/snapshot-index.ts';
import type { Body } from '../../../../src/mods/spaces-plus/model/types.ts';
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

    // Events sorted descending and ascending with deterministic id tiebreaker
    expect(index.eventsDesc.map((e) => e.id)).toEqual(['ev-new-a', 'ev-new-b', 'ev-mid', 'ev-old']);
    expect(index.eventsAsc.map((e) => e.id)).toEqual(['ev-old', 'ev-mid', 'ev-new-a', 'ev-new-b']);
  });
});
