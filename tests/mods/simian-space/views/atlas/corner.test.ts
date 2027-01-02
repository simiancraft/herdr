import { expect, test } from 'bun:test';
import { importMod, installKitStandin } from '../../kit-standin.ts';

await installKitStandin();

interface Room {
  canvasWidth: number;
  canvasHeight: number;
  overlayWidth?: number;
}
const { panelSpan, stepClear } = await importMod<{
  panelSpan: (p: Room) => { right: number; w: number };
  stepClear: (
    p: Room,
    mark: { x: number; y: number; reach: number },
    name: { w: number; h: number },
    corner: { left: number; top: number },
  ) => { x: number; y: number } | null;
}>('views/atlas/corner.ts');

const room = { canvasWidth: 1000, canvasHeight: 700 };
const corner = { left: 700, top: 400 };
const name = { w: 100, h: 22 };
const at = (x: number, y: number, reach = 10) => stepClear(room, { x, y, reach }, name, corner);

test('the map steps to the left or up, whichever is shorter, and by no more than it must', () => {
  // Half of the name and the gap of 8 px reach up to the corner.
  expect(at(720, 680)).toEqual({ x: -78, y: 0 });
  // Here the name goes above, and only the thing itself and the gap are below.
  expect(at(980, 420)).toEqual({ x: 0, y: -38 });
});

test('what stands beside the corner or above it with its name moves nothing', () => {
  expect(at(642, 680)).toBeNull();
  expect(at(643, 680)).not.toBeNull();
  expect(at(980, 382)).toBeNull();
  expect(at(980, 383)).not.toBeNull();
});

test('a name that is wider than its thing counts, and a thing that is wider than its name', () => {
  expect(at(660, 680)?.x).toBe(-18);
  expect(at(660, 680, 80)?.x).toBe(-48);
});

test('what is too large for the free part goes to the middle of it', () => {
  const size = { canvasWidth: 1000, canvasHeight: 700 };
  const huge = { x: 800, y: 600, reach: 360 };
  expect(stepClear(size, huge, name, corner)).toEqual({ x: -450, y: 0 });
  const narrow = { canvasWidth: 360, canvasHeight: 700 };
  const low = { left: 70, top: 360 };
  expect(stepClear(narrow, { x: 180, y: 500, reach: 170 }, name, low)).toEqual({ x: 0, y: -320 });
});

test('the panel stands beside an inspector over the map, and under it where both have no room', () => {
  expect(panelSpan(room)).toEqual({ right: 10, w: 280 });
  expect(panelSpan({ ...room, overlayWidth: 372 })).toEqual({ right: 382, w: 280 });
  expect(panelSpan({ ...room, canvasWidth: 660, overlayWidth: 372 })).toEqual({
    right: 10,
    w: 280,
  });
  expect(panelSpan({ ...room, canvasWidth: 286 })).toEqual({ right: 10, w: 266 });
});
