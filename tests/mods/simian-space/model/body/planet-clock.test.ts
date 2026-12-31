import { expect, test } from 'bun:test';
import { PlanetClock } from '../../../../../src/mods/simian-space/model/body/planet-clock.ts';

test('one uniform turn per period through both sides of each wrap', () => {
  const clock = new PlanetClock();
  for (const period of [60, 30, 15, 7.5]) {
    clock.reset(834, period);
    let previous = clock.phase(834);
    let turns = 0;
    for (let i = 1; i <= 2880; i++) {
      const phase = clock.phase(834 + (i * period * 1000) / 1440);
      const delta = (phase - previous + 1) % 1;
      expect(delta).toBeCloseTo(1 / 1440, 10);
      turns += delta;
      previous = phase;
    }
    expect(turns).toBeCloseTo(2, 10);
    expect(previous).toBe(0);
  }
});

test('changing speed and skipping a late tick preserve the same phase anchor', () => {
  const clock = new PlanetClock();
  clock.reset(100, 60);
  clock.setPeriod(45100, 15);
  expect(clock.phase(45100)).toBe(0.75);
  expect(clock.phase(48850)).toBe(0);
  expect(clock.phase(52600)).toBe(0.25);
});

test('timer jitter, pauses, and late frames keep the rotation on its time grid', () => {
  const clock = new PlanetClock();
  clock.reset(1000, 60);
  let last = -1;
  const samples: number[] = [];
  expect(clock.sample(1275, 24, -1)).toBe(1000);
  for (const now of [1001, 1030, 1045, 1098, 1131, 1200, 1220]) {
    const due = clock.sample(now, 24, last);
    if (due === null) continue;
    samples.push(Math.round(clock.phase(due) * 1440));
    last = due;
  }
  expect(samples).toEqual([0, 1, 2, 3, 4, 5]);
  expect(clock.sample(1502, 24, last)).toBe(1500);
  clock.reset(7000, 60, 0.75);
  expect(clock.phase(7000)).toBe(0.75);
  expect(clock.phase(22000)).toBe(0);
});
