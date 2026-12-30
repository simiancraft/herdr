import { afterEach, describe, expect, test } from 'bun:test';
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  GENERATED_BODY_SIZES,
  GENERATED_MOON_PROFILES,
  type GeneratedBodyBundle,
} from '../../../../src/mods/simian-space/model/body/spec.ts';
import { herdrMock, importMod, installKitStandin, resetHerdrMock } from '../kit-standin.ts';

await installKitStandin();

interface BodyAssetStoreInstance {
  prepareForSpec(
    spec: { seed: number; biome: 'verdant' | 'arid' | 'ocean' | 'ice' | 'gas'; rings: boolean },
    yieldFn?: () => Promise<void>,
  ): Promise<GeneratedBodyBundle | null>;
  ensureStressSurface(
    spec: { seed: number; biome: 'verdant' | 'arid' | 'ocean' | 'ice' | 'gas' },
    size: number,
  ): Promise<string | null>;
}

const { GeneratedBodyAssetStore } = await importMod<{
  GeneratedBodyAssetStore: new () => BodyAssetStoreInstance;
}>('io/body-assets.ts');

const PNG_MAGIC = [137, 80, 78, 71, 13, 10, 26, 10];
let tempHome: string | null = null;

function createTempHome(): string {
  tempHome = mkdtempSync(join(tmpdir(), 'simian-body-assets-'));
  herdrMock.appHome = () => tempHome ?? '/tmp/missing';
  herdrMock.checking = () => false;
  return tempHome;
}

afterEach(() => {
  resetHerdrMock();
  if (tempHome !== null) {
    rmSync(tempHome, { recursive: true, force: true });
    tempHome = null;
  }
});

describe('GeneratedBodyAssetStore', () => {
  test('is a strict no-op when herdr.checking() returns true', async () => {
    const home = createTempHome();
    herdrMock.checking = () => true;
    const store = new GeneratedBodyAssetStore();

    const bundle = await store.prepareForSpec({ seed: 42, biome: 'verdant', rings: true });
    const stressPath = await store.ensureStressSurface({ seed: 42, biome: 'verdant' }, 32);

    expect(bundle).toBeNull();
    expect(stressPath).toBeNull();
    expect(existsSync(join(home, 'data/simian-space/bodies'))).toBe(false);
  });

  test('writes PNG layers across all sizes plus moons and orbit SVG, then serves cached bundle', async () => {
    const home = createTempHome();
    const store = new GeneratedBodyAssetStore();
    let yields = 0;

    const first = await store.prepareForSpec({ seed: 7, biome: 'arid', rings: true }, () => {
      yields += 1;
      return Promise.resolve();
    });
    expect(first).not.toBeNull();
    expect(yields).toBeGreaterThan(0);
    if (first === null) return;

    expect(first.specKey).toBe('arid_s7_0_r1_v2');
    expect(first.timings).toHaveLength(GENERATED_BODY_SIZES.length);
    expect(first.moons).toHaveLength(GENERATED_MOON_PROFILES.length);
    expect(first.orbitSpinSvg).toBe('data/simian-space/bodies/orbit-spin.svg');

    const orbitSvg = readFileSync(join(home, first.orbitSpinSvg), 'utf8');
    expect(orbitSvg).toContain('<svg');
    expect(orbitSvg).toContain('circle');

    for (const size of GENERATED_BODY_SIZES) {
      const paths = first.pixels[size];
      const surfaceBytes = readFileSync(join(home, paths.surface));
      const cumulusBytes = readFileSync(join(home, paths.cumulus));
      const overcastBytes = readFileSync(join(home, paths.overcast));
      expect([...surfaceBytes.subarray(0, 8)]).toEqual(PNG_MAGIC);
      expect([...cumulusBytes.subarray(0, 8)]).toEqual(PNG_MAGIC);
      expect([...overcastBytes.subarray(0, 8)]).toEqual(PNG_MAGIC);
      expect(paths.ringBack).not.toBeNull();
      expect(paths.ringFront).not.toBeNull();
      if (paths.ringBack !== null && paths.ringFront !== null) {
        expect([...readFileSync(join(home, paths.ringBack)).subarray(0, 8)]).toEqual(PNG_MAGIC);
        expect([...readFileSync(join(home, paths.ringFront)).subarray(0, 8)]).toEqual(PNG_MAGIC);
      }
    }

    const yieldsAfterFirst = yields;
    const second = await store.prepareForSpec({ seed: 7, biome: 'arid', rings: true }, () => {
      yields += 1;
      return Promise.resolve();
    });
    expect(second).toBe(first);
    expect(yields).toBe(yieldsAfterFirst);
  });

  test('omits ring files when rings is false and caches stress surface PNG writes', async () => {
    const home = createTempHome();
    const store = new GeneratedBodyAssetStore();

    const bundle = await store.prepareForSpec({ seed: 11, biome: 'ice', rings: false });
    expect(bundle).not.toBeNull();
    if (bundle !== null) {
      expect(bundle.pixels[32].ringBack).toBeNull();
      expect(bundle.pixels[32].ringFront).toBeNull();
    }

    const firstStress = await store.ensureStressSurface({ seed: 99, biome: 'gas' }, 32);
    expect(firstStress).toBe('data/simian-space/bodies/stress-gas-s99-32-v2.png');
    if (firstStress === null) return;

    const absStress = join(home, firstStress);
    expect([...readFileSync(absStress).subarray(0, 8)]).toEqual(PNG_MAGIC);
    const mtimeBefore = statSync(absStress).mtimeMs;

    const secondStress = await store.ensureStressSurface({ seed: 99, biome: 'gas' }, 32);
    expect(secondStress).toBe(firstStress);
    expect(statSync(absStress).mtimeMs).toBe(mtimeBefore);
  });
});
