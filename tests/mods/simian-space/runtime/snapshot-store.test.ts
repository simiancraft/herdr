import { afterEach, describe, expect, test } from 'bun:test';
import { buildDemoSnapshot } from '../../../../src/mods/simian-space/model/demo.ts';
import type { Factory } from '../../../../src/mods/simian-space/model/types.ts';
import {
  herdrMock,
  importMod,
  installKitStandin,
  makeFakeContext,
  resetHerdrMock,
} from '../kit-standin.ts';

await installKitStandin();

const { SnapshotStore, loaderHost } = await importMod<{
  SnapshotStore: new () => {
    nowMs: number;
    frame<T>(moving: boolean, draw: () => T): T;
    cachedLiveSnapshot: unknown;
    cachedLiveIndex: unknown;
    cachedDemoSnapshot: unknown;
    cachedDemoIndex: unknown;
    cachedFamily: {
      factory: Factory;
      familyKey: string;
      summary: { childIssueIds: string[] };
    } | null;
    currentData: (
      demoMode: boolean,
      registered?: Factory[] | null,
    ) => {
      snapshot: {
        mode: string;
        bodies: { status: string }[];
        registered?: boolean;
        factories: Factory[];
        capturedAtMs: number;
      };
      index: unknown;
    };
    resolveFamily: (
      factory: Factory | null,
      familyKey: string | null,
    ) => { familyKey: string; childIssueIds: string[] } | null;
  };
  loaderHost: (cx: unknown) => {
    spawn: (run: (host: { notify: () => void }) => Promise<void>) => void;
    notify: () => void;
  };
}>('runtime/snapshot-store.ts');

const NOW = 1_760_000_000_000;

afterEach(() => {
  resetHerdrMock();
});

describe('SnapshotStore and loaderHost', () => {
  test('reads once per frame, bounds moving input age, and refreshes on stopping and at rest', () => {
    const store = new SnapshotStore();
    const clock = Date.now;
    let now = NOW;
    let reads = 0;
    let status = 'working';
    Date.now = () => now;
    herdrMock.terminals = () => {
      reads++;
      return [
        {
          address: 't1',
          state: 'live',
          status,
          name: 'Worker',
          title: 'Worker',
          cwd: '/work/app',
          labels: {},
          status_ms: NOW,
        },
      ];
    };
    const draw = (moving: boolean) =>
      store.frame(moving, () => {
        const first = store.currentData(false);
        expect(store.currentData(false).snapshot).toBe(first.snapshot);
        return first.snapshot.bodies[0]?.status;
      });
    try {
      for (let i = 0; i < 60; i++) {
        now = NOW + i * 16;
        if (i === 1) status = 'blocked';
        expect(draw(true)).toBe(i < 10 ? 'working' : 'blocked');
      }
      expect(reads).toBe(6);
      status = 'error';
      now += 1;
      expect(draw(true)).toBe('blocked');
      expect(draw(false)).toBe('error');
      status = 'idle';
      expect(draw(false)).toBe('idle');
      expect(reads).toBe(8);
    } finally {
      Date.now = clock;
    }
  });

  test('memoizes demo snapshots and live snapshots across unchanged inputs, invalidating when registered factories or live input change', () => {
    const store = new SnapshotStore();
    store.nowMs = NOW;

    // Demo cache hit
    const demo1 = store.currentData(true);
    const demo2 = store.currentData(true);
    expect(demo1.snapshot.mode).toBe('demo');
    expect(demo2.snapshot).toBe(demo1.snapshot);
    expect(demo2.index).toBe(demo1.index);

    // Live cache hit on identical Herdr inputs
    const live1 = store.currentData(false);
    const live2 = store.currentData(false);
    expect(live1.snapshot.mode).toBe('live');
    expect(live2.snapshot).toBe(live1.snapshot);
    expect(live2.index).toBe(live1.index);

    // Live cache invalidates when registered factories reference changes
    const sampleFactory = buildDemoSnapshot(NOW).factories[0] as Factory;
    const registeredList = [sampleFactory];
    const liveWithFactory = store.currentData(false, registeredList);
    expect(liveWithFactory.snapshot).not.toBe(live1.snapshot);
    expect(liveWithFactory.snapshot.registered).toBe(true);
    expect(liveWithFactory.snapshot.factories).toEqual([sampleFactory]);

    // Live cache invalidates when Herdr terminals change
    herdrMock.terminals = () => [
      {
        address: 't1',
        state: 'live',
        status: 'working',
        name: 'Worker',
        title: 'Worker',
        cwd: '/work/app',
        labels: {},
        status_ms: NOW,
      },
    ];
    const liveAfterTerminal = store.currentData(false, registeredList);
    expect(liveAfterTerminal.snapshot).not.toBe(liveWithFactory.snapshot);
  });

  test('resolveFamily caches per (factory, familyKey), invalidates when factory is replaced, and clears on null key', () => {
    const store = new SnapshotStore();
    const demoFactory = buildDemoSnapshot(NOW).factories[0] as Factory;
    const key = `${demoFactory.repository}#101`.toLowerCase();

    expect(store.resolveFamily(null, key)).toBeNull();
    expect(store.resolveFamily(demoFactory, null)).toBeNull();
    expect(store.cachedFamily).toBeNull();

    const first = store.resolveFamily(demoFactory, key);
    expect(first).not.toBeNull();
    expect(first?.childIssueIds.length).toBe(10);

    // Cache hit returns identical object
    const second = store.resolveFamily(demoFactory, key);
    expect(second).toBe(first);

    // Replaced factory object invalidates under the same key
    const replacedFactory: Factory = { ...demoFactory, cards: [...demoFactory.cards] };
    const third = store.resolveFamily(replacedFactory, key);
    expect(third).not.toBe(first);
    expect(store.cachedFamily?.factory).toBe(replacedFactory);

    // Clearing key clears cachedFamily
    expect(store.resolveFamily(replacedFactory, null)).toBeNull();
    expect(store.cachedFamily).toBeNull();
  });

  test('loaderHost forwards spawn and notify to the GPUI context', async () => {
    let notified = 0;
    const baseCx = makeFakeContext();
    const cx = {
      ...baseCx,
      notify: () => {
        notified += 1;
      },
      spawn: (run: (asyncCx: unknown) => Promise<void>) => {
        run(cx).catch(() => {});
      },
    };
    const host = loaderHost(cx);
    host.notify();
    expect(notified).toBe(1);

    let spawnedRan = false;
    host.spawn((inner) => {
      spawnedRan = true;
      inner.notify();
      return Promise.resolve();
    });
    await new Promise((r) => setTimeout(r, 0));
    expect(spawnedRan).toBe(true);
    expect(notified).toBe(2);
  });
});
