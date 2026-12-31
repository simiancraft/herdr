import { expect, test } from 'bun:test';
import { createFlatWeatherBake } from '../../../../../src/mods/simian-space/model/planet/flat-weather.ts';
import { planetPresets } from '../../../../../src/mods/simian-space/model/planet/presets.ts';
import { createWeatherSourceBake } from '../../../../../src/mods/simian-space/model/planet/weather-source.ts';

test('weather coverage ignores unread source channels', () => {
  const run = (allChannels: boolean) => {
    const job = createFlatWeatherBake(planetPresets.ocean, 32, 16, Date.now, { allChannels });
    while (!job.step(1000).done) {
      /* Complete the sliced job. */
    }
    return job.result();
  };
  expect(run(false)).toEqual(run(true));
});

test('coverage is deterministic under a synthetic slice clock', () => {
  const run = () => {
    let now = 0;
    const job = createFlatWeatherBake(planetPresets.ocean, 32, 16, () => now++);
    expect(() => job.result()).toThrow();
    for (;;) {
      const start = now;
      const state = job.step(3);
      expect(now - start).toBeLessThanOrEqual(4);
      if (state.done) break;
    }
    return job.result();
  };
  expect(run()).toEqual(run());
});

test('channel selection preserves requested turbulence and clears unread channels', () => {
  const run = (channels?: readonly number[]) => {
    const job = createWeatherSourceBake(planetPresets.ice, 'wind', 32, 16, 'periodic', Date.now, {
      channels,
    });
    while (!job.step(1000).done) {
      /* Complete the sliced job. */
    }
    return job.result();
  };
  const full = run(),
    selected = run([0, 1, 2]);
  expect(selected).toEqual(Uint8Array.from(full, (v, i) => (i % 4 === 3 ? 0 : v)));
});

test('coverage retains the premultiplied displacement behavior observed in host pixels', () => {
  // Green-channel samples over black from an isolated resvg 0.46 raster,
  // 256 by 128 pixels, sRGB, corrected displacement scale, and resvg stitch.
  const samples = [
    [40, 20, 75],
    [80, 20, 0],
    [200, 20, 53],
    [40, 45, 23],
    [160, 45, 255],
    [80, 70, 31],
    [120, 70, 8],
    [160, 95, 68],
  ];
  const job = createFlatWeatherBake(planetPresets.ocean, 256, 128, Date.now, {
    sourceWidth: 256,
    mode: 'resvg',
  });
  while (!job.step(1000).done) {
    /* Complete the sliced job. */
  }
  const pixels = job.result();
  for (const [x = 0, y = 0, alpha = 0] of samples)
    expect(Math.abs((pixels[(y * 256 + x) * 4 + 3] ?? 0) - alpha)).toBeLessThanOrEqual(1);
});

test('periodic coverage has no larger wrap jump than ordinary column differences', () => {
  for (const definition of [planetPresets.ocean, planetPresets.ice]) {
    const job = createFlatWeatherBake(definition);
    while (!job.step(1000).done) {
      /* Complete the sliced job. */
    }
    const pixels = job.result();
    let seam = 0,
      neighbours = 0;
    for (let y = 0; y < 128; y++) {
      seam += Math.abs((pixels[y * 1024 + 3] ?? 0) - (pixels[y * 1024 + 1023] ?? 0));
      for (let x = 1; x < 256; x++)
        neighbours += Math.abs(
          (pixels[y * 1024 + x * 4 + 3] ?? 0) - (pixels[y * 1024 + x * 4 - 1] ?? 0),
        );
    }
    expect(seam / 128).toBeLessThanOrEqual(neighbours / (128 * 255));
  }
});
