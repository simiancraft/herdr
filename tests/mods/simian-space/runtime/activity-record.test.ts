import { describe, expect, test } from 'bun:test';
import type { AsyncContext } from 'gpui-kit';
import type { HistoryIoDeps } from '../../../../src/mods/simian-space/io/history.ts';
import { buildDemoSnapshot } from '../../../../src/mods/simian-space/model/demo.ts';
import type {
  HistoryAgentChange,
  HistoryDayRecord,
} from '../../../../src/mods/simian-space/model/history/types.ts';
import type { SimianSpaceSnapshot } from '../../../../src/mods/simian-space/model/types.ts';
import { importMod, installKitStandin, makeFakeContext } from '../kit-standin.ts';
import { agentKey, change, day, HOUR, localMs, MINUTE } from '../model/activity/fixtures.ts';
import { taskTracker } from '../settle.ts';

await installKitStandin();
const { ActivityRecord } = await importMod<
  typeof import('../../../../src/mods/simian-space/runtime/activity-record.ts')
>('runtime/activity-record.ts');
const { mergeAndSaveHistoryDay } =
  await importMod<typeof import('../../../../src/mods/simian-space/io/history.ts')>(
    'io/history.ts',
  );

const now = localMs(2026, 6, 16, 9);
const AGENT = agentKey('t1', now - 20 * HOUR);
const turn = (atMs: number, n: number): HistoryAgentChange[] => [
  change(atMs - 5 * MINUTE, AGENT, 'done', 'working', n - 1),
  change(atMs, AGENT, 'working', 'done', n),
];
const today = (...changes: HistoryAgentChange[]): HistoryDayRecord =>
  day([{ startMs: now - 2 * HOUR, endMs: now }], changes);
const NOTHING_UNSAVED: Parameters<InstanceType<typeof ActivityRecord>['live']>[1] = {
  recordedChanges: 0,
  saveFailure: undefined,
  unsavedRecords: () => [],
};

type Load = NonNullable<ConstructorParameters<typeof ActivityRecord>[1]>;

function harness(load: Load) {
  const { track, settled } = taskTracker();
  const cx = {
    ...makeFakeContext(),
    spawn: (run: (task: unknown) => Promise<void>) => {
      track(run(cx));
      return { cancel: () => {} };
    },
  };
  const record = new ActivityRecord(undefined, load);
  record.start(cx as unknown as AsyncContext);
  const snapshot: SimianSpaceSnapshot = {
    ...buildDemoSnapshot(now),
    mode: 'live',
    bodies: [],
    factories: [],
  };
  const read = (unsaved = NOTHING_UNSAVED, nowMs = now) =>
    record.live(snapshot, unsaved, null, '24h', nowMs);
  return {
    record,
    snapshot,
    settled,
    open: () => record.open(now, cx as unknown as AsyncContext),
    read,
    /** The finished turns of the newest view there is after all work is done. */
    turns: async (unsaved = NOTHING_UNSAVED) => {
      read(unsaved);
      await settled();
      const data = read(unsaved).view?.tiles.finishedTurns.data;
      return data?.known === true ? data.turns.count : null;
    },
  };
}

/** Just enough of a disk for one saved day. */
function memoryDisk(): HistoryIoDeps {
  const files = new Map<string, string>();
  return {
    appHome: () => '/virtual-home',
    checking: () => false,
    mkdir: () => Promise.resolve(undefined),
    readTextFile: (path) => Promise.resolve(files.get(path) ?? null),
    writeTextFile: (path, text) => {
      files.set(path, text);
      return Promise.resolve(null);
    },
  };
}

describe('runtime/activity-record', () => {
  test('reads the stored days once, when Activity can first be seen', async () => {
    let loads = 0;
    const h = harness(() => {
      loads += 1;
      return Promise.resolve([today(...turn(now - HOUR, 1))]);
    });
    expect(h.read()).toEqual({ view: null, readFailure: undefined, saveFailure: undefined });
    h.open();
    h.open();
    await h.settled();
    expect(await h.turns()).toBe(1);
    expect(loads).toBe(1);
  });

  test('counts what this window recorded and did not store yet', async () => {
    const h = harness(async () => [today(...turn(now - HOUR, 1))]);
    h.open();
    await h.settled();
    expect(await h.turns()).toBe(1);
    const unsaved = {
      recordedChanges: 2,
      saveFailure: undefined,
      unsavedRecords: () => [today(...turn(now - 10 * MINUTE, 2))],
    };
    expect(await h.turns(unsaved)).toBe(2);
  });

  test('a day this window stores replaces the one that was read, also during the read', async () => {
    let finish = (_days: readonly HistoryDayRecord[]): void => {};
    const h = harness(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    );
    h.open();
    const saved = today(...turn(now - HOUR, 1), ...turn(now - 30 * MINUTE, 2));
    expect((await mergeAndSaveHistoryDay(saved, memoryDisk())).saved).toBe(true);
    finish([today(...turn(now - HOUR, 1))]);
    await h.settled();
    expect(await h.turns()).toBe(2);
    h.record.close();
    expect(h.read()).toEqual({ view: null, readFailure: undefined, saveFailure: undefined });
  });

  test('says which days cannot be read, and says so when none can', async () => {
    const damaged = harness((_now, onReadFailure) => {
      onReadFailure('partly', '2026-06-15');
      return Promise.resolve([today(...turn(now - HOUR, 1))]);
    });
    damaged.open();
    await damaged.settled();
    await damaged.turns();
    expect(damaged.read().readFailure).toBe('Part of the record for Jun 15 cannot be read.');
    const broken = harness(() => Promise.reject(new Error('disk')));
    broken.open();
    await broken.settled();
    await broken.turns();
    expect(broken.read().readFailure).toBe('Local history could not be loaded.');
  });

  test('Demo has a view of its invented record and nothing to say about files', async () => {
    const h = harness(async () => []);
    const demo = buildDemoSnapshot(now);
    h.record.demoReading(demo, '14d', now);
    await h.settled();
    const { view, readFailure } = h.record.demoReading(demo, '14d', now);
    expect(view?.agentLanes.length).toBeGreaterThan(5);
    expect(readFailure).toBeUndefined();
  });
});
