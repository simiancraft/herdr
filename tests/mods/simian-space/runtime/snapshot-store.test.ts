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
      liveFactory: Factory | null,
    ) => { snapshot: { mode: string; factories: Factory[]; capturedAtMs: number }; index: unknown };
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
  test('memoizes demo snapshots and live snapshots across unchanged inputs, invalidating when factory or live input changes', () => {
    const store = new SnapshotStore();
    store.nowMs = NOW;

    // Demo cache hit
    const demo1 = store.currentData(true, null);
    const demo2 = store.currentData(true, null);
    expect(demo1.snapshot.mode).toBe('demo');
    expect(demo2.snapshot).toBe(demo1.snapshot);
    expect(demo2.index).toBe(demo1.index);

    // Live cache hit on identical Herdr inputs
    const live1 = store.currentData(false, null);
    const live2 = store.currentData(false, null);
    expect(live1.snapshot.mode).toBe('live');
    expect(live2.snapshot).toBe(live1.snapshot);
    expect(live2.index).toBe(live1.index);

    // Live cache invalidates when active liveFactory reference changes
    const sampleFactory = buildDemoSnapshot(NOW).factories[0] as Factory;
    const liveWithFactory = store.currentData(false, sampleFactory);
    expect(liveWithFactory.snapshot).not.toBe(live1.snapshot);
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
    const liveAfterTerminal = store.currentData(false, sampleFactory);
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
