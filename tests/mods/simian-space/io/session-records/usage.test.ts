import { afterEach, describe, expect, test } from 'bun:test';
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { FactoryLoaderHost } from '../../../../../src/mods/simian-space/io/async-host.ts';
import {
  AGENT_USAGE_CONFIG_REL_PATH,
  AGENT_USAGE_CONFIG_VERSION,
  type HcTerminalMeta,
  loadAgentUsageEnabled,
  parseAgentUsageConfig,
  parseHcGetTerminalMeta,
  resolveAgentUsageConfigPath,
  saveAgentUsageEnabled,
  type UsageExecResult,
} from '../../../../../src/mods/simian-space/io/session-records/config.ts';
import {
  AGENT_USAGE_RATE_WINDOW_MS,
  formatPerMinuteTokenRate,
  type ParsedPidUsageRecord,
  parseAgentUsageStdout,
  projectBodyUsageOverlay,
} from '../../../../../src/mods/simian-space/io/session-records/usage-parse.ts';
import {
  AGENT_USAGE_POLL_INTERVAL_MS,
  AgentUsagePoller,
  type AgentUsagePollerDeps,
} from '../../../../../src/mods/simian-space/io/session-records/usage-poller.ts';
import {
  AGENT_USAGE_FIRST_LINE_BYTES,
  AGENT_USAGE_MAX_RECORD_BYTES,
  AGENT_USAGE_MAX_TOTAL_BYTES,
  AGENT_USAGE_SH_SCRIPT,
  AGENT_USAGE_TAIL_BYTES,
} from '../../../../../src/mods/simian-space/io/session-records/usage-script.ts';
import { bodyActions } from '../../../../../src/mods/simian-space/model/actions.ts';
import { reportedTokenRate } from '../../../../../src/mods/simian-space/model/body/orbit-rate.ts';
import {
  hasReportedContext,
  summarizeBodyMeasurements,
  TERMINAL_AGE_TOOLTIP,
} from '../../../../../src/mods/simian-space/model/format/agent.ts';
import { formatClock } from '../../../../../src/mods/simian-space/model/format/time.ts';
import { summarizeAgentUsageCoverage } from '../../../../../src/mods/simian-space/model/format/usage.ts';
import {
  mergeDayRecords,
  parseDayRecord,
  serializeDayRecordBounded,
} from '../../../../../src/mods/simian-space/model/history/record.ts';
import {
  type HistoryDayRecord,
  isValidTalkAddress,
  resolveTalkSenderAddress,
} from '../../../../../src/mods/simian-space/model/history/types.ts';
import { buildLiveSnapshot } from '../../../../../src/mods/simian-space/model/live/snapshot.ts';
import { indexSnapshot } from '../../../../../src/mods/simian-space/model/select/snapshot-index.ts';
import type { LiveInput, RawTerminal } from '../../../../../src/mods/simian-space/model/types.ts';
import { collectText, importMod, installKitStandin, type RecordedNode } from '../../kit-standin.ts';

await installKitStandin();

const { uiTokens } = await importMod<{ uiTokens: () => Record<string, string> }>('ui/tokens.ts');
const { renderBodyInspector } = await importMod<{
  renderBodyInspector: (props: Record<string, unknown>, body: unknown) => RecordedNode;
}>('views/inspector/subjects/body.ts');
const { renderAgentStrip } = await importMod<{
  renderAgentStrip: (props: Record<string, unknown>) => RecordedNode | null;
}>('views/agents/parts/agent-strip.ts');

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

