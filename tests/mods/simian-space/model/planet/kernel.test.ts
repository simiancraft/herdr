import { expect, test } from 'bun:test';
import { element, FilterGraph } from '../../../../../src/mods/simian-space/model/planet/graph.ts';
import { renderPlanet } from '../../../../../src/mods/simian-space/model/planet/render.ts';
import { adaptRenderer } from '../../../../../src/mods/simian-space/model/planet/renderer.ts';
import { serialize } from '../../../../../src/mods/simian-space/model/planet/serialize.ts';
import { descendants, find, parseXml } from './xml.ts';

test('builder rejects duplicate names and forward references, including merge children', () => {
  const graph = new FilterGraph();
  graph.add('feTurbulence', { result: 'noise' }, 'flat', 'scalar');
  expect(() => graph.add('feTurbulence', { result: 'noise' }, 'flat', 'scalar')).toThrow(
    'Duplicate',
  );
  expect(() => graph.add('feOffset', { in: 'later' }, 'flat', 'color')).toThrow('Missing input');
  expect(() =>
    graph.add('feMerge', {}, 'flat', 'color', {}, [element('feMergeNode', { in: 'later' })]),
  ).toThrow('Missing input');
  expect(graph.primitives).toHaveLength(1);
});

test('unnamed handles must be adjacent and foreign handles are rejected', () => {
  const graph = new FilterGraph();
  const first = graph.add('feOffset', {}, 'screen', 'color', { in: graph.source });
  const second = graph.add('feOffset', {}, 'screen', 'color', { in: first });
  expect(graph.primitives[1]?.attributes.in).toBeUndefined();
  expect(() => graph.add('feOffset', {}, 'screen', 'color', { in: first })).toThrow('preceding');
  expect(() => graph.add('feBlend', {}, 'screen', 'color', { in2: second })).toThrow('preceding');
  expect(() => graph.mergeNode(second)).toThrow('named input');
  expect(() =>
    graph.add('feOffset', {}, 'screen', 'color', { in: new FilterGraph().source }),
  ).toThrow('Foreign');
});

test('graph snapshots and attribute records cannot be changed through caller aliases', () => {
  const graph = new FilterGraph();
  const attributes = { result: 'field' };
  graph.add('feTurbulence', attributes, 'flat', 'scalar');
  attributes.result = 'changed';
  const snapshot = graph.primitives;
  graph.add('feOffset', { in: 'field' }, 'flat', 'scalar');
  expect(snapshot).toHaveLength(1);
  expect(snapshot[0]?.attributes.result).toBe('field');
  expect(Object.isFrozen(snapshot)).toBe(true);
  expect(Object.isFrozen(snapshot[0]?.attributes)).toBe(true);
});

test('serializer prefixes document IDs and references, leaving filter results local', () => {
  const left = parseXml(renderPlanet({ idPrefix: 'left-' }));
  const right = parseXml(renderPlanet({ idPrefix: 'right-' }));
  const ids = [...descendants(left), ...descendants(right)].flatMap((node) =>
    node.attributes.id === undefined ? [] : [node.attributes.id],
  );
  expect(new Set(ids).size).toBe(ids.length);
  expect(left.attributes['aria-labelledby']).toBe('left-title left-desc');
  expect(find(left, 'g').attributes['clip-path']).toBe('url(#left-disc)');
  expect(find(left, 'feTurbulence').attributes.result).toBe('noise');
  const unprefixed = renderPlanet();
  expect(renderPlanet()).toBe(unprefixed);
});

test('serializer escapes text and attributes and rejects broken document references', () => {
  const title = '<planet> & "ocean"';
  expect(find(parseXml(renderPlanet({ title })), 'title').text).toBe(title);
  expect(serialize(element('title', { title }, [], title))).toContain(
    '&lt;planet&gt; &amp; &quot;ocean&quot;',
  );
  expect(() =>
    serialize(element('svg', {}, [element('g', { id: 'same' }), element('g', { id: 'same' })])),
  ).toThrow('Duplicate');
  expect(() => serialize(element('g', { fill: 'url(#missing)' }))).toThrow('Missing document');
  expect(() => renderPlanet({ idPrefix: 'bad prefix' })).toThrow('prefix');
  expect(() => element('bad name')).toThrow('XML name');
});

for (const size of [256, 96, 32]) {
  test(`host renderer compensates displacement and stated dimensions at ${size}px`, () => {
    const plain = parseXml(renderPlanet({ pixelSize: size }));
    const host = parseXml(renderPlanet({ renderer: 'host', pixelSize: size }));
    expect(host.attributes.width).toBe(String(size / 2));
    expect(host.attributes.height).toBe(String(size / 2));
    expect(host.attributes.viewBox).toBe('0 0 896 896');
    const before = find(plain, 'filter').children;
    const after = find(host, 'filter').children;
    expect(after).toHaveLength(before.length);
    before.forEach((node, index) => {
      const adapted = after[index];
      if (node.kind === 'feDisplacementMap') {
        expect(Number(adapted?.attributes.scale) ** 2).toBeCloseTo(
          Number(node.attributes.scale),
          10,
        );
        expect({ ...adapted?.attributes, scale: node.attributes.scale }).toEqual({
          ...node.attributes,
          scale: node.attributes.scale,
        });
      } else expect(adapted).toEqual(node);
    });
  });
}

test('renderer is nonmutating and rejects invalid dimensions and unsupported displacement', () => {
  const node = element('svg', { width: '896' }, [element('feDisplacementMap', { scale: '178' })]);
  adaptRenderer(node, 'host', 256);
  expect(node.attributes.width).toBe('896');
  expect(node.children[0]?.attributes.scale).toBe('178');
  for (const pixelSize of [0, -1, Number.NaN, Number.POSITIVE_INFINITY]) {
    expect(() => renderPlanet({ pixelSize })).toThrow('pixel size');
  }
  expect(() => adaptRenderer(element('feDisplacementMap', { scale: '-1' }), 'host', 256)).toThrow(
    'nonnegative',
  );
});
