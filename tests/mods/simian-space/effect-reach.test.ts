import { expect, test } from 'bun:test';
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  makePlaceGas,
  makeSky,
} from '../../../src/lib/simian-herdr-ui/components/galactic-backdrop/skies.ts';
import {
  generateHostPlanetSvg,
  generateHostTurningFrameSvg,
} from '../../../src/mods/simian-space/model/body/svg-planet-adapter.ts';
import { worldFor } from '../../../src/mods/simian-space/model/body/world-for.ts';
import { effectReach } from './effect-reach.ts';
import { herdrMock, importMod, installKitStandin, resetHerdrMock } from './kit-standin.ts';

await installKitStandin();
const { PlaceSkyStore } = await importMod<{
  PlaceSkyStore: new () => {
    forFactoryPreviewSlot(slot: number, current: () => boolean): Promise<string | null>;
  };
}>('io/place-skies.ts');

const SHIPPED = join(import.meta.dir, '../../../mods/simian-space/mods/simian-space');
const region = (viewBox: string, x: number, width: number, more = '') =>
  `<svg viewBox="${viewBox}"><filter id="f" filterUnits="userSpaceOnUse" x="${x}" y="0" width="${width}" height="100"><feDisplacementMap/></filter><g filter="url(#f)"${more}/></svg>`;

test('the reach is measured from each edge, and what the numbers do not tell counts as endless', () => {
  expect(effectReach('<svg viewBox="0 0 9 9"><filter id="a"></filter></svg>')).toBeNull();
  expect(effectReach(region('0 0 100 100', 0, 100))).toBe(0);
  // Seen in Herdr 0.1.21: 2 is drawn, and half a pixel more closes the app, on either side.
  expect(effectReach(region('0 0 100 100', -200, 300))).toBe(2);
  expect(effectReach(region('0 0 100 100', 0, 300.5))).toBe(2.005);
  // The piece of a sky that closed the app.
  expect(effectReach(region('-64 0 492 100', -128, 1712))).toBeGreaterThan(2);
  const moved = region('0 0 100 100', 0, 100, ' transform="scale(9)"');
  expect(effectReach(moved)).toBe(Number.POSITIVE_INFINITY);
  const inherited = region('0 0 100 100', 0, 100).replace('filterUnits="userSpaceOnUse" ', '');
  expect(effectReach(inherited)).toBe(Number.POSITIVE_INFINITY);
});

test('no picture the mod ships or draws comes near the reach that closes the app', () => {
  const skies = (['cygnus', 'cinder'] as const).flatMap((scene) => [
    makeSky(scene),
    makeSky(scene, { layer: 'backdrop-base', renderWidth: 728, renderHeight: 408 }),
  ]);
  const places = (['machine', 'system', 'factory'] as const).flatMap((kind) =>
    [0, 1, 2, 3].map((n) =>
      makePlaceGas({
        kind,
        seed: 977 * (n + 1),
        palette: n,
        quadrant: n,
        orientation: 3 - n,
        density: 400,
        offset: n > 1,
      }),
    ),
  );
  const paths = {
    surface: 's.png',
    water: 'w.png',
    clouds: 'c.png',
    highClouds: 'h.png',
    map: 'm.png',
    light: 'l.png',
    air: 'a.png',
    glint: 'g.png',
  };
  const planets = [1, 2, 3, 4, 5, 6].flatMap((seed) => {
    const world = { key: 'a', label: 'A', world: 'ocean', planet: worldFor(seed) } as const;
    return ([256, 96, 32] as const).flatMap((size) => [
      generateHostPlanetSvg(world, size).svg,
      generateHostPlanetSvg(world, size, 5).svg,
      generateHostTurningFrameSvg(world, 0.3, size, paths).svg,
    ]);
  });
  for (const svg of [...skies, ...places, ...planets]) {
    const reach = effectReach(svg);
    expect(reach).not.toBeNull();
    expect(reach ?? 0).toBeLessThan(0.5);
  }

  const shipped = readdirSync(SHIPPED).filter((file) => file.endsWith('.svg'));
  const reaches = shipped.map((file) => effectReach(readFileSync(join(SHIPPED, file), 'utf8')));
  expect(reaches.filter((reach) => reach !== null).length).toBeGreaterThan(0);
  expect(Math.max(...reaches.map((reach) => reach ?? 0))).toBeLessThan(0.5);
});

test('the brighter strips of the factories stay as far inside', async () => {
  const home = mkdtempSync(join(tmpdir(), 'effect-reach-'));
  const written: string[] = [];
  herdrMock.appHome = () => home;
  herdrMock.checking = () => false;
  herdrMock.readTextFile = () => Promise.resolve(null);
  herdrMock.writeTextFile = (_path: string, text: string) => {
    // A new file begins empty; only the full text is a picture.
    if (text !== '') written.push(text);
    return Promise.resolve(null);
  };
  try {
    const store = new PlaceSkyStore();
    for (let slot = 0; slot < 16; slot++) await store.forFactoryPreviewSlot(slot, () => true);
    expect(written).toHaveLength(16);
    for (const svg of written) expect(effectReach(svg) ?? 9).toBeLessThan(0.5);
  } finally {
    resetHerdrMock();
    rmSync(home, { recursive: true, force: true });
  }
});
