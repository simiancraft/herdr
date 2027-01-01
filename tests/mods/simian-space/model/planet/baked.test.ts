import { expect, test } from 'bun:test';
import {
  bakePlanet,
  createPlanetBake,
} from '../../../../../src/mods/simian-space/model/planet/bake.ts';
import {
  bakePlanetSphere,
  createPlanetSphereBake,
} from '../../../../../src/mods/simian-space/model/planet/bake-sphere.ts';
import { framePlanet } from '../../../../../src/mods/simian-space/model/planet/baked-frame.ts';
import { planetPresets } from '../../../../../src/mods/simian-space/model/planet/presets.ts';
import { renderPlanet } from '../../../../../src/mods/simian-space/model/planet/render.ts';

const definition = planetPresets.ocean;
const paths = {
  surface: '/surface.png',
  water: '/water.png',
  clouds: '/clouds.png',
  map: '/map.png',
  light: '/light.png',
  air: '/air.png',
  glint: '/glint.png',
};
test('bakes are deterministic and seed-sensitive', () => {
  const a = bakePlanet(definition, 32);
  expect(a).toEqual(bakePlanet(definition, 32));
  expect(a.surface).not.toEqual(
    bakePlanet({ ...definition, geology: { ...definition.geology, seeds: {}, seed: 99 } }, 32)
      .surface,
  );
  expect(bakePlanetSphere(definition, 32)).toEqual(bakePlanetSphere(definition, 32));
});
test('frame loops exactly and changes between phases', () => {
  for (const renderer of ['plain', 'host'] as const) {
    expect(framePlanet(definition, 0, 96, paths, renderer)).toBe(
      framePlanet(definition, 1, 96, paths, renderer),
    );
    expect(framePlanet(definition, 0, 96, paths, renderer)).not.toBe(
      framePlanet(definition, 0.25, 96, paths, renderer),
    );
  }
});
test('weather-only preserves time-zero identity and fixes the terrain slot', () => {
  expect(renderPlanet({ holdSurface: true, time: 0 })).toBe(renderPlanet());
  const moving = renderPlanet({ holdSurface: true, time: 20 });
  expect(moving).not.toContain('heightBase');
  expect(moving).toContain('vaporBase');
});
test('invalid dimensions and phases fail early', () => {
  expect(() => bakePlanet(definition, 33)).toThrow();
  expect(() => bakePlanetSphere(definition, 32.5)).toThrow();
  expect(() => framePlanet(definition, Number.NaN, 32, paths)).toThrow();
});

test('resumable bake matches one-shot and checks its synthetic deadline', () => {
  let time = 0;
  const job = createPlanetBake(definition, 32, () => time++);
  expect(() => job.result()).toThrow();
  let done = false;
  while (!done) {
    const before = time;
    done = job.step(3).done;
    expect(time - before).toBeLessThanOrEqual(4);
  }
  expect(job.result()).toEqual(bakePlanet(definition, 32));
});

test('sphere slices match synchronous output and stop at synthetic deadlines', () => {
  let now = 0;
  const job = createPlanetSphereBake(definition, 32, () => now++);
  expect(() => job.result()).toThrow();
  while (true) {
    const before = now;
    const state = job.step(3);
    expect(now - before).toBeLessThanOrEqual(4);
    if (state.done) break;
  }
  expect(job.result()).toEqual(bakePlanetSphere(definition, 32));
});

test('a turning picture takes finished light and keeps every filter short', () => {
  const svg = framePlanet(definition, 0, 256, paths, 'host');
  const body = svg.slice(svg.indexOf('</defs>'));
  const order = ['#terrain', '#weather', '#highlight', '/light.png', '/air.png'];
  const places = order.map((name) => body.indexOf(name));
  expect(places).not.toContain(-1);
  expect(places).toEqual([...places].sort((a, b) => a - b));
  expect(svg).toContain('href="/glint.png"');
  // A renderer may keep every step until the filter ends, so the longest filter sets the memory.
  const filters = [...svg.matchAll(/<filter\b.*?<\/filter>/g)].map(([text]) => text);
  expect(filters).toHaveLength(3);
  for (const text of filters)
    expect([...text.matchAll(/<fe(?!MergeNode)/g)].length).toBeLessThanOrEqual(8);
  expect(svg).not.toContain('feGaussianBlur');
  expect(svg).not.toContain('feComponentTransfer');
});

test('only larger turning surfaces smooth the projected terrain before lighting', () => {
  const terrain = (size: number) => {
    const svg = framePlanet(definition, 0, size, paths, 'host');
    expect(svg.indexOf('url(#terrain)')).toBeLessThan(
      svg.indexOf('/light.png"', svg.indexOf('</defs>')),
    );
    return /<filter id="terrain".*?<\/filter>/.exec(svg)?.[0] ?? '';
  };
  for (const [size, deviation] of [
    [96, 4.4],
    [256, 2.2],
  ] as const) {
    const kernel = /kernelMatrix="([^"]+)"/.exec(terrain(size))?.[1]?.split(' ').map(Number) ?? [];
    expect(kernel).toHaveLength(9);
    // The left and the right column carry the spread: one pixel squared each.
    const spread = kernel.reduce((sum, v, i) => sum + (i % 3 === 1 ? 0 : v), 0);
    expect(spread).toBeCloseTo(((deviation * size) / 896) ** 2, 3);
  }
  expect(terrain(32)).not.toContain('kernelMatrix');
});
