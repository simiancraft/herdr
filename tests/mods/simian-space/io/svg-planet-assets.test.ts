import { afterEach, describe, expect, test } from 'bun:test';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  type BakedPlanetFramePaths,
  type BakedSpherePaths,
  type BakedTexturePaths,
  buildSvgLoadTestDefinitions,
  generateHostTurningFrameSvg,
  getSvgPlanetDefinition,
  type PlanetTextureBakeResult,
  type SvgLoadTestMode,
  type SvgPlanetDefinition,
  type SvgPlanetSizePx,
  startPlanetTextureBake,
} from '../../../../src/mods/simian-space/model/body/svg-planet-adapter.ts';
import {
  buildDistinctLoadTestDefinitions,
  buildSeededWorldPage,
} from '../../../../src/mods/simian-space/model/body/world-for.ts';
import { herdrMock, importMod, installKitStandin, resetHerdrMock } from '../kit-standin.ts';
import { until } from '../settle.ts';

await installKitStandin();

const { SvgPlanetAssetStore } = await importMod<{
  SvgPlanetAssetStore: new () => {
    prepareHeroPlanets: (def: SvgPlanetDefinition) => Promise<Record<
      SvgPlanetSizePx,
      {
        readonly path: string;
        readonly glowPath: string;
        readonly bytes: number;
        readonly glowBytes: number;
        readonly generateMs: number;
        readonly written: boolean;
      }
    > | null>;
    prepareSeededWorldPage: (
      startSeed: number,
      defs: readonly SvgPlanetDefinition[],
    ) => Promise<{
      readonly startSeed: number;
      readonly entries: readonly { readonly path: string; readonly glowPath: string }[];
      readonly totalGenerateMs: number;
      readonly totalBytes: number;
    } | null>;
    prepareLoadTestPlanets: (
      defs: readonly SvgPlanetDefinition[],
      size: SvgPlanetSizePx,
      yieldFn?: () => Promise<void>,
      mode?: SvgLoadTestMode,
    ) => Promise<{
      readonly mode: SvgLoadTestMode;
      readonly entries: readonly { readonly path: string; readonly key: string }[];
      readonly fileCount: number;
      readonly totalBytes: number;
      readonly totalGenerateMs: number;
      readonly totalWriteMs: number;
      readonly writtenCount: number;
    } | null>;
    diskFileCount: () => number;
    trimBakes: (protectedPaths: readonly string[]) => Promise<void>;
    probeBakedTextures: (def: SvgPlanetDefinition) => Promise<BakedTexturePaths | null>;
    saveBakedTextures: (
      def: SvgPlanetDefinition,
      textures: PlanetTextureBakeResult,
    ) => Promise<BakedTexturePaths | null>;
    ensureBakedSphere: (
      def: SvgPlanetDefinition,
      size: SvgPlanetSizePx,
    ) => Promise<{
      readonly paths: BakedSpherePaths;
      readonly sphereMs: number;
      readonly cached: boolean;
    } | null>;
    writeTurningFrame: (
      def: SvgPlanetDefinition,
      phase: number,
      size: SvgPlanetSizePx,
      paths: BakedPlanetFramePaths,
    ) => Promise<{
      readonly path: string;
      readonly generateMs: number;
      readonly writeMs: number;
      readonly bytes: number;
    } | null>;
    unlinkTurningFrame: (relPath: string) => void;
    cleanupTurningFrames: () => void;
    writeTurningLoadBatch: (
      items: readonly {
        readonly def: SvgPlanetDefinition;
        readonly phase: number;
        readonly paths: BakedPlanetFramePaths;
      }[],
      size: SvgPlanetSizePx,
    ) => Promise<{
      readonly batchId: number;
      readonly paths: readonly string[];
      readonly generateMs: number;
      readonly writeMs: number;
    } | null>;
    cleanupTurningLoadFrames: () => void;
  };
}>('io/svg-planet-assets.ts');

const tempDirs: string[] = [];

afterEach(() => {
  resetHerdrMock();
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir !== undefined) rmSync(dir, { recursive: true, force: true });
  }
});

