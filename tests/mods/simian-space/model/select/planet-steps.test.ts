import { expect, test } from 'bun:test';
import { buildDemoSnapshot } from '../../../../../src/mods/simian-space/model/demo.ts';
import {
  openBody,
  peersOf,
  planetSteps,
  stepPeer,
} from '../../../../../src/mods/simian-space/model/select/planet-steps.ts';
import { indexSnapshot } from '../../../../../src/mods/simian-space/model/select/snapshot-index.ts';

const index = indexSnapshot(buildDemoSnapshot(Date.UTC(2026, 0, 15, 12)));

test('steps go through the planets of a system and through sister moons, past both ends', () => {
  const families = [...index.peersBySystem.values(), ...index.moonsByParent.values()];
  const several = families.filter((family) => family.length > 1);
  expect(several.some(([first]) => first?.role === 'moon')).toBe(true);
  for (const family of several) {
    family.forEach(({ id }, at) => {
      expect(stepPeer(index, id, 1)).toBe(family[(at + 1) % family.length] ?? null);
      expect(stepPeer(index, id, -1)).toBe(family.at(at - 1) ?? null);
      expect(planetSteps(index, id)).toHaveLength(2);
    });
  }
});

test('one alone has no steps', () => {
  const alone = [...index.moonsByParent.values()].find((family) => family.length === 1)?.[0];
  if (alone === undefined) throw new Error('missing a lone moon');
  expect(planetSteps(index, alone.id)).toEqual([]);
  expect(planetSteps(index, 'nobody')).toEqual([]);
});

test('an agent that is gone keeps its place among the others, also where more of them are gone', () => {
  const family = [...index.peersBySystem.values()].find((peers) => peers.length > 2);
  if (family === undefined) throw new Error('missing a system of three');
  const order = family.map(({ id }) => id);
  for (const gone of family) {
    for (const also of [null, ...family]) {
      const left = family.filter((peer) => peer !== gone && peer !== also);
      const without = {
        ...index,
        bodyById: new Map(left.map((peer) => [peer.id, peer])),
        peersBySystem: new Map([[gone.systemId, left]]),
      };
      expect(openBody(without, gone.id)).toBeNull();
      expect(stepPeer(without, gone.id, 1)).toBeNull();

      const joined = { ...without, former: { body: gone, order } };
      expect(openBody(joined, gone.id)).toBe(gone);
      const places = peersOf(joined, gone.id).map(({ id }) => id);
      expect(places).toEqual(order.filter((id) => id === gone.id || id !== also?.id));
      const at = places.indexOf(gone.id);
      for (const delta of [-1, 1] as const)
        expect(stepPeer(joined, gone.id, delta)?.id).toBe(
          places.at((at + delta) % places.length) ?? '',
        );
    }
  }
});
