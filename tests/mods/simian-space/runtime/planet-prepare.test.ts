import { expect, test } from 'bun:test';
import {
  hashPlanetDefinition,
  type SvgPlanetDefinition,
} from '../../../../src/mods/simian-space/model/body/svg-planet-adapter.ts';
import { planetPresets } from '../../../../src/mods/simian-space/model/planet/presets.ts';
import { importMod, installKitStandin } from '../kit-standin.ts';

await installKitStandin();
const { PlanetPicturePipeline } = await importMod<{
  PlanetPicturePipeline: new (
    store: unknown,
  ) => {
    prepare: (
      def: SvgPlanetDefinition,
      size: number,
      active: () => boolean,
      pause: () => Promise<void>,
    ) => Promise<{ surface: string; water: string; map: string; clouds: string } | null>;
  };
}>('runtime/planet-picture-pipeline.ts');

test('a context change reuses surface, water, and sphere and writes weather only', async () => {
  const textures = new Map<string, { surface: string; water: string; clouds: string }>();
  const spheres = new Map<string, { map: string }>();
  const writes: string[] = [];
  const pipeline = new PlanetPicturePipeline({
    probeBakedTextures: (def: SvgPlanetDefinition, layer: string) =>
      Promise.resolve(textures.get(`${hashPlanetDefinition(def)}:${layer}`) ?? null),
    saveBakedTextures: (def: SvgPlanetDefinition, _bytes: unknown, layer: string) => {
      writes.push(layer);
      const key = `${hashPlanetDefinition(def)}:${layer}`;
      const paths = { surface: `${key}surface`, water: `${key}water`, clouds: `${key}clouds` };
      textures.set(key, paths);
      return Promise.resolve(paths);
    },
    probeBakedSphere: (def: SvgPlanetDefinition) =>
      Promise.resolve(spheres.get(hashPlanetDefinition(def)) ?? null),
    saveBakedSphere: (def: SvgPlanetDefinition) => {
      writes.push('sphere');
      const paths = { map: `${hashPlanetDefinition(def)}map` };
      spheres.set(hashPlanetDefinition(def), paths);
      return Promise.resolve(paths);
    },
  });
  const initial: SvgPlanetDefinition = {
    key: 'context',
    world: 'ocean',
    label: 'Context',
    bakeWidth: 32,
    planet: planetPresets.ocean,
  };
  const first = await pipeline.prepare(
    initial,
    32,
    () => true,
    () => Promise.resolve(),
  );
  const next = await pipeline.prepare(
    {
      ...initial,
      planet: {
        ...planetPresets.ocean,
        weather: { ...planetPresets.ocean.weather, cloudCover: 0.9 },
      },
    },
    32,
    () => true,
    () => Promise.resolve(),
  );
  expect(writes).toEqual(['surface', 'weather', 'sphere', 'weather']);
  expect(next?.surface).toBe(first?.surface);
  expect(next?.water).toBe(first?.water);
  expect(next?.map).toBe(first?.map);
  expect(next?.clouds).not.toBe(first?.clouds);
});
