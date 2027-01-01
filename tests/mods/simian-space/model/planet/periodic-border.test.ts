import { expect, test } from 'bun:test';
import { framePlanet } from '../../../../../src/mods/simian-space/model/planet/baked-frame.ts';
import { periodicBorder } from '../../../../../src/mods/simian-space/model/planet/periodic-border.ts';
import { planetPresets } from '../../../../../src/mods/simian-space/model/planet/presets.ts';

test('periodic borders copy the opposite half without changing the middle period', () => {
  const width = 32,
    height = 16;
  const pixels = Uint8Array.from({ length: width * height * 4 }, (_, i) => i % 251);
  const padded = periodicBorder(pixels, width, height);
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width * 2; x++)
      expect(padded.slice((y * width * 2 + x) * 4, (y * width * 2 + x + 1) * 4)).toEqual(
        pixels.slice(
          (y * width + ((x + width / 2) % width)) * 4,
          (y * width + ((x + width / 2) % width) + 1) * 4,
        ),
      );
});
test('every phase uses one image per flat field with hemisphere margin', () => {
  const paths = {
    surface: 's',
    water: 'w',
    clouds: 'c',
    highClouds: 'h',
    map: 'm',
    light: 'l',
    air: 'a',
    glint: 'g',
  };
  for (let i = 0; i <= 100; i++) {
    const svg = framePlanet(planetPresets.ice, i / 100, 256, paths);
    const images = [...svg.matchAll(/<image href="[swch]"[^>]*>/g)];
    expect(images).toHaveLength(4);
    for (const [tag] of images) {
      const x = Number(/\bx="([^"]+)"/.exec(tag)?.[1]);
      const width = Number(/\bwidth="([^"]+)"/.exec(tag)?.[1]);
      expect(x).toBeLessThanOrEqual(448 - 832);
      expect(x + width).toBeGreaterThanOrEqual(448 + 832);
    }
  }
});
