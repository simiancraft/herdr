import { expect, test } from 'bun:test';
import {
  type AgentPlace,
  placesOf,
  rootOfPlace,
} from '../../../../src/mods/simian-space/model/agent-places.ts';
import { buildDemoSnapshot } from '../../../../src/mods/simian-space/model/demo.ts';
import { indexSnapshot } from '../../../../src/mods/simian-space/model/select/snapshot-index.ts';

const index = indexSnapshot(buildDemoSnapshot(120000));

test('without a held order every running agent has its place', () => {
  expect(placesOf(index)).toEqual(index.orderedBodies.map((body) => ({ id: body.id, body })));
});

test('a held order names its own places, and an ended helper still belongs to its planet', () => {
  const ended = { name: 'Gone', rootPlanetId: 'planet-arch' };
  const places: AgentPlace[] = [{ id: 'gone', body: null, ended }, ...placesOf(index)];
  expect(placesOf({ ...index, places })).toBe(places);
  expect(rootOfPlace(places, 'gone')).toBe('planet-arch');
  expect(rootOfPlace(places, 'moon-schema')).toBe(
    index.bodyById.get('moon-schema')?.rootPlanetId ?? 'missing',
  );
  expect(rootOfPlace(places, 'never')).toBeNull();
});
