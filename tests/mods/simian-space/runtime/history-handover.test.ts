import { expect, test } from 'bun:test';
import type { Context } from 'gpui-kit';
import type { HistoryIoDeps } from '../../../../src/mods/simian-space/io/history.ts';
import { createEmptyDayRecord } from '../../../../src/mods/simian-space/model/history/record.ts';
import type { LiveInput } from '../../../../src/mods/simian-space/model/types.ts';
import { importMod, installKitStandin } from '../kit-standin.ts';
import { until } from '../settle.ts';

await installKitStandin();

const { loadHistoryDay, mergeAndSaveHistoryDay } =
  await importMod<typeof import('../../../../src/mods/simian-space/io/history.ts')>(
    'io/history.ts',
  );
const { HistoryRecorder } = await importMod<
  typeof import('../../../../src/mods/simian-space/runtime/history-recorder.ts')
>('runtime/history-recorder.ts');

const DATE = '2026-06-15';
const T0 = new Date(2026, 5, 15, 10).getTime();
const at = (seconds: number): number => T0 + seconds * 1_000;

/** One script engine and one disk. `hold` keeps the next write of contents waiting. */
function harness() {
  const files = new Map<string, string>();
  const tasks: Promise<unknown>[] = [];
  let gate: Promise<void> | null = null;
  const host = { throws: 0, isFull: false, refusals: 0, maxBytes: 256 * 1024 };
  const deps: HistoryIoDeps = {
    get maxBytes() {
      return host.maxBytes;
    },
    appHome: () => '/home',
    checking: () => {
      if (host.throws === 0) return false;
      host.throws -= 1;
      throw new Error('the host gave no answer');
    },
    mkdir: () => Promise.resolve(undefined),
    readdir: () => Promise.resolve([...files.keys()].map((path) => path.split('/').at(-1) ?? '')),
    readTextFile: (path) => Promise.resolve(files.get(path) ?? null),
    writeTextFile: async (path, text, expected) => {
      if (host.isFull) {
        host.refusals += 1;
        throw new Error('no space left');
      }
      const waiting = text === '' ? null : gate;
      if (waiting !== null) {
        gate = null;
        await waiting;
      }
      if ((files.get(path) ?? null) !== expected) throw new Error('stale snapshot');
      files.set(path, text);
      return null;
    },
  };
  const engine: Record<string, unknown> = {};
  const cx = {
    notify: () => {},
    spawn: (run: () => Promise<void>) => {
      tasks.push(run());
    },
  } as unknown as Context;
  return {
    engine,
    host,
    cx,
    files,
    deps,
    open: (on: object = engine) => {
      const recorder = new HistoryRecorder({ ioDeps: deps, isChecking: () => false, engine: on });
      return {
        recorder,
        look: (status: 'working' | 'done', seconds: number) =>
          recorder.tick(agent(status, seconds), [], at(seconds), cx),
      };
    },
    settle: async () => {
      while (tasks.length > 0) await tasks.shift();
    },
    /** The end of the save that began first. */
    settleFirst: () => tasks.shift(),
    isHeld: () => gate === null,
    hold: () => {
      const { promise, resolve } = Promise.withResolvers<void>();
      gate = promise;
      return resolve;
    },
    /** What the file says, in seconds after the first look. */
    saved: async () => {
      const day = await loadHistoryDay(DATE, deps);
      const seconds = (ms: number): number => (ms - T0) / 1_000;
      return {
        spans: day?.spans.map((span) => [seconds(span.startMs), seconds(span.endMs)]),
        changes: day?.changes.map((change) => [seconds(change.atMs), change.from, change.to]),
      };
    },
  };
}

function agent(status: 'working' | 'done', turn: number): LiveInput {
  const row = { address: 't1', state: 'live', status, createdMs: T0 - 60_000, turn };
  const machines = [{ name: null, layout: 'ready' }];
  return { machines, spaces: [], panes: [], agents: [], terminals: [row] } as never;
}

const leftBy = ({ engine }: { engine: object }): unknown[] => Object.values(engine).flat();

