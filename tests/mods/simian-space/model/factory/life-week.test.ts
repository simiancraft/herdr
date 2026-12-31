import { describe, expect, test } from 'bun:test';
import { keptOf } from '../../../../../src/mods/simian-space/model/factory/life.ts';
import { createLifeWeekReader } from '../../../../../src/mods/simian-space/model/factory/life-week.ts';
import { DAY, NOW, subject } from './life-fixtures.ts';

describe('model/factory/life-week', () => {
  const kept = keptOf(subject('steady', 100, 2).state);
  if (kept === null) throw new Error('The fixture has a record.');

  test('this week beside the usual one, with the merges of the last 30 days', () => {
    const week = createLifeWeekReader().week(kept, NOW);
    expect(week?.current).toBe(true);
    expect(week?.report.total.median).toBeNumber();
    expect(week?.merges.length).toBeGreaterThan(50);
    expect(week?.merges[0]?.repository).toBe('example/steady');
    expect(week?.unread).toEqual([]);
  });

  test('counted once an hour, and not at all while the gate is closed', () => {
    const read = createLifeWeekReader();
    expect(read.week(kept, NOW, () => false)).toBeUndefined();
    const first = read.week(kept, NOW);
    expect(read.week(kept, NOW + 60_000, () => false)).toBe(first as never);
    // An hour later the old count stands until the new one is made.
    expect(read.week(kept, NOW + 3_600_000, () => false)).toBe(first as never);
    expect(read.week(kept, NOW + 3_600_000)).not.toBe(first as never);
  });

  test('a record that ends early is not current, and the rest is named as unread', () => {
    const week = createLifeWeekReader().week(kept, NOW + 10 * DAY);
    expect(week?.current).toBe(false);
    expect(week?.unread.at(-1)).toEqual({ from: NOW, to: expect.any(Number) });
  });

  test('flow counts weeks of issues and pull requests merged within seven days', () => {
    const flow = createLifeWeekReader().flow(kept, NOW);
    expect(flow?.issues.length).toBeGreaterThan(0);
    expect(flow?.merged.length).toBeGreaterThan(0);
  });

  test('days before the first item are empty, days before a cut record are not known', () => {
    const young = keptOf(subject('young', 10, 1).state);
    const cut = keptOf(subject('cut', 100, 1, 1, 'example/cut', NOW - 10 * DAY).state);
    if (young === null || cut === null) throw new Error('The fixtures have records.');
    expect(createLifeWeekReader().week(young, NOW)?.unread).toEqual([]);
    expect(createLifeWeekReader().week(cut, NOW)?.unread).toEqual([
      { from: expect.any(Number), to: NOW - 10 * DAY },
    ]);
  });

  test('flow of a cut record starts with its first whole week', () => {
    const cutMs = NOW - 20 * DAY;
    const cut = keptOf(subject('cut', 100, 1, 1, 'example/cut', cutMs).state);
    if (cut === null) throw new Error('The fixture has a record.');
    const flow = createLifeWeekReader().flow(cut, NOW);
    const counted = flow?.issues.filter((week) => week.opened !== null) ?? [];
    expect(counted).toHaveLength(3);
    expect(counted[0]?.startMs).toBeGreaterThan(cutMs);
    expect(counted[0]?.partial).toBe(false);
  });
});
