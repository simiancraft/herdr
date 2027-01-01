import { afterEach, describe, expect, test } from 'bun:test';
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { FactoryLoaderHost } from '../../../../../src/mods/simian-space/io/async-host.ts';
import {
  buildAwayMachineProjection,
  parseAgentAwayStdout,
} from '../../../../../src/mods/simian-space/io/session-records/away-parse.ts';
import {
  AGENT_AWAY_IDLE_THRESHOLD_MS,
  AGENT_AWAY_MIN_INTERVAL_MS,
  AgentAwayPoller,
} from '../../../../../src/mods/simian-space/io/session-records/away-poller.ts';
import {
  AGENT_AWAY_DEADLINE_MS,
  AGENT_AWAY_MAX_RECORD_BYTES,
  AGENT_AWAY_MAX_RECORDS,
  AGENT_AWAY_MAX_TOTAL_BYTES,
  AGENT_AWAY_SH_SCRIPT,
} from '../../../../../src/mods/simian-space/io/session-records/away-script.ts';
import {
  AGENT_USAGE_CONFIG_VERSION,
  resolveAgentUsageConfigPath,
} from '../../../../../src/mods/simian-space/io/session-records/config.ts';
import { summarizeCombinedDayActivity } from '../../../../../src/mods/simian-space/model/history/aggregate.ts';
import {
  mergeDayRecords,
  parseDayRecord,
  serializeDayRecordBounded,
} from '../../../../../src/mods/simian-space/model/history/record.ts';
import {
  formatLocalDateKey,
  recentLocalDateKeys,
} from '../../../../../src/mods/simian-space/model/history/time.ts';
import {
  HISTORY_SCHEMA_VERSION,
  type HistoryAgentKey,
  type HistoryDayRecord,
} from '../../../../../src/mods/simian-space/model/history/types.ts';
import type { LiveInput, RawTerminal } from '../../../../../src/mods/simian-space/model/types.ts';

const tempDirs: string[] = [];

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir !== undefined) {
      rmSync(dir, { recursive: true, force: true });
    }
  }
});

