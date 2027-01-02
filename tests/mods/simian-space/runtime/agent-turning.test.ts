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
    quiet(id: string, drawn: number, working: boolean): string | undefined;
    prune(keep: (id: string) => boolean): void;
    demand: (
      def: unknown,
      size: number,
      working: boolean,
      bodyId?: string,
      selected?: boolean,
      diameter?: number,
      inSight?: () => boolean,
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

test('an opened planet and a resting moon never wait for each other', async () => {
  let tick = () => {};
  let sleeps = 0;
  const begun: string[] = [];
  const done: string[] = [];
  const cx = {
    timer: {
      every: (_ms: number, fn: (context: unknown) => void) => {
        tick = () => fn(cx);
        return { cancel: () => {} };
      },
    },
    notify: () => {},
    spawn: (fn: (context: unknown) => Promise<unknown>) =>
      fn({
        sleep: () => {
          sleeps++;
          return Bun.sleep(0);
        },
      }),
  };
  const ready = { surface: 's', water: 'w', clouds: 'c' };
  let free = () => {};
  const smaller = new Promise<void>((resolve) => {
    free = resolve;
  });
  const driver = new AgentTurning({
    probeBakedTextures: async ({ label, bakeWidth }: { label: string; bakeWidth: number }) => {
      const name = `${label} ${bakeWidth}`;
      if (!begun.includes(name)) begun.push(name);
      if (label === 'Moon') return null;
      if (bakeWidth === 256) await smaller;
      return ready;
    },
    saveBakedTextures: () => Promise.resolve(ready),
    probeBakedSphere: ({ label, bakeWidth }: { label: string; bakeWidth: number }) => {
      done.push(`${label} ${bakeWidth}`);
      return Promise.resolve({ map: 'm' });
    },
    writeTurningFrame: () => Promise.resolve(null),
    unlinkTurningFrame: () => {},
  });
  const moon = { key: 'moon', world: 'ocean', label: 'Moon' };
  const planet = { key: 'planet', world: 'ice', label: 'Planet' };
  const frame = (opened: boolean): void => {
    driver.begin(true);
    if (opened) driver.demand(planet, 512, true, 'planet', true);
    driver.demand(moon, 32, true, 'moon');
    tick();
  };
  driver.start(cx);
  frame(false);
  await until(() => sleeps > 2, 'the moon is being prepared');
  // The moon rests for the small picture of the planet, and the large one waits for both.
  frame(true);
  const before = sleeps;
  await until(() => sleeps > before + 50, 'the moon has rested');
  frame(true);
  expect(begun).toEqual(['Moon 128', 'Planet 256']);
  free();
  await until(() => {
    frame(true);
    return done.includes('Planet 512');
  }, 'the large picture');
  expect(done).toEqual(['Planet 256', 'Moon 128', 'Planet 512']);
  driver.close();
});

test('a moon that comes while the large picture is being made goes before it', async () => {
  let tick = () => {};
  const cx = {
    timer: {
      every: (_ms: number, fn: (context: unknown) => void) => {
        tick = () => fn(cx);
        return { cancel: () => {} };
      },
    },
    notify: () => {},
    spawn: (fn: (context: unknown) => Promise<unknown>) =>
      fn({
        sleep: (ms: number) => {
          if (ms > 0) rests += 1;
          return Bun.sleep(0);
        },
      }),
  };
  let rests = 0;
  const ready = { surface: 's', water: 'w', clouds: 'c' };
  const texture = (bakeWidth: number) => (bakeWidth === 512 ? 'large' : 'small');
  const saved: string[] = [];
  const probed: string[] = [];
  const driver = new AgentTurning({
    probeBakedTextures: ({ label, bakeWidth }: { label: string; bakeWidth: number }) => {
      probed.push(`${label} ${texture(bakeWidth)}`);
      return Promise.resolve(label === 'Planet' && bakeWidth !== 512 ? ready : null);
    },
    saveBakedTextures: ({ label, bakeWidth }: { label: string; bakeWidth: number }) => {
      saved.push(`${label} ${texture(bakeWidth)}`);
      return Promise.resolve(ready);
    },
    probeBakedSphere: () => Promise.resolve({ map: 'm' }),
    writeTurningFrame: () => Promise.resolve(null),
    unlinkTurningFrame: () => {},
  });
  const moon = { key: 'moon', world: 'ocean', label: 'Moon' };
  const planet = { key: 'planet', world: 'ice', label: 'Planet' };
  const frame = (hasMoon: boolean): void => {
    driver.begin(true);
    driver.demand(planet, 512, true, 'planet', true);
    if (hasMoon) driver.demand(moon, 32, true, 'moon');
    tick();
  };
  driver.start(cx);
  await until(() => {
    frame(false);
    return probed.includes('Planet large');
  }, 'the large picture is being made');
  expect([saved, rests]).toEqual([[], 0]);
  await until(() => {
    frame(true);
    return saved.includes('Planet large');
  }, 'the large picture is made');
  expect(saved[0]).toBe('Moon small');
  expect(rests, 'the large one pauses for the moon').toBeGreaterThan(0);
  driver.close();
}, 30_000);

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

test('a large planet turns in the smaller size until its large texture is made', async () => {
  let now = 1000;
  let tick = () => {};
  const tasks: Promise<unknown>[] = [];
  let finishLarge = () => {};
  const large = new Promise<void>((resolve) => {
    finishLarge = resolve;
  });
  const cx = {
    timer: {
      every: (_ms: number, fn: (context: unknown) => void) => {
        tick = () => fn(cx);
        return { cancel: () => {} };
      },
    },
    notify: () => {},
    sleep: async () => {},
    spawn: (fn: (context: unknown) => Promise<unknown>) => {
      tasks.push(fn(cx));
    },
  };
  let count = 0;
  const driver = new AgentTurning(
    {
      probeBakedTextures: async (asked: { bakeWidth: number }) => {
        if (asked.bakeWidth > 256) await large;
        return { surface: 's', water: 'w', clouds: 'c' };
      },
      probeBakedSphere: async () => ({ map: 'm' }),
      writeTurningFrame: (_def: unknown, _phase: number, size: number) => {
        count += 1;
        return Promise.resolve({ path: `p-${size}-${count}` });
      },
      unlinkTurningFrame: () => {},
    },
    () => now,
  );
  const def = { key: 'large', world: 'ocean', label: 'Large' };
  const settle = async (done: (path: string) => boolean, what: string): Promise<string> => {
    for (let i = 0; i < 200; i++) {
      now += 100;
      driver.begin(true);
      const view = driver.demand(def, 512, true, 'body');
      if (view.path && done(view.path)) return view.path;
      for (const path of view.pending) view.loaded(path);
      tick();
      await Promise.resolve();
    }
    throw new Error(`never: ${what}`);
  };
  driver.start(cx);
  // Come from a card, whose small picture is not blown up to this size.
  const card = async (): Promise<void> => {
    for (let i = 0; i < 20; i++) {
      now += 100;
      driver.begin(true);
      const view = driver.demand(def, 96, true, 'body');
      for (const path of view.pending) view.loaded(path);
      tick();
      await Promise.resolve();
    }
    expect(driver.demand(def, 96, true, 'body').path).toStartWith('p-96-');
  };
  await card();
  const seen = new Set<string>();
  const first = await settle((path) => {
    seen.add(path.slice(0, 5));
    return path.startsWith('p-256-');
  }, 'the smaller size');
  expect([...seen]).toEqual(['p-256']);
  await settle((path) => path.startsWith('p-256-') && path !== first, 'the smaller size turning');
  finishLarge();
  await settle((path) => path.startsWith('p-512-'), 'the large size');
  for (let i = 0; i < 5; i++) {
    driver.begin(true);
    expect(driver.demand(def, 512, true, 'body').path).toStartWith('p-512-');
    now += 100;
    tick();
    await Promise.resolve();
  }
  driver.close();
  await Promise.all(tasks);
});

test('a texture nobody waits for any more is not finished', async () => {
  let tick: (() => void) | undefined;
  let slices = 0;
  let wake: (() => void) | undefined;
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
    sleep: () => {
      slices++;
      return new Promise<void>((resolve) => {
        wake = resolve;
      });
    },
  };
  const saved: unknown[] = [];
  const driver = new AgentTurning({
    probeBakedTextures: () => Promise.resolve(null),
    saveBakedTextures: (def: unknown) => {
      saved.push(def);
      return Promise.resolve(null);
    },
    unlinkTurningFrame: () => {},
  });
  driver.start(cx);
  driver.begin(true);
  driver.demand({ key: 'left', world: 'ocean', label: 'Left', seed: 3 }, 96, true);
  tick?.();
  await until(() => slices > 0, 'the texture has begun');
  // The next screen asks for no picture of this one.
  driver.begin(true);
  tick?.();
  const before = slices;
  wake?.();
  await Promise.all(tasks);
  expect(slices).toBe(before);
  expect(saved).toEqual([]);
  driver.close();
});