test('the next build saves what the last one had not, and claims no time between them', async () => {
  const space = harness();
  const old = space.open();
  old.look('working', 0);
  await space.settle();
  old.look('done', 15);
  old.look('done', 30);

  const next = space.open();
  expect(next.recorder.unsavedRecords()[0]?.changes).toHaveLength(2);
  next.look('done', 40);
  await space.settle();
  expect(await space.saved()).toEqual({
    spans: [
      [0, 30],
      [40, 40],
    ],
    changes: [
      [0, null, 'working'],
      [15, 'working', 'done'],
      [30, 'done', 'done'],
      [40, null, 'done'],
    ],
  });
  expect(leftBy(space)).toEqual([]);
  expect(space.open().recorder.unsavedRecords()).toEqual([]);
});

test('closing leaves the unsaved part, and a visit without a look passes it on', async () => {
  const space = harness();
  const first = space.open();
  first.look('working', 0);
  await space.settle();
  first.look('done', 15);
  first.recorder.close();
  space.open().recorder.close();
  space.open().look('working', 600);
  await space.settle();
  expect((await space.saved()).spans).toEqual([
    [0, 15],
    [600, 600],
  ]);
});

test('a save that still runs when the next build takes over is written once', async () => {
  const space = harness();
  const release = space.hold();
  const old = space.open();
  old.look('working', 0);
  // The write waits; this look is only in memory.
  await Promise.resolve();
  old.look('done', 15);

  const next = space.open();
  next.look('done', 20);
  await until(() => leftBy(space).length === 0, 'the new build has saved');
  next.look('working', 35);
  release();
  await space.settle();
  expect(await space.saved()).toEqual({
    spans: [
      [0, 15],
      [20, 20],
    ],
    changes: [
      [0, null, 'working'],
      [15, 'working', 'done'],
      [20, null, 'done'],
    ],
  });
  // The old build's end does not clear what the new one has not saved.
  const last = space.open();
  expect(last.recorder.unsavedRecords().flatMap((day) => day.changes)).toMatchObject([
    { atMs: at(35), to: 'working' },
  ]);
});

test('a save that Herdr ended is given up, said, and made up for', async () => {
  const space = harness();
  // Never released: the promise of a script that was ended does not settle.
  space.hold();
  const { recorder, look } = space.open();
  for (let seconds = 0; seconds < 120; seconds += 15) look('working', seconds);
  expect(recorder.saveFailure).toBeUndefined();
  look('working', 120);
  expect(recorder.saveFailure).toBe('What is recorded since 10:00 cannot be saved.');
  expect(recorder.unsavedRecords().flatMap((day) => day.spans)).toHaveLength(1);
  await until(() => recorder.saveFailure === undefined, 'the next save is through');
  expect((await space.saved()).spans).toEqual([[0, 120]]);
  expect(recorder.unsavedRecords()).toEqual([]);
});

test('a save that ends after it was given up says nothing about the next one', async () => {
  const space = harness();
  const releaseOld = space.hold();
  const { recorder, look } = space.open();
  look('working', 0);
  await until(space.isHeld, 'the old save waits');
  for (let seconds = 15; seconds < 120; seconds += 15) look('working', seconds);
  const releaseNext = space.hold();
  look('working', 120);
  releaseOld();
  await space.settleFirst();
  expect((await space.saved()).spans).toEqual([[0, 0]]);
  expect(recorder.saveFailure).toBe('What is recorded since 10:00 cannot be saved.');
  expect(recorder.unsavedRecords().flatMap((day) => day.spans)).toHaveLength(1);

  releaseNext();
  await until(() => recorder.saveFailure === undefined, 'the next save is through');
  expect((await space.saved()).spans).toEqual([[0, 120]]);
  expect((await space.saved()).changes).toHaveLength(9);
  expect(recorder.unsavedRecords()).toEqual([]);
});

test('leaves alone what another version left, and takes nothing it cannot read', () => {
  const space = harness();
  space.open().look('working', 0);
  const [key] = Object.keys(space.engine);
  if (key === undefined) throw new Error('nothing was left');
  const other = `${key}0`;
  space.engine[other] = { days: 'of a later build' };
  space.engine[key] = ['{"version":2', 7, null];
  const next = space.open();
  expect(next.recorder.unsavedRecords()).toEqual([]);
  expect(space.engine[other]).toEqual({ days: 'of a later build' });
  next.look('working', 15);
  expect(leftBy({ engine: { [key]: space.engine[key] } })).toHaveLength(1);
});

