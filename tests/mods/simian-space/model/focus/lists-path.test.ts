import { expect, test } from 'bun:test';
import { buildDemoSnapshot } from '../../../../../src/mods/simian-space/model/demo.ts';
import { buildAgentsRosterStop } from '../../../../../src/mods/simian-space/model/focus/lists-path.ts';
import { indexSnapshot } from '../../../../../src/mods/simian-space/model/select/snapshot-index.ts';

const index = indexSnapshot(buildDemoSnapshot(120000));
const [one, two] = index.orderedBodies;
if (!(one && two)) throw new Error('Missing demo bodies');

test('an ended agent stays a stop at its place that opens nothing', () => {
  const places = [
    { id: one.id, body: one },
    { id: 'gone', body: null, ended: { name: 'Gone', rootPlanetId: 'gone' } },
    { id: two.id, body: two },
  ];
  const held = { ...index, places };
  const rows = buildAgentsRosterStop(held, 1280, 900, 'list')?.members;
  expect(
    rows?.map(({ id, disabled, scrollIndex }) => [id, disabled === true, scrollIndex]),
  ).toEqual([
    [one.id, false, 0],
    ['gone', true, 1],
    [two.id, false, 2],
  ]);
  expect(rows?.[1]?.hint).toBe('Gone · Ended');
  const tiles = buildAgentsRosterStop(held, 700, 900, 'tiles')?.members;
  expect(tiles?.map(({ grid }) => grid)).toEqual([
    { col: 0, row: 0 },
    { col: 1, row: 0 },
    { col: 0, row: 1 },
  ]);
});
