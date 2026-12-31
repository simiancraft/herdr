import { expect, test } from 'bun:test';
import { planetPresets } from '../../../../../src/mods/simian-space/model/planet/presets.ts';
import { createWeatherSourceBake } from '../../../../../src/mods/simian-space/model/planet/weather-source.ts';

test('shared weather sources are deterministic and sliced', () => {
  for (const source of ['wind', 'pressure', 'vapor'] as const) {
    const run = () => {
      let now = 0;
      const job = createWeatherSourceBake(
        planetPresets.ocean,
        source,
        32,
        16,
        'periodic',
        () => now++,
      );
      expect(() => job.result()).toThrow();
      while (true) {
        const start = now;
        const state = job.step(3);
        expect(now - start).toBeLessThanOrEqual(4);
        if (state.done) break;
      }
      return job.result();
    };
    expect(run()).toEqual(run());
  }
});
