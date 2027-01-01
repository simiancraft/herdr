import { expect, test } from 'bun:test';
import { MoonRings } from '../../../../../src/mods/simian-space/model/body/moon-rings.ts';
import { OrbitPhases } from '../../../../../src/mods/simian-space/model/body/orbit-rate.ts';
import { buildDemoSnapshot } from '../../../../../src/mods/simian-space/model/demo.ts';

const demo = buildDemoSnapshot(1760000000000);
const parent = demo.bodies.find((b) => b.id === 'planet-design');
if (!parent) throw new Error('Missing Designer');
const planet = { ...parent, modelName: 'Fable' };
const helpers = Array.from({ length: 6 }, (_, i) => ({
  ...planet,
  role: 'moon' as const,
  createdMs: i,
  id: `helper-${i}`,
  status: 'working' as const,
}));

test('one to six moons have disjoint paths at both frame extremes', () => {
  for (const width of [92, 572])
    for (let n = 1; n <= 6; n++) {
      const { diameter, rings } = new MoonRings().layout(planet, helpers.slice(0, n), width);
      expect(rings).toHaveLength(Math.min(width === 92 ? 3 : 6, n));
      let last = 0,
        size = 0;
      for (const ring of rings) {
        expect(ring.radius).toBeGreaterThan((diameter + ring.size) / 2);
        expect(ring.radius + ring.size / 2).toBeLessThanOrEqual(width / 2);
        expect(ring.radius - last).toBeGreaterThanOrEqual(Math.max(ring.size, size));
        last = ring.radius;
        size = ring.size;
      }
    }
});
test('a vacant lane is reused without shifting survivors or changing their phase', () => {
  const lanes = new MoonRings();
  const layout = (indices: number[]) =>
    lanes.layout(planet, helpers.filter((_, i) => indices.includes(i)).reverse(), 240).rings;
  const original = layout([1, 2, 3]);
  expect(layout([1, 3])).toEqual(original.filter((_, i) => i !== 1));
  const next = layout([0, 1, 3]);
  expect(next[0]).toEqual(original[0]);
  expect(next[1]?.moon.id).toBe('helper-0');
  expect(next[2]).toEqual(original[2]);
});
test('blocked and failed helpers stay visible before workers on a narrow card', () => {
  const moons = helpers.map((b, i) => ({
    ...b,
    status: i === 4 ? ('blocked' as const) : i === 5 ? ('error' as const) : b.status,
  }));
  expect(new MoonRings().layout(planet, moons, 92).rings.map((r) => r.moon.id)).toEqual([
    'helper-0',
    'helper-4',
    'helper-5',
  ]);
});
test('sparse frames still advance and the fastest visible orbit sets the interval', () => {
  const phases = new OrbitPhases();
  const slow = { id: 'slow', status: 'working' as const };
  phases.phase(slow, 0, true, 35);
  expect(phases.stepMs).toBe(1000);
  expect(phases.phase(slow, 1000, true, 35)).toBeCloseTo(Math.PI / 45);
  phases.phase(slow, 1000, true, 70);
  expect(phases.stepMs).toBe(610);
  phases.phase(slow, 1000, true, 2000);
  expect(phases.stepMs).toBe(33);
  phases.begin();
  phases.phase(slow, 1000, false, 70);
  expect(phases.moving).toBe(false);
});

test('six rings shrink back to one only after returning to a system or planet', () => {
  for (const camera of [
    { tab: 'universe', scale: 'system', machineId: null, systemId: planet.systemId },
    {
      tab: 'universe',
      scale: 'planet',
      machineId: null,
      systemId: planet.systemId,
      bodyId: planet.id,
    },
  ] as const) {
    const lanes = new MoonRings();
    lanes.visit(camera);
    const full = lanes.layout(planet, helpers, 260);
    const last = helpers.slice(-1);
    lanes.visit({ ...camera });
    const same = lanes.layout(planet, last, 260);
    expect(same.diameter).toBe(full.diameter);
    expect(same.rings[0]).toEqual(full.rings.at(-1));
    lanes.visit({ tab: 'tree' });
    lanes.visit(camera);
    const reopened = lanes.layout(planet, last, 260);
    expect(reopened).toEqual(new MoonRings().layout(planet, last, 260));
    expect(reopened.diameter).toBeGreaterThan(same.diameter);
  }
});

test('a planet’s own screen keeps the planet in place and every moon clear of it', () => {
  for (const frame of [220, 265, 710, 866])
    for (let n = 0; n <= 6; n++) {
      const { diameter, rings } = new MoonRings().around(planet, helpers.slice(0, n), frame);
      expect(diameter).toBe(new MoonRings().around(planet, [], frame).diameter);
      expect(rings).toHaveLength(Math.min(frame === 220 ? 2 : frame === 265 ? 4 : 6, n));
      let last = 0;
      for (const ring of rings) {
        // What is seen of a body is a little smaller than its picture.
        expect(ring.size * 0.93).toBeGreaterThanOrEqual(frame >= 710 ? 28 : 20);
        expect(ring.radius).toBeGreaterThanOrEqual((diameter + ring.size) / 2);
        expect(ring.radius + ring.size / 2).toBeLessThanOrEqual(frame / 2);
        if (last > 0) expect(ring.radius - last).toBeGreaterThanOrEqual(6);
        last = ring.radius;
      }
    }
});
