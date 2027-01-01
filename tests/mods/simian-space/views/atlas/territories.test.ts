import { expect, test } from 'bun:test';
import { buildDemoSnapshot } from '../../../../../src/mods/simian-space/model/demo.ts';
import { border } from '../../../../../src/mods/simian-space/views/atlas/hulls.ts';
import {
  AtlasPositions,
  type Point,
} from '../../../../../src/mods/simian-space/views/atlas/positions.ts';

const snapshot = buildDemoSnapshot(1760000000000);
function fleet(groups: readonly (readonly number[])[]) {
  const machine = snapshot.machines[0],
    system = snapshot.systems[0],
    planet = snapshot.bodies[0];
  if (!(machine && system && planet)) throw new Error('Missing fixture');
  const machines = groups.map((counts, i) => ({
    ...machine,
    totalAgents: counts.reduce((a, b) => a + b, 0),
    id: `mist${i}`,
    systemIds: counts.map((_, j) => `sky${i}-${j}`),
  }));
  const systems = groups.flatMap((counts, i) =>
    counts.map((count, j) => {
      const id = `sky${i}-${j}`;
      return {
        ...system,
        id,
        machineId: `mist${i}`,
        moonCount: 0,
        planetIds: Array.from({ length: count }, (_, k) => `${id}-${k}`),
      };
    }),
  );
  const bodies = systems.flatMap((s) =>
    s.planetIds.map((id) => ({
      ...planet,
      id,
      rootPlanetId: id,
      moonIds: [],
      machineId: s.machineId,
      placedMachineId: s.machineId,
      systemId: s.id,
    })),
  );
  return { ...snapshot, machines, systems, bodies, attentionQueue: [] };
}

// Independent of the placement solver. Check crossings and containment.
function intersect(a: Point[], b: Point[]) {
  const edges = (poly: Point[]) =>
    poly.map((p, i) => [p, poly[(i + 1) % poly.length] ?? p] as const);
  const side = (from: Point, to: Point, c: Point) =>
    (to.x - from.x) * (c.y - from.y) - (to.y - from.y) * (c.x - from.x);
  const inside = (poly: Point[], p: Point) => edges(poly).every(([v, w]) => side(v, w, p) >= 0);
  if (a.some((p) => inside(b, p)) || b.some((p) => inside(a, p))) return true;
  return edges(a).some(([p, q]) =>
    edges(b).some(
      ([r, s]) => side(p, q, r) * side(p, q, s) < 0 && side(r, s, p) * side(r, s, q) < 0,
    ),
  );
}
test('padded territories stay separate for seeded crews and are stable across status updates and restarts', () => {
  let seed = 42;
  const random = (n: number) => {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    return seed % n;
  };
  for (const count of [1, 14, 45])
    for (let sample = 0; sample < 12; sample++) {
      const groups = Array.from({ length: sample === 0 ? 1 : 2 + random(5) }, () =>
        Array.from({ length: 1 + random(4) }, () => 0),
      );
      for (let i = 0; i < count; i++) {
        const row = groups[random(groups.length)];
        if (row) {
          const j = random(row.length);
          row[j] = (row[j] ?? 0) + 1;
        }
      }
      const crew = fleet(groups);
      const map = new AtlasPositions();
      map.prepare(crew);
      const hosts = Array.from(map.sites.values()).filter((n) => n.parentKey === null);
      for (const [i, host] of hosts.entries()) {
        for (const peer of hosts.slice(i + 1)) {
          expect(intersect(border(host, map.maxPadding), border(peer, map.maxPadding))).toBe(false);
        }
        for (const s of host.children)
          for (const other of host.children)
            if (s !== other)
              expect(Math.hypot(s.x - other.x, s.y - other.y)).toBeGreaterThanOrEqual(
                s.extent + other.extent,
              );
      }
      const positions = (m: AtlasPositions) =>
        Array.from(m.sites.values(), (s) => [s.key, s.x, s.y]).sort();
      const original = positions(map);
      for (const body of crew.bodies) body.status = 'idle';
      crew.bodies.reverse();
      crew.machines.reverse();
      crew.systems.reverse();
      expect(map.prepare(crew)).toBe(false);
      expect(positions(map)).toEqual(original);
      const restart = new AtlasPositions();
      restart.prepare(crew);
      expect(positions(restart)).toEqual(original);
    }
});

test('departures keep system anchors and lanes, and a new first-sorting agent cannot take a live lane', () => {
  const map = new AtlasPositions();
  const crew = fleet([[4, 2, 6]]);
  map.prepare(crew);
  const before = new Map(Array.from(map.sites, ([key, s]) => [key, [s.x, s.y, s.lane]]));
  const next = fleet([[4, 1, 6]]);
  map.prepare(next);
  for (const [id, s] of map.sites) expect([s.x, s.y, s.lane]).toEqual(before.get(id) ?? []);
  const changed = crew.bodies.find((b) => b.id === 'sky0-1-1');
  if (!changed) throw new Error('missing test body');
  changed.id = 'alpha';
  map.prepare(crew);
  for (const [id, s] of map.sites)
    if (id !== 'world/alpha') expect([s.x, s.y, s.lane]).toEqual(before.get(id) ?? []);
});

test('a growing orbit in a crowded system keeps neighboring stars nearby', () => {
  const map = new AtlasPositions();
  map.prepare(fleet([[8, 5, 1, 9, 9]]));
  const before = map.sites;
  const span = Math.max(map.bounds.width, map.bounds.height);
  map.prepare(fleet([[8, 5, 2, 9, 9]]));
  for (const [key, s] of before) {
    const next = map.sites.get(key);
    if (!next) throw new Error('lost anchor');
    expect(Math.hypot(s.x - next.x, s.y - next.y)).toBeLessThan(span / 10);
  }
});

test('only a return with more than 50 percent excess area warrants a fresh layout', () => {
  const map = new AtlasPositions();
  const small = fleet([[1]]);
  map.prepare(fleet([[35]]));
  const before = { ...map.bounds };
  map.prepare(small);
  expect(map.bounds).toEqual(before);
  const fresh = map.compactAlternative(small);
  if (!fresh) throw new Error('Expected a smaller map');
  expect(fresh.bounds.width).toBeLessThan(before.width);
  expect(fresh.compactAlternative(small)).toBeNull();
  map.bounds = { ...fresh.bounds, width: fresh.bounds.width * 1.5 };
  expect(map.compactAlternative(small)).toBeNull();
  map.bounds.width++;
  expect(map.compactAlternative(small)).not.toBeNull();
});