test('the large picture follows the smaller one without turning the planet back', async () => {
  let now = 1000;
  let tick = () => {};
  const tasks: Promise<unknown>[] = [];
  const cx = {
    timer: {
      every: (_ms: number, fn: (context: unknown) => void) => {
        tick = () => fn(cx);
        return { cancel: () => {} };
      },
    },
    notify: () => {},
    sleep: async () => {},
    spawn: (fn: (context: unknown) => Promise<unknown>) => {
      tasks.push(fn(cx));
    },
  };
  const made = new Map<string, { phase: number; readyMs: number; size: number }>();
  const driver = new AgentTurning(
    {
      probeBakedTextures: async () => ({ surface: 's', water: 'w', clouds: 'c' }),
      probeBakedSphere: async () => ({ map: 'm' }),
      writeTurningFrame: (_def: unknown, phase: number, size: number) => {
        const path = `p-${size}-${made.size}`;
        // The host needs longer to load the large picture.
        made.set(path, { phase, size, readyMs: now + (size === 512 ? 340 : 80) });
        return Promise.resolve({ path });
      },
      unlinkTurningFrame: () => {},
    },
    () => now,
  );
  const def = { key: 'follow', world: 'ocean', label: 'Follow' };
  driver.start(cx);
  const shown: { phase: number; size: number }[] = [];
  let last: string | undefined;
  for (let i = 0; i < 1200; i++) {
    now += 16;
    driver.begin(true);
    const view = driver.demand(def, 512, true, 'body');
    for (const path of view.pending)
      if ((made.get(path)?.readyMs ?? Number.POSITIVE_INFINITY) <= now) view.loaded(path);
    const picture = view.path === undefined ? undefined : made.get(view.path);
    if (picture && view.path !== last) shown.push(picture);
    last = view.path;
    tick();
    await Promise.resolve();
  }
  expect(shown[0]?.size).toBe(256);
  const change = shown.findIndex(({ size }) => size === 512);
  expect(change).toBeGreaterThan(0);
  expect(shown.slice(change).every(({ size }) => size === 512)).toBe(true);
  for (let i = 1; i < shown.length; i++) {
    const step = (((shown[i]?.phase ?? 0) - (shown[i - 1]?.phase ?? 0) + 1.5) % 1) - 0.5;
    expect(step).toBeGreaterThanOrEqual(0);
    // Two degrees and a half; the usual step is less than one.
    expect(step).toBeLessThan(0.007);
  }
  driver.close();
  await Promise.all(tasks);
});

