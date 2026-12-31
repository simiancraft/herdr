import { expect, test } from 'bun:test';
import type {
  PlanetDefinition,
  RGB,
} from '../../../../../src/mods/simian-space/model/planet/definition.ts';
import { renderPlanetGlow } from '../../../../../src/mods/simian-space/model/planet/glow.ts';
import { planetPresets } from '../../../../../src/mods/simian-space/model/planet/presets.ts';
import { renderPlanet } from '../../../../../src/mods/simian-space/model/planet/render.ts';
import { resolvePlanet } from '../../../../../src/mods/simian-space/model/planet/resolve.ts';
import { descendants, find, parseXml } from './xml.ts';

const base = planetPresets.ocean;
const numbers = (value = '') => value.split(/\s+/).map(Number);
const clamp = (x: number) => Math.max(0, Math.min(1, x));
const nodes = (definition: PlanetDefinition) => descendants(parseXml(renderPlanet({ definition })));
const field = (definition: PlanetDefinition, result: string) =>
  nodes(definition).find((n) => n.attributes.result === result);

for (const [name, definition] of Object.entries(planetPresets)) {
  test(`${name} resolves and serializes deterministically without changing the definition`, () => {
    const saved = JSON.stringify(definition);
    expect(resolvePlanet(definition)).toEqual(resolvePlanet(JSON.parse(saved)));
    expect(renderPlanet({ definition })).toBe(renderPlanet({ definition }));
    expect(JSON.stringify(definition)).toBe(saved);
    expect(nodes(definition).filter((n) => n.kind === 'feTurbulence')).toHaveLength(5);
  });
}

test('worlds differ in geography, weather, and color', () => {
  const worlds = Object.values(planetPresets).map(resolvePlanet);
  for (const select of [
    (w: (typeof worlds)[number]) => w.seeds.continents,
    (w: (typeof worlds)[number]) => w.continentFrequency,
    (w: (typeof worlds)[number]) => w.heightMatrix,
    (w: (typeof worlds)[number]) => w.cloud.bias,
    (w: (typeof worlds)[number]) => w.palette.join('|'),
  ])
    expect(new Set(worlds.map((world) => select(world))).size).toBe(4);
});

const invalid: [string, PlanetDefinition][] = [
  ['zero radius', { ...base, geometry: { radius: 0 } }],
  ['nonfinite radius', { ...base, geometry: { radius: Number.NaN } }],
  ['oversized radius', { ...base, geometry: { radius: 449 } }],
  ['fractional seed', { ...base, geology: { ...base.geology, seed: 1.5 } }],
  ['negative role seed', { ...base, geology: { ...base.geology, seeds: { wind: -1 } } }],
  ['sea level', { ...base, geology: { ...base.geology, seaLevel: 1.01 } }],
  ['ruggedness', { ...base, geology: { ...base.geology, ruggedness: -0.01 } }],
  ['continent size', { ...base, geology: { ...base.geology, continentSize: 0 } }],
  ['short palette', { ...base, geology: { ...base.geology, palette: [[0, 0, 0]] } }],
  [
    'bad color',
    { ...base, geology: { ...base.geology, palette: Array<RGB>(41).fill([0, 1.1, 0]) } },
  ],
  ['cloud cover', { ...base, weather: { ...base.weather, cloudCover: 2 } }],
  ['zero softness', { ...base, weather: { ...base.weather, softness: 0 } }],
  ['zero light', { ...base, lighting: { direction: [0, 0, 0] } }],
  ['infinite light', { ...base, lighting: { direction: [Infinity, 1, 0] } }],
  ['atmosphere', { ...base, atmosphere: { ...base.atmosphere, strength: -1 } }],
];
for (const [name, definition] of invalid)
  test(`rejects ${name}`, () => {
    expect(() => renderPlanet({ definition })).toThrow(RangeError);
  });

test('runtime seed strings and malformed RGB arrays are rejected', () => {
  const badSeed: unknown = JSON.parse(JSON.stringify(base).replace('"seed":17', '"seed":"17"'));
  expect(() => resolvePlanet(badSeed as PlanetDefinition)).toThrow();
  const badColor: unknown = {
    ...base,
    geology: { ...base.geology, palette: Array.from({ length: 41 }, () => [0, 0]) },
  };
  expect(() => resolvePlanet(badColor as PlanetDefinition)).toThrow();
});

test('role seed changes preserve every other role, and weather preserves height', () => {
  const custom = { ...base, geology: { ...base.geology, seeds: {} } };
  const seeds = resolvePlanet(custom).seeds;
  expect(new Set(Object.values(seeds)).size).toBe(5);
  for (const role of ['continents', 'rock', 'wind', 'vapor', 'pressure'] as const) {
    const changed = { ...custom, geology: { ...custom.geology, seeds: { [role]: 123 } } };
    expect(resolvePlanet(changed).seeds).toEqual({ ...seeds, [role]: 123 });
    if (['wind', 'vapor', 'pressure'].includes(role)) {
      for (const name of ['noise', 'rock', 'height', 'terrain', 'hills', 'surface']) {
        expect(field(changed, name)).toEqual(field(custom, name));
      }
    }
  }
});

