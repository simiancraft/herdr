import { describe, expect, test } from 'bun:test';
import {
  demoHistoryDays,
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
});
