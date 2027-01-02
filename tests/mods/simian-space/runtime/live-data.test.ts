import { beforeEach, describe, expect, spyOn, test } from 'bun:test';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { repositoriesArgument } from '../../../../src/mods/simian-space/io/session-records/repository-digests.ts';
import { mergeDayRecords } from '../../../../src/mods/simian-space/model/history/record.ts';
import { createInitialNavState } from '../../../../src/mods/simian-space/model/nav/state.ts';
import {
  herdrMock,
  importMod,
  installKitStandin,
  makeFakeContext,
  resetHerdrMock,
} from '../kit-standin.ts';
import { makeSnapshot } from '../model/select/fixtures.ts';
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

  test('a message from another machine has its sender, and the stored day keeps what was sent', async () => {
    const now = Date.now();
    const here = '0123456789abcdef0123456789abcdef';
    const comet = 'aaaabbbbccccddddaaaabbbbccccdddd';
    const written: string[] = [];
    const asked: string[] = [];
    const appHome = mkdtempSync(join(tmpdir(), 'simian-machine-ids-'));
    const terminal = (address: string, pid: number) => ({
      address,
      state: 'live',
      status: 'working',
      name: address,
      created_ms: now - 60_000,
      foreground: { pid, argv: ['claude'] },
      program: { name: 'claude' },
    });
    /** Who wrote to the agent with this process, as the records of its machine say. */
    const senders: Record<string, string> = { '100': `${comet}/t3`, '200': `${here}/t1` };
    Object.assign(herdrMock, {
      appHome: () => appHome,
      window: () => ({ visible: true, platform: 'linux' }),
      machines: () => [
        { name: null, layout: 'ready' },
        { name: 'comet', layout: 'ready' },
      ],
      terminals: () => [terminal('t1', 100), terminal('comet/t3', 200)],
      readTextFile: (path: string) =>
        Promise.resolve(
          path.endsWith('/agent-usage.json') ? '{"version":1,"enabled":false}' : null,
        ),
      writeTextFile: (_path: string, text: string) => {
        written.push(text);
        return Promise.resolve(null);
      },
      hc: (args: string[]) => {
        asked.push(args.join(' '));
        return Promise.resolve({
          code: 0,
          stderr: '',
          stdout: JSON.stringify(
            args[0] === 'machine'
              ? { machines: [{ id: comet, name: 'comet', state: 'connected' }] }
              : { core: { id: here } },
          ),
        });
      },
      exec: (_command: string, _args: string[], options?: { on?: string | null }) => {
        const pid = options?.on === 'comet' ? '200' : '100';
        const line = `${pid} ${now - 2_000} 10 100 - ${now - 5_000}:${senders[pid]} 1`;
        return Promise.resolve({ code: 0, stdout: `${line}\n`, stderr: '' });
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
    await until(() => live.agentTrail('t1').kind === 'off', 'the switch is read');
    live.current(false);
    live.watch(nav, cx);
    const idCalls = () => asked.filter((call) => /^(server|machine) /.test(call));
    expect(idCalls()).toEqual([]);
    // The first look after the switch asks, with no change in the list of machines.
    live.setUsageEnabled(true, cx);
    live.watch(nav, cx);
    expect(idCalls()).toEqual(['server status --json', 'machine ls --json']);
    const said = () =>
      live
        .current(false)
        .snapshot.exchanges.map(({ fromId, toId }) => `${fromId} to ${toId}`)
        .sort();
    await until(() => {
      live.watch(nav, cx);
      return said().length === 2 && !said().join().includes('aaaabbbb');
    }, 'both messages have a sender');
    const { bodies } = live.current(false).snapshot;
    const idOf = (address: string) => bodies.find((body) => body.address === address)?.id;
    expect(said()).toEqual(
      [`${idOf('comet/t3')} to ${idOf('t1')}`, `${idOf('t1')} to ${idOf('comet/t3')}`].sort(),
    );
    expect(idCalls()).toHaveLength(2);
    await until(() => written.some((text) => text.includes(comet)), 'the day is stored');
    live.close(cx);
    rmSync(appHome, { recursive: true, force: true });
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

  test('goes on recording while the window is hidden, and does nothing else then', () => {
    const clock0 = new Date(2026, 5, 15, 10).getTime();
    let clock = clock0;
    const now = spyOn(Date, 'now').mockImplementation(() => clock);
    const host = { visible: true, status: 'working', runs: 0, notified: 0 };
    Object.assign(herdrMock, {
      window: () => ({ visible: host.visible }),
      machines: () => [{ name: null, layout: 'ready' }],
      terminals: () => [
        { address: 't1', state: 'live', status: host.status, created_ms: clock0 - 60_000, turn: 3 },
        { address: 't2', state: 'live', status: 'idle', created_ms: clock0 - 50_000, turn: 8 },
      ],
      exec: () => {
        host.runs += 1;
        return new Promise(() => {});
      },
      // The record stays in memory, where the test reads it.
      writeTextFile: () => new Promise(() => {}),
    });
    const live = new LiveData({ isDemoMode: () => false, onSyncBoardUrl: () => {} });
    const nav = createInitialNavState({
      demo: false,
      initialTab: null,
      initialSettingsSection: null,
      initialScale: null,
    });
    const cx = { ...makeFakeContext(), notify: () => (host.notified += 1) } as never;
    const ticks = (count: number) => {
      for (let i = 0; i < count; i += 1) {
        clock += 15_000;
        live.tick(nav, cx);
      }
    };
    const record = () => {
      const days = live.unsavedHistory().reduce(mergeDayRecords);
      return {
        seconds: days.spans.map((span) => (span.endMs - span.startMs) / 1000),
        changes: days.changes.map(
          ({ agent, atMs, from, to }) =>
            `${agent.terminal} ${from ?? 'new'} ${to} at ${(atMs - clock0) / 1000}`,
        ),
      };
    };
    try {
      live.start(nav, cx);
      live.current(false);
      ticks(4);
      const shown = { ...host };
      host.visible = false;
      ticks(20);
      // Nothing is drawn, so only Herdr itself knows of this.
      host.status = 'done';
      ticks(20);
      const changes = ['t1 new working at 15', 't2 new idle at 15', 't1 working done at 375'];
      expect(record()).toEqual({ seconds: [43 * 15], changes });
      expect(host).toMatchObject({ runs: shown.runs, notified: shown.notified });

      // Back again: the time is one piece, and nobody is seen for the first time once more.
      host.visible = true;
      ticks(4);
      expect(record()).toEqual({ seconds: [47 * 15], changes });
      expect(host.notified).toBeGreaterThan(shown.notified);

      // The computer slept for two hours: a clock that jumps is not time that was watched.
      host.visible = false;
      ticks(1);
      clock += 2 * 3_600_000;
      ticks(3);
      expect(record().seconds).toEqual([48 * 15, 2 * 15]);

      // Demo is never recorded.
      clock += 15_000;
      live.tick({ ...nav, demoMode: true }, cx);
      expect(record().seconds).toEqual([48 * 15, 2 * 15]);
    } finally {
      live.close(cx);
      now.mockRestore();
    }
  });

  test('reads neither boards nor session records while the window is hidden', async () => {
    let clock = new Date(2026, 5, 15, 10).getTime();
    const now = spyOn(Date, 'now').mockImplementation(() => clock);
    const host = { visible: true };
    const runs: string[] = [];
    const entry = {
      id: 'f-sun',
      name: 'sun',
      url: 'https://github.com/orgs/example/projects/81',
      machine: null,
    };
    const files: Record<string, unknown> = {
      'factories.json': { version: 1, entries: [entry] },
      'agent-usage.json': { version: 1, enabled: true },
    };
    Object.assign(herdrMock, {
      window: () => ({ visible: host.visible, platform: 'linux' }),
      machines: () => [{ name: null, layout: 'ready' }],
      terminals: () => [
        {
          address: 't1',
          state: 'live',
          status: 'working',
          created_ms: 1_760_000_000_000,
          foreground: { pid: 100, argv: ['claude'] },
          program: { name: 'claude' },
        },
      ],
      readTextFile: (path: string) => {
        const name = Object.keys(files).find((file) => path.endsWith(`/${file}`));
        return Promise.resolve(name === undefined ? null : JSON.stringify(files[name]));
      },
      writeTextFile: () => Promise.resolve(true),
      exec: (command: string) => {
        runs.push(command);
        return Promise.resolve({ code: 1, stdout: '', stderr: '' });
      },
    });
    const live = new LiveData({ isDemoMode: () => false, onSyncBoardUrl: () => {} });
    const nav = createInitialNavState({
      demo: false,
      initialTab: 'factories',
      initialSettingsSection: null,
      initialScale: null,
    });
    const cx = makeFakeContext() as never;
    /** What was started in ten minutes, in which both readings fall due. */
    const tenMinutes = async () => {
      runs.length = 0;
      for (let i = 0; i < 40; i += 1) {
        clock += 15_000;
        live.tick(nav, cx);
        await new Promise((done) => setImmediate(done));
      }
      return [...new Set(runs)].sort();
    };
    try {
      live.start(nav, cx);
      live.setUsageEnabled(true);
      await until(() => live.registeredFactoryIds?.length === 1, 'the factory is known');
      expect(await tenMinutes()).toEqual(['gh', 'sh']);
      host.visible = false;
      expect(await tenMinutes()).toEqual([]);
      host.visible = true;
      expect(await tenMinutes()).toEqual(['gh', 'sh']);
    } finally {
      live.close(cx);
      now.mockRestore();
    }
  });

  test('a window that opens hidden waits for its machines, and reads no board into the hour', () => {
    const hour = new Date(2026, 5, 15, 10).getTime();
    const now = spyOn(Date, 'now').mockImplementation(() => hour + 60_000);
    const host = { layout: 'loading', visible: false };
    Object.assign(herdrMock, {
      window: () => ({ visible: host.visible }),
      machines: () => [
        { name: null, layout: 'ready' },
        { name: 'desk', layout: host.layout },
      ],
      terminals: () => [{ address: 't1', state: 'live', status: 'done', created_ms: 1, turn: 3 }],
      writeTextFile: () => new Promise(() => {}),
    });
    const live = new LiveData({ isDemoMode: () => false, onSyncBoardUrl: () => {} });
    const nav = createInitialNavState({
      demo: false,
      initialTab: null,
      initialSettingsSection: null,
      initialScale: null,
    });
    const cx = makeFakeContext() as never;
    // What was read of the boards before the window was hidden.
    const factories = makeSnapshot().factories.map((factory) => ({
      ...factory,
      refreshedAtMs: hour - 1,
      summary: { open: 1, phases: { Work: 1 } },
    }));
    Object.assign(Reflect.get(live, 'liveFactories'), { factories, refresh: () => {} });
    try {
      live.start(nav, cx);
      live.tick(nav, cx);
      expect(live.unsavedHistory()).toEqual([]);
      host.layout = 'ready';
      live.tick(nav, cx);
      expect(live.unsavedHistory()).toHaveLength(1);
      expect(live.unsavedHistory()[0]?.boardHours).toEqual([]);
      // Shown again, the old counts are still those of the hour before.
      host.visible = true;
      live.tick(nav, cx);
      expect(live.unsavedHistory().flatMap((day) => day.boardHours)).toEqual([]);
      for (const factory of factories) factory.refreshedAtMs = hour;
      live.tick(nav, cx);
      expect(live.unsavedHistory().flatMap((day) => day.boardHours).length).toBeGreaterThan(0);
    } finally {
      live.close(cx);
      now.mockRestore();
    }
  });

  test('a machine that loads again does not stop the record of the others', () => {
    const clock0 = new Date(2026, 5, 15, 10).getTime();
    let clock = clock0;
    const now = spyOn(Date, 'now').mockImplementation(() => clock);
    const host = { visible: true, desk: 'ready', near: 'working' };
    const row = (address: string, status: string) => ({
      address,
      state: 'live',
      status,
      created_ms: 1,
      turn: 3,
    });
    Object.assign(herdrMock, {
      window: () => ({ visible: host.visible }),
      machines: () => [
        { name: null, layout: 'ready' },
        { name: 'desk', layout: host.desk },
      ],
      terminals: () => [
        row('t1', host.near),
        ...(host.desk === 'ready' ? [row('desk/t2', 'blocked')] : []),
      ],
      writeTextFile: () => new Promise(() => {}),
    });
    const live = new LiveData({ isDemoMode: () => false, onSyncBoardUrl: () => {} });
    const nav = createInitialNavState({
      demo: false,
      initialTab: null,
      initialSettingsSection: null,
      initialScale: null,
    });
    const cx = makeFakeContext() as never;
    const ticks = (count: number) => {
      for (let i = 0; i < count; i += 1) {
        clock += 15_000;
        live.tick(nav, cx);
      }
    };
    try {
      live.start(nav, cx);
      ticks(2);
      host.visible = false;
      ticks(2);
      host.desk = 'loading';
      ticks(10);
      host.near = 'done';
      ticks(10);
      host.desk = 'ready';
      ticks(2);
      const day = live.unsavedHistory().reduce(mergeDayRecords);
      expect(day.spans.map(({ startMs, endMs }) => (endMs - startMs) / 15_000)).toEqual([25]);
      expect(
        day.changes.map(
          ({ agent, atMs, from, to }) =>
            `${agent.terminal} ${from ?? 'new'} ${to} at ${(atMs - clock0) / 15_000}`,
        ),
      ).toEqual([
        't2 new blocked at 1',
        't1 new working at 1',
        't2 blocked unknown at 5',
        't1 working done at 15',
        't2 new blocked at 25',
      ]);
    } finally {
      live.close(cx);
      now.mockRestore();
    }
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
