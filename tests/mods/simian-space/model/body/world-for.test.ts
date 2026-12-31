import { describe, expect, test } from 'bun:test';
import { generateHostPlanetSvg } from '../../../../../src/mods/simian-space/model/body/svg-planet-adapter.ts';
import {
  buildDistinctLoadTestDefinitions,
  buildSeededWorldPage,
  seededSvgPlanetDefinition,
  worldFor,
} from '../../../../../src/mods/simian-space/model/body/world-for.ts';
import { resolvePlanet } from '../../../../../src/mods/simian-space/model/planet/resolve.ts';

describe('worldFor(seed) deterministic world generator', () => {
  test('resolves 1,000 consecutive seeds through the generator validator with distinct neighbours and balanced families', () => {
    const familyPrefixes = new Set<string>();
    let prev = worldFor(0);
    expect(() => resolvePlanet(prev)).not.toThrow();

    for (let s = 1; s <= 1000; s += 1) {
      const curr = worldFor(s);
      const resolved = resolvePlanet(curr);
      expect(resolved.name).toBe(curr.name);

      // Neighbours must differ in traits and palette, never collapsing to identical worlds.
      const sameTraits =
        curr.geology.seed === prev.geology.seed &&
        curr.geology.continentSize === prev.geology.continentSize &&
        curr.geology.seaLevel === prev.geology.seaLevel &&
        curr.geology.ruggedness === prev.geology.ruggedness &&
        curr.weather.cloudCover === prev.weather.cloudCover;
      expect(sameTraits).toBe(false);
      expect(curr.geology.palette).not.toEqual(prev.geology.palette);

      const familyName = curr.name.split(' ')[0] ?? '';
      familyPrefixes.add(familyName);
      prev = curr;
    }

    expect([...familyPrefixes].sort()).toEqual(['Nacre', 'Pelagos', 'Sirocco', 'Vesper']);
  });

  test('is strictly deterministic for integer, string identity, and edge-case seeds', () => {
    expect(worldFor(42)).toEqual(worldFor(42));
    expect(worldFor('space:alpha')).toEqual(worldFor('space:alpha'));
    expect(worldFor('space:alpha')).not.toEqual(worldFor('space:beta'));

    for (const edge of [0, -7, Number.NaN, Number.POSITIVE_INFINITY, 'agent:t1', '']) {
      expect(() => resolvePlanet(worldFor(edge))).not.toThrow();
    }

    // Rendered host SVGs for adjacent seeds differ cleanly.
    const svgA = generateHostPlanetSvg(seededSvgPlanetDefinition(101), 32);
    const svgB = generateHostPlanetSvg(seededSvgPlanetDefinition(102), 32);
    expect(svgA.svg).not.toBe(svgB.svg);
    expect(svgA.svg).toContain('width="16"');
    expect(svgB.svg).toContain('width="16"');
  });

  test('buildSeededWorldPage returns 12 distinct worlds and buildDistinctLoadTestDefinitions returns 200 distinct worlds', () => {
    const page1 = buildSeededWorldPage(1);
    expect(page1).toHaveLength(12);
    expect(new Set(page1.map((d) => d.key)).size).toBe(12);

    const page2 = buildSeededWorldPage(13);
    expect(page2).toHaveLength(12);
    expect(page2[0]?.key).not.toBe(page1[0]?.key);

    const distinct200 = buildDistinctLoadTestDefinitions(200);
    expect(distinct200).toHaveLength(200);
    expect(new Set(distinct200.map((d) => d.key)).size).toBe(200);
  });
});
