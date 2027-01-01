import { beforeEach, describe, expect, test } from 'bun:test';
import { repositoriesArgument } from '../../../../src/mods/simian-space/io/session-records/repository-digests.ts';
import { createInitialNavState } from '../../../../src/mods/simian-space/model/nav/state.ts';
import {
  herdrMock,
  importMod,
  installKitStandin,
  makeFakeContext,
  resetHerdrMock,
} from '../kit-standin.ts';
import { until } from '../settle.ts';

await installKitStandin();

const { LiveData } =
  await importMod<typeof import('../../../../src/mods/simian-space/runtime/live-data.ts')>(
    'runtime/live-data.ts',
  );

describe('LiveData coordinator', () => {
  beforeEach(() => {
    resetHerdrMock();
  });

  test('answers for an agent whose past a view names, from the session records switch', () => {
    const live = new LiveData({ isDemoMode: () => false, onSyncBoardUrl: () => {} });
    live.wantTrails(['t1']);
    expect(live.agentTrail('t1')).toEqual({ kind: 'waiting' });
    live.setUsageEnabled(false);
    expect(live.agentTrail('t1')).toEqual({ kind: 'off' });
    live.setUsageEnabled(true);
    expect(live.agentTrail('t1')).toEqual({ kind: 'waiting' });
  });

  test('reads the records of both screens, each until that screen lets go', () => {
    const live = new LiveData({ isDemoMode: () => false, onSyncBoardUrl: () => {} });
    live.wantTrails(['t1', 't2'], 'system');
    live.wantTrails(['t2'], 'planet');
    live.wantTrails([], 'system');
    expect(live.agentTrail('t2')).toEqual({ kind: 'waiting' });
    const gone = live.agentTrail('t1');
    live.wantTrails([], 'planet');
    expect(live.agentTrail('t2')).toEqual(gone);
  });

  test('names a session’s pull requests by the boards, and stores no name of what it shows', async () => {
    const now = Date.now();
    const entry = {
      id: 'f-sun',
      name: 'sun',
      url: 'https://github.com/orgs/example/projects/81',
      machine: null,
    };
    const counts = {
      open: 4,
      unknown: 0,
      review: 2,
      phases: { Work: 4 },
      line: { total: 4, done: 0, boardAt: null, stationAt: now },
      repositories: ['example/sun', 'example/moon'],
    };
    const files: Record<string, unknown> = {
      'factories.json': { version: 1, entries: [entry] },
      'summary-factory-cache-f-sun.json': {
        version: 1,
        url: entry.url,
        machine: null,
        time: now,
        counts,
      },
      'agent-usage.json': { version: 1, enabled: true },
    };
    const written: string[] = [];
    const calls: unknown[][] = [];
    Object.assign(herdrMock, {
      readTextFile: (path: string) => {
        const name = Object.keys(files).find((file) => path.endsWith(`/${file}`));
        return Promise.resolve(name === undefined ? null : JSON.stringify(files[name]));
      },
      writeTextFile: (_path: string, text: string) => {
        written.push(text);
        return Promise.resolve(true);
      },
      window: () => ({ visible: true, platform: 'linux' }),
      terminals: () => [
        {
          address: 't1',
          state: 'live',
          status: 'working',
          created_ms: now - 60_000,
          foreground: { pid: 100, argv: ['claude'] },
          program: { name: 'claude' },
          records: { a: { app: 'claude-code', state: 'working', title: 'SECRET TASK' } },
        },
      ],
      exec: (command: string, args: string[]) => {
        if (command !== 'sh') return Promise.resolve({ code: 1, stdout: '', stderr: '' });
        calls.push(args.slice(3));
        const start = now - 50_000;
        const line = `F 100 1 2 - 0 10 0 1 1 ${start} ${start} - - - - - - - 0:12:${start} 2 5,6`;
        return Promise.resolve({ code: 0, stdout: `C ${now}\n${line}\n`, stderr: '' });
      },
    });
    const live = new LiveData({ isDemoMode: () => false, onSyncBoardUrl: () => {} });
    const nav = createInitialNavState({
      demo: false,
      initialTab: null,
      initialSettingsSection: null,
      initialScale: null,
    });
    const cx = makeFakeContext() as never;
    live.start(nav, cx);
    live.setUsageEnabled(true);
    live.wantTrails(['t1']);
    await until(() => live.factoryRepositories('f-sun').length === 2, 'the board is known');
    const read = () => {
      const state = live.agentTrail('t1');
      return state.kind === 'ready' ? state.trail.pullRequests : null;
    };
    await until(() => {
      live.current(false);
      live.watch(nav, cx);
      return read() !== null;
    }, 'the trail is read');
    const trail = read();
    if (trail === null) throw new Error('no pull requests');
    // In order, whatever the board's order was.
    // The reading of the usage runs beside it, has no arguments, and may come later.
    const list = String(calls.findLast((args) => args.length > 0)?.[1]);
    const salt = list.split(',')[1] ?? '';
    expect(list).toBe(repositoriesArgument(salt, ['example/moon', 'example/sun']));
    expect(calls.join(' ')).not.toContain('example');
    expect(trail).toMatchObject({
      links: [{ repository: 'example/moon', number: 12 }],
      elsewhere: 2,
    });
    const items = live.pullRequests(trail);
    expect(items[0]?.outcome).toEqual({ kind: 'not-known', reason: 'not-read' });
    expect(live.pullRequests(trail)).toBe(items);

    const [task] = live.backgroundTasks('t1');
    expect(task).toMatchObject({ title: 'SECRET TASK', state: 'working' });
    expect(task?.firstSeenMs).toBeGreaterThanOrEqual(now);
    expect(live.backgroundTasks('t2')).toEqual([]);
    live.close(cx);
    await until(() => written.length > 0, 'something is written');
    expect(written.join('\n')).not.toContain('SECRET TASK');
    expect(written.join('\n')).not.toContain('example/moon');
    expect(live.demoWork('orbital-west/t1', now)?.outcomes.length).toBeGreaterThan(5);
  });

  test('records from the first look at the agents on, and nothing from before it', () => {
    let layout = 'loading';
    let status = 'working';
    Object.assign(herdrMock, {
      window: () => ({ visible: true }),
      machines: () => [{ name: null, layout }],
      terminals: () => [
        { address: 't1', state: 'live', status, created_ms: 1_760_000_000_000, turn: 3 },
      ],
      // The record stays in memory, where the test reads it.
      writeTextFile: () => new Promise(() => {}),
    });
    const observed: number[] = [];
    const live = new LiveData({
      isDemoMode: () => false,
      onSyncBoardUrl: () => {},
      onObserved: (nowMs) => observed.push(nowMs),
    });
    const nav = createInitialNavState({
      demo: false,
      initialTab: null,
      initialSettingsSection: null,
      initialScale: null,
    });
    const cx = makeFakeContext() as never;
    const opened = Date.now();
    live.start(nav, cx);
    live.watch(nav, cx);
    expect(live.unsavedHistory()).toEqual([]);

    layout = 'ready';
    live.watch(nav, cx);
    live.watch(nav, cx);
    const spans = () => live.unsavedHistory().flatMap((day) => day.spans);
    const changes = () => live.unsavedHistory().flatMap((day) => day.changes);
    expect(observed).toHaveLength(1);
    expect(spans()).toEqual([{ startMs: observed[0] ?? 0, endMs: observed[0] ?? 0 }]);
    expect(observed[0]).toBeGreaterThanOrEqual(opened);
    expect(changes()).toMatchObject([{ from: null, to: 'working', turn: 3 }]);

    // Demo records nothing; Live is looked at again at once, and not as it was before.
    live.watch({ ...nav, demoMode: true }, cx);
    expect(observed).toHaveLength(1);
    status = 'done';
    live.leaveDemo(cx);
    live.watch(nav, cx);
    expect(observed).toHaveLength(2);
    expect(changes().at(-1)).toMatchObject({ from: 'working', to: 'done' });
    live.close(cx);
  });

  test('coordinates start, current, tick, watch, leaveDemo, and close through one surface', () => {
    const observed: number[] = [];
    const syncedUrls: Array<{ url: string; submitted: boolean | undefined }> = [];
    let demoMode = false;
    const live = new LiveData({
      isDemoMode: () => demoMode,
      onSyncBoardUrl: (url, submitted) => syncedUrls.push({ url, submitted }),
      onObserved: (nowMs) => observed.push(nowMs),
    });

    const nav = createInitialNavState({
      demo: false,
      initialTab: null,
      initialSettingsSection: null,
      initialScale: null,
    });

    let notifyCount = 0;
    const cx = {
      ...makeFakeContext(),
      notify: () => {
        notifyCount += 1;
      },
    };

    live.start(nav, cx as never);

    const liveData = live.current(false);
    expect(liveData.snapshot.mode).toBe('live');

    demoMode = true;
    const demoData = live.current(true);
    expect(demoData.snapshot.mode).toBe('demo');

    // Hidden window tick advances nowMs without notifying.
    herdrMock.window = () => ({ visible: false });
    live.tick(nav, cx as never);
    expect(notifyCount).toBe(0);
    expect(observed).toEqual([]);

    // Visible window tick observes live input and notifies when no board auto-refresh runs.
    herdrMock.window = () => ({ visible: true });
    live.tick({ ...nav, demoMode: false }, cx as never);
    expect(notifyCount).toBe(1);
    expect(observed.length).toBe(1);

    // Watch tick runs cleanly in both demo and live modes.
    live.watch({ ...nav, demoMode: true }, cx as never);
    live.watch({ ...nav, demoMode: false }, cx as never);

    // Leaving Demo triggers source refresh path cleanly.
    demoMode = false;
    live.leaveDemo(cx as never);

    // Close tears down all owned sources cleanly.
    live.close(cx as never);
    expect(live.issueReading).toBeNull();
    expect(syncedUrls).toEqual([]);
  });
});