/** Planets that turn in a window of their own clock; every frame loads at once and is drawn. */
function sky(demand: (driver: InstanceType<typeof AgentTurning>, load: Load) => void) {
  const state = { now: 1000, redraws: [] as number[], written: [] as Written[], open: true };
  const tasks: Promise<unknown>[] = [];
  let tick = () => {};
  const cx = {
    timer: {
      every: (_ms: number, fn: (context: unknown) => void) => {
        tick = () => fn(cx);
        return { cancel: () => {} };
      },
    },
    notify: () => {
      state.redraws.push(state.now);
      draw();
    },
    sleep: async () => {},
    spawn: (fn: (context: unknown) => Promise<unknown>) => {
      tasks.push(fn(cx));
    },
  };
  const driver = new AgentTurning(
    {
      probeBakedTextures: async () => ({ surface: 's', water: 'w', clouds: 'c' }),
      probeBakedSphere: async () => ({ map: 'm' }),
      writeTurningFrame: ({ key }: { key: string }, phase: number) => {
        const path = `${key}-${state.written.length}`;
        state.written.push({ key, phase, path, atMs: state.now });
        return Promise.resolve({ path });
      },
      unlinkTurningFrame: () => {},
    },
    () => state.now,
  );
  const draw = (): void => {
    driver.begin(true);
    demand(driver, (view) => {
      for (const path of view.pending) view.loaded(path);
      return state.written.find(({ path }) => path === view.path)?.phase;
    });
  };
  driver.start(cx);
  draw();
  return {
    state,
    draw,
    /** Runs the ticks of a stretch of time. */
    run: async (ms: number) => {
      for (const end = state.now + ms; state.now < end; ) {
        state.now += 16;
        tick();
        for (let i = 0; i < 8; i++) await Promise.resolve();
      }
    },
    end: async () => {
      driver.close();
      await Promise.all(tasks);
    },
  };
}
interface Written {
  readonly key: string;
  readonly phase: number;
  readonly path: string;
  readonly atMs: number;
}
type Load = (view: {
  readonly path?: string;
  readonly pending: string[];
  readonly loaded: (path: string) => void;
}) => number | undefined;
const world = (key: string) => ({ key, world: 'ocean', label: key });

