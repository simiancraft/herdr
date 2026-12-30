import { describe, expect, mock, test } from 'bun:test';
import type {
  BoardConfig,
  CachedFactory,
  SaveCacheResult,
} from '../../../../src/mods/simian-space/io/cache.ts';
import type {
  FactoryLoaderDeps,
  FactoryLoaderHost,
} from '../../../../src/mods/simian-space/io/factory-loader.ts';
import { FactoryLoader } from '../../../../src/mods/simian-space/io/factory-loader.ts';
import { BURNDOWN_BLUEPRINT } from '../../../../src/mods/simian-space/model/blueprint.data.ts';
import type { BoardTarget } from '../../../../src/mods/simian-space/model/board-url.ts';
import { FACTORY_REFRESH_INTERVAL_MS } from '../../../../src/mods/simian-space/model/factory/load.ts';
import { buildFactorySnapshot } from '../../../../src/mods/simian-space/model/factory/snapshot.ts';
import type { Factory } from '../../../../src/mods/simian-space/model/types.ts';

// Mock Herdr's runtime-only `'herdr'` module before dynamically importing cache.ts for formatCacheNotice.
await mock.module('herdr', () => ({
  agents: () => [],
  appHome: () => '/home/me/.config/herdr-app',
  checking: () => false,
  closeOverlay: () => null,
  exec: async () => ({ code: 1, stdout: '', stderr: 'unexpected default exec call' }),
  machines: () => [],
  openOverlay: () => 'overlay-id',
  panes: () => [],
  props: () => ({}),
  readTextFile: async () => null,
  run: () => null,
  spaces: () => [],
  terminals: () => [],
  theme: () => ({}),
  window: () => ({ visible: true }),
  writeTextFile: async () => null,
}));

const { formatCacheNotice, formatConfigSaveNotice, formatUnreadableConfigNotice } = await import(
  '../../../../src/mods/simian-space/io/cache.ts'
);

interface Deferred<T> {
  promise: Promise<T>;
  resolve: (value: T) => void;
  reject: (reason?: unknown) => void;
}

