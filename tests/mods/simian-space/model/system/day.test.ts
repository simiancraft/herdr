import { describe, expect, test } from 'bun:test';
import type { ActivityAgentNow } from '../../../../../src/mods/simian-space/model/activity/types.ts';
import { demoHistoryDays } from '../../../../../src/mods/simian-space/model/demo/system-day.ts';
import {
  buildSystemDay,
  DAY_MS,
  HOUR_MS,
} from '../../../../../src/mods/simian-space/model/system/day.ts';
import { crowdedSystem } from '../../views/universe/band/crowded.ts';

const NOW = Date.UTC(2026, 0, 15, 12);

describe('model/system/day', () => {
  const planets: readonly ActivityAgentNow[] = crowdedSystem(NOW, 2, 0).planets;

  test('the unobserved stretch is a gap without values, never zero', () => {
    const day = buildSystemDay({
      days: demoHistoryDays(crowdedSystem(NOW, 2, 0).planets, NOW),
      planets,
      nowMs: NOW,
    });
    expect(day.hours).toHaveLength(24);
    expect(day.gaps).toHaveLength(1);
    const planet = day.planets.get('planet:sample-0');
    const gap = day.gaps[0];
    const inside = planet?.working.filter((p) => gap && p.x > gap.from && p.x <= gap.to);
    expect(inside?.length).toBeGreaterThan(0);
    expect(inside?.every((p) => p.y === null)).toBe(true);
    expect(planet?.known).toBe(true);
    expect(planet?.atLeast).toBe(true);
    expect(planet?.workedMs).toBeGreaterThan(HOUR_MS);
    // The gap is missing from the record of every planet, not from the record of this one alone.
    expect(planet?.missed.size).toBe(0);
    const gapMs = gap === undefined ? 0 : gap.to - gap.from;
    expect(day.recordedMs).toBeLessThanOrEqual(DAY_MS - gapMs);
    expect(day.recordedMs).toBeGreaterThan(DAY_MS - gapMs - 2 * HOUR_MS);
  });

  test('without a record nothing is known', () => {
    const day = buildSystemDay({ days: [], planets, nowMs: NOW });
    const planet = day.planets.get('planet:sample-0');
    expect(planet?.known ?? false).toBe(false);
    expect(planet?.working.every((p) => p.y === null) ?? true).toBe(true);
  });
});
