import { afterEach, describe, expect, test } from 'bun:test';
import { existsSync, mkdtempSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  buildSvgLoadTestDefinitions,
  DEFAULT_SVG_PLANET_DEF,
} from '../../../../src/mods/simian-space/model/body/svg-planet-adapter.ts';
import { herdrMock, importMod, installKitStandin, resetHerdrMock } from '../kit-standin.ts';

await installKitStandin();

const { SvgPlanetAssetStore } = await importMod<{
  SvgPlanetAssetStore: new () => {
    prepareHeroPlanets: (def: typeof DEFAULT_SVG_PLANET_DEF) => Promise<Record<
      256 | 96 | 32,
      {
        readonly path: string;
        readonly bytes: number;
        readonly generateMs: number;
        readonly written: boolean;
      }
    > | null>;
    prepareLoadTestPlanets: (
      defs: readonly (typeof DEFAULT_SVG_PLANET_DEF)[],
      size: 256 | 96 | 32,
    ) => Promise<{
      readonly entries: readonly { readonly path: string }[];
      readonly fileCount: number;
      readonly totalBytes: number;
      readonly totalGenerateMs: number;
    } | null>;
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
  test('writes one SVG per (definition, size) and never rewrites an unchanged still planet', async () => {
    const home = mkdtempSync(join(tmpdir(), 'simian-svg-planets-'));
    tempDirs.push(home);
    herdrMock.checking = () => false;
    herdrMock.appHome = () => home;

    const store1 = new SvgPlanetAssetStore();
    const first = await store1.prepareHeroPlanets(DEFAULT_SVG_PLANET_DEF);
    expect(first).not.toBeNull();
    if (first === null) return;

    const firstMtimes = new Map<number, number>();
    for (const size of [256, 96, 32] as const) {
      expect(first[size].written).toBe(true);
      expect(first[size].path).toBe(`data/simian-space/planets/pelagos-v1-${size}.svg`);
      const diskPath = join(home, first[size].path);
      expect(existsSync(diskPath)).toBe(true);
      const st = statSync(diskPath);
      expect(st.size).toBe(first[size].bytes);
      firstMtimes.set(size, st.mtimeMs);
    }

    // Repeated preparation of the same still planet returns the cached entry without rewriting disk.
    const second = await store1.prepareHeroPlanets(DEFAULT_SVG_PLANET_DEF);
    expect(second).not.toBeNull();
    if (second === null) return;
    for (const size of [256, 96, 32] as const) {
      expect(statSync(join(home, second[size].path)).mtimeMs).toBe(firstMtimes.get(size) ?? -1);
    }

    // Load test deduplicates backing files by (definition, size) while returning all 200 entries.
    const load200 = await store1.prepareLoadTestPlanets(buildSvgLoadTestDefinitions(200), 32);
    expect(load200).not.toBeNull();
    expect(load200?.entries.length).toBe(200);
    expect(load200?.fileCount).toBe(1);
    expect(load200?.totalBytes).toBe(first[32].bytes);
    expect(statSync(join(home, first[32].path)).mtimeMs).toBe(firstMtimes.get(32) ?? -1);
  });
});
