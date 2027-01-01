import { describe, expect, test } from 'bun:test';
import {
  demoHistoryDays,
  demoStartMs,
  demoTrail,
} from '../../../../../src/mods/simian-space/model/demo/system-day.ts';
import {
  parseDayJsonText,
  serializeDayRecordBounded,
} from '../../../../../src/mods/simian-space/model/history/record.ts';
import { crowdedSystem } from '../../views/universe/band/crowded.ts';

const NOW = Date.UTC(2026, 0, 15, 12);

describe('model/demo/system-day', () => {
  test('writes days in the stored format, the same for the same moment', () => {
    const agents = crowdedSystem(NOW, 3, 0).planets;
    const days = demoHistoryDays(agents, NOW);
    expect(days).toEqual(demoHistoryDays(agents, NOW));
    for (const day of days) {
      const { text } = serializeDayRecordBounded(day, 256 * 1024);
      expect(parseDayJsonText(text, day.date, 256 * 1024)).not.toBeNull();
    }
  });

  test('a trail stays inside its limit and resets', () => {
    const trail = demoTrail('sample/p0', 1000, NOW);
    expect(Array.from(trail.context.used).every((used) => used <= 1000)).toBe(true);
    expect(trail.resets.length).toBeGreaterThan(0);
  });

  test('one agent works for sixty hours and resets far more often than the others', () => {
    const resets = ['orbital-west/t1', 'orbital-west/t2', 'orbital-west/t3'].map((address) => {
      const trail = demoTrail(address, 200_000, NOW);
      expect(trail.knownFromMs).toBe(demoStartMs(address, NOW));
      expect(trail.sessionStartMs).toBe(trail.knownFromMs);
      return trail.resets.length;
    });
    expect(demoTrail('orbital-west/t1', null, NOW).knownFromMs).toBe(NOW - 60 * 3_600_000);
    expect(resets[0]).toBeGreaterThan(40);
    expect(Math.max(...resets.slice(1))).toBeLessThan(10);
  });

  test('a trail ends at the context the agent shows now', () => {
    for (const used of [120, 990]) {
      const trail = demoTrail('sample/p0', 1000, NOW, false, used);
      const values = Array.from(trail.context.used);
      expect(values.at(-1)).toBe(used);
      expect(values.every((value) => value <= 1000)).toBe(true);
    }
  });
});