describe('SvgPlanetAssetStore', () => {
  test('writes still and glow once per world and size, then rotates four load-test worlds', async () => {
    const home = mkdtempSync(join(tmpdir(), 'simian-svg-planets-'));
    tempDirs.push(home);
    herdrMock.checking = () => false;
    herdrMock.appHome = () => home;

    const ocean = getSvgPlanetDefinition('ocean');
    const store = new SvgPlanetAssetStore();
    const first = await store.prepareHeroPlanets(ocean);
    expect(first).not.toBeNull();
    if (first === null) return;

    const glowMtimes = new Map<number, number>();
    for (const size of [256, 96, 32] as const) {
      expect(first[size].written).toBe(true);
      expect(first[size].path).toBe(`data/simian-space/planets/ocean-${size}.svg`);
      expect(first[size].glowPath).toBe(`data/simian-space/planets/glow-ocean-${size}.svg`);
      expect(existsSync(join(home, first[size].path))).toBe(true);
      expect(existsSync(join(home, first[size].glowPath))).toBe(true);
      glowMtimes.set(size, statSync(join(home, first[size].glowPath)).mtimeMs);
    }

    // Load test across 200 bodies rotates across all 4 preset worlds -> 4 distinct backing files.
    const load200 = await store.prepareLoadTestPlanets(
      buildSvgLoadTestDefinitions(200),
      32,
      undefined,
      'presets',
    );
    expect(load200).not.toBeNull();
    expect(load200?.entries.length).toBe(200);
    expect(load200?.fileCount).toBe(4);
    expect(new Set(load200?.entries.map((e) => e.path)).size).toBe(4);

    // Distinct load test writes 20 distinct files on first draw and 0 on cached repeat.
    const distinct20First = await store.prepareLoadTestPlanets(
      buildDistinctLoadTestDefinitions(20),
      32,
      undefined,
      'distinct',
    );
    expect(distinct20First?.fileCount).toBe(20);
    expect(distinct20First?.writtenCount).toBe(20);
    const distinct20Cached = await store.prepareLoadTestPlanets(
      buildDistinctLoadTestDefinitions(20),
      32,
      undefined,
      'distinct',
    );
    expect(distinct20Cached?.fileCount).toBe(20);
    expect(distinct20Cached?.writtenCount).toBe(0);

    // Seeded worlds page generates 12 distinct 96 px worlds with static glow layers.
    const page1 = await store.prepareSeededWorldPage(1, buildSeededWorldPage(1));
    expect(page1?.entries.length).toBe(12);
    expect(new Set(page1?.entries.map((e) => e.path)).size).toBe(12);

    expect(statSync(join(home, first[256].glowPath)).mtimeMs).toBe(glowMtimes.get(256) ?? -1);
  });

  test('persists baked textures and sphere maps by definition hash, reuses them across visits, and cleans up turning frames', async () => {
    const home = mkdtempSync(join(tmpdir(), 'simian-turning-planets-'));
    tempDirs.push(home);
    herdrMock.checking = () => false;
    herdrMock.appHome = () => home;

    const ocean = getSvgPlanetDefinition('ocean');
    const store1 = new SvgPlanetAssetStore();
    expect(await store1.probeBakedTextures(ocean)).toBeNull();

    // Bake small 32 px textures cooperatively and persist them.
    const handle = startPlanetTextureBake(ocean, 32);
    while (!handle.step(100).done) {
      /* advance bake */
    }
    const savedTex = await store1.saveBakedTextures(ocean, handle.result());
    expect(savedTex).not.toBeNull();
    if (savedTex === null) return;
    expect(existsSync(savedTex.surface)).toBe(true);
    expect(existsSync(savedTex.water)).toBe(true);
    expect(existsSync(savedTex.clouds)).toBe(true);
    expect(existsSync(savedTex.highClouds ?? '')).toBe(true);

    const sphere1 = await store1.ensureBakedSphere(ocean, 32);
    expect(sphere1?.cached).toBe(false);
    expect(existsSync(sphere1?.paths.map ?? '')).toBe(true);

    // Fresh store instance (simulating next visit / reload) reuses baked PNGs from disk without rebaking.
    const store2 = new SvgPlanetAssetStore();
    const [preview, probed] = await Promise.all([
      store2.prepareHeroPlanets(ocean),
      store2.probeBakedTextures(ocean),
    ]);
    expect(preview?.[256].path).toBe('data/simian-space/planets/ocean-256.svg');
    expect(preview?.[32].path).toContain('still-');
    expect(preview?.[32].glowPath).toBe('data/simian-space/planets/glow-ocean-32.svg');
    expect(probed).toEqual(savedTex);
    const sphere2 = await store2.ensureBakedSphere(ocean, 32);
    expect(sphere2?.cached).toBe(true);
    expect(sphere2?.sphereMs).toBe(0);

    // Turning frames write unique files, unlink cleanly on cleanup, and leave baked PNGs intact.
    if (sphere2 === null || probed === null) return;
    const framePaths: BakedPlanetFramePaths = { ...probed, ...sphere2.paths };
    expect(readFileSync(join(home, preview?.[32].path ?? ''), 'utf8')).toBe(
      generateHostTurningFrameSvg(ocean, 0, 32, framePaths).svg,
    );
    const f1 = await store2.writeTurningFrame(ocean, 0.1, 32, framePaths);
    const f2 = await store2.writeTurningFrame(ocean, 0.2, 32, framePaths);
    expect(f1?.path).not.toBe(f2?.path);
    store2.unlinkTurningFrame(f1?.path ?? '');

    const batch = await store2.writeTurningLoadBatch(
      [
        { def: ocean, phase: 0.1, paths: framePaths },
        { def: ocean, phase: 0.6, paths: framePaths },
      ],
      32,
    );
    expect(batch?.paths.length).toBe(2);

    store2.cleanupTurningFrames();
    store2.cleanupTurningLoadFrames();
    const planetsDir = join(home, 'data', 'simian-space', 'planets');
    // The cleanup unlinks are not awaited by the store, so wait for the files to go.
    await until(
      () => !readdirSync(planetsDir).some((n) => n.startsWith('turn-') || n.startsWith('tload-')),
      'turning frames unlinked',
    );
    const remaining = readdirSync(planetsDir);
    expect(remaining.filter((n) => n.startsWith('turn-') || n.startsWith('tload-'))).toHaveLength(
      0,
    );
    expect(remaining.filter((n) => n.startsWith('bake-'))).toHaveLength(4);
    expect(remaining.filter((n) => n.startsWith('sphere-'))).toHaveLength(4);
  });
});

