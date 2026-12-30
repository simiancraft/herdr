import { describe, expect, test } from 'bun:test';
import {
  sampleBodiesWithCap,
  sampleWithPriority,
} from '../../../../../src/mods/simian-space/model/select/sample.ts';
import type { Body } from '../../../../../src/mods/simian-space/model/types.ts';
import { makeBody } from './fixtures.ts';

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
