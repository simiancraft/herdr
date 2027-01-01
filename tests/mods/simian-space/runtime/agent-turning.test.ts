import { expect, test } from 'bun:test';
import { importMod, installKitStandin } from '../kit-standin.ts';
import { until } from '../settle.ts';

await installKitStandin();
const { AgentTurning } = await importMod<{
  AgentTurning: new (
    store: unknown,
    clock?: () => number,
  ) => {
    begin: (enabled: boolean) => void;
    still(id: string, drawn: number): string | undefined;
    prune(keep: (id: string) => boolean): void;
    demand: (
      def: unknown,
      size: number,
      working: boolean,
      bodyId?: string,
      selected?: boolean,
    ) => { path?: string; pending: string[]; loaded: (path: string) => void };
    start: (cx: unknown) => void;
    close: () => void;
  };
}>('runtime/agent-turning.ts');

test('one timer shares matching streams and stops requests when disabled', async () => {
  let tick: (() => void) | undefined;
  let timers = 0;
  const periods: number[] = [];
  let writes = 0;
  const deleted: string[] = [];
  let now = 1000;
  const tasks: Promise<unknown>[] = [];
  const cx = {
    timer: {
      every: (ms: number, fn: (cx: unknown) => void) => {
        timers++;
        periods.push(ms);
        tick = () => fn(cx);
        return { cancel: () => {} };
      },
    },
    notify: () => {},
    spawn: (fn: (cx: unknown) => Promise<unknown>) => {
      tasks.push(fn(cx));
    },
    sleep: () => Promise.resolve(),
  };
  const store = {
    probeBakedTextures: () => Promise.resolve({ surface: 's', water: 'w', clouds: 'c' }),
    probeBakedSphere: () => Promise.resolve({ map: 'm' }),
    writeTurningFrame: () => {
      writes++;
      return Promise.resolve({ path: `frame-${writes}`, generateMs: 1, writeMs: 1, bytes: 1 });
    },
    unlinkTurningFrame: (path: string) => {
      deleted.push(path);
    },
  };
  const driver = new AgentTurning(store, () => now);
  try {
    const def = { key: 'test', world: 'ocean', label: 'Test' };
    driver.start(cx);
    driver.start(cx);
    driver.begin(true);
    driver.demand(def, 96, true);
    driver.demand(def, 97, true);
    tick?.();
    await Promise.all(tasks);
    now += 100;
    tick?.();
    await Promise.all(tasks);
    expect(timers).toBe(2);
    expect(writes).toBe(1);
    const view = driver.demand(def, 96, true);
    expect(view.path).toBeUndefined();
    view.loaded('frame-1');
    now += 100;
    tick?.();
    await Promise.all(tasks);
    expect(driver.demand(def, 96, true).path).toBe('frame-1');
    expect(driver.demand(def, 96, false, 'idle-twin').path).toBeUndefined();
    driver.begin(true);
    driver.demand(def, 96, false);
    const twin = driver.demand(def, 96, true, 'working-twin');
    twin.loaded('frame-2');
    now += 100;
    tick?.();
    await Promise.all(tasks);
    expect(driver.demand(def, 96, false).path).toBe('frame-1');
    expect(driver.demand(def, 96, true, 'working-twin').path).toBe('frame-2');
    expect(deleted).not.toContain('frame-1');
    driver.begin(false);
    driver.demand(def, 96, false);
    const before = writes;
    now += 1000;
    tick?.();
    await Promise.all(tasks);
    expect(writes).toBe(before);
    expect(driver.demand(def, 96, false).path).toBe('frame-1');
    expect(periods.at(-1)).toBe(250);
    // A different screen requests no bodies. Both twins keep their own longitude.
    driver.begin(false);
    now += 1000;
    tick?.();
    await Promise.all(tasks);
    expect(driver.still(def.key, 128)).toBe('frame-1');
    expect(driver.still(def.key, 129)).toBeUndefined();
    expect(driver.still('working-twin', 32)).toBe('frame-2');
    driver.begin(true);
    expect(driver.demand(def, 96, false).path).toBe('frame-1');
    expect(driver.demand(def, 96, true, 'working-twin').path).toBe('frame-2');
    expect(driver.demand({ ...def, key: 'cloud-change' }, 96, false, def.key).path).toBeUndefined();
    driver.prune(() => false);
    now += 100;
    tick?.();
    expect(driver.still('working-twin', 32)).toBeUndefined();
    expect(deleted).toContain('frame-1');
    expect(deleted).toContain('frame-2');
  } finally {
    driver.close();
  }
});