test('sea level shifts height once, before palette, hills, and water', () => {
  const changed = { ...base, geology: { ...base.geology, seaLevel: 0.7 } };
  expect(numbers(field(changed, 'height')?.attributes.values)[4]).toBeCloseTo(-1.075);
  for (const result of ['terrain', 'hills', 'ocean']) {
    expect(field(changed, result)).toEqual(field(base, result));
    expect(field(changed, result)?.attributes.in).toBe('height');
  }
  const ocean = numbers(field(base, 'ocean')?.attributes.values);
  expect(clamp((ocean[15] ?? 0) * (20 / 48) + (ocean[19] ?? 0))).toBe(1);
  expect(clamp((ocean[15] ?? 0) * (21 / 48) + (ocean[19] ?? 0))).toBe(0);
});

test('all palette samples transpose exactly, with linear midpoint interpolation', () => {
  const tables = resolvePlanet(base).palette.map((s) => numbers(s));
  base.geology.palette.forEach((rgb, i) => {
    rgb.forEach((v, c) => {
      expect(tables[c]?.[i]).toBe(v);
    });
  });
  const source = base.geology.palette;
  expect(((tables[0]?.[17] ?? 0) + (tables[0]?.[18] ?? 0)) / 2).toBe(
    ((source[17]?.[0] ?? 0) + (source[18]?.[0] ?? 0)) / 2,
  );
});

test('cloud thresholds and extreme cover are bounded and share downstream coverage', () => {
  for (const cloudCover of [0, 0.3, 1]) {
    const definition = { ...base, weather: { ...base.weather, cloudCover } };
    const { onset, saturation, gain, bias } = resolvePlanet(definition).cloud;
    expect(clamp(onset * gain + bias)).toBeCloseTo(0);
    expect(clamp(saturation * gain + bias)).toBeCloseTo(1);
    if (cloudCover === 0) expect(clamp(gain + bias)).toBe(0);
    if (cloudCover === 1) expect(clamp(bias)).toBeCloseTo(1);
    expect(nodes(definition).find((n) => n.attributes.operator === 'out')?.attributes.in2).toBe(
      'clouds',
    );
    expect(
      find(parseXml(renderPlanet({ definition })), 'feMerge').children.at(-1)?.attributes.in,
    ).toBe('clouds');
  }
});

test('one light vector controls both rows and offsets, including front and back poles', () => {
  for (const direction of [
    [1, 0, 0],
    [-1, 0, 0],
    [0, 0, 1],
    [0, 0, -1],
  ] as const) {
    const definition = { ...base, lighting: { direction } };
    const { light } = resolvePlanet(definition);
    expect(numbers(light.diffuse).slice(0, 5)).toEqual([
      -2 * direction[0] || 0,
      -2 * direction[1] || 0,
      direction[2],
      0,
      direction[0] + direction[1],
    ]);
    expect(Number(light.relief.dx)).toBeCloseTo(-direction[0] * 1.6);
    expect(Number(light.shadow.dx)).toBeCloseTo(-direction[0] * 2.2);
    if (direction[2] === -1) expect(light.specular).toBe('0 0 0 0 0');
    for (const result of ['height', 'clouds', 'uv'])
      expect(field(definition, result)).toEqual(field(base, result));
  }
});

test('geometry couples normal endpoints, silhouette, and both samplers', () => {
  const definition = { ...base, geometry: { radius: 208 } };
  const resolved = resolvePlanet(definition);
  const tree = parseXml(renderPlanet({ definition }));
  expect(find(tree, 'circle').attributes.r).toBe('208');
  expect(find(tree, 'linearGradient').attributes.x1).toBe('240');
  expect(find(tree, 'linearGradient').attributes.x2).toBe('656');
  for (const node of descendants(tree).filter((n) => n.attributes.in2 === 'uv')) {
    expect(Number(node.attributes.scale)).toBe(resolved.geometry.projectionScale);
  }
  expect(resolved.warp).toBe(resolvePlanet(base).warp);
});

test('glow is a separately cacheable steady SVG with matching bounds and renderer sizing', () => {
  const glow = renderPlanetGlow(base, 256, 'host');
  expect(glow).toBe(renderPlanetGlow(base, 256, 'host'));
  const tree = parseXml(glow);
  expect(tree.attributes.width).toBe('128');
  expect(tree.attributes.viewBox).toBe('0 0 896 896');
  expect(descendants(tree).some((n) => n.kind === 'filter')).toBe(false);
  expect(renderPlanet({ definition: base })).not.toContain('halo');
  expect(renderPlanet()).not.toContain('halo');
  expect(renderPlanetGlow(base, 96, 'plain', 'second-')).toContain('second-halo');
  const clear = renderPlanetGlow({ ...base, atmosphere: { ...base.atmosphere, strength: 0 } }, 256);
  expect(
    descendants(parseXml(clear))
      .filter((n) => n.kind === 'stop')
      .every((n) => n.attributes['stop-opacity'] === '0'),
  ).toBe(true);
});

test('resolved projection has finite center, fixed endpoints, and monotonic source radius', () => {
  const table = numbers(resolvePlanet(base).warp);
  const sample = (z: number) => {
    const position = z * 16;
    const lower = Math.floor(position);
    const a = table[lower] ?? 0;
    const b = table[Math.min(16, lower + 1)] ?? 0;
    return a + (b - a) * (position - lower);
  };
  const sourceRadius = (r: number) => r * (1 - 0.365 * sample(Math.sqrt(1 - r * r)));
  expect(sourceRadius(0)).toBe(0);
  expect(sourceRadius(1)).toBe(1);
  expect(sourceRadius(0.5)).toBeCloseTo(1 / 3, 3);
  let previous = -1;
  for (let i = 0; i <= 100; i++) {
    const value = sourceRadius(i / 100);
    expect(Number.isFinite(value)).toBe(true);
    expect(value).toBeGreaterThan(previous);
    previous = value;
  }
});
