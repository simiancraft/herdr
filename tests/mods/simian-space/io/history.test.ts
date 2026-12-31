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
  props: () => ({}),
  readTextFile: async () => null,
  run: () => null,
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
  pruneOldHistoryFiles,
  resolveHistoryDir,
  resolveHistoryFilePath,
} = await import('../../../../src/mods/simian-space/io/history.ts');
const { HistoryRecorder } = await import(
  '../../../../src/mods/simian-space/runtime/history-recorder.ts'
);

interface InMemoryFs {
  readonly files: Map<string, string>;
  readonly deps: HistoryIoDeps;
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
        state.writeCalls += 1;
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
      '2026-06-06.json',
      '2026-05-01.json',
      '2026-02-30.json',
      'notes.json',
      '2026-05-01.json.bak',
      'README.md',
    ];
    for (const name of seedNames) {
      fs.files.set(`${dir}/${name}`, '{}');
    }

    const removed = await pruneOldHistoryFiles(now, 14, fs.deps);
    expect(removed).toEqual(['2026-05-01.json', '2026-06-06.json']);
    expect(fs.files.has(`${dir}/2026-06-20.json`)).toBe(true);
    expect(fs.files.has(`${dir}/2026-06-07.json`)).toBe(true);
    expect(fs.files.has(`${dir}/2026-02-30.json`)).toBe(true);
    expect(fs.files.has(`${dir}/notes.json`)).toBe(true);
    expect(fs.files.has(`${dir}/2026-05-01.json.bak`)).toBe(true);
    expect(fs.files.has(`${dir}/README.md`)).toBe(true);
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
});
