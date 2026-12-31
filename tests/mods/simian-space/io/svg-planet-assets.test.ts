import { afterEach, describe, expect, test } from 'bun:test';
import { existsSync, mkdtempSync, readdirSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  buildSvgLoadTestDefinitions,
  getSvgPlanetDefinition,
  type SvgLoadTestMode,
  type SvgPlanetDefinition,
  type SvgPlanetSizePx,
} from '../../../../src/mods/simian-space/model/body/svg-planet-adapter.ts';
import {
  buildDistinctLoadTestDefinitions,
  buildSeededWorldPage,
} from '../../../../src/mods/simian-space/model/body/world-for.ts';
import { herdrMock, importMod, installKitStandin, resetHerdrMock } from '../kit-standin.ts';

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
    writeWeatherMotionFrame: (
      def: SvgPlanetDefinition,
      size: SvgPlanetSizePx,
      timeSec: number,
    ) => Promise<{
      readonly path: string;
      readonly generateMs: number;
      readonly writeMs: number;
      readonly bytes: number;
    } | null>;
    cleanupMotionFrames: () => void;
    diskFileCount: () => number;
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
  test('writes still + static glow once per (world, size), rotates 4 load-test worlds, and rings motion frames', async () => {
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

    // Emit 7 weather motion frames at 256 px; ring caps to 4 kept files and never rewrites static glow.
    const emitted: string[] = [];
    for (let i = 1; i <= 7; i += 1) {
      const f = await store.writeWeatherMotionFrame(ocean, 256, i * 2);
      expect(f).not.toBeNull();
      if (f !== null) emitted.push(f.path);
    }
    expect(new Set(emitted).size).toBe(7);
    await new Promise((r) => setTimeout(r, 25));

    const planetsDir = join(home, 'data', 'simian-space', 'planets');
    const motionFiles = readdirSync(planetsDir).filter((name) => name.startsWith('m-'));
    expect(motionFiles.length).toBeLessThanOrEqual(4);
    expect(statSync(join(home, first[256].glowPath)).mtimeMs).toBe(glowMtimes.get(256) ?? -1);

    // Cleanup removes all motion files cleanly.
    store.cleanupMotionFrames();
    await new Promise((r) => setTimeout(r, 25));
    expect(readdirSync(planetsDir).filter((name) => name.startsWith('m-')).length).toBe(0);
  });
});
