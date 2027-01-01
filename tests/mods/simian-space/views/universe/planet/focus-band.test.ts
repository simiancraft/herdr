import { expect, test } from 'bun:test';
import { importMod, installKitStandin } from '../../../kit-standin.ts';

await installKitStandin();
const { focusBand, isOnPage } = await importMod<
  typeof import('../../../../../../src/mods/simian-space/views/universe/planet/focus-band.ts')
>('views/universe/planet/focus-band.ts');
const { planetLayout } = await importMod<
  typeof import('../../../../../../src/mods/simian-space/views/universe/planet/layout.ts')
>('views/universe/planet/layout.ts');

const FIRST = ['jump-parent-planet', 'planet-gone-back', 'planet-terminal-p', 'orbit-moon-m'];
const SECTIONS = ['planet-context-strip:strip', 'planet-context-now'];

test('a control brings its whole section into view', () => {
  for (const [width, height] of [
    [1584, 998],
    [420, 2000],
  ] as const) {
    const layout = planetLayout({ width, height, mapHeight: 150 });
    const whole = (id: string) => {
      const band = focusBand(layout, 10_000, id);
      if (band === null) throw new Error(`${id} is on the page`);
      return band;
    };
    for (const id of FIRST) expect(whole(id)).toEqual({ top: 0, height: layout.firstHeight });
    for (const id of SECTIONS) expect(whole(id).top).toBe(layout.firstHeight);
  }
});

test('where the section is higher than the view, the end with the control is shown', () => {
  const layout = planetLayout({ width: 1584, height: 998, mapHeight: 150 });
  const view = 120;
  const strip = focusBand(layout, view, 'planet-context-strip:strip');
  const chart = focusBand(layout, view, 'planet-context-chart:plotFrame');
  const whole = focusBand(layout, 10_000, 'planet-context-chart:plotFrame');
  expect(strip).toEqual({ top: layout.firstHeight, height: view });
  expect(chart?.height).toBe(view);
  expect((chart?.top ?? 0) + view).toBe((whole?.top ?? 0) + (whole?.height ?? 0));
});

test('what does not scroll with the page moves nothing', () => {
  const layout = planetLayout({ width: 1584, height: 998, mapHeight: 150 });
  for (const id of ['mini-universe', 'nav-tree', 'planet-next']) {
    expect(isOnPage(id)).toBe(false);
    expect(focusBand(layout, 900, id)).toBeNull();
  }
  for (const id of [...FIRST, ...SECTIONS]) expect(isOnPage(id)).toBe(true);
});
