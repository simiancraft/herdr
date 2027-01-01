import { describe, expect, mock, test } from 'bun:test';
import type { HistoryIoDeps } from '../../../../src/mods/simian-space/io/history.ts';
import { BURNDOWN_BLUEPRINT } from '../../../../src/mods/simian-space/model/blueprint.data.ts';
import {
  boardCounts,
  buildFactorySnapshot,
} from '../../../../src/mods/simian-space/model/factory/snapshot.ts';
import {
  formatLocalDateKey,
  localHourStartMs,
} from '../../../../src/mods/simian-space/model/history/time.ts';
import {
  HISTORY_FLUSH_INTERVAL_MS,
  HISTORY_MAX_BYTES_PER_DAY,
  HISTORY_SCHEMA_VERSION,
  type HistoryAgentKey,
  type HistoryDayRecord,
  historyBoardKey,
} from '../../../../src/mods/simian-space/model/history/types.ts';
import type { Factory, LiveInput } from '../../../../src/mods/simian-space/model/types.ts';
import { until } from '../settle.ts';

// Mock Herdr's runtime-only `'herdr'` module before dynamically importing IO/runtime modules.
// Includes all exports mocked by io.test.ts/props.test.ts so any test-order seed runs cleanly.
await mock.module('herdr', () => ({
  agents: () => [],
  appHome: () => '/home/me/.config/herdr-app',
  checking: () => false,
  closeOverlay: () => null,
  exec: async () => ({ code: 1, stdout: '', stderr: 'unexpected default exec call' }),
  hc: async () => ({ code: 1, stdout: '', stderr: 'unexpected default hc call' }),
  machines: () => [],
  openOverlay: () => 'overlay-id',
  panes: () => [],
  pickFiles: async () => [],
  pickFolder: async () => null,
  props: () => ({}),
  readTextFile: async () => null,
  run: () => null,
  setShared: () => null,
  settings: () => ({}),
  shared: () => undefined,
  spaces: () => [],
  terminals: () => [],
  theme: () => ({}),
  window: () => ({ visible: true }),
  writeTextFile: async () => null,
}));

const {
  loadHistoryDay,
  loadRecentHistory,
  mergeAndSaveHistoryDay,
  onHistoryDaySaved,
  pruneOldHistoryFiles,
  resolveHistoryDir,
  resolveHistoryFilePath,
  resolveUnreadableHistoryFilePath,
} = await import('../../../../src/mods/simian-space/io/history.ts');
const { HistoryRecorder } = await import(
  '../../../../src/mods/simian-space/runtime/history-recorder.ts'
);

interface InMemoryFs {
  readonly files: Map<string, string>;
  readonly deps: HistoryIoDeps;
  /** Writes of a day's contents; the empty file a new day begins as is not one. */
  writeCalls: number;
  failNextCasOnce: ((path: string) => void) | null;
}

function createMemoryFs(home = '/virtual-home'): InMemoryFs {
  const files = new Map<string, string>();
  const state: InMemoryFs = {
    files,
    writeCalls: 0,
    failNextCasOnce: null,
    deps: {
      appHome: () => home,
      checking: () => false,
      mkdir: () => Promise.resolve(undefined),
      readTextFile: (path) => Promise.resolve(files.get(path) ?? null),
      writeTextFile: (path, text, expected) => {
        if (text !== '') state.writeCalls += 1;
        if (state.failNextCasOnce !== null) {
          const hook = state.failNextCasOnce;
          state.failNextCasOnce = null;
          hook(path);
        }
        const current = files.get(path) ?? null;
        if (current !== expected) {
          return Promise.reject(new Error('stale snapshot'));
        }
        files.set(path, text);
        return Promise.resolve(null);
      },
      readdir: (dir) => {
        const prefix = dir.endsWith('/') ? dir : `${dir}/`;
        const names: string[] = [];
        for (const full of files.keys()) {
          if (!full.startsWith(prefix)) continue;
          const rest = full.slice(prefix.length);
          if (!rest.includes('/')) names.push(rest);
        }
        return Promise.resolve(names);
      },
      unlink: (path) => {
        files.delete(path);
        return Promise.resolve(undefined);
      },
    },
  };
  return state;
}

function writeWhole(fs: InMemoryFs, path: string, text: string, expected: string | null) {
  if ((fs.files.get(path) ?? null) !== expected) return Promise.reject(new Error('stale snapshot'));
  fs.files.set(path, text);
  return Promise.resolve(null);
}

