import { expect, test } from 'bun:test';
import type { PlanetDefinition } from '../../../../../src/mods/simian-space/model/planet/definition.ts';
import { highlightRegion } from '../../../../../src/mods/simian-space/model/planet/highlight-region.ts';
import { planetPresets } from '../../../../../src/mods/simian-space/model/planet/presets.ts';
import { renderPlanet } from '../../../../../src/mods/simian-space/model/planet/render.ts';
import { resolvePlanet } from '../../../../../src/mods/simian-space/model/planet/resolve.ts';
import { stillLightPixels } from '../../../../../src/mods/simian-space/model/planet/still-light.ts';

const { ocean } = planetPresets;

test('finished light agrees with the filters of the still planet', () => {
  // Read the steps from the still planet's own SVG, so changing one side alone fails here.
  const svg = renderPlanet({ definition: ocean });
  const sun = numbers(/values="([^"]+)" result="sun"/.exec(svg)?.[1]);
  const curves = [
    ...svg.matchAll(
      /<feFunc[RGB] type="gamma" amplitude="([^"]+)" exponent="([^"]+)" offset="([^"]+)"/g,
    ),
  ].map((match) => match.slice(1).map(Number));
  expect(sun).toHaveLength(20);
  expect(curves).toHaveLength(6);
  const size = 128;
  const pixels = draw(ocean, size);
  for (const [column, row] of [
    [30, 40],
    [50, 60],
    [64, 64],
    [70, 20],
    [75, 75],
    [100, 90],
  ] as const) {
    const x = ((column + 0.5) * 896) / size;
    const y = ((row + 0.5) * 896) / size;
    const facing = [1 - (x - 32) / 832, 1 - (y - 32) / 832];
    const depth = Math.sqrt(1 - ((x - 448) / 416) ** 2 - ((y - 448) / 416) ** 2);
    const [a = 0, b = 0, c = 0, , offset = 0] = sun;
    const day = share(a * (facing[0] ?? 0) + b * (facing[1] ?? 0) + c * depth + offset);
    for (let channel = 0; channel < 3; channel++) {
      const light = curve(curves[channel], day);
      const air = curve(curves[channel + 3], 1 - depth) * light;
      const at = (row * size + column) * 4 + channel;
      expect(Math.abs((pixels.light[at] ?? 0) - light * 255)).toBeLessThan(5);
      expect(Math.abs((pixels.air[at] ?? 0) - air * 255)).toBeLessThan(5);
    }
  }
});

test('the region of the highlight holds every pixel that shines', () => {
  const directions = [ocean.lighting.direction, [0, 0, 1], [0.6, 0.3, 0.7], [-0.2, 0.95, 0.1]];
  for (const size of [32, 96, 256])
    for (const direction of directions) {
      const planet = { ...ocean, lighting: { direction } } as PlanetDefinition;
      const region = highlightRegion(resolvePlanet(planet), size);
      const { glint } = draw(planet, size);
      for (let i = 0; i < size * size; i++) {
        if (!glint[i * 4 + 3]) continue;
        const x = ((i % size) * 896) / size;
        const y = (Math.floor(i / size) * 896) / size;
        expect(x).toBeGreaterThanOrEqual(region.x);
        expect(y).toBeGreaterThanOrEqual(region.y);
        expect(x + 896 / size).toBeLessThanOrEqual(region.x + region.width + 1e-6);
        expect(y + 896 / size).toBeLessThanOrEqual(region.y + region.height + 1e-6);
      }
    }
  const own = highlightRegion(resolvePlanet(ocean), 256);
  expect(own.width * own.height).toBeLessThan((896 * 896) / 4);
});

function draw(planet: PlanetDefinition, size: number) {
  const job = stillLightPixels(resolvePlanet(planet), size);
  for (;;) {
    const step = job.next();
    if (step.done) return step.value;
  }
}

function curve(parts: readonly number[] | undefined, value: number): number {
  const [amplitude = 0, exponent = 0, offset = 0] = parts ?? [];
  return share(amplitude * share(value) ** exponent + offset);
}

function share(value: number): number {
  return Math.min(1, Math.max(0, value));
}

function numbers(text = ''): number[] {
  return text.split(' ').map(Number);
}
