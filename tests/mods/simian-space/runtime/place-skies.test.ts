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
import { readBackgrounds } from '../../../../src/mods/simian-space/model/backgrounds.ts';
import { buildDemoSnapshot } from '../../../../src/mods/simian-space/model/demo.ts';
import type { Camera } from '../../../../src/mods/simian-space/model/nav/state.ts';
import type { SimianSpaceSnapshot } from '../../../../src/mods/simian-space/model/types.ts';
import { herdrMock, importMod, installKitStandin, resetHerdrMock } from '../kit-standin.ts';

await installKitStandin();
type PlaceStore = {
  forPlace: (
    place: SkyPlace,
    mode: 'demo' | 'live',
    current: () => boolean,
  ) => Promise<string | null>;
  paletteOf?: (path: string | null) => number | null;
};
type Store = PlaceStore & {
  prepare: (recipe: PlaceSkyRecipe, current: () => boolean) => Promise<string | null>;
};
const { PlaceSkyStore } = await importMod<{ PlaceSkyStore: new () => Store }>('io/place-skies.ts');
const { PlaceSkies } = await importMod<{
  PlaceSkies: new (
    store: PlaceStore,
    visible: () => boolean,
  ) => {
    previews: (
      snapshot: SimianSpaceSnapshot,
      overview: boolean,
    ) => ReadonlyMap<string, string> | undefined;
    present: (
      reduced: boolean,
      snapshot: SimianSpaceSnapshot,
      camera: Camera,
      prefs?: unknown,
      viewportWidth?: number,
      viewportHeight?: number,
      factoryLooks?: ReadonlyMap<string, unknown>,
    ) => {
      palette: string;
      path: string | null;
      kept: readonly string[];
      preload: string | null;
      overlays: readonly { id: number; active: boolean; mounted: (cx: unknown) => void }[];
      starReveal: {
        id: number;
        active: boolean;
        distantDelay: number;
        foregroundDelay: number;
      } | null;
      shootingStar: {
        plan: { sequence: number; palette: string };
        phase: 'armed' | 'flying';
        onMounted?: (cx: unknown) => void;
      } | null;
      loaded: (cx: unknown) => void;
    };
    triggerShootingStar: (cx?: unknown) => { sequence: number; palette: string } | null;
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

test('neighbors differ on two axes, systems inherit hue, and overflow shifts the nebula without printing a number', () => {
  const peers = Array.from({ length: 16 }, (_, i) => String(i));
  for (const kind of ['machine', 'factory', 'system'] as const) {
    const siblings = kind === 'system' ? peers.slice(0, 3) : peers;
    const recipes = siblings.map((id) => {
      const place = { kind, id, siblings, ...(kind === 'system' ? { parent: machine } : {}) };
      const recipe = placeRecipe(place);
      expect(placeRecipe({ ...place, siblings: [...siblings].reverse() })).toEqual(recipe);
      expect(recipe.offset).toBe(false);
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
  expect(overflow.offset).toBe(true);
  const before = getStarCatalogCallCount();
  const svg = makePlaceGas(overflow);
  expect(makePlaceGas(overflow)).toBe(svg);
  expect(getStarCatalogCallCount()).toBe(before);
  expect(svg).not.toContain('translate(704 110)');
  expect(svg).not.toEqual(makePlaceGas({ ...overflow, offset: false }));
  expect(svg).not.toMatch(/NaN|undefined|north/);
  expect(skyFileName(overflow)).toMatch(/^sky-3-[0-9a-f]+-[0-9a-f]+\.svg$/);
});

test('disk cache publishes complete files atomically, reuses hits, and retains sixteen skies', async () => {
  const home = mkdtempSync(join(tmpdir(), 'sky-test-'));
  try {
    herdrMock.appHome = () => home;
    herdrMock.checking = () => false;
    herdrMock.readTextFile = async (path) => (existsSync(path) ? readFileSync(path, 'utf8') : null);
    let writes = 0;
    herdrMock.writeTextFile = (path, text, expected) => {
      expect(expected).toBe(text === '' ? null : '');
      writeFileSync(path, text);
      if (text !== '') writes++;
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
      forPlace: () => {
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

test('a second destination retains the native blend while reduced motion clears it immediately', async () => {
  const snapshot = buildDemoSnapshot(1);
  const home: Camera = { tab: 'universe', scale: 'all' };
  const machineCamera: Camera = { tab: 'universe', scale: 'galaxy', machineId: 'north' };
  let task: Promise<void> | undefined;
  let notices = 0;
  const cx = {
    notify: () => {
      notices++;
    },
    spawn: (run: (cx: unknown) => Promise<void>) => {
      task = run(cx);
    },
  };
  const skies = new PlaceSkies({ forPlace: () => Promise.resolve('north.svg') }, () => true);
  skies.present(false, snapshot, machineCamera);
  skies.flush(cx);
  await task;
  skies.present(false, snapshot, machineCamera).loaded(cx);
  const arrival = skies.present(false, snapshot, machineCamera);
  expect(arrival.overlays[0]?.active).toBe(false);
  arrival.overlays[0]?.mounted(cx);
  const reverse = skies.present(false, snapshot, home);
  expect(reverse.overlays.length).toBe(2);
  expect(reverse.overlays[0]?.id).toBe(arrival.overlays[0]?.id);
  expect(reverse.overlays[0]?.active).toBe(true);
  expect(reverse.overlays[1]?.active).toBe(false);
  expect(skies.present(true, snapshot, home).overlays).toEqual([]);
  const prior = notices;
  reverse.overlays[1]?.mounted(cx);
  expect(notices).toBe(prior);
  skies.close();
});
test('new neighbors never change saved colors, quadrants, or overflow skies after restart', () => {
  for (const kind of ['machine', 'factory', 'system'] as const) {
    const ids = ['red', 'blue', 'gold', 'green', 'silver', 'amber'];
    for (let count = 1; count <= ids.length; count++) {
      const choices = new Map<string, number>();
      const parent = kind === 'system' ? machine : undefined;
      const places = ids
        .slice(0, count)
        .map((id) => ({ kind, id, siblings: ids.slice(0, count), ...(parent ? { parent } : {}) }));
      const initial = places.map((p) => placeRecipe(p, choices));
      const restored = new Map<string, number>(JSON.parse(JSON.stringify([...choices])));
      const siblings = ['added', ...ids.slice(0, count)];
      const withNeighbor = places.map((p) => ({
        ...p,
        siblings,
        ...(parent ? { parent: { ...parent, siblings: ['added', ...parent.siblings] } } : {}),
      }));
      const first = withNeighbor[0];
      if (!first) throw new Error('Missing initial place');
      placeRecipe({ ...first, id: 'added' }, restored);
      expect(withNeighbor.map((p) => placeRecipe(p, restored))).toEqual(initial);
    }
  }
});

test('keep departed slots until a new sibling needs the last one', () => {
  const choices = new Map<string, number>();
  const first: SkyPlace = { kind: 'system', id: 'first', siblings: [], parent: machine };
  const initial = placeRecipe(first, choices);
  placeRecipe({ ...first, id: 'second' }, choices);
  expect(placeRecipe(first, choices)).toEqual(initial);
  const full = ['second', 'third', 'fourth'];
  const newest = placeRecipe({ ...first, id: 'third', siblings: full }, choices);
  expect(newest.offset).toBe(false);
  expect(newest.quadrant).toBe(initial.quadrant);
});

test('recycle the lowest departed number without moving surviving systems', () => {
  const choices = new Map<string, number>();
  const ids = ['a', 'b', 'c', 'd', 'e', 'f'];
  const sky = (id: string) =>
    placeRecipe({ kind: 'system', id, siblings: ids, parent: machine }, choices);
  placeRecipe(machine, choices);
  const parents = new Set(choices.keys());
  const stable = ids.map(sky);
  const allocations = () =>
    [...choices]
      .filter(([id]) => !parents.has(id))
      .map(([, value]) => value)
      .filter((value) => value >= 12)
      .map((value) => Math.floor(value / 3))
      .sort((a, b) => a - b);
  expect(allocations()).toEqual([4, 5, 6]);
  for (let turn = 0; turn < 200; turn++) {
    const index = turn % 2 ? 3 : 4;
    const id = `new-${turn}`;
    ids[index] = id;
    stable[index] = sky(id);
    expect(allocations()).toEqual([4, 5, 6]);
    expect(ids.map(sky)).toEqual(stable);
    expect(choices.size).toBe(ids.length + new Set([...machine.siblings, machine.id]).size);
  }
});

test('a broken list recovers atomically and Demo and Live never share assignments', async () => {
  const home = mkdtempSync(join(tmpdir(), 'sky-choices-'));
  try {
    herdrMock.appHome = () => home;
    herdrMock.checking = () => false;
    herdrMock.readTextFile = async (path) => (existsSync(path) ? readFileSync(path, 'utf8') : null);
    herdrMock.writeTextFile = (path, text, expected) => {
      expect(existsSync(path) ? readFileSync(path, 'utf8') : null).toBe(expected);
      writeFileSync(path, text);
      return Promise.resolve(null);
    };
    const dir = join(home, 'data/simian-space/skies');
    const first = await new PlaceSkyStore().forPlace(machine, 'demo', () => true);
    const list = join(dir, 'slots-demo.json');
    const live = join(dir, 'slots-live.json');
    expect(existsSync(live)).toBe(false);
    const bytes = readFileSync(list, 'utf8');
    expect(bytes).not.toMatch(/north|south|east|machine/);
    await new PlaceSkyStore().forPlace({ ...machine, id: 'new' }, 'live', () => true);
    expect(existsSync(live)).toBe(true);
    expect(readFileSync(list, 'utf8')).toBe(bytes);
    writeFileSync(list, '{broken');
    expect(await new PlaceSkyStore().forPlace(machine, 'demo', () => true)).toBe(first);
    expect(readFileSync(list, 'utf8')).toBe(bytes);
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

test('preview only the visible overview, one factory at a time, ignoring stale completions', async () => {
  let visible = false;
  let task: Promise<void> | undefined;
  let notices = 0;
  const calls: string[] = [];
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
      forPlace: (place) => {
        calls.push(place.id);
        return Promise.resolve(place.id);
      },
    },
    () => visible,
  );
  const snapshot = buildDemoSnapshot(1);
  const ids = snapshot.factories.map((f) => f.id);
  const first = skies.previews(snapshot, true);
  skies.flush(cx);
  expect(calls).toEqual([]);
  visible = true;
  skies.flush(cx);
  skies.previews(snapshot, false);
  await task;
  expect(first?.size).toBe(0);
  const second = skies.previews(snapshot, true);
  for (const _ of ids) {
    skies.flush(cx);
    skies.flush(cx);
    await task;
  }
  skies.flush(cx);
  expect(skies.previews(buildDemoSnapshot(2), true)).toBe(second);
  expect(calls).toEqual([...ids.slice(0, 1), ...ids]);
  expect(Array.from(second?.values() ?? [])).toEqual(ids);
  expect(notices).toBe(ids.length);
});

test('place transitions stagger star emergence and shooting stars match the active place palette', async () => {
  let visible = true;
  let task: Promise<void> | undefined;
  let notices = 0;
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
      forPlace: () => Promise.resolve('data/simian-space/skies/place-emerald.svg'),
      paletteOf: (p) => (p === 'data/simian-space/skies/place-emerald.svg' ? 2 : null),
    },
    () => visible,
  );
  const snapshot = buildDemoSnapshot(1);
  const machineCamera: Camera = { tab: 'universe', scale: 'galaxy', machineId: 'north' };
  skies.present(false, snapshot, machineCamera, undefined, 1280, 720);
  skies.flush(cx);
  await task;
  skies.present(false, snapshot, machineCamera, undefined, 1280, 720).loaded(cx);

  const arrived = skies.present(false, snapshot, machineCamera, undefined, 1280, 720);
  expect(arrived.palette).toBe('place-2');
  expect(arrived.starReveal?.active).toBe(false);
  expect((arrived.starReveal?.foregroundDelay ?? 0) > (arrived.starReveal?.distantDelay ?? 0)).toBe(
    true,
  );
  arrived.overlays[0]?.mounted(cx);
  expect(
    skies.present(false, snapshot, machineCamera, undefined, 1280, 720).starReveal?.active,
  ).toBe(true);

  // Trigger a shooting star: it inherits place-2 palette, arms, then launches on mount.
  const launched = skies.triggerShootingStar(cx);
  expect(launched?.palette).toBe('place-2');
  const armed = skies.present(false, snapshot, machineCamera, undefined, 1280, 720);
  expect(armed.shootingStar?.phase).toBe('armed');
  armed.shootingStar?.onMounted?.(cx);
  const flying = skies.present(false, snapshot, machineCamera, undefined, 1280, 720);
  expect(flying.shootingStar?.phase).toBe('flying');
  expect(flying.shootingStar?.plan.palette).toBe('place-2');

  // Hiding the window or enabling reduced motion clears the meteor immediately.
  visible = false;
  skies.flush(cx);
  expect(skies.present(false, snapshot, machineCamera).shootingStar).toBeNull();
  visible = true;
  expect(skies.present(true, snapshot, machineCamera).shootingStar).toBeNull();
  expect(skies.triggerShootingStar(cx)).toBeNull();
  expect(notices).toBeGreaterThan(0);
  skies.close();
});

const ALL_SKIES: Camera = { tab: 'universe', scale: 'all' };
const CINDER = 'mods/simian-space/sky-cinder-base.svg';
const atMachine = (machineId: string): Camera => ({ tab: 'universe', scale: 'galaxy', machineId });

/** Goes to places one after the other, each until its sky stands alone on the screen. */
function visitor() {
  const snapshot = buildDemoSnapshot(1);
  let task: Promise<void> | undefined;
  const cx = {
    notify: () => undefined,
    spawn: (run: (cx: unknown) => Promise<void>) => {
      task = run(cx);
    },
  };
  const skies = new PlaceSkies(
    { forPlace: (place) => Promise.resolve(`${place.id}.svg`) },
    () => true,
  );
  const show = (
    camera: Camera,
    prefs?: unknown,
    width = 1280,
    looks?: ReadonlyMap<string, unknown>,
  ) => skies.present(true, snapshot, camera, prefs, width, 720, looks);
  return {
    skies,
    show,
    settle: async () => {
      skies.flush(cx);
      await task;
      skies.flush(cx);
      await task;
    },
    visit: async (...to: Parameters<typeof show>) => {
      show(...to);
      skies.flush(cx);
      await task;
      show(...to).loaded(cx);
      return show(...to);
    },
  };
}

test('the last skies stay in the view, the longest unused goes first, the one shown never', async () => {
  const { skies, show, visit } = visitor();
  expect(show(ALL_SKIES).kept).toEqual([]);
  expect((await visit(atMachine('m1'))).kept).toEqual([CINDER]);
  const back = show(ALL_SKIES);
  expect(back.path).toBeNull();
  expect(back.kept).toEqual(['m1.svg']);
  for (let i = 1; i <= 9; i++) {
    const { path, kept } = await visit(atMachine(`m${i}`));
    expect(path).toBe(`m${i}.svg`);
    expect(kept).not.toContain(path);
    expect(new Set(kept).size).toBe(kept.length);
    expect(kept.length).toBeLessThanOrEqual(7);
  }
  expect(show(atMachine('m9')).kept).toEqual(
    ['m2', 'm3', 'm4', 'm5', 'm6', 'm7', 'm8'].map((id) => `${id}.svg`),
  );
  skies.close();
  expect(show(atMachine('m9')).kept).toEqual([]);
});

test('a sky that is fading out is on the screen, and not kept a second time', async () => {
  const { skies, visit } = visitor();
  await visit(atMachine('m1'));
  const snapshot = buildDemoSnapshot(1);
  const leaving = skies.present(false, snapshot, ALL_SKIES, undefined, 1280, 720);
  expect(leaving.path).toBe('m1.svg');
  expect(leaving.overlays.length).toBe(1);
  expect(leaving.kept).toEqual([]);
});

test('changed sky settings drop the kept skies', async () => {
  const { show, visit } = visitor();
  const before = readBackgrounds(null);
  await visit(atMachine('m1'), before);
  expect(show(ALL_SKIES, before).kept).toEqual(['m1.svg']);
  expect(show(ALL_SKIES, { ...before, universe: 'cygnus' }).kept).toEqual([]);
});

test('a changed window size drops the kept skies', async () => {
  const { show, visit } = visitor();
  await visit(atMachine('m1'));
  expect(show(ALL_SKIES).kept).toEqual(['m1.svg']);
  expect(show(ALL_SKIES, undefined, 1000).kept).toEqual([]);
});

test('another factory picture drops the kept skies, the same one does not', async () => {
  const { show, visit } = visitor();
  const looks = (file: string) =>
    new Map([['f1', { picture: { kind: 'file', file, path: `data/simian-space/looks/${file}` } }]]);
  const camera: Camera = { tab: 'factories', factoryId: 'f1' };
  const first = await visit(camera, undefined, 1280, looks('own-f1-11111111.svg'));
  expect(first.path).toBe('data/simian-space/looks/own-f1-11111111.svg');
  const away = (file: string) => show(ALL_SKIES, undefined, 1280, looks(file)).kept;
  expect(away('own-f1-11111111.svg')).toEqual(['data/simian-space/looks/own-f1-11111111.svg']);
  expect(away('own-f1-22222222.svg')).toEqual([]);
});

test('the skies of the factory cards stay, too, and only while they are off the screen', async () => {
  const { skies, show, settle } = visitor();
  const snapshot = buildDemoSnapshot(1);
  const files = snapshot.factories.map((factory) => `${factory.id}.svg`);
  expect(files.length).toBeGreaterThan(1);
  skies.previews(snapshot, true);
  for (const _ of files) await settle();
  skies.previews(snapshot, true);
  expect(show(ALL_SKIES).kept).toEqual([]);
  skies.previews(snapshot, false);
  expect(show(ALL_SKIES).kept).toEqual(files);
  skies.previews(snapshot, true);
  expect(show(ALL_SKIES).kept).toEqual(files);
  await settle();
  expect(show(ALL_SKIES).kept).toEqual(files.slice(2));
});