function localMs(year: number, month: number, day: number, hour = 10, min = 0): number {
  return new Date(year, month - 1, day, hour, min, 0, 0).getTime();
}

const AGENT_1: HistoryAgentKey = { machine: null, terminal: 't1', startMs: 1_760_000_000_000 };
const AGENT_2: HistoryAgentKey = { machine: 'node-b', terminal: 't4', startMs: 1_760_000_500_000 };

describe('io/history daily storage, two-window CAS merge, 14-day prune, and 256 KB cap', () => {
  test('merges concurrent writes from two windows on one home without losing or doubling entries', async () => {
    const fs = createMemoryFs();
    const t0 = localMs(2026, 6, 15, 10, 0);
    const t1 = localMs(2026, 6, 15, 10, 1);
    const t2 = localMs(2026, 6, 15, 10, 2);

    const deltaA: HistoryDayRecord = {
      version: HISTORY_SCHEMA_VERSION,
      date: '2026-06-15',
      spans: [{ startMs: t0, endMs: t1 }],
      changes: [
        { atMs: t0, agent: AGENT_1, from: null, to: 'working', turn: 1 },
        { atMs: t1, agent: AGENT_1, from: 'working', to: 'done', turn: 2 },
      ],
      boardHours: [],
    };
    const deltaB: HistoryDayRecord = {
      version: HISTORY_SCHEMA_VERSION,
      date: '2026-06-15',
      spans: [{ startMs: t0, endMs: t2 }],
      changes: [
        { atMs: t0, agent: AGENT_1, from: null, to: 'working', turn: 1 },
        { atMs: t2, agent: AGENT_2, from: null, to: 'blocked', turn: 7 },
      ],
      boardHours: [],
    };

    // Simulate Window 2 writing right before Window 1's CAS write lands.
    const filePath = resolveHistoryFilePath('2026-06-15', fs.deps) as string;
    fs.failNextCasOnce = () => {
      fs.files.set(
        filePath,
        JSON.stringify({
          version: 1,
          date: '2026-06-15',
          spans: [[t0, t2]],
          changes: [
            { at: t0, m: null, t: 't1', s: AGENT_1.startMs, from: null, to: 'working', turn: 1 },
            {
              at: t2,
              m: 'node-b',
              t: 't4',
              s: AGENT_2.startMs,
              from: null,
              to: 'blocked',
              turn: 7,
            },
          ],
          boardHours: [],
        }),
      );
    };

    const res = await mergeAndSaveHistoryDay(deltaA, fs.deps);
    expect(res.saved).toBe(true);
    if (res.saved) {
      expect(res.attempts).toBe(2);
    }

    // Also flush deltaB again -> idempotent, zero double-counting.
    await mergeAndSaveHistoryDay(deltaB, fs.deps);

    const loaded = await loadHistoryDay('2026-06-15', fs.deps);
    expect(loaded).not.toBeNull();
    expect(loaded?.changes).toHaveLength(3);
    expect(loaded?.spans).toEqual([{ startMs: t0, endMs: t2 }]);
  });

  test('prunes only owned YYYY-MM-DD.json files older than 14 days and leaves foreign files untouched', async () => {
    const fs = createMemoryFs();
    const dir = resolveHistoryDir(fs.deps);
    const now = localMs(2026, 6, 20, 14, 0);

    // Owned within 14 days (2026-06-07 .. 2026-06-20): keep.
    // Owned older than 14 days (2026-06-06, 2026-05-01): delete.
    // Foreign or malformed names: NEVER delete.
    const seedNames = [
      '2026-06-20.json',
      '2026-06-07.json',
      '2026-06-07.unreadable.json',
      '2026-06-06.json',
      '2026-06-06.unreadable.json',
      '2026-05-01.json',
      '2026-02-30.json',
      '2026-02-30.unreadable.json',
      'notes.json',
      '2026-05-01.json.bak',
      'README.md',
    ];
    for (const name of seedNames) {
      fs.files.set(`${dir}/${name}`, '{}');
    }

    const removed = await pruneOldHistoryFiles(now, 14, fs.deps);
    expect(removed).toEqual(['2026-05-01.json', '2026-06-06.json', '2026-06-06.unreadable.json']);
    expect(fs.files.has(`${dir}/2026-06-20.json`)).toBe(true);
    expect(fs.files.has(`${dir}/2026-06-07.json`)).toBe(true);
    expect(fs.files.has(`${dir}/2026-06-07.unreadable.json`)).toBe(true);
    expect(fs.files.has(`${dir}/2026-02-30.json`)).toBe(true);
    expect(fs.files.has(`${dir}/2026-02-30.unreadable.json`)).toBe(true);
    expect(fs.files.has(`${dir}/notes.json`)).toBe(true);
    expect(fs.files.has(`${dir}/2026-05-01.json.bak`)).toBe(true);
    expect(fs.files.has(`${dir}/README.md`)).toBe(true);
  });

  const oneMinuteFrom = (hour: number): HistoryDayRecord => {
    const startMs = localMs(2026, 6, 15, hour);
    return {
      version: HISTORY_SCHEMA_VERSION,
      date: '2026-06-15',
      spans: [{ startMs, endMs: startMs + 60_000 }],
      changes: [],
      boardHours: [],
    };
  };

  test.each([
    ['making the file of a new day', 1, []],
    ['filling the file of a new day', 2, []],
    ['saving a day that has a file', 1, [oneMinuteFrom(10)]],
  ])('a save cut off while %s leaves the old day, never half of one', async (_, cut, before) => {
    const fs = createMemoryFs();
    for (const day of before) await mergeAndSaveHistoryDay(day, fs.deps);
    const cutOff = Promise.withResolvers<void>();
    let writes = 0;
    const saving = mergeAndSaveHistoryDay(oneMinuteFrom(12), {
      ...fs.deps,
      // As Herdr does: a new file grows in place, one that exists is replaced at the end.
      writeTextFile: (path, text, expected) => {
        writes += 1;
        if (writes < cut) return writeWhole(fs, path, text, expected);
        if (expected === null) fs.files.set(path, text.slice(0, text.length / 2));
        cutOff.resolve();
        return new Promise(() => {});
      },
    });
    await Promise.race([saving, cutOff.promise]);

    const unreadable: string[] = [];
    const left = await loadHistoryDay('2026-06-15', {
      ...fs.deps,
      onReadFailure: (reason) => unreadable.push(reason),
    });
    expect(unreadable).toEqual([]);
    expect(left?.spans ?? []).toEqual(before.flatMap((day) => day.spans));

    expect((await mergeAndSaveHistoryDay(oneMinuteFrom(12), fs.deps)).saved).toBe(true);
    expect((await loadHistoryDay('2026-06-15', fs.deps))?.spans).toEqual(
      [...before, oneMinuteFrom(12)].flatMap((day) => day.spans),
    );
    expect(fs.files.size).toBe(1);
  });

  // The second window saves in full before each call of the first, also while the file is empty.
  test.each([
    ['no file', null],
    ['the empty file another window has just made', ''],
  ])('two windows that start a day at once keep both, from %s', async (_, found) => {
    let meetings = 0;
    for (let meetAt = 1; meetings === meetAt - 1; meetAt += 1) {
      const fs = createMemoryFs();
      const path = resolveHistoryFilePath('2026-06-15', fs.deps) ?? '';
      if (found !== null) fs.files.set(path, found);
      let calls = 0;
      const meet = async (): Promise<void> => {
        calls += 1;
        if (calls !== meetAt) return;
        meetings += 1;
        expect((await mergeAndSaveHistoryDay(oneMinuteFrom(12), fs.deps)).saved).toBe(true);
      };
      const first = await mergeAndSaveHistoryDay(oneMinuteFrom(10), {
        ...fs.deps,
        readTextFile: async (file) => {
          await meet();
          return fs.files.get(file) ?? null;
        },
        writeTextFile: async (file, text, expected) => {
          await meet();
          return writeWhole(fs, file, text, expected);
        },
      });
      expect(first.saved).toBe(true);
      if (meetings < meetAt) break;
      expect((await loadHistoryDay('2026-06-15', fs.deps))?.spans).toEqual(
        [oneMinuteFrom(10), oneMinuteFrom(12)].flatMap((day) => day.spans),
      );
      expect([...fs.files.keys()]).toEqual([path]);
    }
    expect(meetings).toBe(3);
  });

  test('sets an unreadable or newer-version daily file aside once as <date>.unreadable.json before starting a new file', async () => {
    const fs = createMemoryFs();
    const date = '2026-06-15';
    const t0 = localMs(2026, 6, 15, 9, 0);
    const mainPath = resolveHistoryFilePath(date, fs.deps) as string;
    const asidePath = resolveUnreadableHistoryFilePath(date, fs.deps) as string;

    const firstBrokenContent = '{"version":99,"date":"2026-06-15","futurePayload":[1,2,3]}';
    fs.files.set(mainPath, firstBrokenContent);

    const delta1: HistoryDayRecord = {
      version: HISTORY_SCHEMA_VERSION,
      date,
      spans: [{ startMs: t0, endMs: t0 + 30_000 }],
      changes: [{ atMs: t0, agent: AGENT_1, from: null, to: 'working', turn: 1 }],
      boardHours: [],
    };
    const res1 = await mergeAndSaveHistoryDay(delta1, fs.deps);
    expect(res1.saved).toBe(true);
    expect(fs.files.get(asidePath)).toBe(firstBrokenContent);
    expect((await loadHistoryDay(date, fs.deps))?.changes).toHaveLength(1);

    // If the daily file is later corrupted a second time on the same day, the first aside copy is NOT overwritten.
    fs.files.set(mainPath, '{corrupted-second-time');
    const delta2: HistoryDayRecord = {
      version: HISTORY_SCHEMA_VERSION,
      date,
      spans: [{ startMs: t0 + 60_000, endMs: t0 + 90_000 }],
      changes: [{ atMs: t0 + 60_000, agent: AGENT_2, from: null, to: 'done', turn: 4 }],
      boardHours: [],
    };
    const res2 = await mergeAndSaveHistoryDay(delta2, fs.deps);
    expect(res2.saved).toBe(true);
    expect(fs.files.get(asidePath)).toBe(firstBrokenContent);
    expect((await loadHistoryDay(date, fs.deps))?.changes).toHaveLength(1);
  });

  test('skips disk writes during checking() and enforces 256 KB cap', async () => {
    const fs = createMemoryFs();
    const t0 = localMs(2026, 6, 15, 10, 0);
    const sample: HistoryDayRecord = {
      version: HISTORY_SCHEMA_VERSION,
      date: '2026-06-15',
      spans: [{ startMs: t0, endMs: t0 + 60_000 }],
      changes: [{ atMs: t0, agent: AGENT_1, from: null, to: 'working', turn: 1 }],
      boardHours: [],
    };
    const checkRes = await mergeAndSaveHistoryDay(sample, {
      ...fs.deps,
      checking: () => true,
    });
    expect(checkRes).toEqual({ saved: false, reason: 'checking' });
    expect(fs.writeCalls).toBe(0);

    const saved = await mergeAndSaveHistoryDay(sample, fs.deps);
    expect(saved.saved).toBe(true);
    if (saved.saved) {
      expect(saved.bytes).toBeLessThanOrEqual(HISTORY_MAX_BYTES_PER_DAY);
    }

    const recent = await loadRecentHistory(t0, 14, fs.deps);
    expect(recent).toHaveLength(1);
    expect(recent[0]?.date).toBe('2026-06-15');
  });
});

