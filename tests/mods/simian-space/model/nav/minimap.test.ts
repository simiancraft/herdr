import { expect, test } from 'bun:test';
import {
  destination,
  footprint,
  projection,
} from '../../../../../src/mods/simian-space/model/nav/minimap.ts';

const map = projection({ x: -500, y: -300, width: 1000, height: 600 }, 184, 104);
const fit = { x: 500, y: 300, zoom: 0.8, fitZoom: 0.8 };
test('fit shows all territory, then a first jump zooms and a second pans', () => {
  const full = footprint(map, fit, 1000, 600);
  expect(full.width).toBeGreaterThanOrEqual(map.width - 1);
  const first = destination(fit, 1000, 600, { x: 200, y: 100 }, 0);
  const second = destination({ ...fit, ...first }, 1000, 600, { x: -200, y: -100 }, 0);
  expect(first.zoom).toBeGreaterThan(fit.zoom);
  expect(second.zoom).toBe(first.zoom);
  const a = footprint(map, { ...fit, ...first }, 1000, 600);
  const b = footprint(map, { ...fit, ...second }, 1000, 600);
  expect(a.width).toBeLessThan(full.width);
  expect(a.x).toBeGreaterThan(b.x);
  expect(a.y).toBeGreaterThan(b.y);
  expect(a.x + a.width / 2).toBeCloseTo(map.point({ x: 200, y: 100 }).x);
});
test('Tree and details use the same anchor and keep even edge footprints on the map', () => {
  const anchor = map.point({ x: 500, y: 300 });
  const tree = destination(fit, 500, 500, anchor, 0.48);
  const view = footprint(map, { ...fit, ...tree }, 500, 500, anchor);
  const moon = footprint(map, fit, 500, 500, anchor, 0.14);
  expect(moon.width).toBeLessThan(view.width);
  expect(moon.x + moon.width).toBeLessThanOrEqual(map.width);
  expect(moon.y + moon.height).toBeLessThanOrEqual(map.height);
});
test('a point of the picture leads to the place on the map that is drawn there', () => {
  for (const place of [
    { x: 200, y: 100 },
    { x: -480, y: 290 },
  ]) {
    const back = map.world(map.point(place));
    expect(back.x).toBeCloseTo(place.x);
    expect(back.y).toBeCloseTo(place.y);
  }
});