test('files of an earlier version leave a full folder first', async () => {
  const home = mkdtempSync(join(tmpdir(), 'simian-bake-old-'));
  tempDirs.push(home);
  herdrMock.checking = () => false;
  herdrMock.appHome = () => home;
  const dir = join(home, 'data', 'simian-space', 'planets');
  mkdirSync(dir, { recursive: true });
  herdrMock.readTextFile = async (path) => readFileSync(path, 'utf8');
  const old = Array.from({ length: 512 }, (_, i) => `bake-earlier-${i}-surface.png`);
  for (const name of old) writeFileSync(join(dir, name), '0');
  writeFileSync(join(dir, 'baked-index.json'), JSON.stringify(old));
  const store = new SvgPlanetAssetStore();
  const byte = new Uint8Array([0]);
  const textures = { surface: byte, water: byte, clouds: byte, highClouds: byte };
  const made: string[] = [];
  for (const def of buildDistinctLoadTestDefinitions(3)) {
    expect(await store.probeBakedTextures(def)).toBeNull();
    const paths = await store.saveBakedTextures(def, { width: 32, height: 16, ...textures });
    made.push(...Object.values(paths ?? {}));
    await store.trimBakes([]);
  }
  expect(made).toHaveLength(12);
  expect(made.every((path) => existsSync(path))).toBe(true);
  const left = readdirSync(dir).filter((name) => name.startsWith('bake-earlier-'));
  expect(left.toSorted()).toEqual(old.slice(12).toSorted());
});

test('bake LRU protects referenced files and bounds disk PNGs', async () => {
  const home = mkdtempSync(join(tmpdir(), 'simian-bake-lru-'));
  tempDirs.push(home);
  herdrMock.checking = () => false;
  herdrMock.appHome = () => home;
  const store = new SvgPlanetAssetStore();
  const defs = buildDistinctLoadTestDefinitions(132);
  const byte = new Uint8Array([0]);
  const saved: BakedTexturePaths[] = [];
  for (const def of defs) {
    const paths = await store.saveBakedTextures(def, {
      width: 32,
      height: 16,
      surface: byte,
      water: byte,
      clouds: byte,
      highClouds: byte,
    });
    if (paths) saved.push(paths);
  }
  const first = defs[0];
  const pinned = saved[1];
  const oldest = defs[2];
  if (!(first && pinned && oldest)) throw new Error('missing fixture');
  await store.probeBakedTextures(first);
  await store.trimBakes(Object.values(pinned));
  expect(
    readdirSync(join(home, 'data', 'simian-space', 'planets')).filter((name) =>
      name.endsWith('.png'),
    ).length,
  ).toBe(512);
  expect(await store.probeBakedTextures(first)).not.toBeNull();
  expect(existsSync(pinned.surface)).toBe(true);
  expect(await store.probeBakedTextures(oldest)).toBeNull();
});

test('keeps few textures of the largest picture, whose files are four times as large', async () => {
  const home = mkdtempSync(join(tmpdir(), 'simian-bake-large-'));
  tempDirs.push(home);
  herdrMock.checking = () => false;
  herdrMock.appHome = () => home;
  const store = new SvgPlanetAssetStore();
  const byte = new Uint8Array([0]);
  const layers = {
    width: 32,
    height: 16,
    surface: byte,
    water: byte,
    clouds: byte,
    highClouds: byte,
  };
  const [small, ...worlds] = buildDistinctLoadTestDefinitions(17);
  if (!small) throw new Error('missing fixture');
  await store.saveBakedTextures(small, layers);
  for (const world of worlds) await store.saveBakedTextures({ ...world, bakeWidth: 512 }, layers);
  await store.trimBakes([]);
  const left = readdirSync(join(home, 'data', 'simian-space', 'planets')).filter((name) =>
    name.endsWith('.png'),
  );
  expect(left.filter((name) => name.startsWith('bake-large-'))).toHaveLength(48);
  // The oldest file of all is a small one, and it stays.
  expect(await store.probeBakedTextures(small)).not.toBeNull();
});