describe('runtime/history-recorder throttling, gaps, and zero-text guarantee', () => {
  test('throttles disk flushes to at most once a minute, records changes and hourly phase counts, and writes zero titles or names', async () => {
    const fs = createMemoryFs();
    const spawned: Promise<void>[] = [];
    const fakeCx = {
      notify: () => {},
      spawn: (fn: (cx: unknown) => Promise<void>) => {
        spawned.push(fn(fakeCx));
        return { cancel: () => {} };
      },
    } as never;

    const recorder = new HistoryRecorder({
      ioDeps: fs.deps,
      isChecking: () => false,
    });

    const t0 = localMs(2026, 6, 15, 11, 0);
    const makeInput = (status: 'working' | 'done', turn: number): LiveInput => ({
      machines: [{ name: null, layout: 'ready' }],
      spaces: [],
      agents: [],
      panes: [],
      terminals: [
        {
          address: 't1',
          state: 'live',
          name: 'DO_NOT_WRITE_AGENT_NAME',
          template: null,
          title: 'DO_NOT_WRITE_TITLE',
          parent: null,
          cwd: '/home/me/secret-project',
          foregroundCwd: null,
          status,
          app: 'claude-code',
          statusMessage: 'DO_NOT_WRITE_MESSAGE',
          blockedKind: null,
          statusMs: t0,
          turn,
          createdMs: AGENT_1.startMs,
          programName: 'Claude Code',
          spaceLabel: null,
          argv: [],
          foregroundArgv: [],
        },
      ],
    });

    const factory: Factory = {
      id: 'factory:secret-owner/secret-board-name',
      name: 'DO_NOT_WRITE_BOARD_NAME',
      repository: 'secret-owner/secret-repo',
      boardLabel: 'https://github.com/orgs/secret-owner/projects/1',
      blueprintVersion: 'burndown (1)',
      blueprintMismatchNote: null,
      sourceLabel: 'GitHub Projects v2',
      refreshedAtMs: t0,
      boardUpdatedAtMs: t0,
      staleError: null,
      lineState: 'active',
      pauseReason: null,
      driverLabel: null,
      workforceOccupied: null,
      workforceCapacity: null,
      phases: [
        {
          id: 'work',
          label: 'Work',
          column: 'delivery',
          stationIds: ['st-1'],
          collapsedByDefault: false,
        },
        {
          id: 'done',
          label: 'Done',
          column: 'delivery',
          stationIds: ['st-2'],
          collapsedByDefault: true,
        },
      ],
      stations: [
        {
          id: 'st-1',
          code: 'W1',
          label: 'Active',
          phaseId: 'work',
          column: 'delivery',
          presence: 'board-and-blueprint',
          role: 'work',
          cardIds: ['c1', 'c2'],
          oldestPlacedAtMs: null,
          exits: [],
          metrics: { arrivals: null, departures: null, retries: null, waitingShare: null },
        },
        {
          id: 'st-2',
          code: 'D1',
          label: 'Done',
          phaseId: 'done',
          column: 'delivery',
          presence: 'board-and-blueprint',
          role: 'done',
          cardIds: ['c3'],
          oldestPlacedAtMs: null,
          exits: [],
          metrics: { arrivals: null, departures: null, retries: null, waitingShare: null },
        },
      ],
      cards: [
        {
          id: 'c1',
          stationId: 'st-1',
          title: 'DO_NOT_WRITE_CARD_TITLE',
        } as Factory['cards'][number],
        { id: 'c2', stationId: 'st-1', title: 'DO_NOT_WRITE_CARD_2' } as Factory['cards'][number],
        { id: 'c3', stationId: 'st-2', title: 'DO_NOT_WRITE_CARD_3' } as Factory['cards'][number],
      ],
      unclassifiedCardIds: [],
      decisionCount: 0,
      discrepancyCount: 0,
    };

    // Tick 1 at t0 -> initial flush allowed.
    const nodes = ['🔨 Work', 'Private phase', '🔨 Work', '✅ Done', 'Human', 'Human', 'Done'].map(
      (name, index) => ({
        id: `item-${index}`,
        phase: { name },
        content: {
          __typename: 'Issue',
          number: index + 1,
          state: index === 2 || index === 3 || index === 5 ? 'CLOSED' : 'OPEN',
        },
      }),
    );
    const pages = [{ projectV2: { items: { nodes, totalCount: nodes.length } } }];
    const summary = {
      ...factory,
      id: 'summary',
      phases: [],
      stations: [],
      cards: [],
      summary: boardCounts(pages, BURNDOWN_BLUEPRINT),
    };
    const opened = {
      ...buildFactorySnapshot(pages, BURNDOWN_BLUEPRINT, t0, { id: 'opened' }),
      summary: boardCounts(pages, BURNDOWN_BLUEPRINT),
    };
    recorder.tick(
      makeInput('working', 3),
      [
        factory,
        summary,
        opened,
        { ...summary, id: 'saved', fromCache: true },
        { ...summary, id: 'failed', staleError: 'unavailable' },
        { ...factory, id: 'saved-detail', fromCache: true },
      ],
      t0,
      fakeCx,
    );
    await Promise.all(spawned);
    expect(fs.writeCalls).toBe(1);

    // Tick 2 at t0 + 15s and Tick 3 at t0 + 45s -> throttled (< 60s), buffered in memory!
    recorder.tick(makeInput('done', 4), [factory], t0 + 15_000, fakeCx);
    recorder.tick(makeInput('working', 4), [factory], t0 + 45_000, fakeCx);
    await Promise.all(spawned);
    expect(fs.writeCalls).toBe(1);
    expect(recorder.pendingRecords()).toHaveLength(1);

    // Tick 4 at t0 + 60s -> flush runs!
    recorder.tick(makeInput('working', 4), [factory], t0 + HISTORY_FLUSH_INTERVAL_MS, fakeCx);
    await Promise.all(spawned);
    expect(fs.writeCalls).toBe(2);

    const dateKey = formatLocalDateKey(t0);
    const rawText = fs.files.get(resolveHistoryFilePath(dateKey, fs.deps) as string) ?? '';
    expect(rawText.length).toBeGreaterThan(0);

    // Privacy invariant: zero titles, human/agent names, messages, or board/repo names persisted.
    for (const forbidden of [
      'DO_NOT_WRITE_AGENT_NAME',
      'DO_NOT_WRITE_TITLE',
      'DO_NOT_WRITE_MESSAGE',
      'DO_NOT_WRITE_BOARD_NAME',
      'DO_NOT_WRITE_CARD_TITLE',
      'secret-owner',
      'secret-repo',
      'secret-project',
    ]) {
      expect(rawText).not.toContain(forbidden);
    }

    const loaded = await loadHistoryDay(dateKey, fs.deps);
    expect(loaded?.changes).toHaveLength(3);
    expect(loaded?.boardHours).toHaveLength(3);
    const counts = loaded?.boardHours.find(
      (b) => b.boardKey === historyBoardKey(summary.id),
    )?.phases;
    expect(counts?.get('phase-work')).toBe(1);
    expect(counts?.get('phase-board-only')).toBe(1);
    expect(counts?.get('phase-terminal')).toBe(2);
    expect(counts?.get('phase-human')).toBe(1);
    expect(counts?.get('phase-panel')).toBe(0);
    expect(counts?.size).toBe(BURNDOWN_BLUEPRINT.phases.length + 1);
    expect(
      loaded?.boardHours.find((b) => b.boardKey === historyBoardKey(opened.id))?.phases,
    ).toEqual(counts);
    expect(rawText).not.toContain('Private phase');
    const full = loaded?.boardHours.find((b) => b.boardKey === historyBoardKey(factory.id));
    expect(full?.boardKey).toBe(historyBoardKey(factory.id));
    expect(full?.hourMs).toBe(localHourStartMs(t0));
    expect(full?.phases.get('work')).toBe(2);
    expect(full?.phases.get('done')).toBe(1);

    // After a >90 s gap (e.g. window hidden for 5 min while turn jumped 4 -> 10),
    // recorder opens a fresh coverage span with `from: null` (never inferring turns across the gap).
    const afterGapMs = t0 + 6 * 60_000;
    recorder.tick(makeInput('working', 10), [factory], afterGapMs, fakeCx);
    await Promise.all(spawned);
    const afterGap = await loadHistoryDay(dateKey, fs.deps);
    expect(afterGap?.spans).toHaveLength(2);
    expect(afterGap?.changes.at(-1)).toEqual({
      atMs: afterGapMs,
      agent: AGENT_1,
      from: null,
      to: 'working',
      turn: 10,
    });

    recorder.close();
  });

  test('continues known agent key across a tick without a terminal row (zero extra key and no from: null in between)', async () => {
    const fs = createMemoryFs();
    const recorder = new HistoryRecorder({
      ioDeps: fs.deps,
      isChecking: () => false,
    });
    const t0 = localMs(2026, 6, 15, 13, 0);
    const dateKey = formatLocalDateKey(t0);

    const terminalRow = (status: 'working' | 'done', turn: number, createdMs: number | null) => ({
      address: 't1',
      state: 'live' as const,
      name: 'Worker',
      template: null,
      title: 'Task',
      parent: null,
      cwd: '/work',
      foregroundCwd: null,
      status,
      app: 'claude-code',
      statusMessage: null,
      blockedKind: null,
      statusMs: t0,
      turn,
      createdMs,
      programName: 'claude',
      spaceLabel: null,
      argv: [],
      foregroundArgv: [],
    });

    const agentRow = (status: 'working' | 'done') => ({
      address: 't1',
      pane: null,
      space: null,
      tab: null,
      status,
      sinceMs: t0,
      app: 'claude-code',
      programName: 'claude',
      title: null,
      paneName: null,
      pinned: false,
      focused: false,
    });

    // Tick 1: known startMs from terminals().
    recorder.observe(
      {
        machines: [{ name: null, layout: 'ready' }],
        spaces: [],
        panes: [],
        agents: [agentRow('working')],
        terminals: [terminalRow('working', 5, AGENT_1.startMs)],
      },
      [],
      t0,
    );

    // Tick 2: terminal row missing for one moment (only agents() reports 'done' with no createdMs).
    recorder.observe(
      {
        machines: [{ name: null, layout: 'ready' }],
        spaces: [],
        panes: [],
        agents: [agentRow('done')],
        terminals: [],
      },
      [],
      t0 + 15_000,
    );

    // Tick 3: terminal row returns with the same known startMs and working state.
    recorder.observe(
      {
        machines: [{ name: null, layout: 'ready' }],
        spaces: [],
        panes: [],
        agents: [agentRow('working')],
        terminals: [terminalRow('working', 6, AGENT_1.startMs)],
      },
      [],
      t0 + 30_000,
    );

    // Tick 4: a different known startMs arrives -> distinct new agent with from: null.
    const newStartMs = (AGENT_1.startMs ?? 0) + 900_000;
    recorder.observe(
      {
        machines: [{ name: null, layout: 'ready' }],
        spaces: [],
        panes: [],
        agents: [agentRow('working')],
        terminals: [terminalRow('working', 1, newStartMs)],
      },
      [],
      t0 + 45_000,
    );

    await recorder.flushNow(t0 + 45_000);
    const saved = await loadHistoryDay(dateKey, fs.deps);
    expect(saved).not.toBeNull();
    expect(saved?.changes).toEqual([
      { atMs: t0, agent: AGENT_1, from: null, to: 'working', turn: 5 },
      { atMs: t0 + 15_000, agent: AGENT_1, from: 'working', to: 'done', turn: null },
      { atMs: t0 + 30_000, agent: AGENT_1, from: 'done', to: 'working', turn: 6 },
      {
        atMs: t0 + 45_000,
        agent: { machine: null, terminal: 't1', startMs: newStartMs },
        from: null,
        to: 'working',
        turn: 1,
      },
    ]);
    recorder.close();
  });

  test('close waits for an in-flight write to finish and then writes late-arriving changes once', async () => {
    const files = new Map<string, string>();
    let writeCount = 0;
    let notifyFirstWriteStarted: (() => void) | null = null;
    let releaseFirstWrite: (() => void) | null = null;
    const firstWriteStarted = new Promise<void>((resolve) => {
      notifyFirstWriteStarted = resolve;
    });

    const deps: HistoryIoDeps = {
      appHome: () => '/virtual-home',
      checking: () => false,
      mkdir: () => Promise.resolve(undefined),
      readTextFile: (path) => Promise.resolve(files.get(path) ?? null),
      writeTextFile: async (path, text, expected) => {
        if (text !== '') writeCount += 1;
        if (writeCount === 1) {
          notifyFirstWriteStarted?.();
          await new Promise<void>((resolveGate) => {
            releaseFirstWrite = resolveGate;
          });
        }
        const current = files.get(path) ?? null;
        if (current !== expected) {
          throw new Error('stale snapshot');
        }
        files.set(path, text);
        return null;
      },
      readdir: () => Promise.resolve([]),
      unlink: () => Promise.resolve(undefined),
    };

    const spawned: Promise<void>[] = [];
    const t0 = localMs(2026, 6, 15, 15, 0);
    const dateKey = formatLocalDateKey(t0);
    const fakeCx = {
      notify: () => {},
      spawn: (fn: (cx: unknown) => Promise<void>) => {
        spawned.push(fn(fakeCx));
        return { cancel: () => {} };
      },
    } as never;

    const recorder = new HistoryRecorder({
      ioDeps: deps,
      isChecking: () => false,
    });

    const inputFor = (status: 'working' | 'done', turn: number): LiveInput => ({
      machines: [{ name: null, layout: 'ready' }],
      spaces: [],
      panes: [],
      agents: [],
      terminals: [
        {
          address: 't1',
          state: 'live',
          name: 'Worker',
          template: null,
          title: null,
          parent: null,
          cwd: null,
          foregroundCwd: null,
          status,
          app: 'claude-code',
          statusMessage: null,
          blockedKind: null,
          statusMs: t0,
          turn,
          createdMs: AGENT_1.startMs,
          programName: 'claude',
          spaceLabel: null,
          argv: [],
          foregroundArgv: [],
        },
      ],
    });

    // 1. Trigger initial flush (pauses inside writeTextFile #1).
    recorder.tick(inputFor('working', 1), [], t0, fakeCx);
    await firstWriteStarted;
    expect(writeCount).toBe(1);

    // 2. While write #1 is still running, another observation arrives and the window closes.
    recorder.observe(inputFor('done', 2), [], t0 + 10_000);
    recorder.close(fakeCx, t0 + 12_000);

    // Second write MUST NOT start until write #1 finishes.
    await Promise.resolve();
    expect(writeCount).toBe(1);

    // 3. Release write #1 -> close waits for it and flushes the remaining delta once.
    const release = releaseFirstWrite as (() => void) | null;
    release?.();
    await Promise.all(spawned);
    await recorder.waitForFlush();
    expect(writeCount).toBe(2);

    const savedRecord = await loadHistoryDay(dateKey, deps);
    expect(savedRecord).not.toBeNull();
    expect(savedRecord?.changes).toEqual([
      { atMs: t0, agent: AGENT_1, from: null, to: 'working', turn: 1 },
      { atMs: t0 + 10_000, agent: AGENT_1, from: 'working', to: 'done', turn: 2 },
    ]);
  });
});