test('a save that throws leaves both of its days in memory, says so, and is made up for', async () => {
  const space = harness();
  const { recorder, look } = space.open();
  const midnight = new Date(2026, 5, 16).getTime();
  const beforeMidnight = (midnight - T0) / 1_000 - 30;
  look('working', beforeMidnight - 60);
  await space.settle();
  for (const seconds of [45, 30, 15]) look('working', beforeMidnight - seconds);
  space.host.throws = 2;
  look('working', beforeMidnight + 45);
  await space.settle();
  expect(recorder.unsavedRecords().map((day) => day.date)).toEqual([DATE, '2026-06-16']);
  expect(recorder.saveFailure).toBe('What is recorded since Jun 15, 23:58 cannot be saved.');

  look('working', beforeMidnight + 105);
  await space.settle();
  expect(recorder.saveFailure).toBeUndefined();
  expect(recorder.unsavedRecords()).toEqual([]);
  expect((await space.saved()).spans).toEqual([[beforeMidnight - 60, beforeMidnight + 30]]);
});

test('a full disk keeps the whole time since it filled, also across builds', async () => {
  const space = harness();
  const first = space.open();
  first.look('working', 0);
  await space.settle();
  space.host.isFull = true;
  // More than one file may hold: 400 agents that all change at every look.
  for (let look = 1; look <= 24; look += 1) {
    const [row] = agent(look % 2 === 0 ? 'done' : 'working', look).terminals;
    const terminals = Array.from({ length: 400 }, (_, i) => ({ ...row, address: `t${i + 1}` }));
    first.recorder.tick({ ...agent('done', 1), terminals } as never, [], at(look * 15), space.cx);
    await space.settle();
  }
  expect(first.recorder.saveFailure).toBe('What is recorded since 10:00 cannot be saved.');
  const count = (recorder: typeof first.recorder) =>
    recorder.unsavedRecords().flatMap((day) => day.changes).length;
  expect(count(first.recorder)).toBe(24 * 400);
  const next = space.open();
  expect(count(next.recorder)).toBe(24 * 400);

  // One try a minute, however much waits: 24 looks are 6 minutes.
  expect(space.host.refusals).toBe(6);

  // No text grows with what waits, or a look would one day take longer than Herdr allows.
  const texts = leftBy(space).map(String);
  expect(texts.length).toBeGreaterThan(3);
  expect(Math.max(...texts.map((text) => text.length))).toBeLessThan(100 * 1024);
  space.host.isFull = false;
  next.look('done', 600);
  await space.settle();
  expect(next.recorder.saveFailure).toBeUndefined();
  expect(next.recorder.unsavedRecords()).toEqual([]);
  expect((await space.saved()).changes).toHaveLength(1 + 24 * 400 + 1);
});

test('a look that ends in the handover has begun its save before', async () => {
  const space = harness();
  let isEnded = false;
  // Herdr ends a script wherever it is; here it is while the unsaved days are handed over.
  const engine = new Proxy(space.engine, {
    set: (target, key, value) => {
      if (isEnded) throw new Error('the script was ended');
      return Reflect.set(target, key, value);
    },
  });
  const { look } = space.open(engine);
  isEnded = true;
  expect(() => look('working', 0)).toThrow('ended');
  isEnded = false;
  await space.settle();
  expect((await space.saved()).spans).toEqual([[0, 0]]);
});

test('a save of several pieces is given up only when one of them takes too long', async () => {
  const space = harness();
  const midnight = (new Date(2026, 5, 16).getTime() - T0) / 1_000;
  const first = space.open();
  space.host.isFull = true;
  for (let seconds = -30; seconds <= 30; seconds += 15) first.look('working', midnight + seconds);
  await space.settle();
  first.recorder.close();
  space.host.isFull = false;

  const { recorder, look } = space.open();
  const releaseOne = space.hold();
  look('working', midnight + 45);
  await until(space.isHeld, 'the first piece waits');
  look('working', midnight + 135);
  const releaseTwo = space.hold();
  releaseOne();
  await until(space.isHeld, 'the second piece waits');
  look('working', midnight + 195);
  expect(recorder.saveFailure).toBeUndefined();
  releaseTwo();
  await space.settle();
  look('working', midnight + 255);
  expect(recorder.saveFailure).toBeUndefined();
});

