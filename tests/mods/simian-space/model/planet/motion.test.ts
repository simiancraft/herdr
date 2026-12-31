import { expect, test } from 'bun:test';
import { planetPresets } from '../../../../../src/mods/simian-space/model/planet/presets.ts';
import { renderPlanet } from '../../../../../src/mods/simian-space/model/planet/render.ts';
import { descendants, find, parseXml } from './xml.ts';

for (const renderer of ['plain', 'host'] as const) {
  test(`time zero is byte-identical to static for reference and all definitions (${renderer})`, () => {
    expect(renderPlanet({ renderer, time: 0 })).toBe(renderPlanet({ renderer }));
    for (const definition of Object.values(planetPresets)) {
      expect(renderPlanet({ definition, renderer, time: 0 })).toBe(
        renderPlanet({ definition, renderer }),
      );
    }
  });
}
for (const time of [-1, 60.01, Number.NaN, Infinity])
  test(`rejects unsupported motion time ${time}`, () => {
    expect(() => renderPlanet({ time })).toThrow(RangeError);
  });

test('moving frames change coordinates only and retain downstream field identities', () => {
  const first = find(parseXml(renderPlanet({ time: 1 })), 'filter');
  const last = find(parseXml(renderPlanet({ time: 60 })), 'filter');
  expect(first.children).toHaveLength(47);
  first.children.forEach((node, i) => {
    const later = last.children[i];
    if (
      node.kind !== 'feOffset' ||
      node.attributes.result === 'nearby' ||
      node.attributes.result === undefined
    ) {
      expect(later).toEqual(node);
    } else {
      expect(Number(later?.attributes.dx)).toBeCloseTo(Number(node.attributes.dx) * 60);
    }
  });
  const byResult = (name: string) => first.children.find((n) => n.attributes.result === name);
  for (const [name, rate] of [
    ['height', 1],
    ['wind', 0.85],
    ['vapor', 1.08],
    ['pressure', 1.03],
    ['wisps', 0.07],
  ] as const) {
    expect(Number(byResult(name)?.attributes.dx)).toBeCloseTo(1.5 * rate);
    expect(byResult(name)?.attributes.in).toBe(`${name}Base`);
  }
  expect(byResult('clouds')?.kind).toBe('feOffset');
  expect(first.children.find((n) => n.attributes.operator === 'out')?.attributes.in2).toBe(
    'clouds',
  );
  const projectionIndex = first.children.findIndex((n) => n.attributes.result === 'warp');
  expect(first.children.findIndex((n) => n.attributes.result === 'clouds')).toBeLessThan(
    projectionIndex,
  );
  expect(Number(first.attributes.x)).toBeLessThan(0);
  expect(Number(first.attributes.width)).toBeGreaterThan(896);
});

test('motion keeps turbulence settings, screen space, and reference lighting fixed', () => {
  const a = descendants(parseXml(renderPlanet()));
  const b = descendants(parseXml(renderPlanet({ time: 30 })));
  const stripResult = (attrs: Readonly<Record<string, string>>) => {
    const { result: _result, ...rest } = attrs;
    return rest;
  };
  expect(a.filter((n) => n.kind === 'feTurbulence').map((n) => stripResult(n.attributes))).toEqual(
    b.filter((n) => n.kind === 'feTurbulence').map((n) => stripResult(n.attributes)),
  );
  for (const result of ['warp', 'uv', 'sun', 'light', 'softLight', 'air']) {
    expect(a.find((n) => n.attributes.result === result)).toEqual(
      b.find((n) => n.attributes.result === result),
    );
  }
  expect(renderPlanet({ time: 30 })).not.toMatch(/<animate|@keyframes|stitchTiles|feTile/);
});

test('animated graph has no forward references, duplicate names, or dangling consumers', () => {
  for (const definition of Object.values(planetPresets)) {
    const filter = find(parseXml(renderPlanet({ definition, time: 60 })), 'filter');
    const seen = new Set(['SourceGraphic', 'SourceAlpha']);
    for (const node of filter.children) {
      for (const child of descendants(node))
        for (const key of ['in', 'in2']) {
          const input = child.attributes[key];
          if (input !== undefined) expect(seen.has(input)).toBe(true);
        }
      const result = node.attributes.result;
      if (result !== undefined) {
        expect(seen.has(result)).toBe(false);
        seen.add(result);
      }
    }
  }
});
