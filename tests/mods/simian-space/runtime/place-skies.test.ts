import { afterEach, expect, test } from 'bun:test';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  placeRecipe,
  type SkyPlace,
  skyFileName,
} from '../../../../src/lib/simian-herdr-ui/components/galactic-backdrop/place.ts';
import {
  getStarCatalogCallCount,
  makePlaceGas,
  type PlaceSkyRecipe,
} from '../../../../src/lib/simian-herdr-ui/components/galactic-backdrop/skies.ts';
import { buildDemoSnapshot } from '../../../../src/mods/simian-space/model/demo.ts';
import type { Camera } from '../../../../src/mods/simian-space/model/nav/state.ts';
import type { SimianSpaceSnapshot } from '../../../../src/mods/simian-space/model/types.ts';
import { herdrMock, importMod, installKitStandin, resetHerdrMock } from '../kit-standin.ts';

await installKitStandin();
type Store = {
  prepare: (recipe: PlaceSkyRecipe, current: () => boolean) => Promise<string | null>;
};
const { PlaceSkyStore } = await importMod<{ PlaceSkyStore: new () => Store }>('io/place-skies.ts');
const { PlaceSkies } = await importMod<{
  PlaceSkies: new (
    store: Store,
    visible: () => boolean,
  ) => {
    lookup: (
      snapshot: SimianSpaceSnapshot,
      camera: Camera,
    ) => { path: string | null; preload: string | null; loaded: (cx: unknown) => void } | null;
    flush: (cx: unknown) => void;
    close: () => void;
  };
}>('runtime/place-skies.ts');
afterEach(() => resetHerdrMock());
const machine: SkyPlace = { kind: 'machine', id: 'north', siblings: ['north', 'south', 'east'] };

test('neighbors differ on two axes, systems inherit hue, and overflow gets visible numbers', () => {
  const peers = Array.from({ length: 16 }, (_, i) => String(i));
  for (const kind of ['machine', 'factory', 'system'] as const) {
    const siblings = kind === 'system' ? peers.slice(0, 3) : peers;
    const recipes = siblings.map((id) => {
      const place = { kind, id, siblings, ...(kind === 'system' ? { parent: machine } : {}) };
      const recipe = placeRecipe(place);
      expect(placeRecipe({ ...place, siblings: [...siblings].reverse() })).toEqual(recipe);
      expect(recipe.marker).toBeNull();
      return recipe;
    });
    if (kind === 'system') recipes.push(placeRecipe(machine));
    for (const [i, r] of recipes.entries()) {
      for (const other of recipes.slice(i + 1)) {
        if (kind === 'system') expect(other.palette).toBe(r.palette);
        expect(
          [
            other.palette !== r.palette,
            other.orientation !== r.orientation,
            other.quadrant !== r.quadrant,
          ].filter(Boolean).length,
        ).toBeGreaterThanOrEqual(2);
      }
    }
  }
  const overflow = placeRecipe({ ...machine, siblings: peers });
  expect(overflow.marker).not.toBeNull();
  const before = getStarCatalogCallCount();
  const svg = makePlaceGas(overflow);
  expect(makePlaceGas(overflow)).toBe(svg);
  expect(getStarCatalogCallCount()).toBe(before);
  expect(svg).not.toMatch(/NaN|undefined|north/);
  expect(skyFileName(overflow)).toMatch(/^sky-\d+-[0-9a-f]+-[0-9a-f]+\.svg$/);
});

test('disk cache publishes complete files atomically, reuses hits, and retains sixteen skies', async () => {
  const home = mkdtempSync(join(tmpdir(), 'sky-test-'));
  try {
    herdrMock.appHome = () => home;
    herdrMock.checking = () => false;
    herdrMock.readTextFile = async (path) => (existsSync(path) ? readFileSync(path, 'utf8') : null);
    let writes = 0;
    herdrMock.writeTextFile = (path, text, expected) => {
      expect(expected).toBeNull();
      writeFileSync(path, text);
      writes++;
      return Promise.resolve(null);
    };
    const store = new PlaceSkyStore();
    const recipe = placeRecipe(machine);
    await store.prepare(recipe, () => false);
    expect(writes).toBe(0);
    for (let i = 0; i < 18; i++) await store.prepare({ ...recipe, seed: i }, () => true);
    await new PlaceSkyStore().prepare({ ...recipe, seed: 17 }, () => true);
    expect(writes).toBe(18);
    expect(readdirSync(join(home, 'data/simian-space/skies')).length).toBe(16);
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

test('render queues only, hidden or stale work is ignored, and failures retry on reentry', async () => {
  let visible = false;
  let n = 0;
  let notices = 0;
  let task: Promise<void> | undefined;
  const cx = {
    spawn: (run: (ctx: unknown) => Promise<void>) => {
      task = run(cx);
    },
    notify: () => {
      notices++;
    },
  };
  const skies = new PlaceSkies(
    {
      prepare: () => {
        n++;
        if (n === 1) return Promise.reject(new Error('read only'));
        return Promise.resolve('test.svg');
      },
    },
    () => visible,
  );
  const snapshot = buildDemoSnapshot(1);
  const camera: Camera = { tab: 'universe', scale: 'galaxy', machineId: 'north' };
  const home: Camera = { tab: 'universe', scale: 'all' };
  skies.lookup(snapshot, camera);
  skies.flush(cx);
  expect(n).toBe(0);
  visible = true;
  skies.flush(cx);
  await task;
  skies.lookup(snapshot, camera);
  skies.flush(cx);
  expect(n).toBe(1);
  skies.lookup(snapshot, home);
  skies.lookup(snapshot, camera);
  skies.flush(cx);
  skies.lookup(snapshot, home);
  await task;
  expect(notices).toBe(0);
  skies.lookup(snapshot, camera);
  skies.flush(cx);
  await task;
  const loading = skies.lookup(snapshot, camera);
  expect(loading?.preload).toBe('test.svg');
  expect(loading?.path).toBeNull();
  loading?.loaded(cx);
  expect(skies.lookup(snapshot, camera)?.path).toBe('test.svg');
  skies.close();
  skies.lookup(snapshot, camera);
  skies.flush(cx);
  expect(n).toBe(3);
});