test('what waits goes into the last piece of its day, so a minute is no piece of its own', async () => {
  const space = harness();
  const { recorder } = space.open();
  space.host.isFull = true;
  const look = async (seconds: number, agents: number) => {
    const [row] = agent(seconds % 30 === 0 ? 'done' : 'working', seconds).terminals;
    const terminals = Array.from({ length: agents }, (_, i) => ({ ...row, address: `t${i + 1}` }));
    recorder.tick({ ...agent('done', 1), terminals } as never, [], at(seconds), space.cx);
    await space.settle();
  };
  for (let seconds = 0; seconds < 360; seconds += 15) await look(seconds, 400);
  const pieces = leftBy(space).length;
  expect(pieces).toBeGreaterThan(3);
  for (let seconds = 360; seconds < 360 + 30 * 60; seconds += 15) await look(seconds, 1);
  // At most one more, and what came after the last try.
  expect(leftBy(space).length).toBeLessThanOrEqual(pieces + 2);
});

test('says for good that something was too much for one file, and since when', async () => {
  const space = harness();
  space.host.maxBytes = 2_000;
  const { recorder, look } = space.open();
  look('working', 0);
  await space.settle();
  expect(recorder.saveFailure).toBeUndefined();
  const [row] = agent('working', 1).terminals;
  const terminals = Array.from({ length: 200 }, (_, i) => ({ ...row, address: `t${i + 1}` }));
  recorder.tick({ ...agent('done', 1), terminals } as never, [], at(60), space.cx);
  await space.settle();
  const said =
    'What was recorded from 10:00 on was too much for one file. The oldest of it is lost.';
  expect(recorder.saveFailure).toBe(said);
  space.host.maxBytes = 256 * 1024;
  look('done', 120);
  await space.settle();
  expect(recorder.saveFailure).toBe(said);
});

test.each(['the recorder', 'the reader of session records'])(
  'a file begun anew by %s lists the agents that do not change, too',
  async (writer) => {
    const space = harness();
    const { recorder } = space.open();
    const look = async (seconds: number, first: string, turn: number) => {
      const row = (address: string, status: string, of: number) => ({
        address,
        state: 'live',
        status,
        createdMs: T0 - 60_000,
        turn: of,
      });
      const terminals = [row('t1', first, turn), row('t2', 'blocked', 4), row('t3', 'idle', 9)];
      const input = { ...agent('done', 1), machines: [{ name: null, layout: 'ready' }], terminals };
      recorder.tick(input as never, [], at(seconds), space.cx);
      await space.settle();
    };
    const listed = async () =>
      (await space.saved()).changes?.map(([seconds, from, to]) => `${seconds} ${from} ${to}`);
    await look(0, 'working', 1);
    await look(60, 'working', 1);
    // An ordinary save repeats nobody.
    await look(120, 'working', 1);
    const atFirst = ['0 null working', '0 null blocked', '0 null idle'];
    expect(await listed()).toEqual(atFirst);

    for (const path of space.files.keys()) space.files.set(path, '{damaged');
    if (writer !== 'the recorder') {
      const talks = [{ atMs: at(150), from: 't1', to: 't2' }];
      await mergeAndSaveHistoryDay({ ...createEmptyDayRecord(DATE), talks }, space.deps);
    }
    await look(180, 'working', 1);
    // The turn that ends at this look is still a turn.
    await look(195, 'done', 1);
    await look(240, 'done', 1);
    await look(300, 'done', 1);
    expect(await listed()).toEqual(['195 working done', '195 null blocked', '195 null idle']);
    // With their turns, or the next one of each would not count as finished.
    const day = await loadHistoryDay(DATE, space.deps);
    expect(day?.changes.map(({ turn }) => turn)).toEqual([1, 4, 9]);
  },
);