test('only invalid or unreadable records report their local date', async () => {
  const dates: string[] = [];
  const deps: HistoryIoDeps = {
    ...createMemoryFs().deps,
    onReadFailure: (_, date) => dates.push(date),
    readTextFile: (path) =>
      path.endsWith('12-15.json')
        ? Promise.reject(new Error('read failed'))
        : Promise.resolve(path.endsWith('12-14.json') ? 'bad' : null),
  };
  await loadRecentHistory(new Date(2026, 11, 16, 12).getTime(), 3, deps);
  expect(dates).toEqual(['2026-12-14', '2026-12-15']);
});

test('every saved day is told as it stands in the file, until the listener stops', async () => {
  const fs = createMemoryFs();
  const t0 = localMs(2026, 6, 15, 10, 0);
  const record = (atMs: number, turn: number): HistoryDayRecord => ({
    version: HISTORY_SCHEMA_VERSION,
    date: '2026-06-15',
    spans: [],
    changes: [{ atMs, agent: AGENT_1, from: 'working', to: 'done', turn }],
    boardHours: [],
  });
  await mergeAndSaveHistoryDay(record(t0, 1), fs.deps);
  const told: HistoryDayRecord[] = [];
  const stop = onHistoryDaySaved((day) => told.push(day));
  await mergeAndSaveHistoryDay(record(t0 + 60_000, 2), fs.deps);
  expect(told.map((day) => day.changes.map((change) => change.turn))).toEqual([[1, 2]]);
  stop();
  await mergeAndSaveHistoryDay(record(t0 + 120_000, 3), fs.deps);
  expect(told).toHaveLength(1);
});