test('the size of a disk changes its steps and never its speed: a turn takes 60 seconds', async () => {
  const sizes = [
    [17, 32],
    [30, 32],
    [54, 96],
    [94, 96],
    [256, 256],
  ] as const;
  const { state, run, end } = sky((driver, load) => {
    for (const [diameter, tier] of sizes)
      load(driver.demand(world(`d${diameter}`), tier, true, `d${diameter}`, false, diameter));
  });
  await run(30_000);
  for (const [diameter] of sizes) {
    const pictures = state.written.filter(({ key }) => key === `d${diameter}`);
    const [first, ...rest] = pictures;
    const last = rest.at(-1);
    if (first === undefined || last === undefined) throw new Error(`${diameter} did not turn`);
    const step = last.phase / rest.length;
    for (const [at, { phase, atMs }] of rest.entries()) {
      // Each picture shows where a turn of 60 seconds stands, no more than a tick later.
      expect(phase).toBeCloseTo((at + 1) * step, 9);
      const late = (atMs - first.atMs) / 60_000 - phase;
      expect(late).toBeGreaterThanOrEqual(-1e-9);
      expect(late).toBeLessThan(16 / 60_000);
    }
    const pixels = step * Math.PI * diameter;
    if (diameter < 100) expect(pixels).toBeCloseTo(0.5, 9);
    else expect(step).toBeCloseTo(1 / (60 * 12), 9);
  }
  await end();
});

test('however many planets turn, they redraw the page at most 12 times a second', async () => {
  const { state, run, end } = sky((driver, load) => {
    for (let i = 0; i < 9; i++)
      load(driver.demand(world(`p${i}`), 96, true, `p${i}`, false, 40 + 9 * i));
  });
  await run(2000);
  state.redraws.length = 0;
  await run(10_000);
  const most = Math.max(
    ...state.redraws.map(
      (from) => state.redraws.filter((at) => at >= from && at < from + 984).length,
    ),
  );
  expect(most).toBe(12);
  expect(state.redraws.length).toBeGreaterThan(110);
  await end();
});