test('failed preparation rests until the screen is opened again', async () => {
  let tick: (() => void) | undefined;
  let attempts = 0;
  const intervals: number[] = [];
  const tasks: Promise<unknown>[] = [];
  const cx = {
    timer: {
      every: (ms: number, fn: (cx: unknown) => void) => {
        intervals.push(ms);
        tick = () => fn(cx);
        return { cancel: () => {} };
      },
    },
    notify: () => {},
    spawn: (fn: (cx: unknown) => Promise<unknown>) => {
      tasks.push(fn(cx));
    },
  };
  const driver = new AgentTurning({
    probeBakedTextures: () => {
      attempts++;
      return Promise.reject(new Error('disk unavailable'));
    },
  });
  const def = { key: 'failed', world: 'ocean', label: 'Failed' };
  driver.start(cx);
  driver.begin(true);
  driver.demand(def, 96, true);
  tick?.();
  await Promise.all(tasks);
  for (let i = 0; i < 10; i++) tick?.();
  await Promise.all(tasks);
  expect(attempts).toBe(1);
  expect(intervals.at(-1)).toBe(250);
  driver.begin(false);
  tick?.();
  driver.begin(true);
  driver.demand(def, 96, true);
  tick?.();
  await Promise.all(tasks);
  expect(attempts).toBe(2);
  driver.close();
});

test('a pressed planet is prepared at once, and the others rest meanwhile', async () => {
  let tick: (() => void) | undefined;
  let sleeps = 0;
  let free = () => {};
  const probed: string[] = [];
  const saved: string[] = [];
  const cx = {
    timer: {
      every: (_ms: number, fn: (cx: unknown) => void) => {
        tick = () => fn(cx);
        return { cancel: () => {} };
      },
    },
    notify: () => {},
    spawn: (fn: (cx: unknown) => Promise<unknown>) =>
      fn({
        sleep: () => {
          sleeps++;
          return Bun.sleep(1);
        },
      }),
  };
  const driver = new AgentTurning({
    probeBakedTextures: (def: { label: string }) => {
      if (!probed.includes(def.label)) probed.push(def.label);
      if (def.label !== 'Pressed') return Promise.resolve(null);
      return new Promise((_, reject) => {
        free = () => reject(new Error('enough'));
      });
    },
    saveBakedTextures: (def: { label: string }) => {
      saved.push(def.label);
      return Promise.resolve(null);
    },
  });
  const other = { key: 'other', world: 'ocean', label: 'Other' };
  const pressed = { key: 'pressed', world: 'ice', label: 'Pressed' };
  driver.start(cx);
  driver.begin(true);
  driver.demand(other, 96, true);
  tick?.();
  await until(() => sleeps > 2, 'the first planet is being prepared');
  driver.demand(pressed, 256, true, 'pressed', true);
  tick?.();
  expect(probed).toEqual(['Other', 'Pressed']);
  const before = sleeps;
  await until(() => sleeps > before + 200, 'the first planet has waited for long');
  expect(saved).toEqual([]);
  free();
  await until(() => saved.length > 0, 'the first planet goes on');
  expect(new Set(saved)).toEqual(new Set(['Other']));
  driver.close();
});

