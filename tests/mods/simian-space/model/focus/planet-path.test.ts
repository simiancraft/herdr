import { expect, test } from 'bun:test';
import { planetStops } from '../../../../../src/mods/simian-space/model/focus/planet-path.ts';
import { indexSnapshot } from '../../../../../src/mods/simian-space/model/select/snapshot-index.ts';
import type { SimianSpaceSnapshot } from '../../../../../src/mods/simian-space/model/types.ts';
import { crowdedSystem } from '../../views/universe/band/crowded.ts';

const { snapshot, systemId, planets } = crowdedSystem(Date.UTC(2026, 0, 15, 12), 2, 4);
const PLANET = 'planet:sample-0';
const machineId = planets[0]?.machineId ?? null;

const stops = (planetId: string, given: SimianSpaceSnapshot = snapshot) =>
  planetStops({
    snapshot: given,
    index: indexSnapshot(given),
    planetId,
    systemId,
    machineId,
    replayEventId: null,
  }).map(({ id, members }) => ({ id, members: members.map((member) => member.id) }));

test('the buttons come before the moons, and a moon leads back to its planet first', () => {
  const [actions, moons, ...more] = stops(PLANET);
  expect(actions).toEqual({
    id: 'planet:actions',
    members: ['terminal', 'focus', 'pin'].map((name) => `planet-${name}-${PLANET}`),
  });
  expect(moons?.id).toBe('planet:moons');
  expect(moons?.members.toSorted()).toEqual([
    'orbit-moon-moon:sample-0',
    'orbit-moon-moon:sample-2',
  ]);
  expect(more).toEqual([]);
  expect(stops('moon:sample-0').map(({ id }) => id)).toEqual(['planet:place', 'planet:actions']);
});

test('a moon that waits for a person has the first place among them', () => {
  const asks = {
    ...snapshot,
    bodies: snapshot.bodies.map((body) =>
      body.id === 'moon:sample-2' ? { ...body, status: 'blocked' as const } : body,
    ),
  };
  expect(stops(PLANET, asks)[1]?.members.slice(0, 2)).toEqual([
    `moon-request-${PLANET}`,
    'orbit-moon-moon:sample-2',
  ]);
});

test('an agent that is gone leaves the way to its system, its machine, or the universe', () => {
  expect(stops('planet:gone')).toEqual([{ id: 'planet:place', members: ['planet-gone-back'] }]);
  const target = (given: SimianSpaceSnapshot) =>
    planetStops({
      snapshot: given,
      index: indexSnapshot(given),
      planetId: 'planet:gone',
      systemId,
      machineId,
      replayEventId: null,
    })[0]?.members[0]?.target;
  expect(target(snapshot)).toEqual({ kind: 'crumb-system', systemId });
  const empty = { ...snapshot, systems: [], bodies: [] };
  expect(target(empty)).toMatchObject({ kind: 'crumb-machine', machineId });
  expect(target({ ...empty, machines: [] })).toEqual({ kind: 'crumb-all' });
});