test('a planet out of sight rests, and goes on from where it stands', async () => {
  let isSeen = true;
  let shown: number | undefined;
  let other: number | undefined;
  const { state, run, draw, end } = sky((driver, load) => {
    shown = load(driver.demand(world('page'), 96, true, 'page', true, 94, () => isSeen));
    other = load(driver.demand(world('side'), 96, true, 'side', false, 94));
  });
  await run(3000);
  const stands = shown;
  if (stands === undefined) throw new Error('The planet did not turn');
  expect(stands).toBeGreaterThan(0.03);
  isSeen = false;
  await run(64);
  const before = state.written.filter(({ key }) => key === 'page').length;
  const beside = other;
  await run(20_000);
  draw();
  expect(state.written.filter(({ key }) => key === 'page').length).toBe(before);
  expect(shown).toBe(stands);
  // What stays in sight turns on.
  expect((other ?? 0) - (beside ?? 0)).toBeGreaterThan(0.3);
  isSeen = true;
  const seen: number[] = [];
  for (let i = 0; i < 200; i++) {
    await run(16);
    if (shown !== undefined && shown !== seen.at(-1)) seen.push(shown);
  }
  expect(seen[0]).toBe(stands);
  for (const [at, phase] of seen.slice(1).entries()) {
    expect(phase - (seen[at] ?? 0)).toBeGreaterThanOrEqual(0);
    expect(phase - (seen[at] ?? 0)).toBeLessThan(0.005);
  }
  expect((seen.at(-1) ?? 0) - stands).toBeGreaterThan(0.04);
  await end();
});

test('a planet seen at one place turns, though another place of it is out of sight', async () => {
  const { state, run, end } = sky((driver, load) => {
    load(driver.demand(world('twice'), 96, true, 'twice', false, 54, () => false));
    load(driver.demand(world('twice'), 96, true, 'twice', false, 54));
  });
  await run(2000);
  expect(state.written.length).toBeGreaterThan(8);
  await end();
});

test('a quiet picture stays while its planet turns, and takes the last one when it stops', async () => {
  let tick = () => {};
  let now = 1000;
  let writes = 0;
  const deleted: string[] = [];
  const tasks: Promise<unknown>[] = [];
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
      writeTurningFrame: () => Promise.resolve({ path: `frame-${++writes}` }),
      unlinkTurningFrame: (path: string) => deleted.push(path),
    },
    () => now,
  );
  const ocean = { key: 'ocean', world: 'ocean', label: 'Ocean' };
  const show = (def: object, working = true) => {
    driver.begin(true);
    const view = driver.demand(def, 96, working, 'agent');
    for (const path of view.pending) view.loaded(path);
  };
  const turn = async (def: object, times: number) => {
    for (let i = 0; i < times; i++) {
      now += 200;
      tick();
      await Promise.all(tasks);
      show(def);
    }
  };
  driver.start(cx);
  show(ocean);
  // Until the first turning picture the list keeps the drawn planet.
  expect(driver.quiet('agent', 32, true)).toBeUndefined();
  await turn(ocean, 5);
  const first = driver.still('agent', 32) ?? '';
  expect(first).toStartWith('frame-');
  expect(driver.quiet('agent', 32, true)).toBe(first);
  await turn(ocean, 8);
  const last = driver.still('agent', 32);
  expect(last).not.toBe(first);
  expect(driver.quiet('agent', 32, true)).toBe(first);
  expect(deleted).not.toContain(first);
  // The list stands still where the large planet stopped, and the old picture can go.
  show(ocean, false);
  expect(driver.quiet('agent', 32, false)).toBe(driver.still('agent', 32));
  now += 200;
  tick();
  expect(deleted).toContain(first);
  // When the work goes on, it stays there.
  const stopped = driver.quiet('agent', 32, true);
  await turn(ocean, 8);
  expect(driver.still('agent', 32)).not.toBe(stopped);
  expect(driver.quiet('agent', 32, true)).toBe(stopped);
  // Without motion nothing turns, and a picture too large for it is never stretched.
  driver.begin(false);
  expect(driver.quiet('agent', 32, true)).toBe(driver.still('agent', 32));
  expect(driver.quiet('agent', 129, true)).toBeUndefined();
  // Another model is another planet.
  show({ ...ocean, key: 'arid' });
  expect(driver.quiet('agent', 32, true)).toBeUndefined();
  await turn({ ...ocean, key: 'arid' }, 5);
  expect(driver.quiet('agent', 32, true)).not.toBe(stopped);
  driver.close();
});
