import { describe, expect, test } from 'bun:test';
import {
  indexSnapshot,
  orderedBodies,
} from '../../../../src/mods/spaces-plus/model/select/snapshot-index.ts';
import type { Body } from '../../../../src/mods/spaces-plus/model/types.ts';
import { makeBody, makeSnapshot } from './fixtures.ts';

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

    // E3 T4.9: idle ranks above unknown
    const idleVsUnknown = orderedBodies([
      makeBody({ id: 'unk-1', address: 't1', status: 'unknown', sinceMs: 50 }),
      makeBody({ id: 'idle-1', address: 't2', status: 'idle', sinceMs: 500 }),
    ]);
    expect(idleVsUnknown.map((b) => b.id)).toEqual(['idle-1', 'unk-1']);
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
