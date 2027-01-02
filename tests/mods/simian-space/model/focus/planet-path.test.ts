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

test('Zoom is explicit, the way back is local, and ended moons leave no active actions', () => {
  const inspectedMoonId = 'moon:sample-0';
  const forMoon = (id: string) =>
    planetStops({
      snapshot,
      index: indexSnapshot(snapshot),
      planetId: PLANET,
      systemId,
      machineId,
      replayEventId: null,
      inspectedMoonId: id,
    }).flatMap((stop) => stop.members);
  const live = forMoon(inspectedMoonId);
  expect(live.find((m) => m.id === 'jump-parent-planet')?.target).toEqual({
    kind: 'body',
    bodyId: PLANET,
  });
  expect(live.find((m) => m.id === 'planet-zoom')?.target).toEqual({
    kind: 'open-body',
    bodyId: inspectedMoonId,
  });
  expect(live.filter((m) => m.target.kind === 'agent-action').map((m) => m.target)).toEqual(
    (['terminal', 'focus', 'pin'] as const).map((action) => ({
      kind: 'agent-action',
      action,
      bodyId: inspectedMoonId,
    })),
  );
  const gone = forMoon('missing');
  expect(gone.some((m) => m.target.kind === 'agent-action' || m.id === 'planet-zoom')).toBe(false);
  expect(gone.some((m) => m.id === 'jump-parent-planet')).toBe(true);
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