/** Writes a synthetic `/proc/<pid>/stat` line with `comm`, `ppid`, and field-22 `starttime`. */
function writeProcStat(
  procRoot: string,
  pid: number,
  options: { comm?: string; ppid?: number; startTicks: string },
): void {
  const pidDir = join(procRoot, String(pid));
  mkdirSync(join(pidDir, 'fd'), { recursive: true });
  const comm = options.comm ?? 'agent (worker)';
  const ppid = options.ppid ?? 1;
  // Fields after `(comm) `: index 0=state, 1=ppid, 2..18=zeros, 19=starttime (field 22 in proc(5)).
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

function makeImmediateHost(onNotify: () => void): {
  host: FactoryLoaderHost;
  flush: () => Promise<void>;
} {
  const pending: Promise<void>[] = [];
  const host: FactoryLoaderHost = {
    spawn: (run) => {
      const p = run(host);
      pending.push(p);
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

describe('io/session-records/usage-script and usage-parse sh filter and record isolation', () => {
  test('filters Claude and Codex 256 KB tails, resolves Codex own rollout vs sub-agent rollouts from 64 KB first line, checks procStart, and leaks zero conversation markers', () => {
    expect(AGENT_USAGE_TAIL_BYTES).toBe(262_144);
    expect(AGENT_USAGE_FIRST_LINE_BYTES).toBe(65_536);
    expect(AGENT_USAGE_POLL_INTERVAL_MS).toBe(30_000);
    expect(AGENT_USAGE_RATE_WINDOW_MS).toBe(300_000);

    const root = makeTempDir('simian-usage-sh-');
    const homeDir = join(root, 'home');
    const procRoot = join(root, 'proc');
    mkdirSync(homeDir, { recursive: true });
    mkdirSync(procRoot, { recursive: true });

    const nowMs = Date.parse('2026-12-31T06:00:00.000Z');
    const isoAt = (offsetSec: number) => new Date(nowMs + offsetSec * 1000).toISOString();

    const markers = [
      'MARKER_CONVERSATION_PROMPT_9911',
      'MARKER_ASSISTANT_REPLY_8822',
      'MARKER_SIDECHAIN_THOUGHT_7733',
      'MARKER_BROKEN_JSON_SNIPPET_6644',
      'MARKER_CODEX_SECRET_TEXT_5555',
      'MARKER_ANCIENT_HEAD_4466',
    ];

    // 1. Claude PID 4101: matching procStart, >256 KB ancient head, duplicate requestId, and isSidechain line.
    writeProcStat(procRoot, 4101, { comm: 'claude', startTicks: '98765432' });
    mkdirSync(join(homeDir, '.claude', 'sessions'), { recursive: true });
    mkdirSync(join(homeDir, '.claude', 'projects', 'proj-alpha'), { recursive: true });
    writeFileSync(
      join(homeDir, '.claude', 'sessions', '4101.json'),
      JSON.stringify({
        pid: 4101,
        procStart: '98765432',
        sessionId: 'sess-alpha-01',
        name: markers[0],
      }),
      'utf8',
    );

    // Build an ancient >280 KB head older than the 5-minute window (-900s and -500s) so the
    // backward 256 KB block reader sees -500s (< -330s cutoff) in Block 0's first complete line
    // and stops after one 256 KB block without scanning the ancient head.
    const ancientUsageLine = JSON.stringify({
      timestamp: isoAt(-900),
      requestId: 'req-beyond-256kb',
      isSidechain: false,
      message: {
        role: 'assistant',
        content: markers[5],
        usage: {
          input_tokens: 999_999,
          cache_read_input_tokens: 0,
          cache_creation_input_tokens: 0,
          output_tokens: 50_000,
        },
      },
    });
    const fillerUserLine = JSON.stringify({
      timestamp: isoAt(-500),
      type: 'user',
      text: `${markers[5]} ${'x'.repeat(8000)}`,
    });
    const headLines = [ancientUsageLine, ...Array.from({ length: 35 }, () => fillerUserLine)];

    const tailLines = [
      // Malformed JSON line with marker to ensure neither stdout nor stderr echoes broken lines.
      `{"broken_json": "${markers[3]}", `,
      // Older main answer (outside 5m rate window: -400s).
      JSON.stringify({
        timestamp: isoAt(-400),
        requestId: 'req-old-1',
        isSidechain: false,
        message: {
          content: markers[0],
          usage: {
            input_tokens: 50,
            cache_read_input_tokens: 10_000,
            cache_creation_input_tokens: 2_000,
            output_tokens: 900,
          },
        },
      }),
      // Duplicate requestId written 3 times within last 5m (-90s): output_tokens must count ONCE (300, not 720).
      // Context = 120 + 40,000 + 4,880 = 45,000.
      JSON.stringify({
        timestamp: isoAt(-92),
        requestId: 'req-main-2',
        isSidechain: false,
        message: {
          content: markers[1],
          usage: {
            input_tokens: 120,
            cache_read_input_tokens: 40_000,
            cache_creation_input_tokens: 4_880,
            output_tokens: 120,
          },
        },
      }),
      JSON.stringify({
        timestamp: isoAt(-91),
        requestId: 'req-main-2',
        isSidechain: false,
        message: {
          content: markers[1],
          usage: {
            input_tokens: 120,
            cache_read_input_tokens: 40_000,
            cache_creation_input_tokens: 4_880,
            output_tokens: 300,
          },
        },
      }),
      JSON.stringify({
        timestamp: isoAt(-90),
        requestId: 'req-main-2',
        isSidechain: false,
        message: {
          content: markers[1],
          usage: {
            input_tokens: 120,
            cache_read_input_tokens: 40_000,
            cache_creation_input_tokens: 4_880,
            output_tokens: 300,
          },
        },
      }),
      // Newer subagent (isSidechain: true) line (-30s): counts for 5m output rate (+600), NOT for context!
      JSON.stringify({
        timestamp: isoAt(-30),
        requestId: 'req-side-3',
        isSidechain: true,
        message: {
          content: markers[2],
          usage: {
            input_tokens: 80,
            cache_read_input_tokens: 8_000,
            cache_creation_input_tokens: 0,
            output_tokens: 600,
          },
        },
      }),
    ];

    writeFileSync(
      join(homeDir, '.claude', 'projects', 'proj-alpha', 'sess-alpha-01.jsonl'),
      `${[...headLines, ...tailLines].join('\n')}\n`,
      'utf8',
    );

    // 2. Reused PID 4102: session file says procStart 11111, running process has 22222 -> MUST NOT REPORT.
    writeProcStat(procRoot, 4102, { comm: 'reused-proc', startTicks: '22222' });
    writeFileSync(
      join(homeDir, '.claude', 'sessions', '4102.json'),
      JSON.stringify({
        pid: 4102,
        procStart: '11111',
        sessionId: 'sess-alpha-01',
      }),
      'utf8',
    );

    // 3. Codex PID 5101 -> child 5102 + grandchild 5103 holding 1 own rollout + 2 sub-agent rollouts open.
    writeProcStat(procRoot, 5101, { comm: 'node', ppid: 1, startTicks: '55501' });
    writeProcStat(procRoot, 5102, { comm: 'codex', ppid: 5101, startTicks: '55502' });
    writeProcStat(procRoot, 5103, { comm: 'codex-sub', ppid: 5102, startTicks: '55503' });
    const codexDir = join(homeDir, '.codex', 'sessions', '2026', '12', '31');
    mkdirSync(codexDir, { recursive: true });
    const rolloutPath = join(codexDir, 'rollout-2026-12-31T05-55-00-synth.jsonl');
    const codexLines = [
      JSON.stringify({
        timestamp: isoAt(-200),
        type: 'session_meta',
        payload: { id: 'thr-own-1', source: 'cli', prompt: markers[4] },
      }),
      JSON.stringify({
        timestamp: isoAt(-180),
        type: 'response_item',
        payload: { type: 'message', text: markers[4] },
      }),
      JSON.stringify({
        timestamp: isoAt(-60),
        type: 'event_msg',
        payload: {
          type: 'token_count',
          info: {
            total_token_usage: { total_tokens: 200_000, output_tokens: 4_000 },
            last_token_usage: {
              input_tokens: 110_500,
              cached_input_tokens: 108_000,
              cache_write_input_tokens: 0,
              output_tokens: 1_500,
              total_tokens: 112_000,
            },
            model_context_window: 258_400,
          },
        },
      }),
      // Duplicate cumulative total_tokens row must count once.
      JSON.stringify({
        timestamp: isoAt(-60),
        type: 'event_msg',
        payload: {
          type: 'token_count',
          info: {
            total_token_usage: { total_tokens: 200_000, output_tokens: 4_000 },
            last_token_usage: {
              input_tokens: 110_500,
              cached_input_tokens: 108_000,
              cache_write_input_tokens: 0,
              output_tokens: 1_500,
              total_tokens: 112_000,
            },
            model_context_window: 258_400,
          },
        },
      }),
    ];
    writeFileSync(rolloutPath, `${codexLines.join('\n')}\n`, 'utf8');

    // Two sub-agent rollouts held open simultaneously (with newer timestamps and different context/window):
    // must count ONLY toward 5m output rate (+600 and +900), never overriding root context (110,500 / 258,400).
    const subRollout1 = join(codexDir, 'rollout-2026-12-31T05-57-00-sub1.jsonl');
    writeFileSync(
      subRollout1,
      `${[
        JSON.stringify({
          timestamp: isoAt(-120),
          type: 'session_meta',
          payload: {
            id: 'thr-sub-1',
            parent_thread_id: 'thr-own-1',
            source: { subagent: { other: 'worker-1' } },
          },
        }),
        JSON.stringify({
          timestamp: isoAt(-20),
          type: 'event_msg',
          payload: {
            type: 'token_count',
            info: {
              total_token_usage: { total_tokens: 200_000, output_tokens: 600 },
              last_token_usage: {
                input_tokens: 220_000,
                output_tokens: 600,
                total_tokens: 220_600,
              },
              model_context_window: 128_000,
            },
          },
        }),
      ].join('\n')}\n`,
      'utf8',
    );
    const subRollout2 = join(codexDir, 'rollout-2026-12-31T05-58-00-sub2.jsonl');
    writeFileSync(
      subRollout2,
      `${[
        JSON.stringify({
          timestamp: isoAt(-110),
          type: 'session_meta',
          payload: {
            id: 'thr-sub-2',
            parent_thread_id: 'thr-own-1',
            source: { subagent: 'review' },
          },
        }),
        JSON.stringify({
          timestamp: isoAt(-10),
          type: 'event_msg',
          payload: {
            type: 'token_count',
            info: {
              total_token_usage: { total_tokens: 95_000, output_tokens: 900 },
              last_token_usage: {
                input_tokens: 190_000,
                output_tokens: 900,
                total_tokens: 190_900,
              },
              model_context_window: 128_000,
            },
          },
        }),
      ].join('\n')}\n`,
      'utf8',
    );
    symlinkSync(rolloutPath, join(procRoot, '5102', 'fd', '9'));
    symlinkSync(subRollout1, join(procRoot, '5102', 'fd', '10'));
    symlinkSync(subRollout2, join(procRoot, '5103', 'fd', '4'));

    // 4. Codex PID 5201 holding ONLY sub-agent rollouts (0 own records) -> not reported.
    writeProcStat(procRoot, 5201, { comm: 'codex-only-subs', ppid: 1, startTicks: '55601' });
    symlinkSync(subRollout1, join(procRoot, '5201', 'fd', '5'));
    symlinkSync(subRollout2, join(procRoot, '5201', 'fd', '6'));

    // 5. Codex PID 5301 holding TWO own rollouts (>1 own records) -> not reported.
    const ownRollout2 = join(codexDir, 'rollout-2026-12-31T05-59-00-own2.jsonl');
    writeFileSync(
      ownRollout2,
      `${[
        JSON.stringify({
          timestamp: isoAt(-90),
          type: 'session_meta',
          payload: { id: 'thr-own-2', source: 'cli' },
        }),
        codexLines[2],
      ].join('\n')}\n`,
      'utf8',
    );
    writeProcStat(procRoot, 5301, { comm: 'codex-two-own', ppid: 1, startTicks: '55701' });
    symlinkSync(rolloutPath, join(procRoot, '5301', 'fd', '5'));
    symlinkSync(ownRollout2, join(procRoot, '5301', 'fd', '6'));

    // 6. Codex PID 5401 whose rollout line 1 exceeds 64 KB -> bounded 64 KB read rejects it cleanly.
    const oversizeRollout = join(codexDir, 'rollout-2026-12-31T05-59-30-oversize.jsonl');
    writeFileSync(
      oversizeRollout,
      `${[
        JSON.stringify({
          timestamp: isoAt(-80),
          type: 'session_meta',
          payload: { id: 'thr-over', source: 'cli', blob: 'z'.repeat(70_000) },
        }),
        codexLines[2],
      ].join('\n')}\n`,
      'utf8',
    );
    writeProcStat(procRoot, 5401, { comm: 'codex-oversize', ppid: 1, startTicks: '55801' });
    symlinkSync(oversizeRollout, join(procRoot, '5401', 'fd', '5'));

    // 7. Unmatched Antigravity PID 6101 (alive, no Claude session, no Codex rollout fd) -> not reported.
    writeProcStat(procRoot, 6101, { comm: 'agy', startTicks: '66601' });

    // Execute the real POSIX `sh -c` script passing PIDs directly after script (so $0 is PID 4101!).
    const proc = Bun.spawnSync(
      [
        'sh',
        '-c',
        AGENT_USAGE_SH_SCRIPT,
        '4101',
        '4102',
        '5101',
        '5201',
        '5301',
        '5401',
        '6101',
        '9999',
      ],
      {
        env: {
          ...process.env,
          HOME: homeDir,
          SIMIAN_PROC_ROOT: procRoot,
          SIMIAN_NOW_MS: String(nowMs),
        },
      },
    );

    const stdout = proc.stdout.toString('utf8');
    const stderr = proc.stderr.toString('utf8');
    expect(proc.exitCode).toBe(0);
    expect(stderr).toBe('');

    for (const marker of markers) {
      expect(stdout).not.toContain(marker);
      expect(stderr).not.toContain(marker);
    }
    // Every character emitted by the script is strictly digits, spaces, colons, commas, hyphens, and newlines.
    expect(/^[0-9 :,\-\n]*$/.test(stdout)).toBe(true);

    const parsed: Map<number, ParsedPidUsageRecord> = parseAgentUsageStdout(stdout);
    expect([...parsed.keys()].sort((a, b) => a - b)).toEqual([4101, 5101]);

    // Claude 4101: context comes from req-main-2 (45,000, NOT sidechain 8,080 and NOT ancient 999,999),
    // contextCapacity is null (no guessed window), and 5m output tokens = 300 (deduped) + 600 (sidechain) = 900, or 180 per minute.
    const claudeRec = parsed.get(4101);
    expect(claudeRec?.contextUsed).toBe(45_000);
    expect(claudeRec?.contextCapacity).toBeNull();
    expect(projectBodyUsageOverlay(claudeRec, null, true, nowMs).writtenPerMin).toBe(180);

    // Codex 5101: context = 110,500, capacity = 258,400 (from own rollout only!),
    // 5m output tokens = 1,500 (own deduped) + 600 (sub1) + 900 (sub2) = 3,000, or 600 per minute.
    const codexRec = parsed.get(5101);
    expect(codexRec?.contextUsed).toBe(110_500);
    expect(codexRec?.contextCapacity).toBe(258_400);
    expect(codexRec?.windowCovered).toBe(true);
    expect(projectBodyUsageOverlay(codexRec, null, true, nowMs).writtenPerMin).toBe(600);
  });

  test('reads 3 MB within 5m for the full sum, flags 20 MB within 5m as at least, extracts new/cached input with null for missing fields, and leaks zero markers or lengths', () => {
    expect(AGENT_USAGE_MAX_RECORD_BYTES).toBe(8 * 1024 * 1024);
    expect(AGENT_USAGE_MAX_TOTAL_BYTES).toBe(64 * 1024 * 1024);

    const root = makeTempDir('simian-usage-feed3-');
    const homeDir = join(root, 'home');
    const procRoot = join(root, 'proc');
    mkdirSync(join(homeDir, '.claude', 'sessions'), { recursive: true });
    mkdirSync(join(homeDir, '.claude', 'projects', 'proj-busy'), { recursive: true });
    mkdirSync(join(homeDir, '.codex', 'sessions', '2026', '12', '31'), { recursive: true });
    mkdirSync(procRoot, { recursive: true });

    const nowMs = Date.parse('2026-12-31T16:00:00.000Z');
    const isoAt = (offsetSec: number) => new Date(nowMs + offsetSec * 1000).toISOString();
    const secretMarkers = [
      'SECRET_3MB_TOOL_DUMP_ALPHA_711',
      'SECRET_20MB_IMAGE_PAYLOAD_BETA_822',
      'SECRET_CODEX_MISSING_CACHE_GAMMA_933',
    ];

    // 1. PID 6101 (Claude): ~3.1 MB written within the last 5 minutes, preceded by an older line at -600s.
    //    Contains 10 answers spread across the 3.1 MB: each has newInput = 1000 (400 + 600), cachedInput = 5000, output = 1000.
    //    Full 5m sum MUST be: Read = 60,000 tokens (12k/min), Written = 10,000 tokens (2k/min), windowCovered = true!
    writeProcStat(procRoot, 6101, { comm: 'claude', startTicks: '610100' });
    writeFileSync(
      join(homeDir, '.claude', 'sessions', '6101.json'),
      JSON.stringify({ pid: 6101, procStart: '610100', sessionId: 'sess-3mb' }),
      'utf8',
    );
    const pad32k = `${secretMarkers[0]}_${'A'.repeat(32_000)}`;
    const lines3mb: string[] = [
      JSON.stringify({
        timestamp: isoAt(-600),
        type: 'user',
        message: { role: 'user', content: pad32k },
      }),
      // Early talk 2.9 MB from the end of the file (missed under a 256 KB fixed tail, caught now!).
      JSON.stringify({
        timestamp: isoAt(-280),
        type: 'user',
        message: {
          role: 'user',
          content: `<hc from="t6">${secretMarkers[0]} early order</hc>`,
        },
      }),
    ];
    for (let i = 0; i < 10; i += 1) {
      lines3mb.push(
        JSON.stringify({
          timestamp: isoAt(-270 + i * 25),
          requestId: `req-3mb-${i}`,
          isSidechain: false,
          message: {
            role: 'assistant',
            content: secretMarkers[0],
            usage: {
              input_tokens: 400,
              cache_creation_input_tokens: 600,
              cache_read_input_tokens: 5_000,
              output_tokens: 1_000,
            },
          },
        }),
      );
      // 10 * ~315 KB = ~3.15 MB inside the 5-minute window.
      for (let j = 0; j < 10; j += 1) {
        lines3mb.push(
          JSON.stringify({
            timestamp: isoAt(-269 + i * 25),
            type: 'progress',
            blob: pad32k,
          }),
        );
      }
    }
    const path3mb = join(homeDir, '.claude', 'projects', 'proj-busy', 'sess-3mb.jsonl');
    writeFileSync(path3mb, `${lines3mb.join('\n')}\n`, 'utf8');

    // 2. PID 6102 (Claude): ~20.5 MB written entirely within the last 5 minutes (-240s .. -5s).
    //    Put 10 answers in the early 12 MB (unreachable beyond the 8 MB per-record cap) and
    //    5 answers in the final 7 MB (each Read = 12,000 -> 60,000 total in tail = 12k/min; Written = 18,000 or 3,600 per minute).
    //    Must emit windowCovered = false (0) -> "at least 12k/min" and "at least 3.6k/min".
    writeProcStat(procRoot, 6102, { comm: 'claude', startTicks: '610200' });
    writeFileSync(
      join(homeDir, '.claude', 'sessions', '6102.json'),
      JSON.stringify({ pid: 6102, procStart: '610200', sessionId: 'sess-20mb' }),
      'utf8',
    );
    const pad128k = `${secretMarkers[1]}_${'B'.repeat(131_072)}`;
    const lines20mb: string[] = [];
    for (let i = 0; i < 10; i += 1) {
      lines20mb.push(
        JSON.stringify({
          timestamp: isoAt(-240 + i * 5),
          requestId: `req-20mb-early-${i}`,
          isSidechain: false,
          message: {
            usage: {
              input_tokens: 50_000,
              cache_creation_input_tokens: 0,
              cache_read_input_tokens: 50_000,
              output_tokens: 9_000,
            },
          },
        }),
      );
      // 10 * 10 * 131 KB = ~13.1 MB in early section.
      for (let j = 0; j < 10; j += 1) {
        lines20mb.push(
          JSON.stringify({ timestamp: isoAt(-239 + i * 5), type: 'progress', blob: pad128k }),
        );
      }
    }
    for (let i = 0; i < 5; i += 1) {
      // 5 * 11 * 131 KB = ~7.2 MB in tail section (total ~20.3 MB > 20 MB).
      for (let j = 0; j < 11; j += 1) {
        lines20mb.push(
          JSON.stringify({ timestamp: isoAt(-120 + i * 20), type: 'progress', blob: pad128k }),
        );
      }
      lines20mb.push(
        JSON.stringify({
          timestamp: isoAt(-115 + i * 20),
          requestId: `req-20mb-tail-${i}`,
          isSidechain: false,
          message: {
            usage: {
              input_tokens: 2_000,
              cache_creation_input_tokens: 0,
              cache_read_input_tokens: 10_000,
              output_tokens: 3_600,
            },
          },
        }),
      );
    }
    const path20mb = join(homeDir, '.claude', 'projects', 'proj-busy', 'sess-20mb.jsonl');
    writeFileSync(path20mb, `${lines20mb.join('\n')}\n`, 'utf8');

    // 3. PID 6103 (Codex): input minus cached, cached, and missing fields preserved as "-" -> null (never 0).
    writeProcStat(procRoot, 6103, { comm: 'codex', startTicks: '610300' });
    const rollout6103 = join(
      homeDir,
      '.codex',
      'sessions',
      '2026',
      '12',
      '31',
      'rollout-feed3-codex.jsonl',
    );
    writeFileSync(
      rollout6103,
      `${[
        JSON.stringify({
          timestamp: isoAt(-500),
          type: 'session_meta',
          payload: { id: 'thr-6103', source: 'cli', parent_thread_id: null },
        }),
        // Answer 1: input_tokens = 25,000, cached_input_tokens = 20,000 -> newInput = 5,000, cached = 20,000.
        JSON.stringify({
          timestamp: isoAt(-120),
          type: 'event_msg',
          payload: {
            type: 'token_count',
            info: {
              model_context_window: 258_400,
              total_token_usage: { total_tokens: 26_000 },
              last_token_usage: {
                input_tokens: 25_000,
                cached_input_tokens: 20_000,
                output_tokens: 1_000,
                total_tokens: 26_000,
              },
              note: secretMarkers[2],
            },
          },
        }),
        // Answer 2: output_tokens + total_tokens only (input_tokens and cached_input_tokens absent -> both null!).
        JSON.stringify({
          timestamp: isoAt(-60),
          type: 'event_msg',
          payload: {
            type: 'token_count',
            info: {
              model_context_window: 258_400,
              total_token_usage: { total_tokens: 26_500 },
              last_token_usage: {
                output_tokens: 500,
                total_tokens: 500,
              },
            },
          },
        }),
      ].join('\n')}\n`,
      'utf8',
    );
    symlinkSync(rollout6103, join(procRoot, '6103', 'fd', '5'));

    const runScript = () =>
      Bun.spawnSync(['sh', '-c', AGENT_USAGE_SH_SCRIPT, 'sh', '6101', '6102', '6103'], {
        env: {
          ...process.env,
          HOME: homeDir,
          SIMIAN_PROC_ROOT: procRoot,
          SIMIAN_NOW_MS: String(nowMs),
        },
      });

    const proc = runScript();
    const stdout = proc.stdout.toString('utf8');
    const stderr = proc.stderr.toString('utf8');
    expect(proc.exitCode).toBe(0);
    expect(stderr).toBe('');
    for (const marker of secretMarkers) {
      expect(stdout).not.toContain(marker);
      expect(stderr).not.toContain(marker);
    }

    const parsed = parseAgentUsageStdout(stdout);

    // Verify 3 MB record (PID 6101): full 10 answers summed, windowCovered = true, early talk at -280s recovered!
    const rec3mb = parsed.get(6101);
    expect(rec3mb?.windowCovered).toBe(true);
    expect(rec3mb?.recentAnswers).toHaveLength(10);
    expect(rec3mb?.recentTalks).toEqual([{ atMs: nowMs - 280_000, rawSender: 't6' }]);
    const overlay3mb = projectBodyUsageOverlay(rec3mb, nowMs - 600_000, true, nowMs);
    expect(overlay3mb.rateCovered).toBe(true);
    expect(overlay3mb.readPerMin).toBe(12_000);
    expect(overlay3mb.readCachedPerMin).toBe(10_000);
    expect(overlay3mb.writtenPerMin).toBe(2_000);
    expect(formatPerMinuteTokenRate(60_000, overlay3mb.rateCovered)).toBe('12k/min');

    // Verify 20 MB record (PID 6102): windowCovered = false (0), rateCovered = false, screen says "at least 12k/min", orbit rate stays numeric!
    const rec20mb = parsed.get(6102);
    expect(rec20mb?.windowCovered).toBe(false);
    expect(rec20mb?.recentAnswers).toHaveLength(5);
    const overlay20mb = projectBodyUsageOverlay(rec20mb, nowMs - 600_000, true, nowMs);
    expect(overlay20mb.rateCovered).toBe(false);
    expect(overlay20mb.readPerMin).toBe(12_000);
    expect(overlay20mb.readCachedPerMin).toBe(10_000);
    expect(overlay20mb.writtenPerMin).toBe(3_600);
    expect(overlay20mb.rateCovered).toBe(false);
    expect(reportedTokenRate({ rates: overlay20mb })).toBe(60);
    expect(formatPerMinuteTokenRate(60_000, overlay20mb.rateCovered)).toBe('at least 12k/min');

    // Verify 0 answers in 5m on a covered record reports 0 (not null), while missing record reports null!
    const idleOverlay = projectBodyUsageOverlay(
      {
        pid: 6199,
        latestAtMs: nowMs - 600_000,
        contextUsed: 15_000,
        contextCapacity: 200_000,
        recentAnswers: [],
        windowCovered: true,
      },
      nowMs - 900_000,
      true,
      nowMs,
    );
    expect(idleOverlay).toMatchObject({
      readPerMin: 0,
      readCachedPerMin: 0,
      writtenPerMin: 0,
      rateCovered: true,
    });
    const unreportedOverlay = projectBodyUsageOverlay(undefined, nowMs - 900_000, true, nowMs);
    expect(unreportedOverlay).toMatchObject({
      readPerMin: null,
      readCachedPerMin: null,
      writtenPerMin: null,
      rateCovered: true,
    });

    // Verify Codex input - cached, cached, and missing fields -> null (never 0!).
    const recCodex = parsed.get(6103);
    expect(recCodex?.windowCovered).toBe(true);
    expect(recCodex?.recentAnswers).toEqual([
      {
        atMs: nowMs - 120_000,
        outputTokens: 1_000,
        newInputTokens: 5_000,
        cachedInputTokens: 20_000,
      },
      {
        atMs: nowMs - 60_000,
        outputTokens: 500,
        newInputTokens: null,
        cachedInputTokens: null,
      },
    ]);
  });
});

describe('io/session-records/usage-poller, config, and talk-window switch, Windows fallback, and view projection', () => {
  test('stays off by default, polls once per machine every 30s when switched on, skips Windows, and projects into live views', async () => {
    const appHomeDir = '/virtual-herdr-home';
    const configPath = resolveAgentUsageConfigPath(appHomeDir);
    expect(configPath).toBe(`/virtual-herdr-home/${AGENT_USAGE_CONFIG_REL_PATH}`);
    expect(parseAgentUsageConfig(null)).toBe(false);
    expect(parseAgentUsageConfig('{"enabled":false}')).toBe(false);
    expect(parseAgentUsageConfig(`{"version":${AGENT_USAGE_CONFIG_VERSION},"enabled":true}`)).toBe(
      true,
    );

    const files = new Map<string, string>();
    let nowMs = 1_798_700_000_000;
    let visible = true;
    let demoMode = false;
    let checking = false;
    let platform: 'linux' | 'macos' | 'windows' | null = 'linux';
    const hcCalls: string[][] = [];
    const execCalls: Array<{
      cmd: string;
      args: string[] | undefined;
      on: string | null | undefined;
    }> = [];
    let notifyCount = 0;

    const deps: AgentUsagePollerDeps = {
      appHome: () => appHomeDir,
      isChecking: () => checking,
      isVisible: () => visible,
      isDemoMode: () => demoMode,
      localPlatform: () => platform,
      readTextFile: (path) => Promise.resolve(files.get(path) ?? null),
      writeTextFile: (path, text) => {
        files.set(path, text);
        return Promise.resolve(null);
      },
      hc: (args): Promise<UsageExecResult> => {
        hcCalls.push(args);
        const addr = args[1];
        if (addr === 't1') {
          return Promise.resolve({
            code: 0,
            stdout: JSON.stringify({
              created_ms: nowMs - 7_200_000,
              pid: 100,
              foreground: { pid: 4101 },
            }),
            stderr: '',
          });
        }
        if (addr === 'east/t2') {
          return Promise.resolve({
            code: 0,
            stdout: JSON.stringify({
              created_ms: nowMs - 1_800_000,
              foreground: { pid: 5101 },
            }),
            stderr: '',
          });
        }
        return Promise.resolve({
          code: 0,
          stdout: JSON.stringify({ created_ms: nowMs - 900_000, foreground: { pid: 8101 } }),
          stderr: '',
        });
      },
      exec: (cmd, args, options): Promise<UsageExecResult> => {
        execCalls.push({ cmd, args, on: options?.on });
        if (options?.on === 'win-box') {
          return Promise.reject(new Error('sh not found on Windows'));
        }
        if (options?.on === null) {
          return Promise.resolve({
            code: 0,
            stdout: `4101 ${nowMs - 10_000} 142000 - ${nowMs - 20_000}:11400\n`,
            stderr: '',
          });
        }
        return Promise.resolve({
          code: 0,
          stdout: `5101 ${nowMs - 5_000} 129200 258400 ${nowMs - 15_000}:5400\n`,
          stderr: '',
        });
      },
      now: () => nowMs,
    };

    const meta: HcTerminalMeta = parseHcGetTerminalMeta(
      JSON.stringify({ created_ms: nowMs - 60_000, pid: 10, foreground: { pid: 22 } }),
    );
    expect(meta).toEqual({ createdMs: nowMs - 60_000, foregroundPid: 22 });

    const input: LiveInput = {
      machines: [
        { name: null, layout: 'ready' },
        { name: 'east', layout: 'ready' },
        { name: 'win-box', layout: 'ready' },
        { name: 'down-box', layout: 'unavailable' },
      ],
      spaces: [
        {
          id: 'sp-1',
          name: 'Core',
          named: true,
          folder: '/work',
          machine: null,
          branch: 'main',
          active: true,
        },
        {
          id: 'east/sp-2',
          name: 'Remote',
          named: true,
          folder: '/srv',
          machine: 'east',
          branch: 'main',
          active: false,
        },
        {
          id: 'win-box/sp-3',
          name: 'Win',
          named: true,
          folder: 'C:/work',
          machine: 'win-box',
          branch: null,
          active: false,
        },
      ],
      agents: [],
      panes: [],
      terminals: [
        makeTerminal({ address: 't1', app: 'claude-code', spaceLabel: 'sp-1' }),
        makeTerminal({ address: 'east/t2', app: 'codex', spaceLabel: 'sp-2' }),
        makeTerminal({ address: 'win-box/t3', app: 'codex', spaceLabel: 'sp-3' }),
        makeTerminal({ address: 'down-box/t4', app: 'claude-code', spaceLabel: 'sp-4' }),
      ],
    };

    const poller = new AgentUsagePoller(deps);
    const { host, flush } = makeImmediateHost(() => {
      notifyCount += 1;
    });

    // 1. Default off: reads config file, makes ZERO hc or sh exec calls.
    expect(await loadAgentUsageEnabled(deps)).toBe(false);
    expect(poller.maybePoll(input, host)).toBe(true);
    await flush();
    expect(poller.isEnabled()).toBe(false);
    expect(hcCalls).toHaveLength(0);
    expect(execCalls).toHaveLength(0);
    expect(poller.overlaysAt(nowMs)).toBeUndefined();

    // 2. Switch on in data/simian-space/agent-usage.json; advance 30s so next check runs.
    expect(await saveAgentUsageEnabled(true, deps)).toBe(true);
    expect(await loadAgentUsageEnabled(deps)).toBe(true);
    nowMs += 30_000;

    // Hidden / Demo / Checking guards prevent polling.
    visible = false;
    expect(poller.maybePoll(input, host)).toBe(false);
    visible = true;
    demoMode = true;
    expect(poller.maybePoll(input, host)).toBe(false);
    demoMode = false;
    checking = true;
    expect(poller.maybePoll(input, host)).toBe(false);
    checking = false;

    // Visible in Live: runs ONE sh exec per connected machine (local, east, win-box; skips unavailable down-box).
    expect(poller.maybePoll(input, host)).toBe(true);
    await flush();
    expect(poller.isEnabled()).toBe(true);
    expect(notifyCount).toBe(1);
    expect(execCalls.map((c) => c.on)).toEqual([null, 'east', 'win-box']);

    // Rate-limit guard: calling again 10s later makes ZERO new exec calls.
    nowMs += 10_000;
    expect(poller.maybePoll(input, host)).toBe(false);
    expect(execCalls).toHaveLength(3);

    // Project overlays into buildLiveSnapshot and verify all views fill automatically.
    const overlays = poller.overlaysAt(nowMs);
    const snap = buildLiveSnapshot(input, nowMs, overlays);
    const idx = indexSnapshot(snap);

    const claudeBody = snap.bodies.find((b) => b.address === 't1');
    const codexBody = snap.bodies.find((b) => b.address === 'east/t2');
    const winBody = snap.bodies.find((b) => b.address === 'win-box/t3');

    // Claude: contextUsed = 142,000, contextCapacity = null (no guessed window), rate = 2,280 per minute.
    expect(claudeBody?.contextUsed).toBe(142_000);
    expect(claudeBody?.contextCapacity).toBeNull();
    expect(claudeBody?.rates?.writtenPerMin).toBe(2280);
    expect(claudeBody?.createdMs).toBe(nowMs - 7_200_000 - 10_000);
    expect(hasReportedContext([claudeBody as NonNullable<typeof claudeBody>])).toBe(true);
    expect(summarizeBodyMeasurements(claudeBody as NonNullable<typeof claudeBody>).hasContext).toBe(
      true,
    );

    // Codex: contextUsed = 129,200, contextCapacity = 258,400 (50%), rate = 1,080 per minute.
    expect(codexBody?.contextUsed).toBe(129_200);
    expect(codexBody?.contextCapacity).toBe(258_400);
    expect(codexBody?.rates?.writtenPerMin).toBe(1080);

    // Windows machine: cleanly Not reported.
    expect(winBody?.contextUsed).toBeNull();
    expect(winBody?.contextCapacity).toBeNull();
    expect(winBody?.rates?.writtenPerMin).toBeNull();

    // Local Windows platform also skips sh exec cleanly.
    platform = 'windows';
    nowMs += 30_000;
    expect(poller.maybePoll(input, host)).toBe(true);
    await flush();
    expect(
      projectBodyUsageOverlay(undefined, claudeBody?.createdMs ?? null, true, nowMs).contextUsed,
    ).toBeNull();

    // Detail column (Body inspector) renders Terminal age with its explicit tooltip, absolute context without %, and Token rate.
    const t = uiTokens();
    const noop = () => {};
    const inspNode = renderBodyInspector(
      {
        t,
        snapshot: snap,
        index: idx,
        nowMs,
        isDemoMode: false,
        isReplaying: false,
        isZoomed: false,
        exitPage: 0,
        familyRootKey: null,
        familySummary: null,
        bodyActionsFor: (b: NonNullable<typeof claudeBody>) => bodyActions(b, 'live', false),
        handlers: {
          onCloseInspector: noop,
          onZoomPlanet: noop,
          onSelectBody: noop,
          onSelectStation: noop,
          onSelectCard: noop,
          onSelectWorkstation: noop,
          onSelectExchange: noop,
          onToggleFamily: noop,
          onStepExits: noop,
          onPeekBody: noop,
          onAssistBody: noop,
          onFocusBody: noop,
          onPinBody: noop,
          onOpenCardUrl: noop,
        },
      },
      claudeBody,
    );
    const inspText = collectText(inspNode).join(' ');
    expect(inspText).toContain('Terminal age');
    expect(inspText).toContain('2h 0m');
    expect(inspText).toContain('142k');
    expect(inspText).not.toContain('142k /');
    expect(inspText).toContain('Written 2.2k');
    expect(TERMINAL_AGE_TOOLTIP).toBe('Age of the terminal, not of the conversation');

    // Agents carousel strip renders absolute '142k' (no '%') for Claude and '50%' for Codex.
    const stripNode = renderAgentStrip({
      t,
      worlds: undefined,
      planets: [claudeBody, codexBody],
      index: idx,
      selection: { kind: 'none' },
      focusedId: null,
      nowMs,
      canvasWidth: 1200,
      canvasHeight: 800,
      first: 0,
      reducedMotion: true,
      step: noop,
      navigate: noop,
    });
    expect(stripNode).not.toBeNull();
    const stripText = stripNode !== null ? collectText(stripNode).join(' ') : '';
    expect(stripText).toContain('142k');
    expect(stripText).toContain('50%');
    expect(stripText).toContain('Written 2.2k');
    expect(stripText).toContain('Written 1k');

    // Coverage breakdown categorizes reporting vs Windows vs unavailable host vs Codex background service.
    const coverage = summarizeAgentUsageCoverage(snap, idx, poller.statusSnapshot());
    expect(coverage.reportingCount).toBe(2);
    expect(coverage.notReportingCount).toBe(2);
    expect(coverage.rows.map((r) => r.key)).toEqual(['reporting', 'windows', 'unavailable']);

    // Flipping off via setEnabled clears records immediately and persists enabled: false.
    poller.setEnabled(false, input, host);
    await flush();
    expect(poller.isEnabled()).toBe(false);
    expect(await loadAgentUsageEnabled(deps)).toBe(false);
    expect(poller.overlaysAt(nowMs)?.get('t1')?.contextUsed).toBeNull();

    poller.close();
  });

  test('keeps Off in force across two periodic config checks when saving Off fails over an enabled file, starts zero scripts, and clears failure on retrySave', async () => {
    const appHomeDir = '/virtual-herdr-home';
    const configPath = resolveAgentUsageConfigPath(appHomeDir);
    const files = new Map<string, string>([
      [configPath, `{"version":${AGENT_USAGE_CONFIG_VERSION},"enabled":true}\n`],
    ]);
    let nowMs = 1_798_800_000_000;
    let failWrites = false;
    const hcCalls: string[][] = [];
    const execCalls: string[] = [];

    const deps: AgentUsagePollerDeps = {
      appHome: () => appHomeDir,
      isChecking: () => false,
      isVisible: () => true,
      isDemoMode: () => false,
      localPlatform: () => 'linux',
      readTextFile: (path) => Promise.resolve(files.get(path) ?? null),
      writeTextFile: (path, text) => {
        if (failWrites) {
          return Promise.reject(new Error('EROFS: read-only file system'));
        }
        files.set(path, text);
        return Promise.resolve(null);
      },
      hc: (args) => {
        hcCalls.push(args);
        return Promise.resolve({
          code: 0,
          stdout: JSON.stringify({ created_ms: nowMs - 60_000, foreground: { pid: 4101 } }),
          stderr: '',
        });
      },
      exec: (cmd) => {
        execCalls.push(cmd);
        return Promise.resolve({
          code: 0,
          stdout: `4101 ${nowMs - 5_000} 142000 - ${nowMs - 10_000}:9000\n`,
          stderr: '',
        });
      },
      now: () => nowMs,
    };

    const input: LiveInput = {
      machines: [{ name: null, layout: 'ready' }],
      spaces: [
        {
          id: 'sp-1',
          name: 'Core',
          named: true,
          folder: '/work',
          machine: null,
          branch: 'main',
          active: true,
        },
      ],
      agents: [],
      panes: [],
      terminals: [makeTerminal({ address: 't1', app: 'claude-code', spaceLabel: 'sp-1' })],
    };

    const poller = new AgentUsagePoller(deps);
    const { host, flush } = makeImmediateHost(() => {});

    // Initial poll reads enabled: true from disk and polls once.
    expect(poller.maybePoll(input, host)).toBe(true);
    await flush();
    expect(poller.isEnabled()).toBe(true);
    expect(execCalls).toHaveLength(1);

    // Switch Off while writes fail -> disk file stays enabled: true, but in-window choice is locked Off!
    failWrites = true;
    poller.setEnabled(false, input, host);
    await flush();
    expect(poller.isEnabled()).toBe(false);
    expect(poller.hasSaveFailure()).toBe(true);
    expect(poller.statusSnapshot().saveFailed).toBe(true);
    expect(files.get(configPath)).toContain('"enabled":true');

    const hcAfterOff = hcCalls.length;
    const execAfterOff = execCalls.length;

    // Config check #1 (+30s) with enabled file still on disk: stays Off and runs ZERO hc or sh calls.
    nowMs += 30_000;
    expect(poller.maybePoll(input, host)).toBe(true);
    await flush();
    expect(poller.isEnabled()).toBe(false);
    expect(hcCalls).toHaveLength(hcAfterOff);
    expect(execCalls).toHaveLength(execAfterOff);

    // Config check #2 (+60s) with enabled file still on disk: stays Off and runs ZERO hc or sh calls.
    nowMs += 30_000;
    expect(poller.maybePoll(input, host)).toBe(true);
    await flush();
    expect(poller.isEnabled()).toBe(false);
    expect(hcCalls).toHaveLength(hcAfterOff);
    expect(execCalls).toHaveLength(execAfterOff);

    // Failed retry keeps saveFailed true; succeeding retry clears saveFailed and writes enabled: false.
    poller.retrySave(host);
    await flush();
    expect(poller.hasSaveFailure()).toBe(true);

    failWrites = false;
    poller.retrySave(host);
    await flush();
    expect(poller.hasSaveFailure()).toBe(false);
    expect(poller.statusSnapshot().saveFailed).toBe(false);
    expect(poller.isEnabled()).toBe(false);
    expect(files.get(configPath)).toContain('"enabled":false');

    poller.close();
  });

  test('extracts Claude and Codex <hc from="..."> talks in the same single pass, deduplicates queue-operation echoes, excludes sub-agents/tool-outputs/mid-text quotes, and leaks zero text or length', () => {
    const root = makeTempDir('simian-talk-sh-');
    const homeDir = join(root, 'home');
    const procRoot = join(root, 'proc');
    mkdirSync(homeDir, { recursive: true });
    mkdirSync(procRoot, { recursive: true });

    const nowMs = Date.parse('2026-12-31T16:00:00.000Z');
    const isoAt = (offsetSec: number) => new Date(nowMs + offsetSec * 1000).toISOString();

    const secretMarkers = [
      'MARKER_TALK_BODY_ALPHA_1101',
      'MARKER_TALK_QUEUED_BETA_2202',
      'MARKER_TALK_PASTED_GAMMA_3303',
      'MARKER_TALK_CODEX_DELTA_4404',
      'MARKER_TALK_MIDTEXT_QUOTE_5505',
      'MARKER_TALK_SUBAGENT_FORK_6606',
      'MARKER_TALK_TOOL_OUTPUT_7707',
      'MARKER_TALK_SENDER_ROLE_8808',
      'MARKER_TALK_BAD_FROM_9909',
      '424242',
    ];
    const lengthPayload = 'm'.repeat(424);

    // 1. Claude PID 7101:
    //    - user line opening with <hc from="t2">
    //    - user line with <pasted_content> wrapper + named sender <hc from="east/t3 MARKER_TALK_SENDER_ROLE_8808">
    //    - queue-operation (enqueue) + queue-operation (remove) + attachment echo + user echo -> counted ONCE!
    //    - unrecognized sender <hc from="MARKER_TALK_BAD_FROM_9909"> -> "?" ("sender unknown")
    //    - bare <hc>t9 exited</hc> -> ignored (process exit notification, no from=)
    //    - quoted <hc from="t88"> in middle of text -> ignored!
    //    - quoted <hc from="t77"> inside another <hc from="t2"> body -> only outer t2 counted!
    //    - sidechain user <hc from="t66"> -> ignored!
    writeProcStat(procRoot, 7101, { comm: 'claude', startTicks: '7101001' });
    mkdirSync(join(homeDir, '.claude', 'sessions'), { recursive: true });
    mkdirSync(join(homeDir, '.claude', 'projects', 'proj-talk'), { recursive: true });
    writeFileSync(
      join(homeDir, '.claude', 'sessions', '7101.json'),
      JSON.stringify({
        pid: 7101,
        procStart: '7101001',
        sessionId: 'sess-talk-01',
      }),
      'utf8',
    );

    const queuedBody = `<hc from="t4">${secretMarkers[1]} ${lengthPayload}</hc>`;
    const claudeLines = [
      // Direct user message with inner quoted <hc from="t77"> that must NOT become a second talk.
      JSON.stringify({
        type: 'user',
        timestamp: isoAt(-3_000),
        isSidechain: false,
        message: {
          role: 'user',
          content: `<hc from="t2">${secretMarkers[0]} see <hc from="t77">inner</hc></hc>`,
        },
      }),
      // Paste wrapper before <hc from="east/t3 ..."> (sender label must stay inside script!).
      JSON.stringify({
        type: 'user',
        timestamp: isoAt(-2_400),
        isSidechain: false,
        message: {
          role: 'user',
          content: [
            {
              type: 'text',
              text: `[Image #1]\n\n<pasted_content id="p1">\n<hc from="east/t3 ${secretMarkers[7]}">${secretMarkers[2]}</hc>\n</pasted_content>`,
            },
          ],
        },
      }),
      // Message arriving while agent works: enqueue (-1,800s), remove (-1,750s), attachment (-1,750s), and user (-1,749s) -> counted ONCE at -1,800s!
      JSON.stringify({
        type: 'queue-operation',
        operation: 'enqueue',
        timestamp: isoAt(-1_800),
        content: queuedBody,
      }),
      JSON.stringify({
        type: 'queue-operation',
        operation: 'remove',
        timestamp: isoAt(-1_750),
        content: queuedBody,
      }),
      JSON.stringify({
        type: 'attachment',
        timestamp: isoAt(-1_750),
        attachment: { prompt: queuedBody },
      }),
      JSON.stringify({
        type: 'user',
        timestamp: isoAt(-1_749),
        isSidechain: false,
        message: { role: 'user', content: queuedBody },
      }),
      // Unrecognized from="..." -> "?" ("sender unknown").
      JSON.stringify({
        type: 'user',
        timestamp: isoAt(-1_200),
        isSidechain: false,
        message: {
          role: 'user',
          content: `<hc from="${secretMarkers[8]}">${secretMarkers[0]}</hc>`,
        },
      }),
      // Bare <hc> background exit note -> NOT a message.
      JSON.stringify({
        type: 'user',
        timestamp: isoAt(-900),
        isSidechain: false,
        message: { role: 'user', content: '<hc>t90 helper exited (exit 0)</hc>' },
      }),
      // Quoted <hc from="t88"> in the middle of prose -> NOT a message.
      JSON.stringify({
        type: 'user',
        timestamp: isoAt(-600),
        isSidechain: false,
        message: {
          role: 'user',
          content: `Please inspect why <hc from="t88">${secretMarkers[4]}</hc> was quoted.`,
        },
      }),
      // Sidechain user message -> NOT counted.
      JSON.stringify({
        type: 'user',
        timestamp: isoAt(-300),
        isSidechain: true,
        message: { role: 'user', content: `<hc from="t66">${secretMarkers[5]}</hc>` },
      }),
      // Token usage line in the exact same file pass.
      JSON.stringify({
        type: 'assistant',
        timestamp: isoAt(-60),
        requestId: 'req-talk-usage',
        isSidechain: false,
        message: {
          usage: {
            input_tokens: 1_000,
            cache_read_input_tokens: 20_000,
            cache_creation_input_tokens: 0,
            output_tokens: 600,
          },
        },
      }),
    ];
    writeFileSync(
      join(homeDir, '.claude', 'projects', 'proj-talk', 'sess-talk-01.jsonl'),
      `${claudeLines.join('\n')}\n`,
      'utf8',
    );

    // 2. Codex PID 8101 holding own rollout + sub-agent rollout:
    //    - own response_item user message <hc from="t5"> -> counted!
    //    - own world_state, compacted, assistant, and function_call_output with <hc from="t55"> -> ignored!
    //    - sub-agent response_item user message <hc from="t66"> -> ignored (only own record counts talks)!
    writeProcStat(procRoot, 8101, { comm: 'codex', startTicks: '8101001' });
    const codexDir = join(homeDir, '.codex', 'sessions', '2026', '12', '31');
    mkdirSync(codexDir, { recursive: true });
    const ownRollout = join(codexDir, 'rollout-2026-12-31T15-00-00-own.jsonl');
    writeFileSync(
      ownRollout,
      `${[
        JSON.stringify({
          timestamp: isoAt(-5_000),
          type: 'session_meta',
          payload: { id: 'thr-talk-own', source: 'cli' },
        }),
        JSON.stringify({
          timestamp: isoAt(-4_000),
          type: 'response_item',
          payload: {
            type: 'message',
            role: 'user',
            content: [{ type: 'input_text', text: `<hc from="t5">${secretMarkers[3]}</hc>` }],
          },
        }),
        // Forbidden Codex sources: world_state, compacted, tool output, assistant, mid-text quote.
        JSON.stringify({
          timestamp: isoAt(-3_500),
          type: 'world_state',
          payload: {
            type: 'message',
            role: 'user',
            content: [{ type: 'input_text', text: '<hc from="t51">x</hc>' }],
          },
        }),
        JSON.stringify({
          timestamp: isoAt(-3_400),
          type: 'compacted',
          payload: {
            type: 'message',
            role: 'user',
            content: [{ type: 'input_text', text: '<hc from="t52">x</hc>' }],
          },
        }),
        JSON.stringify({
          timestamp: isoAt(-3_300),
          type: 'response_item',
          payload: {
            type: 'function_call_output',
            output: `<hc from="t53">${secretMarkers[6]}</hc>`,
          },
        }),
        JSON.stringify({
          timestamp: isoAt(-3_200),
          type: 'response_item',
          payload: {
            type: 'message',
            role: 'assistant',
            content: [{ type: 'output_text', text: '<hc from="t54">x</hc>' }],
          },
        }),
        JSON.stringify({
          timestamp: isoAt(-3_100),
          type: 'response_item',
          payload: {
            type: 'message',
            role: 'user',
            content: [
              { type: 'input_text', text: `Note about <hc from="t55">${secretMarkers[4]}</hc>` },
            ],
          },
        }),
      ].join('\n')}\n`,
      'utf8',
    );
    const subRollout = join(codexDir, 'rollout-2026-12-31T15-10-00-sub.jsonl');
    writeFileSync(
      subRollout,
      `${[
        JSON.stringify({
          timestamp: isoAt(-2_000),
          type: 'session_meta',
          payload: {
            id: 'thr-talk-sub',
            parent_thread_id: 'thr-talk-own',
            source: { subagent: 'helper' },
          },
        }),
        JSON.stringify({
          timestamp: isoAt(-1_900),
          type: 'response_item',
          payload: {
            type: 'message',
            role: 'user',
            content: [{ type: 'input_text', text: `<hc from="t66">${secretMarkers[5]}</hc>` }],
          },
        }),
      ].join('\n')}\n`,
      'utf8',
    );
    symlinkSync(ownRollout, join(procRoot, '8101', 'fd', '4'));
    symlinkSync(subRollout, join(procRoot, '8101', 'fd', '5'));

    const proc = Bun.spawnSync(['sh', '-c', AGENT_USAGE_SH_SCRIPT, '7101', '8101'], {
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
    for (const marker of secretMarkers) {
      expect(stdout).not.toContain(marker);
      expect(stderr).not.toContain(marker);
    }
    expect(stdout).not.toContain(String(queuedBody.length));

    const parsed = parseAgentUsageStdout(stdout);
    const claudeRec = parsed.get(7101);
    expect(claudeRec?.contextUsed).toBe(21_000);
    expect(claudeRec?.recentTalks).toEqual([
      { atMs: nowMs - 3_000_000, rawSender: 't2' },
      { atMs: nowMs - 2_400_000, rawSender: 'east/t3' },
      { atMs: nowMs - 1_800_000, rawSender: 't4' },
      { atMs: nowMs - 1_200_000, rawSender: null },
    ]);

    // Codex 8101 had zero token_count lines, so latestAtMs is null (missing output is unknown).
    const codexRec = parsed.get(8101);
    expect(codexRec?.latestAtMs).toBeNull();
    expect(projectBodyUsageOverlay(codexRec, null, true, nowMs).writtenPerMin).toBeNull();
    expect(codexRec?.recentTalks).toEqual([{ atMs: nowMs - 4_000_000, rawSender: 't5' }]);
  });

  test('resolves receiver machine on bare sender addresses, keeps exited addresses without invented names, splits 60m lines vs 24h counts, and persists talks to daily history', async () => {
    expect(isValidTalkAddress('t1')).toBe(true);
    expect(isValidTalkAddress('east-01.prod/t9a')).toBe(true);
    expect(isValidTalkAddress('t123456789')).toBe(false);
    expect(isValidTalkAddress('not-an-addr')).toBe(false);
    expect(resolveTalkSenderAddress('t4', 'east/t2')).toBe('east/t4');
    expect(resolveTalkSenderAddress('west/t4', 'east/t2')).toBe('west/t4');
    expect(resolveTalkSenderAddress('t4', 't1')).toBe('t4');
    expect(resolveTalkSenderAddress('unknown', 'east/t2')).toBeNull();

    const appHomeDir = '/virtual-talk-home';
    const configPath = resolveAgentUsageConfigPath(appHomeDir);
    const nowMs = new Date(2026, 5, 15, 14, 0, 0, 0).getTime();
    const files = new Map<string, string>([
      [configPath, `{"version":${AGENT_USAGE_CONFIG_VERSION},"enabled":true}\n`],
    ]);
    const savedHistoryByDate = new Map<string, HistoryDayRecord>();

    const deps: AgentUsagePollerDeps = {
      appHome: () => appHomeDir,
      isChecking: () => false,
      isVisible: () => true,
      isDemoMode: () => false,
      localPlatform: () => 'linux',
      readTextFile: (path) => Promise.resolve(files.get(path) ?? null),
      writeTextFile: (path, text) => {
        files.set(path, text);
        return Promise.resolve(null);
      },
      hc: (args) => {
        const pid = args[1] === 't1' ? 4101 : 5101;
        return Promise.resolve({
          code: 0,
          stdout: JSON.stringify({ created_ms: nowMs - 3_600_000, foreground: { pid } }),
          stderr: '',
        });
      },
      exec: (_cmd, _args, options) => {
        if (options?.on === null) {
          // Local t1 received:
          // - from east/t2 15 min ago (within 60m lines + 24h counts)
          // - from t99 (no longer running!) 25 min ago (within 60m lines + 24h counts)
          // - from unknown sender "?" 40 min ago (counted only, never an ExchangeItem line!)
          return Promise.resolve({
            code: 0,
            stdout: `4101 ${nowMs - 5_000} 80000 - ${nowMs - 10_000}:3000 ${nowMs - 15 * 60_000}:east/t2,${nowMs - 25 * 60_000}:t99,${nowMs - 40 * 60_000}:?\n`,
            stderr: '',
          });
        }
        // Remote east/t2 received:
        // - bare "t9" 20 min ago -> resolves to "east/t9" (receiver's machine; exited!)
        // - from "t1" (no machine -> resolves to "east/t1"? Wait: remote message from local named host or bare t9; test both 2h ago >60m and 10m ago <60m!)
        return Promise.resolve({
          code: 0,
          stdout: `5101 ${nowMs - 5_000} 90000 200000 ${nowMs - 10_000}:6000 ${nowMs - 20 * 60_000}:t9,${nowMs - 120 * 60_000}:east/t9\n`,
          stderr: '',
        });
      },
      now: () => nowMs,
      loadRecentHistory: () => Promise.resolve([...savedHistoryByDate.values()]),
      mergeAndSaveHistoryDay: (delta) => {
        const prior = savedHistoryByDate.get(delta.date);
        const merged = prior !== undefined ? mergeDayRecords(prior, delta) : delta;
        const { text } = serializeDayRecordBounded(merged);
        const reparsed = parseDayRecord(JSON.parse(text), delta.date);
        if (reparsed !== null) savedHistoryByDate.set(delta.date, reparsed);
        return Promise.resolve({ saved: true });
      },
    };

    const input: LiveInput = {
      machines: [
        { name: null, layout: 'ready' },
        { name: 'east', layout: 'ready' },
      ],
      spaces: [
        {
          id: 'sp-1',
          name: 'Aurora',
          named: true,
          folder: '/aurora',
          machine: null,
          branch: 'main',
          active: true,
        },
        {
          id: 'east/sp-2',
          name: 'Harbor',
          named: true,
          folder: '/harbor',
          machine: 'east',
          branch: 'main',
          active: false,
        },
      ],
      agents: [],
      panes: [],
      terminals: [
        makeTerminal({ address: 't1', name: 'Pilot', app: 'claude-code', spaceLabel: 'sp-1' }),
        makeTerminal({ address: 'east/t2', name: 'Beacon', app: 'codex', spaceLabel: 'sp-2' }),
      ],
    };

    const poller = new AgentUsagePoller(deps);
    const { host, flush } = makeImmediateHost(() => {});
    expect(poller.maybePoll(input, host)).toBe(true);
    await flush();

    const snap = buildLiveSnapshot(
      input,
      nowMs,
      poller.overlaysAt(nowMs),
      poller.isEnabled() ? 'on' : 'off',
      poller.talksAt(nowMs),
    );

    // 1. Last 60 minutes for lines (`snapshot.exchanges`):
    //    - 15m ago east/t2 (Beacon) -> t1 (Pilot)
    //    - 20m ago east/t9 (exited -> literal "east/t9") -> east/t2 (Beacon)
    //    - 25m ago t99 (exited -> literal "t99") -> t1 (Pilot)
    //    (120m ago east/t9 -> east/t2 and "?" unknown sender are NOT in 60m lines!)
    expect(snap.exchanges).toHaveLength(3);
    expect(snap.exchanges.every((ex) => ex.summary === 'Message' && ex.body === null)).toBe(true);
    expect(snap.exchanges.map((ex) => `${ex.fromLabel} -> ${ex.toLabel}`)).toEqual([
      'Beacon -> Pilot',
      'east/t9 -> Beacon',
      't99 -> Pilot',
    ]);

    // 2. Last 24 hours for counts (`snapshot.talks24h`):
    //    - Pair (east/t2, east/t9) has count 2 (20m ago + 120m ago!), exited east/t9 has bodyId null and label "east/t9".
    //    - Pair (east/t2, t1) has count 1, both bodyIds populated.
    //    - Pair (t1, t99) has count 1, exited t99 has bodyId null and label "t99".
    //    - unknownSenderCount is 1, totalMessages is 5.
    expect(snap.talks24h?.totalMessages).toBe(5);
    expect(snap.talks24h?.unknownSenderCount).toBe(1);
    expect(snap.talks24h?.pairs[0]).toMatchObject({
      agentAAddress: 'east/t2',
      agentABodyId: 'planet:east/t2',
      agentALabel: 'Beacon',
      agentBAddress: 'east/t9',
      agentBBodyId: null,
      agentBLabel: 'east/t9',
      count: 2,
      lastAtMs: nowMs - 20 * 60_000,
    });

    // 3. Daily history file persisted all 5 talks under current schema version with zero text.
    const savedDays = [...savedHistoryByDate.values()];
    expect(savedDays).toHaveLength(1);
    expect(savedDays[0]?.version).toBe(2);
    expect(savedDays[0]?.talks).toHaveLength(5);

    // 4. Ingesting 24h away-pass talks with partial coverage (`readFromMs` > now - 24h, `reachedBof: false`)
    //    renders `"Messages, 24 h: 12 from t6, 4 from t20 · since HH:MM"` in the agent's inspector,
    //    and omits `"since"` once byte 0 (`reachedBof: true`) is covered.
    const partialSinceMs = nowMs - 6 * 3_600_000;
    const bulkTalks = [
      ...Array.from({ length: 12 }, (_, idx) => ({
        atMs: partialSinceMs + (idx + 1) * 60_000,
        from: 't6',
        to: 't1',
      })),
      ...Array.from({ length: 4 }, (_, idx) => ({
        atMs: partialSinceMs + (idx + 20) * 60_000,
        from: 't20',
        to: 't1',
      })),
    ];
    poller.ingestRecoveredTalks(
      bulkTalks,
      new Map([['t1', { readFromMs: partialSinceMs, reachedBof: false }]]),
    );

    const partialSnap = buildLiveSnapshot(
      input,
      nowMs,
      poller.overlaysAt(nowMs),
      'on',
      poller.talksAt(nowMs),
      poller.talkCoverageAt(),
    );
    const partialIdx = indexSnapshot(partialSnap);
    const t1Body = partialSnap.bodies.find((b) => b.address === 't1');
    expect(t1Body).toBeDefined();
    if (t1Body) {
      const inspNode = renderBodyInspector(
        {
          t: uiTokens(),
          snapshot: partialSnap,
          index: partialIdx,
          selection: { kind: 'body', bodyId: t1Body.id },
          nowMs,
          expandedLists: new Set(),
          stationQueueFilter: '',
          bodyActionsFor: (b: unknown) =>
            bodyActions(b as Parameters<typeof bodyActions>[0], 'live', false),
          handlers: {},
        },
        t1Body,
      );
      const text = collectText(inspNode);
      expect(text).toContain(
        `Messages, 24 h: 12 from t6, 4 from t20, 1 from east/t2, 1 from t99, 1 from sender unknown · since ${formatClock(partialSinceMs)}`,
      );
    }

    // Once byte 0 of t1's record is covered (`reachedBof: true`), `"since ..."` disappears!
    poller.ingestRecoveredTalks(
      [],
      new Map([['t1', { readFromMs: partialSinceMs - 3_600_000, reachedBof: true }]]),
    );
    const fullSnap = buildLiveSnapshot(
      input,
      nowMs,
      poller.overlaysAt(nowMs),
      'on',
      poller.talksAt(nowMs),
      poller.talkCoverageAt(),
    );
    expect(fullSnap.talks24h?.byReceiver.get('t1')?.incompleteSinceMs).toBeNull();

    poller.close();
  });

  test('stops without touching state when switched off during the first daily talk save', async () => {
    const mid = new Date(2026, 0, 15, 0, 0, 0).getTime();
    const nowMs = mid + 60_000;
    const input: LiveInput = {
      machines: [],
      spaces: [],
      panes: [],
      agents: [],
      terminals: [
        makeTerminal({
          address: 't1',
          createdMs: mid - 9_000_000,
          foregroundPid: 101,
        }),
        makeTerminal({
          address: 't2',
          createdMs: mid - 9_000_000,
          foregroundPid: 102,
        }),
      ],
    };
    const snap = buildLiveSnapshot(input, nowMs);
    const idx = indexSnapshot(snap);

    let saves = 0;
    let revAfterOff = -1;
    let holdReenableWrite: () => void = () => {};
    let writeCalls = 0;
    let poller!: AgentUsagePoller;
    const deps: AgentUsagePollerDeps = {
      appHome: () => '/virtual-cancel-1',
      now: () => nowMs,
      isChecking: () => false,
      isDemoMode: () => false,
      isVisible: () => true,
      localPlatform: () => 'linux',
      readTextFile: () => Promise.resolve('{"version":1,"enabled":true}'),
      writeTextFile: () => {
        writeCalls += 1;
        if (writeCalls === 3) {
          return new Promise<null>((resolve) => {
            holdReenableWrite = () => resolve(null);
          });
        }
        return Promise.resolve(null);
      },
      hc: () => Promise.resolve({ code: 1, stdout: '', stderr: '' }),
      exec: () =>
        Promise.resolve({
          code: 0,
          stderr: '',
          stdout:
            saves === 0
              ? `101 ${nowMs} 10 100 ${nowMs}:1:1:1 ${mid - 30_000}:t9,${mid + 30_000}:t9 1\n`
              : `101 ${nowMs} 10 100 ${nowMs}:1:1:1 - 1\n102 ${nowMs} 20 100 ${nowMs}:2:2:2 - 1\n`,
        }),
      mergeAndSaveHistoryDay: () => {
        saves += 1;
        if (saves === 1) {
          poller.setEnabled(false, input);
          revAfterOff = poller.revision();
        }
        return Promise.resolve({ saved: true });
      },
    };

    poller = new AgentUsagePoller(deps);
    poller.setEnabled(true, input);
    await poller.waitForIdle();
    await new Promise((resolve) => setTimeout(resolve, 20));

    expect(saves).toBe(1);
    expect(poller.statusSnapshot()).toMatchObject({
      enabled: false,
      hasPolledWhenEnabled: false,
    });
    expect(poller.revision()).toBe(revAfterOff);

    // Switching back on starts fresh in "Checking 2 live agents..." before the new poll finishes.
    poller.setEnabled(true, input);
    expect(poller.statusSnapshot()).toMatchObject({
      enabled: true,
      hasPolledWhenEnabled: false,
      polling: true,
    });
    expect(summarizeAgentUsageCoverage(snap, idx, poller.statusSnapshot()).headline).toBe(
      'Checking 2 live agents...',
    );
    await Promise.resolve();
    holdReenableWrite();
    await poller.waitForIdle();
    expect(poller.overlaysAt(nowMs)?.get('t2')?.contextUsed).toBe(20);
    poller.close();
  });

  test('stops without touching state when switched off during the last daily talk save', async () => {
    const mid = new Date(2026, 0, 15, 0, 0, 0).getTime();
    const nowMs = mid + 60_000;
    const input: LiveInput = {
      machines: [],
      spaces: [],
      panes: [],
      agents: [],
      terminals: [
        makeTerminal({
          address: 't1',
          createdMs: mid - 9_000_000,
          foregroundPid: 101,
        }),
        makeTerminal({
          address: 't2',
          createdMs: mid - 9_000_000,
          foregroundPid: 102,
        }),
      ],
    };

    let saves = 0;
    let revAfterOff = -1;
    let releaseSave2: () => void = () => {};
    let execCalls = 0;
    let poller!: AgentUsagePoller;
    const deps: AgentUsagePollerDeps = {
      appHome: () => '/virtual-cancel-2',
      now: () => nowMs,
      isChecking: () => false,
      isDemoMode: () => false,
      isVisible: () => true,
      localPlatform: () => 'linux',
      readTextFile: () => Promise.resolve('{"version":1,"enabled":true}'),
      writeTextFile: () => Promise.resolve(null),
      hc: () => Promise.resolve({ code: 1, stdout: '', stderr: '' }),
      exec: () => {
        execCalls += 1;
        return Promise.resolve({
          code: 0,
          stderr: '',
          stdout:
            execCalls === 1
              ? `101 ${nowMs} 10 100 ${nowMs}:1:1:1 ${mid - 30_000}:t9,${mid + 30_000}:t9 1\n`
              : `101 ${nowMs} 10 100 ${nowMs}:1:1:1 - 1\n102 ${nowMs} 25 100 ${nowMs}:2:2:2 - 1\n`,
        });
      },
      mergeAndSaveHistoryDay: async () => {
        saves += 1;
        if (saves === 2) {
          poller.setEnabled(false, input);
          revAfterOff = poller.revision();
          await new Promise<void>((resolve) => {
            releaseSave2 = resolve;
          });
        }
        return { saved: true };
      },
    };

    poller = new AgentUsagePoller(deps);
    poller.setEnabled(true, input);
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(saves).toBe(2);

    // Let the last save settle while switched off: must not mark hasPolledWhenEnabled or bump rev.
    releaseSave2();
    await poller.waitForIdle();
    await new Promise((resolve) => setTimeout(resolve, 20));

    expect(poller.statusSnapshot()).toMatchObject({
      enabled: false,
      hasPolledWhenEnabled: false,
    });
    expect(poller.revision()).toBe(revAfterOff);

    // Also verify that if a new poll finished while an older save was still unwinding, the stale
    // pass never deletes t2 from recordByAddress when its pending save resolves afterwards.
    let releaseStaleSave: () => void = () => {};
    let savesRound2 = 0;
    let execRound2 = 0;
    const poller2 = new AgentUsagePoller({
      ...deps,
      exec: () => {
        execRound2 += 1;
        return Promise.resolve({
          code: 0,
          stderr: '',
          stdout:
            execRound2 === 1
              ? `101 ${nowMs} 10 100 ${nowMs}:1:1:1 ${mid - 30_000}:t9,${mid + 30_000}:t9 1\n`
              : `101 ${nowMs} 10 100 ${nowMs}:1:1:1 - 1\n102 ${nowMs} 30 100 ${nowMs}:2:2:2 - 1\n`,
        });
      },
      mergeAndSaveHistoryDay: async () => {
        savesRound2 += 1;
        if (savesRound2 === 1) {
          poller2.setEnabled(false, input);
          poller2.setEnabled(true, input);
          await poller2.waitForIdle();
          await new Promise<void>((resolve) => {
            releaseStaleSave = resolve;
          });
        }
        return { saved: true };
      },
    });
    poller2.setEnabled(true, input);
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(poller2.overlaysAt(nowMs)?.get('t2')?.contextUsed).toBe(30);
    releaseStaleSave();
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(poller2.overlaysAt(nowMs)?.get('t2')?.contextUsed).toBe(30);

    poller.close();
    poller2.close();
  });
});
