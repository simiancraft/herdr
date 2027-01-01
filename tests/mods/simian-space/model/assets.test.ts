import { describe, expect, test } from 'bun:test';
import { existsSync, statSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  ART,
  ICONS,
  planetArtPath,
  planetThumbPath,
} from '../../../../src/mods/simian-space/model/assets.ts';

const MOD_PREFIX = 'mods/simian-space/';
const ASSETS_DIR = resolve(import.meta.dir, '../../../../src/mods/simian-space/assets');

function assertAssetExists(assetPath: string): void {
  expect(assetPath.startsWith(MOD_PREFIX)).toBe(true);
  const rel = assetPath.slice(MOD_PREFIX.length);
  const artPath = resolve(ASSETS_DIR, 'art', rel);
  const iconsPath = resolve(ASSETS_DIR, 'icons', rel);
  const fullPath = existsSync(artPath) ? artPath : iconsPath;
  expect(existsSync(fullPath), `missing asset art/${rel} or icons/${rel}`).toBe(true);
  expect(statSync(fullPath).size).toBeGreaterThan(0);
}

describe('simian-space art and icon assets', () => {
  test('every ART path exists in src/mods/simian-space/assets/{art,icons}/', () => {
    assertAssetExists(ART.sky);
    assertAssetExists(ART.galaxy);
    assertAssetExists(ART.system);
    assertAssetExists(ART.starGlow);
    assertAssetExists(ART.orbit);
    assertAssetExists(ART.orbitDashed);
    for (const p of ART.galaxyVariants) assertAssetExists(p);
    for (const p of ART.clouds) assertAssetExists(p);
    for (const p of ART.rings) assertAssetExists(p);
  });

  test('every ICONS path exists in src/mods/simian-space/assets/icons/', () => {
    for (const p of Object.values(ICONS)) {
      assertAssetExists(p);
    }
  });

  test('planetArtPath and planetThumbPath cover all 6 sprites and every file exists in assets/art/', () => {
    const artPaths = new Set<string>();
    const thumbPaths = new Set<string>();
    for (let i = 0; i < 64; i += 1) {
      artPaths.add(planetArtPath(`body-seed-${i}`));
      thumbPaths.add(planetThumbPath(`body-seed-${i}`));
    }
    expect(artPaths.size).toBe(6);
    expect(thumbPaths.size).toBe(6);
    for (const p of artPaths) assertAssetExists(p);
    for (const p of thumbPaths) assertAssetExists(p);
  });
});