test('streams are capped and unrequested streams release pending pictures', async () => {
  let tick: (() => void) | undefined;
  let now = 1000;
  const prepared = new Set<string>();
  const written: string[] = [];
  const removed: string[] = [];
  const tasks: Promise<unknown>[] = [];
  const cx = {
    timer: {
      every: (_ms: number, fn: (cx: unknown) => void) => {
        tick = () => fn(cx);
        return { cancel: () => {} };
      },
    },
    notify: () => {},
    spawn: (fn: (cx: unknown) => Promise<unknown>) => {
      tasks.push(fn(cx));
    },
    sleep: () => Promise.resolve(),
  };
  const driver = new AgentTurning(
    {
      probeBakedTextures: (def: { key: string }) => {
        prepared.add(def.key);
        return Promise.resolve({ surface: 's', water: 'w', clouds: 'c' });
      },
      probeBakedSphere: () => Promise.resolve({ map: 'm' }),
      writeTurningFrame: (def: { key: string }) => {
        written.push(def.key);
        return Promise.resolve({
          path: `frame-${written.length}`,
          generateMs: 0,
          writeMs: 0,
          bytes: 1,
        });
      },
      unlinkTurningFrame: (path: string) => {
        removed.push(path);
      },
    },
    () => now,
  );
  const defs = Array.from({ length: 40 }, (_, i) => ({
    key: `stream-${i}`,
    world: 'ocean',
    label: 'Stream',
  }));
  driver.start(cx);
  driver.begin(true);
  for (const def of defs) driver.demand(def, 96, true);
  for (let i = 0; i < 70; i++) {
    driver.begin(true);
    for (const def of defs) driver.demand(def, 96, true);
    now += 100;
    tick?.();
    await Promise.all(tasks);
  }
  expect(prepared.size).toBe(32);
  expect(prepared.has('stream-0')).toBe(true);
  driver.begin(true);
  driver.demand({ key: 'stream-39', world: 'ocean', label: 'Stream' }, 96, true);
  now += 100;
  tick?.();
  await Promise.all(tasks);
  expect(removed.length).toBeGreaterThan(0);
  const count = written.length;
  now += 100;
  tick?.();
  await Promise.all(tasks);
  expect(written.slice(count).every((key) => key === 'stream-39')).toBe(true);
  driver.close();
});

test('a fixed clock carries phase and the shown frame across size classes and back', async () => {
  let now = 1000;
  let tick = () => {};
  const tasks: Promise<unknown>[] = [];
  const phases: number[] = [];
  const cx = {
    timer: {
      every: (_ms: number, fn: (cx: unknown) => void) => {
        tick = () => fn(cx);
        return { cancel: () => {} };
      },
    },
    notify: () => {},
    sleep: async () => {},
    spawn: (fn: (cx: unknown) => Promise<unknown>) => {
      tasks.push(fn(cx));
    },
  };
  const driver = new AgentTurning(
    {
      probeBakedTextures: async () => ({ surface: 's', water: 'w', clouds: 'c' }),
      probeBakedSphere: async () => ({ map: 'm' }),
      writeTurningFrame: (_def: unknown, phase: number, size: number) => {
        phases.push(phase);
        return Promise.resolve({ path: `p-${size}-${phases.length}` });
      },
      unlinkTurningFrame: () => {},
    },
    () => now,
  );
  const def = { key: 'roundtrip', world: 'ocean', label: 'Roundtrip' };
  let prior: string | undefined;
  driver.start(cx);
  for (const size of [96, 256, 32, 96, 256]) {
    driver.begin(true);
    expect(driver.demand(def, size, true, 'body').path).toBe(prior);
    for (let i = 0; i < 5; i++) {
      now += 100;
      tick();
      await Promise.all(tasks);
      driver.begin(true);
      const view = driver.demand(def, size, true, 'body');
      for (const path of view.pending) view.loaded(path);
    }
    prior = driver.demand(def, size, true, 'body').path;
    expect(prior).toStartWith(`p-${size}-`);
  }
  // The largest picture also fills a page in a tall window, as it does while turning.
  expect(driver.still('body', 400)).toBe(prior);
  // Many agents sharing a texture still have distinct retention slots.
  for (let i = 0; i < 65; i++) driver.demand(def, 256, true, `agent-${i}`);
  expect(driver.still('agent-0', 32)).toBeUndefined();
  expect(driver.still('agent-1', 32)).toBe(prior);
  expect(driver.still('agent-64', 32)).toBe(prior);
  expect(phases.at(-1)).toBeGreaterThan(0.02);
  // Overlapping streams sample different rate grids, at most one 8 Hz frame apart.
  for (let i = 1; i < phases.length; i++)
    expect((phases[i] ?? 0) + 1 / (60 * 8)).toBeGreaterThanOrEqual(phases[i - 1] ?? 0);
  driver.close();
});
