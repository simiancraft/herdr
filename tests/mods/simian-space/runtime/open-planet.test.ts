import { expect, test } from 'bun:test';
import { navigate } from '../../../../src/mods/simian-space/model/nav/reduce.ts';
import { createInitialNavState } from '../../../../src/mods/simian-space/model/nav/state.ts';
import { openBody } from '../../../../src/mods/simian-space/model/select/planet-steps.ts';
import { indexSnapshot } from '../../../../src/mods/simian-space/model/select/snapshot-index.ts';
import { OpenPlanet } from '../../../../src/mods/simian-space/runtime/open-planet.ts';
import { crowdedSystem } from '../views/universe/band/crowded.ts';

const { snapshot, index, planets } = crowdedSystem(Date.UTC(2026, 0, 15, 12), 3, 0);
const [first, second, third] = planets.map(({ id }) => id);
if (first === undefined || second === undefined || third === undefined) {
  throw new Error('the system has three planets');
}
const without = (...gone: readonly string[]) => {
  const left = { ...snapshot, bodies: snapshot.bodies.filter(({ id }) => !gone.includes(id)) };
  return { snapshot: left, index: indexSnapshot(left) };
};

test('the steps of an open screen lead on from the place of an agent that ended', () => {
  const open = new OpenPlanet();
  expect(open.join(index, second)).toBe(index);
  const gone = without(second);
  const joined = open.join(gone.index, second);
  expect(joined.bodyById.has(second)).toBe(false);
  expect(openBody(joined, second)?.label).toBe('Sample 2');

  const start = createInitialNavState({
    demo: false,
    initialTab: 'universe',
    initialScale: null,
  });
  const at = navigate(start, { type: 'zoom-body', bodyId: second }, snapshot, index);
  for (const [delta, next] of [
    [1, third],
    [-1, first],
  ] as const) {
    const { camera } = navigate(at, { type: 'step-peer', delta }, gone.snapshot, joined);
    expect(camera).toMatchObject({ bodyId: next });
  }
});

test('the same snapshot gives the same index, and another screen forgets the agent', () => {
  const open = new OpenPlanet();
  open.join(index, second);
  const gone = without(second);
  const joined = open.join(gone.index, second);
  expect(open.join(gone.index, second)).toBe(joined);
  const later = without(second, third);
  expect(open.join(later.index, second)).not.toBe(joined);
  expect(open.join(later.index, second).former?.order).toEqual([first, second, third]);

  // It came back, and then ended for good.
  expect(open.join(index, second)).toBe(index);
  expect(open.join(gone.index, second).former).toBeDefined();
  expect(open.join(gone.index, null)).toBe(gone.index);
  expect(open.join(gone.index, second)).toBe(gone.index);
});