test('what is not in the files yet stays readable while a flush is writing it', async () => {
  const fs = createMemoryFs();
  let finishWrite = () => {};
  let isWriting = false;
  const recorder = new HistoryRecorder({
    ioDeps: {
      ...fs.deps,
      writeTextFile: async (...args) => {
        if (args[1] === '') return fs.deps.writeTextFile?.(...args) ?? null;
        isWriting = true;
        await new Promise<void>((resolve) => {
          finishWrite = resolve;
        });
        return fs.deps.writeTextFile?.(...args) ?? null;
      },
    },
    isChecking: () => false,
  });
  const t0 = localMs(2026, 6, 15, 10, 0);
  const observe = (status: 'working' | 'done', turn: number, atMs: number) => {
    const terminals: LiveInput['terminals'] = [
      {
        address: 't1',
        state: 'live',
        name: 'worker',
        template: null,
        title: 'Task',
        parent: null,
        cwd: '/work',
        foregroundCwd: null,
        status,
        app: 'claude-code',
        statusMessage: null,
        blockedKind: null,
        statusMs: atMs,
        turn,
        createdMs: AGENT_1.startMs,
        programName: 'claude',
        spaceLabel: null,
        argv: [],
        foregroundArgv: [],
      },
    ];
    const machines: LiveInput['machines'] = [{ name: null, layout: 'ready' }];
    recorder.observe({ machines, spaces: [], agents: [], panes: [], terminals }, [], atMs);
  };
  const turns = () =>
    recorder.unsavedRecords().flatMap((day) => day.changes.map((change) => change.turn));
  observe('working', 1, t0);
  expect(recorder.recordedChanges).toBe(1);
  const flush = recorder.flushNow(t0);
  await until(() => isWriting, 'the write has begun');
  observe('done', 2, t0 + 1_000);
  expect(recorder.recordedChanges).toBe(2);
  expect(turns()).toEqual([1, 2]);
  finishWrite();
  await flush;
  expect(turns()).toEqual([2]);
});