function deferred<T>(): Deferred<T> {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function makeBoardPage(title: string, cardCount: number, totalCount = cardCount): unknown {
  const nodes = Array.from({ length: cardCount }, (_, idx) => ({
    id: `item-${title}-${idx + 1}`,
    status: { name: '📏 Inbox', updatedAt: '2026-10-10T08:00:00Z' },
    content: {
      __typename: 'Issue',
      number: idx + 1,
      title: `feat: ${title} card ${idx + 1}`,
      url: `https://github.com/example-org/demo-repo/issues/${idx + 1}`,
      repository: { nameWithOwner: 'example-org/demo-repo' },
      state: 'OPEN',
    },
  }));
  return {
    data: {
      organization: {
        projectV2: {
          title,
          url: 'https://github.com/orgs/example-org/projects/6',
          updatedAt: '2026-10-10T09:00:00Z',
          fields: {
            nodes: [{ name: 'Status', options: [{ name: '📏 Inbox' }] }],
          },
          items: {
            totalCount,
            pageInfo: { hasNextPage: false, endCursor: null },
            nodes,
          },
        },
      },
    },
  };
}

function makeFactory(title: string, cardCount: number, fetchedAtMs: number): Factory {
  return buildFactorySnapshot([makeBoardPage(title, cardCount)], BURNDOWN_BLUEPRINT, fetchedAtMs);
}

interface TestHarness {
  loader: FactoryLoader;
  host: FactoryLoaderHost;
  flush: () => Promise<void>;
  notifyCount: () => number;
  cancelCount: () => number;
  syncedUrls: string[];
  fetchedTimestamps: number[];
  setNow: (ms: number) => void;
  setChecking: (value: boolean) => void;
  setVisible: (value: boolean) => void;
  setDemoMode: (value: boolean) => void;
}

function createHarness(overrides: Partial<FactoryLoaderDeps> = {}): TestHarness {
  let nowMs = 1_000_000;
  let checking = false;
  let visible = true;
  let demoMode = false;
  let notifies = 0;
  let cancels = 0;
  const pending: Promise<void>[] = [];
  const syncedUrls: string[] = [];
  const fetchedTimestamps: number[] = [];

  const host: FactoryLoaderHost = {
    spawn: (run) => {
      const p = run(host);
      pending.push(p);
      return {
        cancel: () => {
          cancels += 1;
        },
      };
    },
    notify: () => {
      notifies += 1;
    },
  };

  const deps: FactoryLoaderDeps = {
    fetchPages: async () => [makeBoardPage('Board A', 2)],
    loadConfig: async () => null,
    saveConfig: async () => {},
    loadCache: async () => null,
    saveCache: async () => ({ saved: true, bytes: 512 }),
    formatCacheNotice,
    formatConfigSaveNotice,
    formatUnreadableConfigNotice,
    buildSnapshot: (pages, fetchedAtMs) =>
      buildFactorySnapshot(pages, BURNDOWN_BLUEPRINT, fetchedAtMs),
    now: () => nowMs,
    isChecking: () => checking,
    isVisible: () => visible,
    isDemoMode: () => demoMode,
    onSyncUrlDraft: (url) => {
      syncedUrls.push(url);
    },
    onSnapshotFetchedAt: (ts) => {
      fetchedTimestamps.push(ts);
    },
    ...overrides,
  };

  const loader = new FactoryLoader(deps);

  const flush = async (): Promise<void> => {
    for (let i = 0; i < 6; i += 1) {
      await Promise.resolve();
      const batch = pending.splice(0, pending.length);
      if (batch.length > 0) {
        await Promise.all(batch);
      }
    }
  };

  return {
    loader,
    host,
    flush,
    notifyCount: () => notifies,
    cancelCount: () => cancels,
    syncedUrls,
    fetchedTimestamps,
    setNow: (ms) => {
      nowMs = ms;
    },
    setChecking: (v) => {
      checking = v;
    },
    setVisible: (v) => {
      visible = v;
    },
    setDemoMode: (v) => {
      demoMode = v;
    },
  };
}

const BOARD_A_URL = 'https://github.com/orgs/example-org/projects/6';
const BOARD_B_URL = 'https://github.com/orgs/example-org/projects/7';

describe('io/factory-loader contract', () => {
  test('cached reopen shows cached cards immediately then refreshes in the background', async () => {
    const cachedFactory = makeFactory('Cached Board', 3, 900_000);
    const fetchGate = deferred<unknown[]>();
    const savedCaches: CachedFactory[] = [];

    const h = createHarness({
      loadConfig: async () => ({ url: BOARD_A_URL, machine: 'desk' }),
      loadCache: async (url) =>
        url === BOARD_A_URL
          ? { url, machine: 'desk', fetchedAtMs: 900_000, factory: cachedFactory }
          : null,
      fetchPages: () => fetchGate.promise,
      saveCache: (entry) => {
        savedCaches.push(entry);
        return Promise.resolve({ saved: true, bytes: 1024 });
      },
    });

    h.loader.startInit(h.host);
    // Let config + cache load run while gh fetch is still pending
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();

    const mid = h.loader.snapshot();
    expect(mid.boardConfig).toEqual({ url: BOARD_A_URL, machine: 'desk' });
    expect(mid.loadState.kind).toBe('loading');
    if (mid.loadState.kind === 'loading') {
      expect(mid.loadState.previous?.factory.name).toBe('Cached Board');
      expect(mid.loadState.previous?.factory.cards).toHaveLength(3);
      expect(mid.loadState.previous?.fetchedAtMs).toBe(900_000);
    }
    expect(mid.activeFactory?.cards).toHaveLength(3);
    expect(h.syncedUrls).toEqual([BOARD_A_URL]);

    // Now the live fetch completes with fresh cards
    h.setNow(1_050_000);
    fetchGate.resolve([makeBoardPage('Fresh Board', 5)]);
    await h.flush();

    const done = h.loader.snapshot();
    expect(done.loadState.kind).toBe('ready');
    if (done.loadState.kind === 'ready') {
      expect(done.loadState.current.factory.name).toBe('Fresh Board');
      expect(done.loadState.current.factory.cards).toHaveLength(5);
      expect(done.loadState.current.fetchedAtMs).toBe(1_050_000);
    }
    expect(savedCaches).toHaveLength(1);
    expect(savedCaches[0]?.machine).toBe('desk');
    expect(savedCaches[0]?.fetchedAtMs).toBe(1_050_000);
    expect(h.fetchedTimestamps).toEqual([1_050_000]);
  });

  test('refresh is strictly single-flight across manual and auto refresh calls', async () => {
    let fetchCalls = 0;
    let gate = deferred<unknown[]>();

    const h = createHarness({
      loadConfig: async () => ({ url: BOARD_A_URL, machine: null }),
      fetchPages: () => {
        fetchCalls += 1;
        return gate.promise;
      },
    });

    h.loader.startInit(h.host);
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();
    expect(fetchCalls).toBe(1);
    expect(h.loader.snapshot().savingOrLoading).toBe(true);

    // Second manual refresh and auto refresh during in-flight must not start another gh read
    h.loader.startRefresh(h.host);
    h.setNow(1_000_000 + FACTORY_REFRESH_INTERVAL_MS + 1_000);
    expect(h.loader.maybeAutoRefresh(h.host, 1_000_000 + FACTORY_REFRESH_INTERVAL_MS + 1_000)).toBe(
      false,
    );
    expect(fetchCalls).toBe(1);

    // Complete first read -> next manual refresh runs normally
    gate.resolve([makeBoardPage('First', 2)]);
    await h.flush();
    expect(h.loader.snapshot().savingOrLoading).toBe(false);

    gate = deferred<unknown[]>();
    h.loader.startRefresh(h.host);
    expect(fetchCalls).toBe(2);
    gate.resolve([makeBoardPage('Second', 4)]);
    await h.flush();
    expect(h.loader.snapshot().activeFactory?.cards).toHaveLength(4);
  });

  test('result or error from an older generation never overwrites a newer save/refresh', async () => {
    const fetchA = deferred<unknown[]>();
    const fetchB = deferred<unknown[]>();
    const requestedUrls: string[] = [];

    const h = createHarness({
      loadConfig: async () => ({ url: BOARD_A_URL, machine: null }),
      fetchPages: (target: BoardTarget) => {
        requestedUrls.push(target.url);
        return target.url === BOARD_A_URL ? fetchA.promise : fetchB.promise;
      },
    });

    h.loader.startInit(h.host);
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();
    expect(requestedUrls).toEqual([BOARD_A_URL]);

    // Switch to Board B while Board A's read is still in flight
    h.loader.openConfig();
    h.loader.setUrlDraft(BOARD_B_URL);
    expect(h.loader.saveConfig(h.host)).toBe(true);
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();
    expect(requestedUrls).toEqual([BOARD_A_URL, BOARD_B_URL]);

    // Newer generation B completes first
    h.setNow(2_000_000);
    fetchB.resolve([makeBoardPage('Board B', 6)]);
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();

    expect(h.loader.snapshot().loadState.kind).toBe('ready');
    expect(h.loader.snapshot().activeFactory?.name).toBe('Board B');
    expect(h.loader.snapshot().activeFactory?.cards).toHaveLength(6);

    // Stale generation A resolves late -> MUST be ignored completely
    h.setNow(2_100_000);
    fetchA.resolve([makeBoardPage('Stale Board A', 1)]);
    await h.flush();

    expect(h.loader.snapshot().loadState.kind).toBe('ready');
    expect(h.loader.snapshot().activeFactory?.name).toBe('Board B');
    expect(h.loader.snapshot().activeFactory?.cards).toHaveLength(6);
    expect(h.loader.snapshot().savingOrLoading).toBe(false);

    // Older generation rejecting late also never overwrites a newer ready state with stale
    const fetch1 = deferred<unknown[]>();
    const fetch2 = deferred<unknown[]>();
    let n = 0;
    const hErr = createHarness({
      loadConfig: async () => ({ url: BOARD_A_URL, machine: null }),
      fetchPages: () => {
        n += 1;
        return n === 1 ? fetch1.promise : fetch2.promise;
      },
    });
    hErr.loader.startInit(hErr.host);
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();
    hErr.loader.openConfig();
    hErr.loader.setMachineDraft('desk');
    expect(hErr.loader.saveConfig(hErr.host)).toBe(true);
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();
    fetch2.resolve([makeBoardPage('Board B Desk', 4)]);
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();
    fetch1.reject(new Error('late error from superseded generation'));
    await hErr.flush();
    expect(hErr.loader.snapshot().loadState.kind).toBe('ready');
    expect(hErr.loader.snapshot().activeFactory?.name).toBe('Board B Desk');
  });

  test('failed refresh after a good load becomes stale preserving the last complete board (including M2 incomplete reads)', async () => {
    let attempt = 0;
    const h = createHarness({
      loadConfig: async () => ({ url: BOARD_A_URL, machine: null }),
      fetchPages: () => {
        attempt += 1;
        if (attempt === 1) return Promise.resolve([makeBoardPage('Good Board', 4)]);
        if (attempt === 2) return Promise.reject(new Error('gh auth required on desk'));
        // Attempt 3: M2 incomplete board read (totalCount 10 but only 2 nodes returned)
        return Promise.resolve([makeBoardPage('Short Board', 2, 10)]);
      },
    });

    h.setNow(1_000_000);
    h.loader.startInit(h.host);
    await h.flush();

    expect(h.loader.snapshot().loadState.kind).toBe('ready');
    expect(h.loader.snapshot().activeFactory?.cards).toHaveLength(4);

    // Attempt 2: gh failure -> stale with previous complete board preserved
    h.setNow(1_500_000);
    h.loader.startRefresh(h.host);
    await h.flush();

    const stale1 = h.loader.snapshot().loadState;
    expect(stale1.kind).toBe('stale');
    if (stale1.kind === 'stale') {
      expect(stale1.current.factory.name).toBe('Good Board');
      expect(stale1.current.factory.cards).toHaveLength(4);
      expect(stale1.current.fetchedAtMs).toBe(1_000_000);
      expect(stale1.failure).toContain('gh auth required on desk');
    }

    // Attempt 3: M2 incomplete read -> still stale with previous complete board preserved, never ready
    h.setNow(1_600_000);
    h.loader.startRefresh(h.host);
    await h.flush();

    const stale2 = h.loader.snapshot().loadState;
    expect(stale2.kind).toBe('stale');
    if (stale2.kind === 'stale') {
      expect(stale2.current.factory.name).toBe('Good Board');
      expect(stale2.current.factory.cards).toHaveLength(4);
      expect(stale2.failure).toContain('Incomplete board read');
    }
  });

  test('failed first load with no prior board enters failed state (never empty ready)', async () => {
    const h = createHarness({
      loadConfig: async () => ({ url: BOARD_A_URL, machine: null }),
      fetchPages: () => Promise.reject(new Error('gh not installed on this machine')),
    });

    h.loader.startInit(h.host);
    await h.flush();

    expect(h.loader.snapshot().loadState).toEqual({
      kind: 'failed',
      failure: 'gh not installed on this machine',
    });
    expect(h.loader.snapshot().activeFactory).toBeNull();
  });

  test('save persists normalized URL and machine then loads cache and refreshes; invalid URL is refused', async () => {
    const savedConfigs: BoardConfig[] = [];
    const fetchCalls: Array<{ url: string; machine: string | null }> = [];

    const h = createHarness({
      saveConfig: (cfg) => {
        savedConfigs.push(cfg);
        return Promise.resolve();
      },
      fetchPages: (target, opts) => {
        fetchCalls.push({ url: target.url, machine: opts.machine });
        return Promise.resolve([makeBoardPage('Saved Board', 3)]);
      },
    });

    // Invalid URL is refused
    h.loader.setUrlDraft('https://example.com/not-a-board');
    expect(h.loader.saveConfig(h.host)).toBe(false);
    expect(savedConfigs).toEqual([]);

    // Valid URL with view suffix normalizes to canonical project URL and runs on chosen machine
    h.loader.openConfig();
    h.loader.setUrlDraft(`${BOARD_A_URL}/views/1`);
    h.loader.setMachineDraft('laptop');
    expect(h.loader.saveConfig(h.host)).toBe(true);
    expect(h.loader.snapshot().editingConfig).toBe(false);
    expect(h.loader.snapshot().boardConfig).toEqual({ url: BOARD_A_URL, machine: 'laptop' });

    await h.flush();
    expect(savedConfigs).toEqual([{ url: BOARD_A_URL, machine: 'laptop' }]);
    expect(fetchCalls).toEqual([{ url: BOARD_A_URL, machine: 'laptop' }]);
    expect(h.loader.snapshot().loadState.kind).toBe('ready');
    expect(h.loader.snapshot().activeFactory?.cards).toHaveLength(3);
  });

  test('cancel restores the saved URL and machine and leaves editing mode', async () => {
    const h = createHarness({
      loadConfig: async () => ({ url: BOARD_A_URL, machine: 'desk' }),
    });

    // Before any board is configured, cancel is a no-op returning false
    expect(h.loader.cancelConfig()).toBe(false);

    h.loader.startInit(h.host);
    await h.flush();

    h.loader.openConfig();
    expect(h.loader.snapshot().editingConfig).toBe(true);
    expect(h.loader.setUrlDraft(BOARD_B_URL)).toBe(true);
    expect(h.loader.setMachineDraft('laptop')).toBe(true);
    expect(h.loader.snapshot().urlDraft).toBe(BOARD_B_URL);
    expect(h.loader.snapshot().machineDraft).toBe('laptop');

    expect(h.loader.cancelConfig()).toBe(true);
    expect(h.loader.snapshot().editingConfig).toBe(false);
    expect(h.loader.snapshot().urlDraft).toBe(BOARD_A_URL);
    expect(h.loader.snapshot().machineDraft).toBe('desk');
    expect(h.syncedUrls[h.syncedUrls.length - 1]).toBe(BOARD_A_URL);
  });

  test('surfaces cache notice for too-large and write-failed results and clears it on success', async () => {
    let nextSaveResult: SaveCacheResult = {
      saved: false,
      reason: 'too-large',
      bytes: 1_500_000,
      maxBytes: 1_048_576,
    };

    const h = createHarness({
      loadConfig: async () => ({ url: BOARD_A_URL, machine: null }),
      saveCache: async () => nextSaveResult,
    });

    h.loader.startInit(h.host);
    await h.flush();
    expect(h.loader.snapshot().cacheNotice).toContain('too large to cache');

    nextSaveResult = { saved: false, reason: 'write-failed', message: 'CAS conflict' };
    h.loader.startRefresh(h.host);
    await h.flush();
    expect(h.loader.snapshot().cacheNotice).toBe(
      'Could not save the board cache this time. Live refreshes still work.',
    );

    nextSaveResult = { saved: false, reason: 'unreadable-prior', message: 'stale snapshot' };
    h.loader.startRefresh(h.host);
    await h.flush();
    expect(h.loader.snapshot().cacheNotice).toBe(
      'Cache save failed. Remove data/simian-space/factory-cache.json from your Herdr home to let caching resume. Live refreshes still work.',
    );

    nextSaveResult = { saved: true, bytes: 2048 };
    h.loader.startRefresh(h.host);
    await h.flush();
    expect(h.loader.snapshot().cacheNotice).toBeNull();

    // Switching URL clears any prior cache notice and loads cached board for the new URL before refreshing
    nextSaveResult = {
      saved: false,
      reason: 'too-large',
      bytes: 1_500_000,
      maxBytes: 1_048_576,
    };
    h.loader.startRefresh(h.host);
    await h.flush();
    expect(h.loader.snapshot().cacheNotice).toContain('too large to cache');

    const boardBCache = makeFactory('Cached B', 7, 950_000);
    const gateB = deferred<unknown[]>();
    const hSwitch = createHarness({
      loadConfig: async () => ({ url: BOARD_A_URL, machine: null }),
      loadCache: async (url) =>
        url === BOARD_B_URL
          ? { url, machine: null, fetchedAtMs: 950_000, factory: boardBCache }
          : null,
      fetchPages: async (target) =>
        target.url === BOARD_B_URL ? gateB.promise : [makeBoardPage('Board A', 2)],
      saveCache: async () => ({
        saved: false,
        reason: 'too-large',
        bytes: 1_500_000,
        maxBytes: 1_048_576,
      }),
    });
    hSwitch.loader.startInit(hSwitch.host);
    await hSwitch.flush();
    expect(hSwitch.loader.snapshot().cacheNotice).toContain('too large to cache');

    hSwitch.loader.openConfig();
    hSwitch.loader.setUrlDraft(BOARD_B_URL);
    expect(hSwitch.loader.saveConfig(hSwitch.host)).toBe(true);
    expect(hSwitch.loader.snapshot().cacheNotice).toBeNull();
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();
    expect(hSwitch.loader.snapshot().loadState.kind).toBe('loading');
    expect(hSwitch.loader.snapshot().activeFactory?.name).toBe('Cached B');
    expect(hSwitch.loader.snapshot().activeFactory?.cards).toHaveLength(7);

    gateB.resolve([makeBoardPage('Fresh B', 8)]);
    await hSwitch.flush();
    expect(hSwitch.loader.snapshot().activeFactory?.name).toBe('Fresh B');
  });

  test('respects checking, demo mode, visibility, and 5-minute auto-refresh cadence and cancels tasks on close', async () => {
    let fetchCalls = 0;
    const h = createHarness({
      loadConfig: async () => ({ url: BOARD_A_URL, machine: null }),
      fetchPages: () => {
        fetchCalls += 1;
        return Promise.resolve([makeBoardPage('Board', 1)]);
      },
    });

    // While checking, init does not run
    h.setChecking(true);
    h.loader.startInit(h.host);
    await h.flush();
    expect(fetchCalls).toBe(0);

    // Demo mode loads config/cache on init without starting live gh refresh
    h.setChecking(false);
    h.setDemoMode(true);
    h.loader.startInit(h.host);
    await h.flush();
    expect(h.loader.snapshot().boardConfig?.url).toBe(BOARD_A_URL);
    expect(fetchCalls).toBe(0);

    // Leaving demo mode allows auto-refresh immediately
    h.setDemoMode(false);
    h.setNow(1_000_000);
    expect(h.loader.maybeAutoRefresh(h.host, 1_000_000)).toBe(true);
    await h.flush();
    expect(fetchCalls).toBe(1);

    // Before 5 minutes -> skipped; when hidden -> skipped; at 5 minutes while visible -> refreshes
    expect(h.loader.maybeAutoRefresh(h.host, 1_000_000 + FACTORY_REFRESH_INTERVAL_MS - 1)).toBe(
      false,
    );
    h.setVisible(false);
    expect(h.loader.maybeAutoRefresh(h.host, 1_000_000 + FACTORY_REFRESH_INTERVAL_MS)).toBe(false);
    h.setVisible(true);
    expect(h.loader.maybeAutoRefresh(h.host, 1_000_000 + FACTORY_REFRESH_INTERVAL_MS)).toBe(true);
    await h.flush();
    expect(fetchCalls).toBe(2);

    // Active refresh task is cancelled cleanly on close()
    const hold = deferred<unknown[]>();
    const h2 = createHarness({
      loadConfig: () => Promise.resolve({ url: BOARD_A_URL, machine: null }),
      fetchPages: () => hold.promise,
    });
    h2.loader.startInit(h2.host);
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();
    h2.loader.close();
    expect(h2.cancelCount()).toBeGreaterThanOrEqual(1);
    hold.resolve([makeBoardPage('Ignored', 1)]);
    await h2.flush();
  });

  test('S2: saving a new board URL or changing the machine clears the old board immediately and never shows another machine snapshot on failure', async () => {
    const saveGate = deferred<void>();
    const fetchB = deferred<unknown[]>();
    let fetchCount = 0;

    const h = createHarness({
      loadConfig: () => Promise.resolve({ url: BOARD_A_URL, machine: null }),
      saveConfig: () => saveGate.promise,
      fetchPages: (target) => {
        fetchCount += 1;
        return target.url === BOARD_A_URL
          ? Promise.resolve([makeBoardPage('Old Board A', 4)])
          : fetchB.promise;
      },
    });

    h.loader.startInit(h.host);
    await h.flush();
    expect(h.loader.snapshot().loadState.kind).toBe('ready');
    expect(h.loader.snapshot().activeFactory?.name).toBe('Old Board A');
    expect(h.loader.snapshot().activeFactory?.cards).toHaveLength(4);

    // S2 + gap 5: changing ONLY the machine resets loadState immediately, checks cache with the new
    // machine name (never null), and if the new machine's fetch fails enters `failed` (never `stale`
    // showing the previous machine's account snapshot).
    const sameUrlSave = deferred<void>();
    const machineCacheLookups: [string, string | null][] = [];
    const hMachine = createHarness({
      loadConfig: () => Promise.resolve({ url: BOARD_A_URL, machine: 'alpha' }),
      saveConfig: () => sameUrlSave.promise,
      loadCache: (url, machine) => {
        machineCacheLookups.push([url, machine]);
        return Promise.resolve(null);
      },
      fetchPages: (_target, opts) =>
        opts.machine === 'alpha'
          ? Promise.resolve([makeBoardPage('Seen by alpha account', 4)])
          : Promise.reject(new Error('GitHub CLI (gh) is not signed in on machine "beta".')),
    });
    hMachine.loader.startInit(hMachine.host);
    await hMachine.flush();
    expect(hMachine.loader.snapshot().activeFactory?.name).toBe('Seen by alpha account');

    hMachine.loader.openConfig();
    hMachine.loader.setMachineDraft('beta');
    expect(hMachine.loader.saveConfig(hMachine.host)).toBe(true);
    // Synchronously cleared before save or fetch resolves
    expect(hMachine.loader.snapshot().loadState).toEqual({ kind: 'never-loaded' });
    expect(hMachine.loader.snapshot().activeFactory).toBeNull();
    expect(hMachine.loader.snapshot().cacheNotice).toBeNull();

    sameUrlSave.resolve();
    await hMachine.flush();
    // Gap 5: saveConfig queried cache with the new machine ('beta'), not null
    expect(machineCacheLookups).toEqual([
      [BOARD_A_URL, 'alpha'],
      [BOARD_A_URL, 'beta'],
    ]);
    // Failed fetch on beta enters failed (no alpha board left behind as stale)
    expect(hMachine.loader.snapshot().boardConfig).toEqual({ url: BOARD_A_URL, machine: 'beta' });
    expect(hMachine.loader.snapshot().loadState.kind).toBe('failed');
    expect(hMachine.loader.snapshot().activeFactory).toBeNull();

    // Saving the exact same URL and machine keeps the current board visible while refreshing
    const hSame = createHarness({
      loadConfig: () => Promise.resolve({ url: BOARD_A_URL, machine: 'alpha' }),
      fetchPages: () => Promise.resolve([makeBoardPage('Same Board A', 3)]),
    });
    hSame.loader.startInit(hSame.host);
    await hSame.flush();
    hSame.loader.openConfig();
    expect(hSame.loader.saveConfig(hSame.host)).toBe(true);
    expect(hSame.loader.snapshot().loadState.kind).toBe('ready');
    expect(hSame.loader.snapshot().activeFactory?.name).toBe('Same Board A');
    await hSame.flush();

    // Changing to a NEW URL wipes the old board's cards immediately (synchronously)
    h.loader.openConfig();
    h.loader.setUrlDraft(BOARD_B_URL);
    expect(h.loader.saveConfig(h.host)).toBe(true);
    expect(h.loader.snapshot().loadState).toEqual({ kind: 'never-loaded' });
    expect(h.loader.snapshot().activeFactory).toBeNull();
    expect(h.loader.snapshot().cacheNotice).toBeNull();

    saveGate.resolve();
    fetchB.resolve([makeBoardPage('New Board B', 2)]);
    await h.flush();
    expect(fetchCount).toBe(2);
    expect(h.loader.snapshot().activeFactory?.name).toBe('New Board B');
  });

  test('in-flight refresh for old URL or machine resolving after saveConfig (before new refresh starts) never lands', async () => {
    // Fake host with a literal no-op cancel so the generation guard alone must reject the stale fetch
    const makeNoOpCancelHost = () => {
      const pending: Promise<void>[] = [];
      let notifies = 0;
      const host: FactoryLoaderHost = {
        spawn: (run) => {
          pending.push(run(host));
          return { cancel: () => {} };
        },
        notify: () => {
          notifies += 1;
        },
      };
      const flush = async () => {
        for (let i = 0; i < 6; i += 1) {
          await Promise.resolve();
          const batch = pending.splice(0, pending.length);
          if (batch.length > 0) await Promise.all(batch);
        }
      };
      return { host, flush, notifyCount: () => notifies };
    };

    // Case A: URL change while old fetch is in flight and saveConfig is still awaiting
    const fetchA = deferred<unknown[]>();
    const fetchB = deferred<unknown[]>();
    const saveGateA = deferred<void>();
    const runnerA = makeNoOpCancelHost();
    const loaderA = new FactoryLoader({
      fetchPages: (target) => (target.url === BOARD_A_URL ? fetchA.promise : fetchB.promise),
      loadConfig: () => Promise.resolve({ url: BOARD_A_URL, machine: null }),
      saveConfig: () => saveGateA.promise,
      loadCache: () => Promise.resolve(null),
      saveCache: () => Promise.resolve({ saved: true, bytes: 256 }),
      formatCacheNotice,
      buildSnapshot: (pages, ts) => buildFactorySnapshot(pages, BURNDOWN_BLUEPRINT, ts),
      now: () => 1_000_000,
      isChecking: () => false,
      isVisible: () => true,
      isDemoMode: () => false,
    });

    loaderA.startInit(runnerA.host);
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();

    loaderA.openConfig();
    loaderA.setUrlDraft(BOARD_B_URL);
    expect(loaderA.saveConfig(runnerA.host)).toBe(true);

    // Resolve old Board A refresh BEFORE saveGateA resolves (so Board B's startRefresh has NOT run yet)
    fetchA.resolve([makeBoardPage('Stale Board A', 9)]);
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();
    expect(loaderA.snapshot().loadState).toEqual({ kind: 'never-loaded' });
    expect(loaderA.snapshot().activeFactory).toBeNull();

    saveGateA.resolve();
    fetchB.resolve([makeBoardPage('Fresh Board B', 2)]);
    await runnerA.flush();
    expect(loaderA.snapshot().activeFactory?.name).toBe('Fresh Board B');

    // Case B: Machine change on same URL while old machine's fetch is in flight and saveConfig is awaiting
    const fetchLocal = deferred<unknown[]>();
    const fetchDesk = deferred<unknown[]>();
    const saveGateM = deferred<void>();
    const runnerM = makeNoOpCancelHost();
    const loaderM = new FactoryLoader({
      fetchPages: (_target, opts) =>
        opts.machine === null ? fetchLocal.promise : fetchDesk.promise,
      loadConfig: () => Promise.resolve({ url: BOARD_A_URL, machine: null }),
      saveConfig: () => saveGateM.promise,
      loadCache: () => Promise.resolve(null),
      saveCache: () => Promise.resolve({ saved: true, bytes: 256 }),
      formatCacheNotice,
      buildSnapshot: (pages, ts) => buildFactorySnapshot(pages, BURNDOWN_BLUEPRINT, ts),
      now: () => 1_000_000,
      isChecking: () => false,
      isVisible: () => true,
      isDemoMode: () => false,
    });

    loaderM.startInit(runnerM.host);
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();

    loaderM.openConfig();
    loaderM.setMachineDraft('desk');
    expect(loaderM.saveConfig(runnerM.host)).toBe(true);

    // Resolve old local-machine fetch BEFORE saveGateM resolves -> must NOT land
    fetchLocal.resolve([makeBoardPage('Stale Local Machine', 5)]);
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();
    expect(loaderM.snapshot().activeFactory).toBeNull();

    saveGateM.resolve();
    fetchDesk.resolve([makeBoardPage('Fresh Desk Machine', 3)]);
    await runnerM.flush();
    expect(loaderM.snapshot().activeFactory?.name).toBe('Fresh Desk Machine');
  });

  test('cache notice from an older generation resolving late never overwrites the newer generation', async () => {
    const saveCache1 = deferred<SaveCacheResult>();
    const saveCache2 = deferred<SaveCacheResult>();
    let cacheWriteCall = 0;

    const h = createHarness({
      loadConfig: () => Promise.resolve({ url: BOARD_A_URL, machine: null }),
      fetchPages: (target) =>
        Promise.resolve([makeBoardPage(target.url === BOARD_A_URL ? 'Board A' : 'Board B', 2)]),
      saveCache: () => {
        cacheWriteCall += 1;
        return cacheWriteCall === 1 ? saveCache1.promise : saveCache2.promise;
      },
    });

    // Generation 1 fetches Board A and blocks while writing its cache
    h.loader.startInit(h.host);
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();
    expect(cacheWriteCall).toBe(1);

    // Switch to Board B (generation 2) and complete its cache write cleanly -> cacheNotice is null
    h.loader.openConfig();
    h.loader.setUrlDraft(BOARD_B_URL);
    expect(h.loader.saveConfig(h.host)).toBe(true);
    saveCache2.resolve({ saved: true, bytes: 512 });
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();
    expect(h.loader.snapshot().activeFactory?.name).toBe('Board B');
    expect(h.loader.snapshot().cacheNotice).toBeNull();

    // Older generation 1's saveCache resolves late with too-large -> MUST NOT surface a notice
    saveCache1.resolve({
      saved: false,
      reason: 'too-large',
      bytes: 2_000_000,
      maxBytes: 1_048_576,
    });
    await h.flush();
    expect(h.loader.snapshot().cacheNotice).toBeNull();
  });

  test('init in demo mode loads cached board without fetching or entering loading state', async () => {
    let fetchCalls = 0;
    const cachedFactory = makeFactory('Cached Demo Skip', 3, 900_000);

    const h = createHarness({
      loadConfig: () => Promise.resolve({ url: BOARD_A_URL, machine: null }),
      loadCache: () =>
        Promise.resolve({
          url: BOARD_A_URL,
          machine: null,
          fetchedAtMs: 900_000,
          factory: cachedFactory,
        }),
      fetchPages: () => {
        fetchCalls += 1;
        return Promise.resolve([makeBoardPage('Should Not Fetch', 1)]);
      },
    });

    h.setDemoMode(true);
    h.loader.startInit(h.host);
    await h.flush();

    expect(fetchCalls).toBe(0);
    expect(h.loader.snapshot().loadState.kind).toBe('ready');
    expect(h.loader.snapshot().activeFactory?.name).toBe('Cached Demo Skip');
    expect(h.loader.snapshot().savingOrLoading).toBe(false);

    // Direct startRefresh (Refresh button path) while in demo mode also makes no fetch and changes no state
    const stateBeforeRefresh = h.loader.snapshot().loadState;
    const notifiesBeforeRefresh = h.notifyCount();
    h.loader.startRefresh(h.host);
    await h.flush();

    expect(fetchCalls).toBe(0);
    expect(h.loader.snapshot().loadState).toEqual(stateBeforeRefresh);
    expect(h.loader.snapshot().savingOrLoading).toBe(false);
    expect(h.notifyCount()).toBe(notifiesBeforeRefresh);
  });

  test('after close(), late refresh resolution, rejection, or saveConfig completion changes nothing and notifies nobody', async () => {
    // Case 1: late refresh resolve after close()
    const holdResolve = deferred<unknown[]>();
    let cacheWrites = 0;
    const h1 = createHarness({
      loadConfig: () => Promise.resolve({ url: BOARD_A_URL, machine: null }),
      fetchPages: () => holdResolve.promise,
      saveCache: () => {
        cacheWrites += 1;
        return Promise.resolve({ saved: true, bytes: 256 });
      },
    });

    h1.loader.startInit(h1.host);
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();
    expect(h1.loader.snapshot().loadState.kind).toBe('loading');

    h1.loader.close();
    const notifiesAfterClose1 = h1.notifyCount();
    const stateAfterClose1 = h1.loader.snapshot().loadState;

    holdResolve.resolve([makeBoardPage('Late After Close', 5)]);
    await h1.flush();

    expect(h1.loader.snapshot().loadState).toEqual(stateAfterClose1);
    expect(h1.loader.snapshot().activeFactory).toBeNull();
    expect(h1.notifyCount()).toBe(notifiesAfterClose1);
    expect(cacheWrites).toBe(0);
    expect(h1.fetchedTimestamps).toEqual([]);

    // Case 2: late refresh rejection after close()
    const holdReject = deferred<unknown[]>();
    const h2 = createHarness({
      loadConfig: () => Promise.resolve({ url: BOARD_A_URL, machine: null }),
      fetchPages: () => holdReject.promise,
    });

    h2.loader.startInit(h2.host);
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();

    h2.loader.close();
    const notifiesAfterClose2 = h2.notifyCount();
    const stateAfterClose2 = h2.loader.snapshot().loadState;

    holdReject.reject(new Error('late network error after close'));
    await h2.flush();

    expect(h2.loader.snapshot().loadState).toEqual(stateAfterClose2);
    expect(h2.notifyCount()).toBe(notifiesAfterClose2);

    // Case 3: late saveConfig completion after close() does not load cache, refresh, or notify
    const holdSave = deferred<void>();
    let postCloseFetches = 0;
    const h3 = createHarness({
      saveConfig: () => holdSave.promise,
      fetchPages: () => {
        postCloseFetches += 1;
        return Promise.resolve([makeBoardPage('Should Not Load', 1)]);
      },
    });
    h3.loader.setUrlDraft(BOARD_A_URL);
    expect(h3.loader.saveConfig(h3.host)).toBe(true);
    h3.loader.close();
    const notifiesAfterClose3 = h3.notifyCount();

    holdSave.resolve();
    await h3.flush();

    expect(postCloseFetches).toBe(0);
    expect(h3.loader.snapshot().loadState).toEqual({ kind: 'never-loaded' });
    expect(h3.notifyCount()).toBe(notifiesAfterClose3);
  });

  test('S3 + S4: configNotice splits ordinary vs unreadable-prior failures, stays visible across failed or ready fetches, and clears only on successful save', async () => {
    let nextConfigSave: SaveCacheResult = {
      saved: false,
      reason: 'write-failed',
      message: 'CAS conflict',
    };
    let shouldFailFetch = true;
    const h = createHarness({
      saveConfig: () => Promise.resolve(nextConfigSave),
      fetchPages: () =>
        shouldFailFetch
          ? Promise.reject(new Error('network down'))
          : Promise.resolve([makeBoardPage('Board A', 2)]),
    });

    h.loader.openConfig();
    h.loader.setUrlDraft(BOARD_A_URL);
    expect(h.loader.saveConfig(h.host)).toBe(true);
    await h.flush();

    // Even when first fetch fails (failed state), ordinary settings error stays visible with no file remedy
    expect(h.loader.snapshot().loadState.kind).toBe('failed');
    expect(h.loader.snapshot().configNotice).toBe(
      'Could not save board settings this time. Changes apply only to this session.',
    );

    // Fetching successfully on Retry does NOT clear configNotice
    shouldFailFetch = false;
    h.loader.startRefresh(h.host);
    await h.flush();
    expect(h.loader.snapshot().loadState.kind).toBe('ready');
    expect(h.loader.snapshot().cacheNotice).toBeNull();
    expect(h.loader.snapshot().configNotice).toBe(
      'Could not save board settings this time. Changes apply only to this session.',
    );

    // Unreadable-prior failure on replacement save names board-config.json to move aside
    nextConfigSave = { saved: false, reason: 'unreadable-prior', message: 'stale snapshot' };
    h.loader.openConfig();
    h.loader.setMachineDraft('vps');
    expect(h.loader.saveConfig(h.host)).toBe(true);
    await h.flush();
    expect(h.loader.snapshot().configNotice).toBe(
      'Settings apply only to this session. Move data/simian-space/board-config.json aside in your Herdr home, then save again.',
    );

    // Subsequent successful save clears configNotice
    nextConfigSave = { saved: true, bytes: 96 };
    h.loader.openConfig();
    expect(h.loader.saveConfig(h.host)).toBe(true);
    await h.flush();
    expect(h.loader.snapshot().configNotice).toBeNull();

    // Unreadable prior board-config.json on startInit surfaces startup notice immediately AND notifies (Review 9 row 19)
    const hUnreadableInit = createHarness({
      loadConfigDetailed: () => Promise.resolve({ config: null, unreadable: true }),
    });
    expect(hUnreadableInit.notifyCount()).toBe(0);
    hUnreadableInit.loader.startInit(hUnreadableInit.host);
    await hUnreadableInit.flush();
    expect(hUnreadableInit.loader.snapshot().loadState).toEqual({ kind: 'never-loaded' });
    expect(hUnreadableInit.loader.snapshot().configNotice).toBe(
      'Cannot read data/simian-space/board-config.json in your Herdr home. Move it aside, then save your settings again.',
    );
    expect(hUnreadableInit.notifyCount()).toBe(1);

    // Review 9 row 20: a thrown/rejected saveConfig during an active save sets the ordinary settings notice and notifies
    const hThrownSave = createHarness({
      saveConfig: (): Promise<void> => Promise.reject(new Error('disk full')),
    });
    hThrownSave.setDemoMode(true); // prevent startRefresh from masking catch-block notify()
    hThrownSave.loader.openConfig();
    hThrownSave.loader.setUrlDraft(BOARD_A_URL);
    const notifiesBeforeSave = hThrownSave.notifyCount();
    expect(hThrownSave.loader.saveConfig(hThrownSave.host)).toBe(true);
    const notifiesAfterStart = hThrownSave.notifyCount();
    expect(notifiesAfterStart).toBeGreaterThan(notifiesBeforeSave);
    await hThrownSave.flush();
    expect(hThrownSave.loader.snapshot().configNotice).toBe(
      'Could not save board settings this time. Changes apply only to this session.',
    );
    expect(hThrownSave.notifyCount()).toBeGreaterThan(notifiesAfterStart);

    // Review 9 row 21: a superseded init resolving { config: null, unreadable: true } after saveConfig
    // never overwrites the newer save's configNotice (tested with no-op cancel so generation guard is pinned).
    const staleInitGate = deferred<{ config: BoardConfig | null; unreadable: boolean }>();
    const pendingTasks: Promise<void>[] = [];
    const noOpCancelHost: FactoryLoaderHost = {
      spawn: (run) => {
        pendingTasks.push(run(noOpCancelHost));
        return { cancel: () => {} };
      },
      notify: () => {},
    };
    const flushNoOp = async (): Promise<void> => {
      for (let i = 0; i < 6; i += 1) {
        await Promise.resolve();
        const batch = pendingTasks.splice(0, pendingTasks.length);
        if (batch.length > 0) await Promise.allSettled(batch);
      }
    };
    const loaderSuperseded = new FactoryLoader({
      fetchPages: () => Promise.resolve([makeBoardPage('Saved B', 2)]),
      loadConfig: () => Promise.resolve(null),
      loadConfigDetailed: () => staleInitGate.promise,
      saveConfig: () => Promise.resolve({ saved: false, reason: 'write-failed', message: 'busy' }),
      loadCache: () => Promise.resolve(null),
      saveCache: () => Promise.resolve({ saved: true, bytes: 128 }),
      formatCacheNotice,
      formatConfigSaveNotice,
      formatUnreadableConfigNotice,
      buildSnapshot: (pages, fetchedAtMs) =>
        buildFactorySnapshot(pages, BURNDOWN_BLUEPRINT, fetchedAtMs),
      now: () => 2_000_000,
      isChecking: () => false,
      isVisible: () => true,
      isDemoMode: () => false,
    });
    loaderSuperseded.startInit(noOpCancelHost);
    loaderSuperseded.openConfig();
    loaderSuperseded.setUrlDraft(BOARD_B_URL);
    expect(loaderSuperseded.saveConfig(noOpCancelHost)).toBe(true);
    for (let i = 0; i < 8; i += 1) {
      await Promise.resolve();
    }
    expect(loaderSuperseded.snapshot().configNotice).toBe(
      'Could not save board settings this time. Changes apply only to this session.',
    );
    // Now the stale init resolves unreadable: true -> MUST NOT overwrite the save's notice
    staleInitGate.resolve({ config: null, unreadable: true });
    await flushNoOp();
    expect(loaderSuperseded.snapshot().configNotice).toBe(
      'Could not save board settings this time. Changes apply only to this session.',
    );

    // Rejected saveConfig from an older generation (after close) does not set configNotice
    const lateReject = deferred<void>();
    const h2 = createHarness({
      saveConfig: () => lateReject.promise,
    });
    h2.loader.openConfig();
    h2.loader.setUrlDraft(BOARD_A_URL);
    expect(h2.loader.saveConfig(h2.host)).toBe(true);
    h2.loader.close();
    lateReject.reject(new Error('stale write error'));
    await h2.flush();
    expect(h2.loader.snapshot().configNotice).toBeNull();
  });

  test('startInit matches cache by both URL and machine and cannot overwrite a saveConfig made while init awaits', async () => {
    // 1. loadCache receives both url and machine
    const cacheLookups: [string, string | null][] = [];
    const hMachine = createHarness({
      loadConfig: () => Promise.resolve({ url: BOARD_A_URL, machine: 'vps' }),
      loadCache: (url, machine) => {
        cacheLookups.push([url, machine]);
        return Promise.resolve(null);
      },
    });
    hMachine.loader.startInit(hMachine.host);
    await hMachine.flush();
    expect(cacheLookups).toEqual([[BOARD_A_URL, 'vps']]);

    // 2. saveConfig during pending loadConfig() is never overwritten when loadConfig() resolves late
    const makeNoOpCancelRunner = () => {
      const pending: Promise<void>[] = [];
      const host: FactoryLoaderHost = {
        spawn: (run) => {
          pending.push(run(host));
          return { cancel: () => {} };
        },
        notify: () => {},
      };
      const flush = async (): Promise<void> => {
        for (let i = 0; i < 6; i += 1) {
          await Promise.resolve();
          const batch = pending.splice(0, pending.length);
          if (batch.length > 0) await Promise.allSettled(batch);
        }
      };
      return { host, flush };
    };

    const initConfigGate = deferred<BoardConfig | null>();
    let initCacheCalls = 0;
    const fetchedUrls1: string[] = [];
    const runner1 = makeNoOpCancelRunner();
    const loader1 = new FactoryLoader({
      fetchPages: (target) => {
        fetchedUrls1.push(target.url);
        return Promise.resolve([makeBoardPage('Saved B', 2)]);
      },
      loadConfig: () => initConfigGate.promise,
      saveConfig: () => Promise.resolve(),
      loadCache: (url) => {
        if (url === BOARD_A_URL) initCacheCalls += 1;
        return Promise.resolve(null);
      },
      saveCache: () => Promise.resolve({ saved: true, bytes: 128 }),
      formatCacheNotice,
      buildSnapshot: (pages, fetchedAtMs) =>
        buildFactorySnapshot(pages, BURNDOWN_BLUEPRINT, fetchedAtMs),
      now: () => 2_000_000,
      isChecking: () => false,
      isVisible: () => true,
      isDemoMode: () => false,
    });

    loader1.startInit(runner1.host);
    // User saves Board B while startInit is still awaiting loadConfig()
    loader1.openConfig();
    loader1.setUrlDraft(BOARD_B_URL);
    loader1.setMachineDraft('desk');
    expect(loader1.saveConfig(runner1.host)).toBe(true);

    // Now the stale loadConfig() resolves with old Board A
    initConfigGate.resolve({ url: BOARD_A_URL, machine: null });
    await runner1.flush();

    expect(loader1.snapshot().boardConfig).toEqual({ url: BOARD_B_URL, machine: 'desk' });
    expect(loader1.snapshot().activeFactory?.name).toBe('Saved B');
    expect(initCacheCalls).toBe(0);
    expect(fetchedUrls1).toEqual([BOARD_B_URL]);

    // 3. Gap 1: saveConfig during pending loadCache() in startInit is never overwritten when old cache resolves late
    // Use a rejected/pending Board B fetch so stale Cached A cannot be masked by a fast Board B re-fetch.
    const initCacheGate = deferred<CachedFactory | null>();
    const fetchBGate = deferred<unknown[]>();
    let enteredInitLoadCache = false;
    const saveCacheLookups: [string, string | null][] = [];
    const staleCachedA: CachedFactory = {
      url: BOARD_A_URL,
      machine: null,
      fetchedAtMs: 1_000_000,
      factory: buildFactorySnapshot(
        [makeBoardPage('Stale Cached A', 5)],
        BURNDOWN_BLUEPRINT,
        1_000_000,
      ),
    };
    const runner2 = makeNoOpCancelRunner();
    const loader2 = new FactoryLoader({
      fetchPages: () => fetchBGate.promise,
      loadConfig: () => Promise.resolve({ url: BOARD_A_URL, machine: null }),
      saveConfig: () => Promise.resolve(),
      loadCache: (url, machine) => {
        if (url === BOARD_A_URL) {
          enteredInitLoadCache = true;
          return initCacheGate.promise;
        }
        saveCacheLookups.push([url, machine]);
        return Promise.resolve(null);
      },
      saveCache: () => Promise.resolve({ saved: true, bytes: 128 }),
      formatCacheNotice,
      buildSnapshot: (pages, fetchedAtMs) =>
        buildFactorySnapshot(pages, BURNDOWN_BLUEPRINT, fetchedAtMs),
      now: () => 2_000_000,
      isChecking: () => false,
      isVisible: () => true,
      isDemoMode: () => false,
    });

    loader2.startInit(runner2.host);
    // Let loadConfig resolve so startInit is parked specifically at loadCache(BOARD_A_URL)
    for (let i = 0; i < 4; i += 1) {
      await Promise.resolve();
    }
    expect(enteredInitLoadCache).toBe(true);

    // User saves Board B on machine 'desk' while startInit is awaiting loadCache()
    loader2.openConfig();
    loader2.setUrlDraft(BOARD_B_URL);
    loader2.setMachineDraft('desk');
    expect(loader2.saveConfig(runner2.host)).toBe(true);
    for (let i = 0; i < 6; i += 1) {
      await Promise.resolve();
    }
    // Gap 5: saveConfig forwarded machine 'desk' to loadCache on URL change
    expect(saveCacheLookups).toEqual([[BOARD_B_URL, 'desk']]);
    expect(loader2.snapshot().loadState.kind).toBe('loading');
    expect(loader2.snapshot().activeFactory).toBeNull();

    // Now the stale loadCache() from startInit resolves while Board B's fetch is still pending:
    // MUST NOT populate Stale Cached A into loadState
    initCacheGate.resolve(staleCachedA);
    for (let i = 0; i < 6; i += 1) {
      await Promise.resolve();
    }
    expect(loader2.snapshot().boardConfig).toEqual({ url: BOARD_B_URL, machine: 'desk' });
    expect(loader2.snapshot().loadState.kind).toBe('loading');
    expect(loader2.snapshot().activeFactory).toBeNull();

    // Cleanly finish Board B fetch
    fetchBGate.resolve([makeBoardPage('Fresh B', 1)]);
    await runner2.flush();
    expect(loader2.snapshot().activeFactory?.name).toBe('Fresh B');
  });
});
