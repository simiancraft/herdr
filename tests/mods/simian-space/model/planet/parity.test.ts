import { expect, test } from 'bun:test';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { renderPlanet } from '../../../../../src/mods/simian-space/model/planet/render.ts';
import { descendants, find, parseXml } from './xml.ts';

const reference = readFileSync(new URL('./pelagos.svg', import.meta.url), 'utf8');
const generated = renderPlanet({ profile: 'pelagos-v1', renderer: 'plain' });
const tree = parseXml(generated);
const filter = find(tree, 'filter');
const primitives = filter.children;
const numbers = (value: string | undefined) => (value ?? '').trim().split(/\s+/).map(Number);

function primitive(index: number) {
  const node = primitives[index - 1];
  if (node === undefined) throw new Error(`Missing primitive ${index}`);
  return node;
}

test('plain profile matches the complete parsed reference, including all 41 primitives', () => {
  expect(tree).toEqual(parseXml(reference));
  expect(primitives).toHaveLength(41);
  expect(primitives.filter((node) => node.attributes.result !== undefined)).toHaveLength(28);
});

test('reference fixture retains its source fingerprint', () => {
  expect(Buffer.byteLength(reference)).toBe(10018);
  expect(createHash('sha256').update(reference).digest('hex')).toBe(
    'c1c431cc4bc92b317c3a3fd9b035781c85723a32b24054a55d717f56c4f3b918',
  );
});

test('source has unique IDs, resolved references, isolated normals, and an outer clip', () => {
  expect(tree.kind).toBe('svg');
  expect(tree.attributes.viewBox).toBe('0 0 896 896');
  const nodes = descendants(tree);
  const ids = nodes.flatMap((node) =>
    node.attributes.id === undefined ? [] : [node.attributes.id],
  );
  expect(new Set(ids).size).toBe(ids.length);
  for (const match of generated.matchAll(/url\(#([^)]*)\)/g)) expect(ids).toContain(match[1] ?? '');
  for (const id of (tree.attributes['aria-labelledby'] ?? '').split(' ')) expect(ids).toContain(id);
  expect(nodes.some((node) => ['image', 'script', 'foreignObject'].includes(node.kind))).toBe(
    false,
  );
  expect(filter.attributes['color-interpolation-filters']).toBe('sRGB');
  const outer = find(tree, 'g');
  expect(outer.attributes).toEqual({ 'clip-path': 'url(#disc)' });
  expect(outer.children[0]?.attributes).toEqual({
    filter: 'url(#planet)',
    style: 'isolation:isolate',
  });
});

test('every filter input precedes its consumer and matrix rows have 20 values', () => {
  const seen = new Set(['SourceGraphic', 'SourceAlpha']);
  for (const node of primitives) {
    for (const entry of descendants(node)) {
      for (const key of ['in', 'in2']) {
        const input = entry.attributes[key];
        if (input !== undefined) expect(seen.has(input)).toBe(true);
      }
    }
    if (node.kind === 'feColorMatrix') expect(numbers(node.attributes.values)).toHaveLength(20);
    const result = node.attributes.result;
    if (result !== undefined) {
      expect(seen.has(result)).toBe(false);
      seen.add(result);
    }
  }
  expect(seen.size).toBe(30);
});

test('palette and relief tables retain all reference samples', () => {
  expect(primitive(5).children.map((node) => numbers(node.attributes.tableValues).length)).toEqual([
    41, 41, 41,
  ]);
  expect(primitive(5).children.map((node) => numbers(node.attributes.tableValues)[18])).toEqual([
    0.439, 0.467, 0.318,
  ]);
  for (const node of primitive(6).children)
    expect(numbers(node.attributes.tableValues)).toEqual([
      0, 0, 0, 0, 0, 0.08, 0.24, 0.41, 0.58, 0.74, 0.9,
    ]);
});

test('all depth stops derive from the hemisphere square root', () => {
  const stops = find(tree, 'radialGradient').children;
  expect(stops).toHaveLength(20);
  for (const stop of stops) {
    const radius = Number(stop.attributes.offset);
    const byte = Math.round(255 * Math.sqrt(1 - radius * radius));
    expect(stop.attributes['stop-color']).toBe(`#0000${byte.toString(16).padStart(2, '0')}`);
  }
});

test('warp table samples depth uniformly and both projections share map and scale', () => {
  const table = numbers(primitive(21).children[0]?.attributes.tableValues);
  expect(table).toHaveLength(17);
  table.forEach((value, index) => {
    const z = index / 16;
    const ratio = index === 16 ? 1 : Math.acos(z) / Math.sqrt(1 - z * z);
    const derived = (1 - (2 * ratio) / Math.PI) / 0.365;
    expect(Math.abs(value - derived)).toBeLessThan(0.000051);
  });
  for (const index of [24, 28]) {
    expect(primitive(index).attributes.in2).toBe('uv');
    expect(Number(primitive(index).attributes.scale)).toBe(2 * 416 * 0.365);
    expect(primitive(index).attributes.xChannelSelector).toBe('R');
    expect(primitive(index).attributes.yChannelSelector).toBe('G');
  }
});

test('light rows preserve the diffuse derivation and independently rounded halfway vector', () => {
  const light = [-0.76, -0.46, 0.46] as const;
  const row = ([x, y, z]: readonly [number, number, number]) => [-2 * x, -2 * y, z, 0, x + y];
  const diffuse = row(light);
  expect(numbers(primitive(34).attributes.values)).toEqual([
    ...diffuse,
    ...diffuse,
    ...diffuse,
    0,
    0,
    0,
    0,
    1,
  ]);
  const halfLength = Math.hypot(light[0], light[1], light[2] + 1);
  const halfway = row([light[0] / halfLength, light[1] / halfLength, (light[2] + 1) / halfLength]);
  const literal = numbers(primitive(29).attributes.values).slice(15);
  expect(literal).toEqual([0.89, 0.538, 0.855, 0, -0.714]);
  literal.forEach((value, index) => {
    expect(Math.abs(value - (halfway[index] ?? 0))).toBeLessThan(0.001);
  });
  expect([primitive(7).attributes.dx, primitive(7).attributes.dy]).toEqual(['1.2', '.75']);
  expect([primitive(18).attributes.dx, primitive(18).attributes.dy]).toEqual(['1.6', '1.1']);
});

test('cloud exclusion, merge ordering, and premultiplied relief stay intact', () => {
  expect(primitive(20).children.map((node) => node.attributes.in)).toEqual([
    'surface',
    'shadows',
    'clouds',
  ]);
  expect(primitive(27).attributes).toEqual({ in: 'ocean', in2: 'clouds', operator: 'out' });
  expect(primitive(28).attributes.in).toBeUndefined();
  expect(primitive(31).kind).toBe('feGaussianBlur');
  expect(primitive(32).attributes).toEqual({ in2: 'water', operator: 'in' });
  expect(numbers(primitive(9).attributes.values).slice(15)).toEqual([0, 0, 0, 0, 1]);
  expect(primitive(41).attributes).toEqual({ in: 'lit', in2: 'air', mode: 'screen' });
});