function makeTempDir(prefix: string): string {
  const dir = mkdtempSync(join(tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

function writeProcStat(
  procRoot: string,
  pid: number,
  options: { comm?: string; ppid?: number; startTicks: string },
): void {
  const pidDir = join(procRoot, String(pid));
  mkdirSync(join(pidDir, 'fd'), { recursive: true });
  const comm = options.comm ?? 'agent (worker)';
  const ppid = options.ppid ?? 1;
  const afterComm = [
    'S',
    String(ppid),
    ...Array.from({ length: 17 }, () => '0'),
    options.startTicks,
    '0',
    '0',
  ];
  writeFileSync(join(pidDir, 'stat'), `${pid} (${comm}) ${afterComm.join(' ')}\n`, 'utf8');
}

function makeMemoryHistoryStore(): {
  readonly files: Map<string, string>;
  readonly loadDay: (dateKey: string) => HistoryDayRecord | null;
  readonly loadRecent: (nowMs: number, days: number) => Promise<readonly HistoryDayRecord[]>;
  readonly saveDay: (delta: HistoryDayRecord) => Promise<{ readonly saved: boolean }>;
} {
  const files = new Map<string, string>();
  const loadDay = (dateKey: string): HistoryDayRecord | null => {
    const raw = files.get(`history/${dateKey}.json`);
    if (raw === undefined) return null;
    return parseDayRecord(JSON.parse(raw), dateKey);
  };
  return {
    files,
    loadDay,
    loadRecent: (nowMs, days) => {
      const keys = [...recentLocalDateKeys(nowMs, days)].reverse();
      const out: HistoryDayRecord[] = [];
      for (const k of keys) {
        const rec = loadDay(k);
        if (rec !== null) out.push(rec);
      }
      return Promise.resolve(out);
    },
    saveDay: (delta) => {
      const prior = loadDay(delta.date);
      const merged = prior !== null ? mergeDayRecords(prior, delta) : delta;
      const { text } = serializeDayRecordBounded(merged);
      files.set(`history/${delta.date}.json`, text);
      return Promise.resolve({ saved: true });
    },
  };
}

function makeImmediateHost(onNotify: () => void): {
  host: FactoryLoaderHost;
  flush: () => Promise<void>;
} {
  const pending: Promise<void>[] = [];
  const host: FactoryLoaderHost = {
    spawn: (run) => {
      pending.push(run(host));
      return { cancel: () => {} };
    },
    notify: onNotify,
  };
  return {
    host,
    flush: async () => {
      while (pending.length > 0) {
        const batch = pending.splice(0, pending.length);
        await Promise.all(batch);
      }
    },
  };
}

function makeTerminal(overrides: Partial<RawTerminal> & { address: string }): RawTerminal {
  return {
    state: 'live',
    name: 'Synthetic Agent',
    template: null,
    title: 'Synthetic task',
    parent: null,
    cwd: '/work/synthetic',
    foregroundCwd: '/work/synthetic',
    status: 'working',
    app: 'claude-code',
    statusMessage: 'Running checks',
    blockedKind: null,
    statusMs: 1_798_700_000_000,
    programName: 'claude',
    spaceLabel: 'sp-1',
    argv: ['claude'],
    foregroundArgv: ['claude'],
    ...overrides,
  };
}

describe('io/session-records/away-script and away-parse 24-hour sh script, caps, ended records, and zero-text guarantee', () => {
  test('extracts Claude and Codex 24h turns, durations, and questions across live and ended records while leaking zero markers or session IDs', () => {
    expect(AGENT_AWAY_IDLE_THRESHOLD_MS).toBe(900_000);
    expect(AGENT_AWAY_MIN_INTERVAL_MS).toBe(900_000);
    expect(AGENT_AWAY_MAX_RECORD_BYTES).toBe(8_388_608);
    expect(AGENT_AWAY_MAX_RECORDS).toBe(40);
    expect(AGENT_AWAY_MAX_TOTAL_BYTES).toBe(209_715_200);
    expect(AGENT_AWAY_DEADLINE_MS).toBe(5_000);

    const root = makeTempDir('simian-away-sh-');
    const homeDir = join(root, 'home');
    const procRoot = join(root, 'proc');
    mkdirSync(homeDir, { recursive: true });
    mkdirSync(procRoot, { recursive: true });

    const nowMs = Date.parse('2026-12-31T14:00:00.000Z');
    const isoAt = (offsetSec: number) => new Date(nowMs + offsetSec * 1000).toISOString();

    const forbiddenStrings = [
      'MARKER_AWAY_USER_PROMPT_101',
      'MARKER_AWAY_ASSISTANT_ANSWER_202',
      'MARKER_AWAY_QUESTION_BODY_303',
      'MARKER_AWAY_CODEX_PROMPT_404',
      'MARKER_AWAY_SIDECHAIN_505',
      'MARKER_AWAY_BROKEN_JSON_606',
      'sess-secret-live-claude-707',
      'sess-secret-ended-claude-808',
      'thr-secret-codex-909',
    ];

    // 1. Live Claude PID 4101: >8 MB head (so turn beyond 8 MB tail is NOT read),
    //    deduplicated end_turn + stop_hook_summary + turn_duration chain, AskUserQuestion, and excluded sidechain.
    writeProcStat(procRoot, 4101, { comm: 'claude', startTicks: '7774101' });
    mkdirSync(join(homeDir, '.claude', 'sessions'), { recursive: true });
    mkdirSync(join(homeDir, '.claude', 'projects', 'proj-one'), { recursive: true });
    writeFileSync(
      join(homeDir, '.claude', 'sessions', '4101.json'),
      JSON.stringify({
        pid: 4101,
        procStart: '7774101',
        sessionId: 'sess-secret-live-claude-707',
        prompt: forbiddenStrings[0],
      }),
      'utf8',
    );

    const claudeLiveStartIso = isoAt(-20_000);
    const beyond8MbTurn = JSON.stringify({
      uuid: 'u-beyond-8mb',
      timestamp: isoAt(-19_000),
      requestId: 'req-beyond-8mb',
      isSidechain: false,
      message: {
        stop_reason: 'end_turn',
        content: [{ type: 'text', text: forbiddenStrings[1] }],
      },
    });
    const fillerChunk = `${JSON.stringify({
      type: 'user',
      timestamp: isoAt(-18_000),
      text: `${forbiddenStrings[0]} ${'p'.repeat(65_536)}`,
    })}\n`;
    // 132 * 65.6 KB = ~8.66 MB filler pushing beyond8MbTurn past the 8 MB tail boundary.
    const bigPad = fillerChunk.repeat(132);

    const liveClaudeTail = [
      `{"malformed_line": "${forbiddenStrings[5]}", `,
      // Turn outside 24h window (-90,000s) -> excluded by 24h cutoff.
      JSON.stringify({
        uuid: 'u-older-24h',
        timestamp: isoAt(-90_000),
        requestId: 'req-old-24h',
        isSidechain: false,
        message: { stop_reason: 'end_turn', content: forbiddenStrings[1] },
      }),
      // Question to a person via AskUserQuestion (-7,200s).
      JSON.stringify({
        uuid: 'u-ask-1',
        timestamp: isoAt(-7_200),
        requestId: 'req-ask-1',
        isSidechain: false,
        message: {
          stop_reason: 'tool_use',
          content: [
            {
              type: 'tool_use',
              id: 'toolu-ask-1',
              name: 'AskUserQuestion',
              input: { question: forbiddenStrings[2] },
            },
          ],
        },
      }),
      // Duplicate streaming chunk of end_turn (-3,602s and -3,600s) followed by stop_hook_summary -> turn_duration (48,250 ms).
      JSON.stringify({
        uuid: 'u-end-1a',
        timestamp: isoAt(-3_602),
        requestId: 'req-turn-1',
        isSidechain: false,
        message: { stop_reason: 'end_turn', content: forbiddenStrings[1] },
      }),
      JSON.stringify({
        uuid: 'u-end-1b',
        parentUuid: 'u-ask-1',
        timestamp: isoAt(-3_600),
        requestId: 'req-turn-1',
        isSidechain: false,
        message: { stop_reason: 'end_turn', content: forbiddenStrings[1] },
      }),
      JSON.stringify({
        uuid: 'u-hook-1',
        parentUuid: 'u-end-1b',
        type: 'system',
        subtype: 'stop_hook_summary',
        timestamp: isoAt(-3_600),
      }),
      JSON.stringify({
        uuid: 'u-dur-1',
        parentUuid: 'u-hook-1',
        type: 'system',
        subtype: 'turn_duration',
        durationMs: 48_250,
        timestamp: isoAt(-3_600),
      }),
      // Sidechain end_turn -> MUST be excluded!
      JSON.stringify({
        uuid: 'u-side-1',
        timestamp: isoAt(-1_800),
        requestId: 'req-side-1',
        isSidechain: true,
        message: { stop_reason: 'end_turn', content: forbiddenStrings[4] },
      }),
    ].join('\n');

    const liveClaudePath = join(
      homeDir,
      '.claude',
      'projects',
      'proj-one',
      'sess-secret-live-claude-707.jsonl',
    );
    writeFileSync(
      liveClaudePath,
      `${JSON.stringify({ type: 'user', timestamp: claudeLiveStartIso, text: forbiddenStrings[0] })}\n${beyond8MbTurn}\n${bigPad}${liveClaudeTail}\n`,
      'utf8',
    );

    // 2. Ended Claude record on disk (no running PID!) with a turn that has NO turn_duration record.
    const endedClaudePath = join(
      homeDir,
      '.claude',
      'projects',
      'proj-one',
      'sess-secret-ended-claude-808.jsonl',
    );
    writeFileSync(
      endedClaudePath,
      `${[
        JSON.stringify({ type: 'user', timestamp: isoAt(-50_000), text: forbiddenStrings[0] }),
        JSON.stringify({
          uuid: 'u-ended-turn',
          timestamp: isoAt(-45_000),
          requestId: 'req-ended-1',
          isSidechain: false,
          message: { stop_reason: 'end_turn', content: forbiddenStrings[1] },
        }),
      ].join('\n')}\n`,
      'utf8',
    );

    // 3. Ended Codex own rollout + sub-agent rollout (sub-agent rollout MUST be ignored!).
    const codexDir = join(homeDir, '.codex', 'sessions', '2026', '12', '31');
    mkdirSync(codexDir, { recursive: true });
    const endedCodexOwn = join(codexDir, 'rollout-2026-12-31T02-00-00-own.jsonl');
    writeFileSync(
      endedCodexOwn,
      `${[
        JSON.stringify({
          timestamp: isoAt(-40_000),
          type: 'session_meta',
          payload: { id: 'thr-secret-codex-909', source: 'cli', prompt: forbiddenStrings[3] },
        }),
        JSON.stringify({
          timestamp: isoAt(-38_000),
          type: 'response_item',
          payload: {
            type: 'function_call',
            call_id: 'call-ask-codex',
            name: 'request_user_input_async',
            arguments: JSON.stringify({ prompt: forbiddenStrings[2] }),
          },
        }),
        JSON.stringify({
          timestamp: isoAt(-36_000),
          type: 'event_msg',
          payload: {
            type: 'task_complete',
            turn_id: 'turn-codex-1',
            duration_ms: 91_400,
            last_agent_message: forbiddenStrings[3],
          },
        }),
        // Duplicate turn_id row must count once.
        JSON.stringify({
          timestamp: isoAt(-36_000),
          type: 'event_msg',
          payload: {
            type: 'task_complete',
            turn_id: 'turn-codex-1',
            duration_ms: 91_400,
            last_agent_message: forbiddenStrings[3],
          },
        }),
      ].join('\n')}\n`,
      'utf8',
    );

    const codexSub = join(codexDir, 'rollout-2026-12-31T03-00-00-sub.jsonl');
    writeFileSync(
      codexSub,
      `${[
        JSON.stringify({
          timestamp: isoAt(-30_000),
          type: 'session_meta',
          payload: {
            id: 'thr-sub-ignored',
            parent_thread_id: 'thr-secret-codex-909',
            source: { subagent: 'worker' },
          },
        }),
        JSON.stringify({
          timestamp: isoAt(-29_000),
          type: 'event_msg',
          payload: { type: 'task_complete', turn_id: 'turn-sub-1', duration_ms: 5_000 },
        }),
      ].join('\n')}\n`,
      'utf8',
    );

    // Also test a live Codex PID 5101 holding open a second own rollout.
    writeProcStat(procRoot, 5101, { comm: 'codex', startTicks: '8885101' });
    const liveCodexOwn = join(codexDir, 'rollout-2026-12-31T13-00-00-live.jsonl');
    writeFileSync(
      liveCodexOwn,
      `${[
        JSON.stringify({
          timestamp: isoAt(-1_200),
          type: 'session_meta',
          payload: { id: 'thr-live-codex', source: 'cli' },
        }),
        JSON.stringify({
          timestamp: isoAt(-600),
          type: 'event_msg',
          payload: { type: 'task_complete', turn_id: 'turn-live-codex-1', duration_ms: 15_300 },
        }),
      ].join('\n')}\n`,
      'utf8',
    );
    symlinkSync(liveCodexOwn, join(procRoot, '5101', 'fd', '7'));
    symlinkSync(codexSub, join(procRoot, '5101', 'fd', '8'));

    // Set deterministic mtimes so newest-first order is predictable.
    const setMtimeOffset = (p: string, secOffset: number) => {
      const t = new Date(nowMs + secOffset * 1000);
      utimesSync(p, t, t);
    };
    setMtimeOffset(liveCodexOwn, -600);
    setMtimeOffset(liveClaudePath, -1_800);
    setMtimeOffset(codexSub, -29_000);
    setMtimeOffset(endedCodexOwn, -36_000);
    setMtimeOffset(endedClaudePath, -45_000);

    const proc = Bun.spawnSync(['sh', '-c', AGENT_AWAY_SH_SCRIPT, '4101', '5101'], {
      env: {
        ...process.env,
        HOME: homeDir,
        SIMIAN_PROC_ROOT: procRoot,
        SIMIAN_NOW_MS: String(nowMs),
      },
    });

    const stdout = proc.stdout.toString('utf8');
    const stderr = proc.stderr.toString('utf8');
    expect(proc.exitCode).toBe(0);
    expect(stderr).toBe('');
    for (const marker of forbiddenStrings) {
      expect(stdout).not.toContain(marker);
      expect(stderr).not.toContain(marker);
    }
    expect(/^[0-9 :,\-\n]*$/.test(stdout)).toBe(true);

    const parsed = parseAgentAwayStdout(stdout);
    expect(parsed).toHaveLength(4);
    expect(parsed.map((r) => r.opaqueOrdinal)).toEqual([1, 2, 3, 4]);

    // Record 1: live Codex PID 5101
    expect(parsed[0]).toMatchObject({
      opaqueOrdinal: 1,
      software: 'codex',
      matchedPid: 5101,
      recordAtMs: nowMs - 1_200_000,
      turns: [{ atMs: nowMs - 600_000, durationMs: 15_300 }],
      questions: [],
    });

    // Record 2: live Claude PID 4101 (beyond-8MB turn, >24h turn, and sidechain turn all excluded!)
    expect(parsed[1]).toMatchObject({
      opaqueOrdinal: 2,
      software: 'claude-code',
      matchedPid: 4101,
      recordAtMs: nowMs - 20_000_000,
      turns: [{ atMs: nowMs - 3_600_000, durationMs: 48_250 }],
      questions: [nowMs - 7_200_000],
    });

    // Record 3: ended Codex own rollout (sub-agent rollout excluded!)
    expect(parsed[2]).toMatchObject({
      opaqueOrdinal: 3,
      software: 'codex',
      matchedPid: null,
      recordAtMs: nowMs - 40_000_000,
      turns: [{ atMs: nowMs - 36_000_000, durationMs: 91_400 }],
      questions: [nowMs - 38_000_000],
    });

    // Record 4: ended Claude record (no durationMs -> null)
    expect(parsed[3]).toMatchObject({
      opaqueOrdinal: 4,
      software: 'claude-code',
      matchedPid: null,
      recordAtMs: nowMs - 50_000_000,
      turns: [{ atMs: nowMs - 45_000_000, durationMs: null }],
      questions: [],
    });

    // Running with ZERO live PID arguments still recovers all 4 records as ended!
    const zeroPidProc = Bun.spawnSync(['sh', '-c', AGENT_AWAY_SH_SCRIPT], {
      env: {
        ...process.env,
        HOME: homeDir,
        SIMIAN_PROC_ROOT: procRoot,
        SIMIAN_NOW_MS: String(nowMs),
      },
    });
    const zeroPidParsed = parseAgentAwayStdout(zeroPidProc.stdout.toString('utf8'));
    expect(zeroPidParsed).toHaveLength(4);
    expect(zeroPidParsed.every((r) => r.matchedPid === null)).toBe(true);

    // Mapping to day deltas attaches terminal addresses for live PIDs and 'ended' (terminal: null) for ended ones.
    const { deltas } = buildAwayMachineProjection(
      null,
      parsed,
      new Map([
        [4101, { address: 't1', createdMs: nowMs - 21_000_000 }],
        [5101, { address: 't2', createdMs: nowMs - 1_500_000 }],
      ]),
    );
    const allEntries = deltas.flatMap((d) => d.readAfterwards ?? []);
    expect(allEntries.some((e) => e.state === 'live' && e.terminal === 't1')).toBe(true);
    expect(allEntries.some((e) => e.state === 'live' && e.terminal === 't2')).toBe(true);
    expect(
      allEntries
        .filter((e) => e.state === 'ended')
        .every((e) => e.terminal === null && e.startMs === null),
    ).toBe(true);
  });

  test('enforces the 40-record per-machine ceiling newest-first', () => {
    const root = makeTempDir('simian-away-cap-');
    const homeDir = join(root, 'home');
    const projDir = join(homeDir, '.claude', 'projects', 'proj-cap');
    mkdirSync(projDir, { recursive: true });

    const nowMs = Date.parse('2026-12-31T15:00:00.000Z');
    for (let i = 0; i < 46; i += 1) {
      const p = join(projDir, `rec-${String(i).padStart(2, '0')}.jsonl`);
      const ts = new Date(nowMs - (i + 1) * 60_000).toISOString();
      writeFileSync(
        p,
        `${JSON.stringify({
          uuid: `u-${i}`,
          timestamp: ts,
          requestId: `r-${i}`,
          isSidechain: false,
          message: { stop_reason: 'end_turn', content: 'ok' },
        })}\n`,
        'utf8',
      );
      const mt = new Date(nowMs - (i + 1) * 60_000);
      utimesSync(p, mt, mt);
    }

    const proc = Bun.spawnSync(['sh', '-c', AGENT_AWAY_SH_SCRIPT], {
      env: {
        ...process.env,
        HOME: homeDir,
        SIMIAN_NOW_MS: String(nowMs),
      },
    });
    const parsed = parseAgentAwayStdout(proc.stdout.toString('utf8'));
    expect(parsed).toHaveLength(40);
    expect(parsed[0]?.opaqueOrdinal).toBe(1);
    expect(parsed[39]?.opaqueOrdinal).toBe(40);
    // Newest 40 (offsets 1..40 min) kept; oldest 6 (offsets 41..46 min) skipped.
    expect(parsed[0]?.turns[0]?.atMs).toBe(nowMs - 60_000);
    expect(parsed[39]?.turns[0]?.atMs).toBe(nowMs - 40 * 60_000);
  });
});

describe('io/session-records/away-poller visibility trigger, 15-minute throttle, and observed-wins persistence', () => {
  test('runs once on initial visible open when enabled, never during 30s continuous use, runs once after >15m hidden, and lets observed win', async () => {
    const appHome = '/virtual-away-home';
    const historyStore = makeMemoryHistoryStore();
    const configPath = resolveAgentUsageConfigPath(appHome);

    let nowMs = new Date(2026, 5, 15, 11, 0, 0, 0).getTime();
    const dateKey = formatLocalDateKey(nowMs);
    const agentT1: HistoryAgentKey = {
      machine: null,
      terminal: 't1',
      startMs: nowMs - 8 * 3_600_000,
    };

    // Pre-populate an observed span [10:00, 10:30] where t1 finished 1 observed turn at 10:15:10.
    const obsStart = nowMs - 60 * 60_000;
    const obsEnd = nowMs - 30 * 60_000;
    await historyStore.saveDay({
      version: HISTORY_SCHEMA_VERSION,
      date: dateKey,
      spans: [{ startMs: obsStart, endMs: obsEnd }],
      changes: [
        { atMs: obsStart, agent: agentT1, from: null, to: 'working', turn: 3 },
        {
          atMs: obsStart + 15 * 60_000 + 10_000,
          agent: agentT1,
          from: 'working',
          to: 'done',
          turn: 4,
        },
      ],
      boardHours: [],
    });

    let visible = true;
    let enabled = false;
    const execCalls: Array<{ atMs: number; timeout: number | undefined }> = [];
    let notifyCount = 0;

    const poller = new AgentAwayPoller({
      appHome: () => appHome,
      isChecking: () => false,
      isVisible: () => visible,
      isDemoMode: () => false,
      localPlatform: () => 'linux',
      readTextFile: (path) => Promise.resolve(historyStore.files.get(path) ?? null),
      getKnownEnabled: () => enabled,
      hc: () =>
        Promise.resolve({
          code: 0,
          stdout: JSON.stringify({ created_ms: agentT1.startMs, foreground: { pid: 4101 } }),
          stderr: '',
        }),
      exec: (_cmd, _args, options) => {
        execCalls.push({ atMs: nowMs, timeout: options?.timeout });
        // Script returns:
        // - Record 1 (live PID 4101 -> t1): turn at 08:00 (unobserved gap!) + turn at 10:15:02 (inside observed span [10:00, 10:30]!)
        // - Record 2 (ended Codex, PID 0): turn at 09:00 (unobserved gap!)
        const rec1Start = nowMs - 4 * 3_600_000;
        const turnGap = nowMs - 3 * 3_600_000;
        const turnObserved = obsStart + 15 * 60_000 + 2_000;
        const rec2Start = nowMs - 2 * 3_600_000 - 600_000;
        const turnEnded = nowMs - 2 * 3_600_000;
        return Promise.resolve({
          code: 0,
          stdout: [
            `1 1 4101 ${rec1Start} ${turnObserved} ${turnGap}:30000,${turnObserved}:12000 -`,
            `2 2 0 ${rec2Start} ${turnEnded} ${turnEnded}:45000 ${turnEnded - 60_000}`,
          ].join('\n'),
          stderr: '',
        });
      },
      now: () => nowMs,
      loadRecentHistory: historyStore.loadRecent,
      mergeAndSaveHistoryDay: historyStore.saveDay,
    });

    const { host, flush } = makeImmediateHost(() => {
      notifyCount += 1;
    });

    const input: LiveInput = {
      machines: [{ name: null, layout: 'ready' }],
      spaces: [],
      agents: [],
      panes: [],
      terminals: [makeTerminal({ address: 't1', createdMs: agentT1.startMs })],
    };

    // 1. While switch is Off: zero exec calls.
    expect(poller.maybePoll(input, host)).toBe(false);
    expect(execCalls).toHaveLength(0);

    // 2. Switch On -> runs ONCE immediately with 5 s timeout!
    enabled = true;
    historyStore.files.set(
      configPath,
      `${JSON.stringify({ version: AGENT_USAGE_CONFIG_VERSION, enabled: true })}\n`,
    );
    poller.onUsageSwitchedOn(input, host);
    await flush();
    expect(execCalls).toHaveLength(1);
    expect(execCalls[0]?.timeout).toBe(5_000);
    expect(notifyCount).toBe(1);

    // Verify daily file merges readAfterwards apart from observed and drops the duplicate 10:15 turn!
    const day = historyStore.loadDay(dateKey);
    expect(day).not.toBeNull();
    expect(day?.version).toBe(HISTORY_SCHEMA_VERSION);
    expect(day?.spans).toEqual([{ startMs: obsStart, endMs: obsEnd }]);
    expect(day?.readAfterwards).toHaveLength(2);
    const combined = summarizeCombinedDayActivity([day as NonNullable<typeof day>], dateKey);
    expect(combined.observedFinishedTurns).toBe(1);
    expect(combined.afterwardsFinishedTurns).toBe(2);
    expect(combined.totalFinishedTurns).toBe(3);
    expect(combined.afterwardsQuestions).toBe(1);

    // 3. Simulate 40 minutes of continuous visible 30-second ticks -> ZERO additional exec calls!
    for (let step = 1; step <= 80; step += 1) {
      nowMs += 30_000;
      poller.noteVisibility(true, nowMs);
      expect(poller.maybePoll(input, host)).toBe(false);
    }
    expect(execCalls).toHaveLength(1);

    // 4. Hide window for 10 minutes (<= 15 minutes), then show -> STILL zero additional exec calls!
    visible = false;
    nowMs += 10 * 60_000;
    poller.noteVisibility(false, nowMs);
    visible = true;
    poller.noteVisibility(true, nowMs);
    expect(poller.maybePoll(input, host)).toBe(false);
    expect(execCalls).toHaveLength(1);

    // 5. Hide window for 16 minutes (> 15 minutes), then become visible -> runs ONCE!
    visible = false;
    for (let m = 1; m <= 16; m += 1) {
      nowMs += 60_000;
      poller.noteVisibility(false, nowMs);
    }
    nowMs += 1_000;
    visible = true;
    poller.noteVisibility(true, nowMs);
    expect(poller.maybePoll(input, host)).toBe(true);
    await flush();
    expect(execCalls).toHaveLength(2);

    // 6. Toggling Off -> On only 2 minutes later is blocked by the 15-minute minimum interval.
    nowMs += 2 * 60_000;
    poller.onUsageSwitchedOff();
    poller.onUsageSwitchedOn(input, host);
    await flush();
    expect(execCalls).toHaveLength(2);

    poller.close();
  });

  test('collects 24h <hc from=...> talks in the same 8 MB away pass, marks >8 MB readFromMs gaps without merging across unread intervals, and leaks zero text or message length', () => {
    const root = makeTempDir('simian-away-feed3-');
    const procRoot = join(root, 'proc');
    mkdirSync(procRoot, { recursive: true });

    const nowMs = Date.parse('2026-12-31T18:00:00.000Z');
    const isoAt = (offsetMin: number) => new Date(nowMs + offsetMin * 60_000).toISOString();
    const markers = [
      'AWAY_TALK_SECRET_BODY_SHORT_111',
      'AWAY_TALK_SECRET_BODY_LONG_222',
      'AWAY_UNREAD_EARLY_PREFIX_333',
    ];

    const runVariant = (payloadBody: string): string => {
      const variantHome = makeTempDir('simian-away-feed3-home-');
      mkdirSync(join(variantHome, '.claude', 'sessions'), { recursive: true });
      mkdirSync(join(variantHome, '.claude', 'projects', 'proj-away'), { recursive: true });
      mkdirSync(join(variantHome, '.codex', 'sessions', '2026', '12', '31'), { recursive: true });

      writeFileSync(join(procRoot, '7201_check'), '', 'utf8');
      mkdirSync(join(procRoot, '7201', 'fd'), { recursive: true });
      const afterComm = ['S', '1', ...Array.from({ length: 17 }, () => '0'), '720100', '0', '0'];
      writeFileSync(
        join(procRoot, '7201', 'stat'),
        `7201 (claude) ${afterComm.join(' ')}\n`,
        'utf8',
      );
      writeFileSync(
        join(variantHome, '.claude', 'sessions', '7201.json'),
        JSON.stringify({ pid: 7201, procStart: '720100', sessionId: 'sess-away-9mb' }),
        'utf8',
      );

      // >8 MB Claude record (~9.1 MB): started 22h ago (-1320m), unread early turn + talk at -1200m,
      // then ~8.3 MB of tail starting at -360m (12:00 UTC) with queue-operation + user echo from t6
      // and a second talk from t20, plus 1 finished turn at -120m.
      const pad128k = `${markers[2]}_${'Z'.repeat(131_072)}`;
      const claudeLines: string[] = [
        JSON.stringify({
          timestamp: isoAt(-1320),
          type: 'user',
          message: { role: 'user', content: 'initial prompt' },
        }),
        JSON.stringify({
          timestamp: isoAt(-1200),
          type: 'user',
          message: { role: 'user', content: `<hc from="t99">${markers[2]}</hc>` },
        }),
      ];
      // ~1.3 MB early padding pushed out of the 8 MB tail.
      for (let i = 0; i < 10; i += 1) {
        claudeLines.push(
          JSON.stringify({ timestamp: isoAt(-1100 + i), type: 'progress', blob: pad128k }),
        );
      }
      // ~8.65 MB (> 8 MiB) tail starting at -360m so first complete line inside the 8 MB tail is -360m!
      for (let i = 0; i < 66; i += 1) {
        claudeLines.push(
          JSON.stringify({ timestamp: isoAt(-360), type: 'progress', blob: pad128k }),
        );
      }
      claudeLines.push(
        // Queued talk from named sender "t6 architect" + echoed user delivery -> counted ONCE!
        JSON.stringify({
          timestamp: isoAt(-180),
          type: 'queue-operation',
          operation: 'enqueue',
          content: `<hc from="t6 architect">${payloadBody}</hc>`,
        }),
        JSON.stringify({
          timestamp: isoAt(-179),
          type: 'user',
          message: {
            role: 'user',
            content: `<hc from="t6 architect">${payloadBody}</hc>`,
          },
        }),
        // Pasted talk from t20 + mid-prose quoted <hc from="t88"> inside body (t88 must NOT count!).
        JSON.stringify({
          timestamp: isoAt(-90),
          type: 'user',
          message: {
            role: 'user',
            content: `<pasted_content id="1">\n<hc from="t20">${payloadBody} quoted <hc from="t88">nope</hc></hc>\n</pasted_content>`,
          },
        }),
        JSON.stringify({
          timestamp: isoAt(-60),
          requestId: 'req-away-tail-1',
          message: { role: 'assistant', stop_reason: 'end_turn', content: [] },
        }),
      );
      const claudeFile = join(
        variantHome,
        '.claude',
        'projects',
        'proj-away',
        'sess-away-9mb.jsonl',
      );
      writeFileSync(claudeFile, `${claudeLines.join('\n')}\n`, 'utf8');
      utimesSync(claudeFile, new Date(nowMs - 60_000), new Date(nowMs - 60_000));

      // Codex live record (PID 7202, <8 MB -> truncated = false, reachedBof = true):
      mkdirSync(join(procRoot, '7202', 'fd'), { recursive: true });
      writeFileSync(
        join(procRoot, '7202', 'stat'),
        `7202 (codex) ${afterComm.join(' ')}\n`,
        'utf8',
      );
      const codexFile = join(
        variantHome,
        '.codex',
        'sessions',
        '2026',
        '12',
        '31',
        'rollout-away-talks.jsonl',
      );
      writeFileSync(
        codexFile,
        `${[
          JSON.stringify({
            timestamp: isoAt(-500),
            type: 'session_meta',
            payload: { id: 'thr-7202', source: 'cli', parent_thread_id: null },
          }),
          JSON.stringify({
            timestamp: isoAt(-200),
            type: 'response_item',
            payload: {
              type: 'message',
              role: 'user',
              content: [{ type: 'input_text', text: `<hc from="t4">${payloadBody}</hc>` }],
            },
          }),
        ].join('\n')}\n`,
        'utf8',
      );
      utimesSync(codexFile, new Date(nowMs - 120_000), new Date(nowMs - 120_000));
      try {
        rmSync(join(procRoot, '7202', 'fd', '4'), { force: true });
      } catch {
        // ignore
      }
      symlinkSync(codexFile, join(procRoot, '7202', 'fd', '4'));

      const proc = Bun.spawnSync(['sh', '-c', AGENT_AWAY_SH_SCRIPT, 'sh', '7201', '7202'], {
        env: {
          ...process.env,
          HOME: variantHome,
          SIMIAN_PROC_ROOT: procRoot,
          SIMIAN_NOW_MS: String(nowMs),
        },
      });
      expect(proc.exitCode).toBe(0);
      expect(proc.stderr.toString('utf8')).toBe('');
      return proc.stdout.toString('utf8');
    };

    const shortOut = runVariant(markers[0] ?? '');
    const longOut = runVariant(`${markers[1] ?? ''}_${'M'.repeat(40_000)}`);

    // Equal output for a short and a 40 KB message text, and zero markers leaked!
    expect(shortOut).toBe(longOut);
    for (const marker of markers) {
      expect(shortOut).not.toContain(marker);
    }

    const parsed = parseAgentAwayStdout(shortOut);
    const claudeRec = parsed.find((r) => r.matchedPid === 7201);
    const codexRec = parsed.find((r) => r.matchedPid === 7202);
    expect(claudeRec).toBeDefined();
    expect(codexRec).toBeDefined();

    // >8 MB Claude record: truncated = true, readFromMs === -360m (> recordAtMs === -1320m),
    // early -1200m talk outside 8 MB was not read, and queued t6 + pasted t20 counted once each!
    expect(claudeRec?.truncated).toBe(true);
    expect(claudeRec?.recordAtMs).toBe(nowMs - 1320 * 60_000);
    expect(claudeRec?.readFromMs).toBe(nowMs - 360 * 60_000);
    expect(claudeRec?.talks).toEqual([
      { atMs: nowMs - 180 * 60_000, rawSender: 't6' },
      { atMs: nowMs - 90 * 60_000, rawSender: 't20' },
    ]);

    // <8 MB Codex record: truncated = false, readFromMs === recordAtMs, talk from t4 recovered!
    expect(codexRec?.truncated).toBe(false);
    expect(codexRec?.readFromMs).toBe(codexRec?.recordAtMs);
    expect(codexRec?.talks).toEqual([{ atMs: nowMs - 200 * 60_000, rawSender: 't4' }]);

    // Build history deltas on remote machine "east": bare "t4" inherits "east/t4", readFromMs is persisted,
    // and non-overlapping read stretches stay separate in mergeDayRecords so unread middle stays a gap!
    const { deltas } = buildAwayMachineProjection(
      'east',
      parsed,
      new Map([
        [7201, { address: 'east/t1', createdMs: nowMs - 1320 * 60_000 }],
        [7202, { address: 'east/t2', createdMs: nowMs - 500 * 60_000 }],
      ]),
    );
    const allTalks = deltas.flatMap((d) => d.talks ?? []);
    expect(allTalks).toContainEqual({
      atMs: nowMs - 200 * 60_000,
      from: 'east/t4',
      to: 'east/t2',
    });
    expect(allTalks).toContainEqual({
      atMs: nowMs - 180 * 60_000,
      from: 'east/t6',
      to: 'east/t1',
    });

    const dateKey = deltas[0]?.date ?? '2026-12-31';
    const earlierStretch: HistoryDayRecord = {
      version: HISTORY_SCHEMA_VERSION,
      date: dateKey,
      spans: [],
      changes: [],
      boardHours: [],
      readAfterwards: [
        {
          machine: 'east',
          software: 'claude-code',
          state: 'live',
          terminal: 't1',
          startMs: nowMs - 1320 * 60_000,
          recordAtMs: nowMs - 1320 * 60_000,
          readFromMs: nowMs - 1320 * 60_000,
          lastAtMs: nowMs - 800 * 60_000,
          turns: [{ atMs: nowMs - 900 * 60_000, durationMs: 4_000 }],
          questions: [],
        },
      ],
    };
    const mergedWithGap = mergeDayRecords(earlierStretch, deltas[0] as HistoryDayRecord);
    const t1Stretches = (mergedWithGap.readAfterwards ?? []).filter((r) => r.terminal === 't1');
    // [-1320m, -800m] and [-360m, -60m] have an unread gap (-800m .. -360m), so they remain 2 distinct stretches!
    expect(t1Stretches).toHaveLength(2);
    const roundTripped = parseDayRecord(JSON.parse(serializeDayRecordBounded(mergedWithGap).text));
    expect(
      (roundTripped?.readAfterwards ?? []).find((r) => r.readFromMs === nowMs - 360 * 60_000),
    ).toBeDefined();
  });
});
