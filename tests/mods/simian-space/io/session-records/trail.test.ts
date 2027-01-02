import { afterEach, describe, expect, test } from 'bun:test';
import {
  appendFileSync,
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  renameSync,
  rmSync,
  statSync,
  symlinkSync,
  utimesSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { FactoryLoaderHost } from '../../../../../src/mods/simian-space/io/async-host.ts';
import type { UsageExecResult } from '../../../../../src/mods/simian-space/io/session-records/config.ts';
import { repositoriesArgument } from '../../../../../src/mods/simian-space/io/session-records/repository-digests.ts';
import {
  buildAgentTrail,
  mergeTrailFiles,
  type TrailFiles,
} from '../../../../../src/mods/simian-space/io/session-records/trail-build.ts';
import { parseTrailStdout } from '../../../../../src/mods/simian-space/io/session-records/trail-parse.ts';
import {
  AGENT_TRAIL_INTERVAL_MS,
  AGENT_TRAIL_LIST_CHANGED_MS,
  AgentTrailPoller,
  trailArgument,
} from '../../../../../src/mods/simian-space/io/session-records/trail-poller.ts';
import {
  AGENT_TRAIL_MAX_CONTEXT,
  AGENT_TRAIL_MAX_LINKS,
  AGENT_TRAIL_MAX_SPAN_MS,
  AGENT_TRAIL_SH_SCRIPT,
} from '../../../../../src/mods/simian-space/io/session-records/trail-script.ts';
import { parseAgentUsageStdout } from '../../../../../src/mods/simian-space/io/session-records/usage-parse.ts';
import { AGENT_USAGE_SH_SCRIPT } from '../../../../../src/mods/simian-space/io/session-records/usage-script.ts';
import {
  type AgentTrail,
  TRAIL_MAX_RESETS,
  trailContext,
} from '../../../../../src/mods/simian-space/model/session/trail.ts';
import {
  contextPoints,
  tokenHours,
  whyNoContext,
} from '../../../../../src/mods/simian-space/model/system/trail-series.ts';
import type { LiveInput, RawTerminal } from '../../../../../src/mods/simian-space/model/types.ts';

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const NOW = Date.parse('2026-12-31T12:00:00.000Z');
const SECRET = 'SECRET_WORDS';
const SALT = '00112233445566778899aabbccddeeff';
const iso = (ms: number) => new Date(ms).toISOString();

const roots: string[] = [];
afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
});

/** A made-up home and `/proc`, with records for made-up agent processes. */
function machine() {
  const root = mkdtempSync(join(tmpdir(), 'simian-trail-'));
  roots.push(root);
  const home = join(root, 'home');
  const proc = join(root, 'proc');
  const sessions = join(home, '.claude', 'sessions');
  const project = join(home, '.claude', 'projects', `${SECRET}-project`);
  mkdirSync(sessions, { recursive: true });
  mkdirSync(project, { recursive: true });
  mkdirSync(proc, { recursive: true });
  const process = (pid: number) => {
    mkdirSync(join(proc, String(pid), 'fd'), { recursive: true });
    const fields = ['S', '1', ...Array.from({ length: 17 }, () => '0'), `77${pid}`, '0'];
    writeFileSync(join(proc, String(pid), 'stat'), `${pid} (agent) ${fields.join(' ')}\n`);
  };
  const env = (nowMs: number, budgetMs?: number): Record<string, string> => ({
    PATH: Bun.env.PATH ?? '',
    HOME: home,
    SIMIAN_PROC_ROOT: proc,
    SIMIAN_NOW_MS: String(nowMs),
    ...(budgetMs === undefined ? {} : { SIMIAN_TRAIL_BUDGET_MS: String(budgetMs) }),
  });
  const sh = (script: string, args: string[], nowMs: number, budgetMs?: number) =>
    Bun.spawnSync(['sh', '-c', script, ...args], { env: env(nowMs, budgetMs) }).stdout.toString();
  return {
    home,
    claude(pid: number, lines: string[], id = `session-${pid}`): string {
      process(pid);
      writeFileSync(
        join(sessions, `${pid}.json`),
        JSON.stringify({ pid, procStart: `77${pid}`, sessionId: id, name: SECRET }),
      );
      const path = join(project, `${id}.jsonl`);
      writeFileSync(path, lines.join(''));
      return path;
    },
    /** A sub-agent's file in a session's own folder, last written at `atMs`. */
    helper(session: string, name: string, lines: string[], atMs: number): string {
      const dir = join(project, session, 'subagents');
      mkdirSync(dir, { recursive: true });
      const path = join(dir, `agent-${name}.jsonl`);
      writeFileSync(path, lines.join(''));
      utimesSync(path, atMs / 1000, atMs / 1000);
      return path;
    },
    codex(pid: number, name: string, lines: string[]): string {
      process(pid);
      const dir = join(home, '.codex', 'sessions', '2026', '12', '31');
      mkdirSync(dir, { recursive: true });
      const path = join(dir, `rollout-${name}.jsonl`);
      writeFileSync(path, lines.join(''));
      symlinkSync(path, join(proc, String(pid), 'fd', String(name.length + 3)));
      return path;
    },
    /** Closes every record the process holds open. */
    closeAll: (pid: number) => {
      rmSync(join(proc, String(pid), 'fd'), { recursive: true });
    },
    trail: (args: string[], nowMs: number, budgetMs?: number) =>
      sh(AGENT_TRAIL_SH_SCRIPT, ['sh', ...args], nowMs, budgetMs),
    usage: (pid: number, nowMs: number) => sh(AGENT_USAGE_SH_SCRIPT, [String(pid)], nowMs),
  };
}

const line = (value: unknown) => `${JSON.stringify(value)}\n`;

interface Answer {
  readonly id: string;
  readonly out?: number;
  readonly input?: number;
  readonly cached?: number;
  readonly tool?: string;
  readonly sidechain?: boolean;
}

function claudeAnswer(atMs: number, a: Answer): string {
  return line({
    type: 'assistant',
    timestamp: iso(atMs),
    requestId: a.id,
    ...(a.sidechain ? { isSidechain: true } : {}),
    message: {
      content: [
        { type: 'text', text: SECRET },
        ...(a.tool ? [{ type: 'tool_use', id: a.tool, name: SECRET, input: SECRET }] : []),
      ],
      usage: {
        input_tokens: a.input ?? 10,
        cache_creation_input_tokens: 0,
        cache_read_input_tokens: a.cached ?? 100,
        output_tokens: a.out ?? 5,
      },
    },
  });
}

/** The line Claude Code writes when a pull request belongs to the session. */
const prLink = (atMs: number, repository: unknown, number: unknown, more: object = {}) =>
  line({
    type: 'pr-link',
    sessionId: SECRET,
    prNumber: number,
    prUrl: `https://github.com/${SECRET}/pull/1`,
    prRepository: repository,
    timestamp: iso(atMs),
    ...more,
  });

const claudeReset = (atMs: number) =>
  line({ type: 'system', subtype: 'compact_boundary', content: SECRET, timestamp: iso(atMs) });

const codexMeta = (atMs: number, source: unknown = 'cli', parent: string | null = null) =>
  line({
    timestamp: iso(atMs),
    type: 'session_meta',
    payload: { source, parent_thread_id: parent, cwd: SECRET, timestamp: iso(atMs) },
  });

function codexCount(atMs: number, total: number, input: number, cached: number, out: number) {
  return line({
    timestamp: iso(atMs),
    type: 'event_msg',
    payload: {
      type: 'token_count',
      info: {
        model_context_window: 200_000,
        total_token_usage: { total_tokens: total },
        last_token_usage: {
          input_tokens: input,
          cached_input_tokens: cached,
          output_tokens: out,
          total_tokens: input + out,
        },
      },
    },
  });
}

const codexCall = (atMs: number, id: string) =>
  line({
    timestamp: iso(atMs),
    type: 'response_item',
    payload: { type: 'function_call', call_id: id, name: SECRET, arguments: SECRET },
  });

/** Runs the script for one pid and folds the result into what was remembered. */
function read(
  m: ReturnType<typeof machine>,
  pid: number,
  nowMs: number,
  files: TrailFiles = new Map(),
  budgetMs?: number,
  repositories: readonly string[] = [],
): {
  files: TrailFiles;
  trail: AgentTrail;
  stdout: string;
  anew: boolean[];
  /** The one line for Claude Code sub-agents, which follows the record's own. */
  helpersAnew: boolean | undefined;
} {
  const list = repositories.length > 0 ? [repositoriesArgument(SALT, repositories)] : [];
  const stdout = m.trail([trailArgument(pid, files.values()), ...list], nowMs, budgetMs);
  const incoming = parseTrailStdout(stdout, repositories).files.get(pid) ?? [];
  const merged = mergeTrailFiles(files, incoming);
  const trail = buildAgentTrail(merged, nowMs);
  if (trail === null) throw new Error(`no trail from ${stdout}`);
  const helpers = incoming.filter((f) => f.id === '0:0');
  expect(helpers.length).toBeLessThan(2);
  return {
    files: merged,
    trail,
    stdout,
    anew: incoming.filter((f) => f.id !== '0:0').map((f) => f.anew),
    helpersAnew: helpers[0]?.anew,
  };
}

function sumOf(trail: AgentTrail, part: 'written' | 'readNew' | 'readCached' | 'toolCalls') {
  return trail.buckets.reduce((sum, bucket) => sum + (bucket[part] ?? 0), 0);
}

/** Numbers and punctuation behind a one-letter tag; nothing of the record. */
function expectOnlyNumbers(stdout: string, m: ReturnType<typeof machine>): void {
  expect(stdout).not.toContain(SECRET);
  expect(stdout).not.toContain(m.home);
  expect(stdout).not.toContain('session-');
  for (const row of stdout.trim().split('\n')) expect(row).toMatch(/^[CFNW] [0-9:,\- ]+$/);
}

/** An answer whose record holds nothing of what it read. */
const silentAnswer = (atMs: number, id: string, out: number) =>
  line({
    type: 'assistant',
    timestamp: iso(atMs),
    requestId: id,
    message: { content: [], usage: { output_tokens: out } },
  });

/** The sums of whole hours that begin `ago` hours before `NOW`, as the chart of a system has them. */
function hoursOf(trail: AgentTrail, ago: readonly number[]) {
  const hours = ago.map((back) => ({
    x: back,
    fromMs: NOW - back * HOUR,
    toMs: NOW - (back - 1) * HOUR,
    observedMs: HOUR,
  }));
  const { points, read: ofRead, onlyWritten, partial } = tokenHours(trail, hours);
  return points.map(({ x, y }) => ({
    sum: y,
    read: ofRead.get(x) ?? null,
    ...(onlyWritten.has(x) ? { onlyWritten: true } : {}),
    ...(partial.has(x) ? { atLeast: true } : {}),
  }));
}

describe('the past of a Claude Code agent', () => {
  describe('an hour with answers that do not say what they read', () => {
    const spoken = (ago: number, id: string) =>
      claudeAnswer(NOW - ago * HOUR + MINUTE, { id, out: 5, input: 10, cached: 100 });
    const silent = (ago: number, id: string, out = 500) =>
      silentAnswer(NOW - ago * HOUR + 2 * MINUTE, id, out);
    const whole = { sum: 115, read: 110 };
    const gap = { sum: null, read: null, onlyWritten: true };
    const atLeast = (sum: number) => ({ sum, read: 110, atLeast: true });

    // Before the last day the stretches are hours, in it five minutes.
    test.each([6, 40])('%p hours ago has no sum, or a lower bound with others', (ago) => {
      const day = (middle: string[], helper: string[] = []) => {
        const m = machine();
        m.claude(100, [spoken(ago, 'a'), ...middle, spoken(ago - 2, 'c')]);
        if (helper.length > 0) m.helper('session-100', 'one', helper, NOW - (ago - 1) * HOUR);
        const { trail, stdout } = read(m, 100, NOW);
        expectOnlyNumbers(stdout, m);
        return hoursOf(trail, [ago, ago - 1, ago - 2, ago - 3]);
      };
      const at = ago - 1;
      const quiet = { sum: 0, read: 0 };
      // The first hour begins a minute late, which still counts as whole.
      expect(day([silent(at, 'b')])).toEqual([whole, gap, whole, quiet]);
      expect(day([spoken(at, 'b'), silent(at, 'x')])).toEqual([whole, atLeast(615), whole, quiet]);
      expect(day([spoken(at, 'b')], [silent(at, 'h', 700)])).toEqual([
        whole,
        atLeast(815),
        whole,
        quiet,
      ]);
      expect(day([], [silent(at, 'h', 700)])).toEqual([whole, gap, whole, quiet]);
      expect(day([])).toEqual([whole, quiet, whole, quiet]);
    });

    test('a record that never says it has gaps where it wrote, and else 0', () => {
      const m = machine();
      // So many that a later run goes on where the first one stopped.
      const many = Array.from({ length: 40 }, (_, n) =>
        silentAnswer(NOW - 6 * HOUR + n * MINUTE, `a${n}`, 50),
      );
      const path = m.claude(100, [...many, silent(4, 'b')]);
      const first = read(m, 100, NOW);
      const quiet = { sum: 0, read: 0 };
      expect(hoursOf(first.trail, [6, 5, 4, 3])).toEqual([gap, quiet, gap, quiet]);
      // What a later run adds does not fill them.
      appendFileSync(path, spoken(3, 'c'));
      const later = read(m, 100, NOW, first.files);
      expect(later.anew).toEqual([false]);
      expect(hoursOf(later.trail, [6, 5, 4, 3])).toEqual([gap, quiet, gap, whole]);
      expect(read(m, 100, NOW).trail).toEqual(later.trail);
    });

    test('five minutes of both kinds say so, and of one kind nothing of what was read', () => {
      const m = machine();
      // The newest eight answers are read again by the next run, and apart from the others.
      const newest = Array.from({ length: 8 }, (_, n) => spoken(4, `d${n}`));
      m.claude(100, [spoken(6, 'a'), silent(6, 'b'), silent(5, 'c'), silent(4, 'd'), ...newest]);
      const { buckets } = read(m, 100, NOW).trail;
      const at = (ago: number) => buckets.find(({ toMs }) => toMs > NOW - ago * HOUR + MINUTE);
      expect(at(6)).toMatchObject({
        written: 505,
        readNew: 10,
        readCached: 100,
        readMissing: true,
      });
      expect(at(5)).toMatchObject({
        written: 500,
        readNew: null,
        readCached: null,
        readMissing: true,
      });
      expect(at(4)).toMatchObject({ written: 540, readNew: 80, readMissing: true });
      expect(at(3)).not.toHaveProperty('readMissing');
    });
  });

  test('counts repeated lines once, keeps resets, and tells a quiet hour from an unknown one', () => {
    const m = machine();
    const start = NOW - 30 * HOUR;
    m.claude(100, [
      line({ type: 'user', timestamp: iso(start), message: { content: SECRET } }),
      claudeAnswer(start + MINUTE, { id: 'a', out: 7, input: 20, cached: 1000, tool: 't1' }),
      claudeAnswer(start + MINUTE + 1000, {
        id: 'a',
        out: 9,
        input: 20,
        cached: 1000,
        tool: 't2',
      }),
      claudeReset(NOW - 3 * HOUR),
      claudeAnswer(NOW - 3 * HOUR + MINUTE, { id: 'b', out: 4, cached: 50 }),
      // The clock went back.
      claudeAnswer(NOW - 4 * HOUR, { id: 'c', out: 2, sidechain: true, tool: 't3' }),
      claudeAnswer(NOW - MINUTE, { id: 'd', out: 1 }),
      `{"type":"assistant","requestId":"cut","timestamp":"${iso(NOW)}","message":{"usage":{"out`,
    ]);
    const { trail, stdout } = read(m, 100, NOW);
    expectOnlyNumbers(stdout, m);
    expect(sumOf(trail, 'written')).toBe(9 + 4 + 2 + 1);
    expect(sumOf(trail, 'readNew')).toBe(20 + 10 + 10 + 10);
    expect(sumOf(trail, 'readCached')).toBe(1000 + 50 + 100 + 100);
    expect(sumOf(trail, 'toolCalls')).toBe(3);
    expect(trail.resets).toEqual([NOW - 3 * HOUR]);
    // The helper's answer adds tokens but no context point.
    expect(Array.from(trail.context.used)).toEqual([1020, 60, 110]);
    expect(trail.sessionStartMs).toBe(start);
    expect(trail.knownFromMs).toBe(start);
    expect(trail.knownUntilMs).toBe(NOW);
    const quiet = trail.buckets.find((bucket) => bucket.fromMs === NOW - 27 * HOUR);
    expect(quiet).toEqual({
      fromMs: NOW - 27 * HOUR,
      toMs: NOW - 26 * HOUR,
      written: 0,
      readNew: 0,
      readCached: 0,
      toolCalls: 0,
    });
    expect(trail.buckets[0]?.fromMs).toBe(start);
    expect(trail.buckets.at(-1)).toMatchObject({ fromMs: NOW - 5 * MINUTE, toMs: NOW });
    for (const [index, bucket] of trail.buckets.entries()) {
      const width = bucket.fromMs < NOW - 24 * HOUR ? HOUR : 5 * MINUTE;
      expect(bucket.toMs - bucket.fromMs).toBeLessThanOrEqual(width);
      if (index > 0) expect(bucket.fromMs).toBe(trail.buckets[index - 1]?.toMs ?? 0);
    }
  });

  test('reads only what was added, and a replaced file anew', () => {
    const m = machine();
    const lines = Array.from({ length: 30 }, (_, i) =>
      claudeAnswer(NOW - HOUR + i * 1000, { id: `r${i}`, out: 1, tool: `t${i}` }),
    );
    const path = m.claude(100, lines);
    const first = read(m, 100, NOW);
    const own = [...first.files.values()][0];
    expect(own?.offset).toBe(lines.slice(0, 22).join('').length);

    // A further line of the newest answer, and a new one.
    appendFileSync(path, claudeAnswer(NOW - HOUR + 29_500, { id: 'r29', out: 3, tool: 'more' }));
    appendFileSync(path, claudeAnswer(NOW, { id: 'new', out: 5 }));
    const second = read(m, 100, NOW + 1000, first.files);
    expect(second.anew).toEqual([false]);
    expect(sumOf(second.trail, 'written')).toBe(29 + 3 + 5);
    expect(sumOf(second.trail, 'toolCalls')).toBe(31);
    expect(second.trail.context.atMs).toHaveLength(31);
    const third = read(m, 100, NOW + 2000, second.files);
    expect(sumOf(third.trail, 'written')).toBe(37);

    // Shorter than before: another file under the same name.
    writeFileSync(path, claudeAnswer(NOW - MINUTE, { id: 'z', out: 11 }));
    const replaced = read(m, 100, NOW + 3000, third.files);
    expect(replaced.anew).toEqual([true]);
    expect(sumOf(replaced.trail, 'written')).toBe(11);
    // A new session after a restart is only the new one.
    m.claude(100, [claudeAnswer(NOW, { id: 'y', out: 13 })], 'session-next');
    const next = read(m, 100, NOW + 4000, replaced.files);
    expect(sumOf(next.trail, 'written')).toBe(13);
    expect(next.trail.sessionStartMs).toBe(NOW);
  });

  test('keeps peaks and resets when it thins the context, and again when runs are added', () => {
    const m = machine();
    const at = (i: number) => NOW - 10 * HOUR + i * 10_000;
    const lines = Array.from({ length: 2000 }, (_, i) =>
      claudeAnswer(at(i), { id: `r${i}`, input: 0, cached: i === 777 ? 900_000 : 1000 + i }),
    );
    lines.splice(1200, 0, claudeReset(at(1200) - 1));
    const path = m.claude(100, lines);
    const first = read(m, 100, NOW);
    expect(first.trail.context.atMs.length).toBeLessThanOrEqual(AGENT_TRAIL_MAX_CONTEXT + 2);
    appendFileSync(
      path,
      Array.from({ length: 600 }, (_, i) =>
        claudeAnswer(at(2000 + i), { id: `s${i}`, input: 0, cached: 10 }),
      ).join(''),
    );
    const { trail } = read(m, 100, NOW, first.files);
    expect(trail.context.atMs.length).toBeLessThanOrEqual(AGENT_TRAIL_MAX_CONTEXT + 2);
    expect(Array.from(trail.context.used).includes(900_000)).toBe(true);
    expect(Array.from(trail.context.atMs).includes(at(1199))).toBe(true);
    expect(Array.from(trail.context.atMs).includes(at(1200))).toBe(true);
    expect(Array.from(trail.context.atMs).at(-1)).toBe(at(2599));
    expect(sumOf(trail, 'written')).toBe(2600 * 5);
  });

  /** An answer every two minutes, and resets at uneven times. */
  function busy(days: number, resetMinutes: number) {
    const lines: string[] = [];
    const answers: { atMs: number; used: number }[] = [];
    const resets: number[] = [];
    let since = 0;
    for (let i = 0; i < days * 720; i += 1) {
      const atMs = NOW - days * 24 * HOUR + i * 2 * MINUTE;
      since += 2;
      if (since > resetMinutes * (0.5 + ((resets.length * 7) % 10) / 10)) {
        since = 0;
        resets.push(atMs - 1);
        lines.push(claudeReset(atMs - 1));
      }
      const used = 1000 + since * 50 + ((i * 7919) % 41);
      answers.push({ atMs, used });
      lines.push(claudeAnswer(atMs, { id: `b${i}`, input: 0, cached: used }));
    }
    return { lines, answers, resets };
  }

  test('keeps both sides of every reset of fourteen busy days, read at once or run after run', () => {
    const { lines, answers, resets } = busy(14, 60);
    expect(resets.length).toBeGreaterThan(300);
    const m = machine();
    m.claude(100, lines);
    const all = read(m, 100, NOW).trail;
    const path = m.claude(101, lines.slice(0, 7000));
    let run = read(m, 101, NOW);
    for (let from = 7000; from < lines.length; from += 700) {
      appendFileSync(path, lines.slice(from, from + 700).join(''));
      run = read(m, 101, NOW, run.files);
    }
    for (const { context, resets: found } of [all, run.trail]) {
      expect(found).toEqual(resets);
      const points = new Map(Array.from(context.atMs, (ms, at) => [ms, context.used[at]]));
      const broken = resets.filter((ms) => {
        const after = answers.findIndex(({ atMs }) => atMs > ms);
        return [answers[after - 1], answers[after]].some(
          (side) => side === undefined || points.get(side.atMs) !== side.used,
        );
      });
      expect(broken).toEqual([]);
      expect(points.size).toBeLessThanOrEqual(AGENT_TRAIL_MAX_CONTEXT + 2 * resets.length);
    }
  });

  test('draws no line before the oldest reset it keeps', () => {
    const { lines, resets } = busy(14, 15);
    expect(resets.length).toBeGreaterThan(TRAIL_MAX_RESETS);
    const m = machine();
    m.claude(100, lines);
    const { context, resets: found } = read(m, 100, NOW).trail;
    expect(found).toEqual(resets.slice(-TRAIL_MAX_RESETS));
    expect(context.atMs[0]).toBe((found[0] ?? 0) + 1);
  });

  test('says how far back it got when its time ran out', () => {
    const m = machine();
    const filler = line({ type: 'user', message: { content: 'x'.repeat(4096) } });
    const block = filler.repeat(1200);
    const path = m.claude(100, [
      claudeAnswer(NOW - 3 * HOUR, { id: 'old', out: 100 }),
      block,
      claudeAnswer(NOW - 2 * HOUR, { id: 'mid', out: 10 }),
      block,
      claudeAnswer(NOW - MINUTE, { id: 'new', out: 1 }),
    ]);
    const cut = read(m, 100, NOW, new Map(), 0);
    expect(sumOf(cut.trail, 'written')).toBe(1);
    expect(cut.trail.knownFromMs).toBe(NOW - MINUTE);
    expect(cut.trail.sessionStartMs).toBe(NOW - 3 * HOUR);
    const whole = read(m, 100, NOW);
    expect(sumOf(whole.trail, 'written')).toBe(111);
    // Too much was added to read in time: the older reading has a hole after it, so it goes.
    appendFileSync(path, block + block + claudeAnswer(NOW - 1000, { id: 'last', out: 2 }));
    const late = read(m, 100, NOW, whole.files, 0);
    expect(late.anew).toEqual([true]);
    expect(late.trail.knownFromMs).toBe(NOW - 1000);
    expect(sumOf(late.trail, 'written')).toBe(2);
  });
});

describe('knowing a file again without anything of what it says', () => {
  const answers = (from: number, count: number, name: string) =>
    Array.from({ length: count }, (_, i) =>
      claudeAnswer(from + i * 1000, { id: `${name}${i}`, out: 1 }),
    );
  const setup = () => {
    const m = machine();
    const path = m.claude(100, answers(NOW - HOUR, 20, 'a'));
    const first = read(m, 100, NOW);
    expect([...first.files.values()][0]?.offset).toBeGreaterThan(0);
    return { m, path, first };
  };

  test('an appended file goes on; a longer one in the same inode does not', () => {
    const { m, path, first } = setup();
    appendFileSync(path, answers(NOW - MINUTE, 3, 'b').join(''));
    const grown = read(m, 100, NOW, first.files);
    expect(grown.anew).toEqual([false]);
    expect(sumOf(grown.trail, 'written')).toBe(23);

    // Written in place, which is also what a reused inode number looks like.
    const inode = statSync(path).ino;
    writeFileSync(path, answers(NOW - 2 * HOUR, 40, 'c').join(''));
    expect(statSync(path).ino).toBe(inode);
    const other = read(m, 100, NOW, grown.files);
    expect(other.anew).toEqual([true]);
    expect(sumOf(other.trail, 'written')).toBe(40);

    // The same place and time further on, another start.
    writeFileSync(
      path,
      answers(NOW - 3 * HOUR, 1, 'c').join('') +
        answers(NOW - 2 * HOUR, 40, 'c')
          .slice(1)
          .join(''),
    );
    expect(read(m, 100, NOW, other.files).anew).toEqual([true]);

    // The same first line, another history behind it.
    writeFileSync(
      path,
      answers(NOW - 2 * HOUR, 1, 'c').join('') + answers(NOW - HOUR, 50, 'd').join(''),
    );
    const rewritten = read(m, 100, NOW, other.files);
    expect(rewritten.anew).toEqual([true]);
    expect(sumOf(rewritten.trail, 'written')).toBe(51);
  });

  test('a file put in its place and a cut one are read anew', () => {
    const { m, path, first } = setup();
    writeFileSync(`${path}.new`, answers(NOW - HOUR, 25, 'a').join(''));
    renameSync(`${path}.new`, path);
    const replaced = read(m, 100, NOW, first.files);
    expect(replaced.anew).toEqual([true]);
    expect(sumOf(replaced.trail, 'written')).toBe(25);
    writeFileSync(path, answers(NOW - HOUR, 24, 'a').join(''));
    const cut = read(m, 100, NOW, replaced.files);
    expect(cut.anew).toEqual([true]);
    expect(sumOf(cut.trail, 'written')).toBe(24);
  });

  test('prints the same for records that differ only in what was said and done', () => {
    const m = machine();
    const record = (word: string, year: number) => {
      const said = { timestamp: `${year}-01-01T00:00:00.000Z`, type: 'compacted', word };
      const claude = [
        line({ type: 'snapshot', snapshot: said }),
        line({ message: { content: [said, word] }, type: 'user', timestamp: iso(NOW - HOUR) }),
        ...Array.from({ length: 12 }, (_, i) =>
          line({
            message: {
              content: [{ type: 'tool_use', id: `t${i}`, name: word, input: said }],
              usage: { input_tokens: 1, output_tokens: 2, note: word },
            },
            requestId: `r${i}`,
            type: 'assistant',
            timestamp: iso(NOW - HOUR + i * 1000),
          }),
        ),
      ];
      const codex = [
        codexMeta(NOW - HOUR),
        line({ timestamp: iso(NOW - HOUR), type: 'response_item', payload: said }),
        codexCount(NOW - MINUTE, 110, 100, 40, 10),
      ];
      return { claude, codex };
    };
    const one = record('alpha', 2026);
    const two = record('omega', 2025);
    m.claude(100, one.claude);
    m.codex(200, 'own', one.codex);
    const before = m.trail(['100', '200'], NOW);
    m.claude(100, two.claude);
    m.closeAll(200);
    m.codex(200, 'own', two.codex);
    expect(m.trail(['100', '200'], NOW)).toBe(before);
    // Two records, and the line for the Claude Code session's sub-agents.
    expect(before.split('\n').filter((row) => row.startsWith('F '))).toHaveLength(3);
  });

  test('the head of a line is ids, places, and times the file system or the record states', () => {
    const { m, path, first } = setup();
    const { dev, ino, size } = statSync(path);
    const own = [...first.files.values()][0];
    const head = first.stdout.split('\n')[1]?.split(' ').slice(0, 13);
    const offset = own?.offset ?? 0;
    expect(head?.map(String)).toEqual(
      ['F', 100, dev, ino, NOW - HOUR + 12_000, offset, size, 0, 1, 7, NOW - HOUR, NOW - HOUR]
        .map(String)
        .concat('-'),
    );
    expectOnlyNumbers(first.stdout, m);
  });
});

test('damaged lines cost their own numbers only', () => {
  const m = machine();
  const good = claudeAnswer(NOW - MINUTE, { id: 'good', out: 3 });
  const usage = (numbers: string, at = iso(NOW - MINUTE)) =>
    `{"type":"assistant","timestamp":"${at}","requestId":"r${numbers.length}${at}","message":{"usage":{${numbers}}}}\n`;
  const path = m.claude(100, [
    line({ type: 'user', timestamp: iso(NOW - HOUR) }),
    usage('"output_tokens":1e999'),
    usage('"output_tokens":NaN,"input_tokens":-5'),
    usage(`"output_tokens":${'9'.repeat(400)}`),
    usage('"output_tokens":7', '1999-01-01T00:00:00Z'),
    usage('"output_tokens":7', '2005-01-01T00:00:00Z'),
    usage('"output_tokens":7', '2400-01-01T00:00:00Z'),
    `{"type":"assistant","timestamp":1e999,"message":{"usage":{"output_tokens":7}}}\n`,
    `${'['.repeat(200_000)}"usage"\n`,
    '\u0000\u0000"usage"\u0000\n\n\r\n',
    good,
  ]);
  const { trail, stdout } = read(m, 100, NOW);
  expect(sumOf(trail, 'written')).toBe(3);
  expect(trail.knownFromMs).toBe(NOW - HOUR);
  expect(stdout.length).toBeLessThan(1000);
  // The live reader survives the same record.
  const live = parseAgentUsageStdout(m.usage(100, NOW)).get(100);
  expect(live?.recentAnswers.filter((a) => a.atMs <= NOW).map((a) => a.outputTokens)).toContain(3);
  // Empty, without a time, and gone.
  writeFileSync(path, '');
  expect(m.trail(['100'], NOW)).toMatch(/^C \d+\nF 100 /);
  rmSync(path);
  expect(m.trail(['100'], NOW)).toBe(`C ${NOW}\nN 100\n`);
});

describe('the past of a Codex agent', () => {
  test('dates a count sent again at its first, as the live reader does', () => {
    const m = machine();
    m.codex(200, 'own', [
      codexMeta(NOW - HOUR),
      codexCount(NOW - 20 * MINUTE, 110, 100, 40, 10),
      codexCount(NOW - MINUTE, 110, 100, 40, 10),
    ]);
    const live = parseAgentUsageStdout(m.usage(200, NOW)).get(200);
    expect(live?.recentAnswers).toEqual([]);
    expect(live?.contextUsed).toBe(100);
    const { trail } = read(m, 200, NOW);
    expect(trail.buckets.filter((bucket) => (bucket.written ?? 0) > 0)).toMatchObject([
      { fromMs: NOW - 20 * MINUTE, written: 10 },
    ]);
  });

  test('counts what a forked helper repeats once, whenever it is seen', () => {
    const m = machine();
    const history = Array.from({ length: 20 }, (_, i) =>
      codexCount(NOW - HOUR + i * 1000, 100 * (i + 1), 90 + i, 10, 5),
    );
    const own = m.codex(200, 'own', [codexMeta(NOW - HOUR), ...history]);
    const alone = read(m, 200, NOW);
    expect(sumOf(alone.trail, 'written')).toBe(100);
    // The helper forks after the first run, with its parent's counts dated anew.
    const helper = m.codex(200, 'helper', [
      codexMeta(NOW, { subagent: 'x' }, 'parent'),
      ...Array.from({ length: 20 }, (_, i) => codexCount(NOW, 100 * (i + 1), 90 + i, 10, 5)),
    ]);
    const forked = read(m, 200, NOW + 1000, alone.files);
    expect(sumOf(forked.trail, 'written')).toBe(100);
    // Its parent moves on, so a later run no longer reads what was repeated.
    appendFileSync(
      own,
      Array.from({ length: 10 }, (_, i) =>
        codexCount(NOW + 1000 + i, 5000 + i, 500 + i, 0, 1),
      ).join(''),
    );
    appendFileSync(helper, codexCount(NOW + 2000, 9000, 700, 0, 7));
    const later = read(m, 200, NOW + 3000, forked.files);
    expect(later.anew).toEqual([false, false]);
    expect(sumOf(later.trail, 'written')).toBe(100 + 10 + 7);
  });

  test('takes a reset written as two lines in two runs for one', () => {
    const reset = (atMs: number) => ({
      context: trailContext([]),
      resets: [atMs],
      buckets: new Map(),
    });
    const file = {
      id: '1:2',
      markMs: null,
      offset: 5,
      size: 9,
      helper: false,
      anew: true,
      flags: 1,
      sessionStartMs: NOW - HOUR,
      knownFromMs: NOW - HOUR,
      contextLimit: null,
      done: reset(NOW - MINUTE),
      tail: reset(NOW - MINUTE + 5),
      pullRequests: null,
      linkOffsets: [],
    };
    const trail = buildAgentTrail(mergeTrailFiles(new Map(), [file]), NOW);
    expect(trail?.resets).toEqual([NOW - MINUTE]);
  });

  test('counts re-sent counts once, and helpers for their parent but not its context', () => {
    const m = machine();
    const start = NOW - 26 * HOUR;
    const shared = codexCount(start + MINUTE, 110, 100, 40, 10);
    m.codex(200, 'own', [
      codexMeta(start),
      shared,
      codexCall(start + MINUTE, 'c1'),
      line({ timestamp: iso(NOW - 2 * HOUR), type: 'compacted', payload: { message: SECRET } }),
      line({
        timestamp: iso(NOW - 2 * HOUR + 5),
        type: 'event_msg',
        payload: { type: 'context_compacted' },
      }),
      codexCount(NOW - HOUR, 170, 50, 30, 10),
      codexCount(NOW - MINUTE, 170, 50, 30, 10),
      '{"timestamp":"2026-12-31T11:59:59Z","type":"event_msg","payload":{"type":"token_count"',
    ]);
    m.codex(200, 'helper', [
      codexMeta(NOW - HOUR, { subagent: 'x' }, 'parent'),
      shared,
      codexCall(start + MINUTE, 'c1'),
      codexCount(NOW - 30 * MINUTE, 999, 900, 0, 99),
      codexCall(NOW - 30 * MINUTE, 'c2'),
    ]);
    const { trail, stdout } = read(m, 200, NOW);
    expectOnlyNumbers(stdout, m);
    expect(sumOf(trail, 'written')).toBe(10 + 10 + 99);
    expect(sumOf(trail, 'readNew')).toBe(60 + 20 + 900);
    expect(sumOf(trail, 'readCached')).toBe(40 + 30);
    expect(sumOf(trail, 'toolCalls')).toBe(2);
    expect(Array.from(trail.context.used)).toEqual([100, 50]);
    expect(trail.resets).toEqual([NOW - 2 * HOUR]);
    expect(trail.contextLimit).toBe(200_000);
    const hour = trail.buckets.find((bucket) => bucket.written === 10 && bucket.toolCalls === 0);
    expect(hour?.fromMs).toBe(NOW - HOUR);
  });

  test('adds what grew between two runs', () => {
    const m = machine();
    const path = m.codex(200, 'own', [
      codexMeta(NOW - HOUR),
      codexCount(NOW - HOUR + 1, 110, 100, 40, 10),
    ]);
    const first = read(m, 200, NOW);
    appendFileSync(path, codexCount(NOW, 220, 100, 80, 10));
    const second = read(m, 200, NOW + 1000, first.files);
    expect(sumOf(second.trail, 'written')).toBe(20);
    expect(sumOf(second.trail, 'readCached')).toBe(120);
    expect(second.trail.context.atMs).toHaveLength(2);
  });
});

test('the last five minutes agree with the live readings, for both programs', () => {
  const m = machine();
  // On a five-minute boundary, so whole buckets cover exactly the live reader's window.
  const at = (seconds: number) => NOW - seconds * 1000;
  m.claude(100, [
    claudeAnswer(at(900), { id: 'old', out: 1000 }),
    claudeAnswer(at(250), { id: 'a', out: 7, input: 20, cached: 300 }),
    claudeAnswer(at(249), { id: 'a', out: 9, input: 20, cached: 300 }),
    claudeAnswer(at(60), { id: 's', out: 4, input: 2, cached: 8, sidechain: true }),
  ]);
  m.codex(200, 'own', [
    codexMeta(at(1000)),
    codexCount(at(900), 100, 90, 10, 10),
    codexCount(at(200), 200, 80, 50, 20),
    codexCount(at(150), 200, 80, 50, 20),
  ]);
  m.codex(200, 'helper', [codexMeta(at(120), { sub: 1 }, 'p'), codexCount(at(100), 50, 40, 5, 6)]);
  for (const pid of [100, 200]) {
    const live = parseAgentUsageStdout(m.usage(pid, NOW)).get(pid)?.recentAnswers ?? [];
    const { trail } = read(m, pid, NOW);
    const recent = trail.buckets.filter((bucket) => bucket.fromMs >= NOW - 5 * MINUTE);
    expect(live.length).toBeGreaterThan(1);
    const sums = (part: 'written' | 'readNew' | 'readCached') =>
      recent.reduce((sum, bucket) => sum + (bucket[part] ?? 0), 0);
    expect(sums('written')).toBe(live.reduce((s, a) => s + a.outputTokens, 0));
    expect(sums('readNew')).toBe(live.reduce((s, a) => s + (a.newInputTokens ?? 0), 0));
    expect(sums('readCached')).toBe(live.reduce((s, a) => s + (a.cachedInputTokens ?? 0), 0));
  }
});

const agentTerminal = (address: string, foregroundPid: number): RawTerminal => ({
  address,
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
  statusMs: NOW,
  createdMs: NOW - HOUR,
  foregroundPid,
  programName: 'claude',
  spaceLabel: 'sp-1',
  argv: ['claude'],
  foregroundArgv: ['claude'],
});

function rig(terminals: RawTerminal[]) {
  const m = machine();
  const calls: { args: string[]; on: string | null | undefined }[] = [];
  const state = {
    enabled: true as boolean | null,
    /** What `agent-usage.json` says, which another window may have written. */
    saved: true,
    machines: [] as { name: string | null; layout: string }[],
    repositories: [] as readonly string[],
    visible: true,
    now: NOW,
    exec: (args: string[]): Promise<UsageExecResult> =>
      Promise.resolve({ code: 0, stderr: '', stdout: m.trail(args, state.now) }),
  };
  const poller = new AgentTrailPoller({
    enabled: () => state.enabled,
    repositories: () => state.repositories,
    confirmEnabled: () => Promise.resolve(state.saved),
    isChecking: () => false,
    isVisible: () => state.visible,
    isDemoMode: () => false,
    localPlatform: () => 'linux',
    hc: () => Promise.resolve({ code: 1, stdout: '', stderr: '' }),
    exec: (_command, args = [], options) => {
      const rest = args.slice(3);
      calls.push({ args: rest, on: options?.on });
      return state.exec(rest);
    },
    now: () => state.now,
  });
  let looks = 0;
  const input = () => {
    looks += 1;
    const { machines } = state;
    return { terminals, agents: [], machines, spaces: [], panes: [] } as unknown as LiveInput;
  };
  const pending: Promise<void>[] = [];
  let notified = 0;
  const host: FactoryLoaderHost = {
    spawn: (run) => {
      pending.push(run(host));
      return { cancel: () => {} };
    },
    notify: () => {
      notified += 1;
    },
  };
  const tick = () => poller.maybeRead(input, host);
  const settle = async () => {
    await Promise.all(pending.splice(0));
  };
  return { m, poller, state, calls, tick, settle, notified: () => notified, looks: () => looks };
}

describe('the context of an answer that does not say what it read', () => {
  /** What the chart and the card take from one record: both scripts read the same file. */
  const contextOf = (m: ReturnType<typeof machine>, pid: number) => {
    const { trail } = read(m, pid, NOW);
    const live = parseAgentUsageStdout(m.usage(pid, NOW)).get(pid);
    return { chart: Array.from(trail.context.used), card: live?.contextUsed, trail };
  };
  const at = (minutes: number) => NOW - minutes * MINUTE;
  const spoken = (minutes: number, id: string, cached: number) =>
    claudeAnswer(at(minutes), { id, input: 10, cached });
  /** One Codex count, with only the fields its line has. */
  const count = (minutes: number, total: number, last: object) =>
    line({
      timestamp: iso(at(minutes)),
      type: 'event_msg',
      payload: {
        type: 'token_count',
        info: { total_token_usage: { total_tokens: total }, last_token_usage: last },
      },
    });

  test.each([
    ['holds only what it wrote', (id: string) => silentAnswer(at(2), id, 500)],
    // No answer is written from nothing, so this 0 is no reading either.
    ['says 0', (id: string) => claudeAnswer(at(2), { id, input: 0, cached: 0, out: 0 })],
  ])('has no point where it %s, and the card keeps the last reading', (_, silent) => {
    const m = machine();
    m.claude(100, [spoken(9, 'a', 1000), spoken(6, 'b', 2000), silent('c')]);
    expect(contextOf(m, 100)).toMatchObject({ chart: [1010, 2010], card: 2010 });
    // A later answer that says it goes on from there.
    m.claude(100, [spoken(9, 'a', 1000), silent('c'), spoken(1, 'd', 3000)]);
    expect(contextOf(m, 100)).toMatchObject({ chart: [1010, 3010], card: 3010 });
  });

  test('is not known at all where no answer of the record says it', () => {
    const m = machine();
    m.claude(
      100,
      [20, 9, 2].map((minutes) => silentAnswer(at(minutes), `a${minutes}`, 500)),
    );
    const { chart, card, trail } = contextOf(m, 100);
    expect([chart, card]).toEqual([[], null]);
    expect(contextPoints(trail, 200_000, NOW - HOUR, NOW)).toEqual([]);
    expect(whyNoContext(trail, NOW)).toBe('not-reported');
    expect(sumOf(trail, 'written')).toBe(1500);
  });

  test('comes from the one line of an answer that says it', () => {
    const m = machine();
    m.claude(100, [spoken(5, 'a', 1000), silentAnswer(at(5) + 1, 'a', 700)]);
    expect(contextOf(m, 100)).toMatchObject({ chart: [1010], card: 1010 });
    m.claude(100, [silentAnswer(at(5), 'a', 700), spoken(4, 'a', 1000)]);
    expect(contextOf(m, 100)).toMatchObject({ chart: [1010], card: 1010 });
  });

  test('of Codex: known by its total, else left out', () => {
    const m = machine();
    const first = count(9, 110, { input_tokens: 100, output_tokens: 10, total_tokens: 110 });
    const silent = { output_tokens: 20 };
    m.codex(200, 'own', [codexMeta(NOW - HOUR), first, count(5, 130, silent)]);
    expect(contextOf(m, 200)).toMatchObject({ chart: [100], card: 100 });
    // The total of the answer says what was read, though no field of its own does.
    const byTotal = count(5, 430, { ...silent, total_tokens: 320 });
    m.codex(300, 'total', [codexMeta(NOW - HOUR), first, byTotal]);
    expect(contextOf(m, 300)).toMatchObject({ chart: [100, 300], card: 300 });
    // The same count sent again with less in it takes nothing away.
    m.codex(400, 'again', [codexMeta(NOW - HOUR), first, count(5, 110, silent)]);
    expect(contextOf(m, 400)).toMatchObject({ chart: [100], card: 100 });
  });
});

describe('reading only what a view asks for', () => {
  test('starts nothing while off, unasked, or hidden, and reads each agent every five minutes', async () => {
    const r = rig([agentTerminal('t1', 100)]);
    r.m.claude(100, [claudeAnswer(NOW - MINUTE, { id: 'a' })]);
    r.state.enabled = false;
    r.poller.want(['t1']);
    r.tick();
    expect(r.poller.trail('t1')).toEqual({ kind: 'off' });
    r.state.enabled = true;
    r.poller.want([]);
    r.tick();
    r.state.visible = false;
    r.poller.want(['t1']);
    r.tick();
    expect(r.calls).toHaveLength(0);
    expect(r.poller.trail('t1')).toEqual({ kind: 'waiting' });

    r.state.visible = true;
    r.tick();
    r.tick();
    await r.settle();
    expect(r.calls).toHaveLength(1);
    expect(r.notified()).toBe(1);
    const ready = r.poller.trail('t1');
    expect(ready).toMatchObject({ kind: 'ready', readAtMs: NOW });
    expect(r.poller.trail('t1')).toBe(ready);
    expect(JSON.stringify(ready)).not.toContain(SECRET);

    r.state.now += AGENT_TRAIL_INTERVAL_MS - 1;
    r.tick();
    expect(r.calls).toHaveLength(1);
    r.state.now += 1;
    r.tick();
    await r.settle();
    expect(r.calls).toHaveLength(2);
    expect(r.calls[1]?.args[0]).toMatch(/^100,[1-9]\d*:\d+:\d+:(?:\d+|-):\d+:\d+,0:0:-:-:\d+:0$/);
    r.poller.want([]);
    r.state.now += AGENT_TRAIL_INTERVAL_MS;
    r.tick();
    expect(r.calls).toHaveLength(2);
  });

  test('runs one process per machine for at most eight agents, the rest next', async () => {
    const addresses = Array.from({ length: 11 }, (_, i) => `t${i + 1}`);
    const r = rig([
      ...addresses.map((address, i) => agentTerminal(address, 300 + i)),
      agentTerminal('far/t1', 900),
    ]);
    r.poller.want([...addresses, 'far/t1']);
    r.tick();
    r.tick();
    await r.settle();
    expect(r.calls.map((c) => [c.on, c.args.length])).toEqual([
      [null, 8],
      ['far', 1],
    ]);
    r.tick();
    await r.settle();
    expect(r.calls[2]?.args).toHaveLength(3);
    // No record of theirs exists: not reported, never zero.
    expect(r.poller.trail('t1')).toEqual({ kind: 'not-reported' });
  });

  test('an agent that ended, or whose machine is away, is no longer waited for and keeps its past', async () => {
    const terminals = [agentTerminal('t1', 100)];
    const r = rig(terminals);
    r.m.claude(100, [claudeAnswer(NOW - MINUTE, { id: 'a' })]);
    r.state.machines = [{ name: 'box', layout: 'loading' }];
    r.poller.want(['t1', 'box/t1']);
    r.tick();
    await r.settle();
    const ready = r.poller.trail('t1');
    if (ready.kind !== 'ready') throw new Error('the record is there');
    // A machine that still loads may yet have it.
    expect(r.poller.trail('box/t1')).toEqual({ kind: 'waiting' });

    terminals.pop();
    r.state.machines = [{ name: 'box', layout: 'unavailable' }];
    r.state.now += AGENT_TRAIL_INTERVAL_MS;
    const before = r.notified();
    r.tick();
    expect(r.poller.trail('box/t1')).toEqual({ kind: 'failed', last: null });
    expect(r.poller.trail('t1')).toEqual({ kind: 'failed', last: ready.trail });
    expect(r.notified()).toBe(before + 1);
    r.state.now += AGENT_TRAIL_INTERVAL_MS;
    r.tick();
    expect(r.notified()).toBe(before + 1);

    terminals.push(agentTerminal('t1', 100));
    r.state.now += AGENT_TRAIL_INTERVAL_MS;
    r.tick();
    await r.settle();
    expect(r.poller.trail('t1').kind).toBe('ready');
  });

  test('a record without a single time was read, and holds no value', async () => {
    const r = rig([agentTerminal('t1', 100)]);
    r.m.claude(100, [line({ type: 'summary' })]);
    r.poller.want(['t1']);
    r.tick();
    await r.settle();
    const state = r.poller.trail('t1');
    if (state.kind !== 'ready') throw new Error('the record was read');
    expect(state.trail.context.atMs).toHaveLength(0);
    expect(state.trail.buckets).toEqual([]);
  });

  test('drops a run that comes back after the switch went off or its agent left the view', async () => {
    const r = rig([agentTerminal('t1', 100)]);
    r.m.claude(100, [claudeAnswer(NOW - MINUTE, { id: 'a' })]);
    const real = r.state.exec;
    let release = () => {};
    r.state.exec = (args) =>
      new Promise((resolve) => {
        release = () => resolve(real(args));
      });
    r.poller.want(['t1']);
    r.tick();
    // The process starts after the terminal's details are resolved.
    while (r.calls.length === 0) await Promise.resolve();
    r.state.enabled = false;
    r.poller.reset();
    // Switched on again while that process still runs: no second one beside it.
    r.state.enabled = true;
    r.tick();
    expect(r.calls).toHaveLength(1);
    r.state.enabled = false;
    release();
    await r.settle();
    r.state.enabled = true;
    expect(r.poller.trail('t1')).toEqual({ kind: 'waiting' });

    r.tick();
    while (r.calls.length === 1) await Promise.resolve();
    r.poller.want([]);
    release();
    await r.settle();
    expect(r.poller.trail('t1')).toEqual({ kind: 'waiting' });
    expect(r.notified()).toBe(0);
  });

  test('asks the saved switch before each start, since another window may have turned it off', async () => {
    const r = rig([agentTerminal('t1', 100)]);
    r.m.claude(100, [claudeAnswer(NOW - MINUTE, { id: 'a' })]);
    r.state.saved = false;
    r.poller.want(['t1']);
    r.tick();
    await r.settle();
    r.tick();
    await r.settle();
    expect(r.calls).toHaveLength(0);
    // Once known here, switching on again starts at once.
    r.state.enabled = false;
    r.tick();
    r.state.enabled = r.state.saved = true;
    r.tick();
    await r.settle();
    expect(r.calls).toHaveLength(1);
  });

  test('starts nothing when the window was hidden while the start was prepared', async () => {
    const r = rig([agentTerminal('t1', 100)]);
    r.m.claude(100, [claudeAnswer(NOW - MINUTE, { id: 'a' })]);
    r.poller.want(['t1']);
    r.tick();
    r.state.visible = false;
    await r.settle();
    expect(r.calls).toHaveLength(0);
    r.state.visible = true;
    r.tick();
    await r.settle();
    expect(r.calls).toHaveLength(1);
  });

  test('waits its turn after a script error, and tells a run out of time from a missing shell', async () => {
    const r = rig([agentTerminal('t1', 100), agentTerminal('far/t2', 200)]);
    r.poller.want(['t1']);
    r.state.exec = () => Promise.resolve({ code: 1, stdout: '', stderr: SECRET });
    for (let i = 0; i < 20; i += 1) {
      r.tick();
      await r.settle();
      r.state.now += 1000;
    }
    expect(r.calls).toHaveLength(1);
    expect(r.poller.trail('t1')).toEqual({ kind: 'failed', last: null });

    r.poller.want(['far/t2']);
    r.state.exec = () => {
      r.state.now += 20_000;
      return Promise.reject(new Error('timed out'));
    };
    r.tick();
    await r.settle();
    expect(r.calls[1]?.on).toBe('far');
    expect(r.poller.trail('far/t2')).toEqual({ kind: 'failed', last: null });
    r.state.exec = () => Promise.reject(new Error('sh: not found'));
    r.state.now += AGENT_TRAIL_INTERVAL_MS;
    r.tick();
    await r.settle();
    expect(r.poller.trail('far/t2')).toEqual({ kind: 'not-reported' });
  });

  test('names a process once, and does not look at every tick for an agent that is gone', async () => {
    const r = rig([agentTerminal('t1', 100), agentTerminal('t2', 100)]);
    r.m.claude(
      100,
      Array.from({ length: 20 }, (_, i) => claudeAnswer(NOW - HOUR + i, { id: `r${i}`, out: 1 })),
    );
    r.poller.want(['t1']);
    r.tick();
    await r.settle();
    r.poller.want(['t1', 't2']);
    r.state.now += AGENT_TRAIL_INTERVAL_MS;
    r.tick();
    await r.settle();
    expect(r.calls[1]?.args).toEqual(['100']);
    for (const address of ['t1', 't2']) {
      const state = r.poller.trail(address);
      expect(state.kind === 'ready' ? sumOf(state.trail, 'written') : null).toBe(20);
    }

    r.poller.want(['gone']);
    const looks = r.looks();
    for (let i = 0; i < 10; i += 1) {
      r.tick();
      r.state.now += 100;
    }
    expect(r.looks()).toBe(looks + 1);
  });

  test('keeps the last trail when a later run fails', async () => {
    const r = rig([agentTerminal('t1', 100)]);
    r.m.claude(100, [claudeAnswer(NOW - MINUTE, { id: 'a' })]);
    r.poller.want(['t1']);
    r.tick();
    await r.settle();
    const ready = r.poller.trail('t1');
    r.state.exec = () => Promise.reject(new Error('unreachable'));
    r.state.now += AGENT_TRAIL_INTERVAL_MS;
    r.tick();
    await r.settle();
    expect(r.poller.trail('t1')).toEqual({
      kind: 'failed',
      last: ready.kind === 'ready' ? ready.trail : null,
    });
  });
});

describe('sub-agents of a Claude Code session in files of their own', () => {
  const side = (atMs: number, a: Answer) => claudeAnswer(atMs, { ...a, sidechain: true });
  const helperSum = (trail: AgentTrail, part: 'written' | 'readNew' | 'readCached' | 'toolCalls') =>
    trail.buckets.reduce((sum, bucket) => sum + (bucket.helpers?.[part] ?? 0), 0);

  test('count in the past of their parent, finished or not, with their part told apart', () => {
    const m = machine();
    m.claude(100, [
      claudeAnswer(NOW - 9 * HOUR, { id: 'a', out: 100, input: 5, cached: 10, tool: 't1' }),
      claudeAnswer(NOW - MINUTE, { id: 'b', out: 200, input: 6, cached: 20 }),
    ]);
    m.helper(
      'session-100',
      'finished',
      [side(NOW - 8 * HOUR, { id: 'h1', out: 1000, input: 7, cached: 30, tool: 't2' })],
      NOW - 8 * HOUR,
    );
    // Not marked by the program: the folder alone says that these are helpers.
    m.helper(
      'session-100',
      'at-work',
      [
        claudeReset(NOW - 3 * MINUTE),
        claudeAnswer(NOW - 2 * MINUTE, { id: 'h2', out: 2000, input: 8, cached: 40, tool: 't3' }),
      ],
      NOW - 2 * MINUTE,
    );
    m.helper('session-other', 'stranger', [side(NOW - HOUR, { id: 'x', out: 9 })], NOW);
    const { trail, stdout } = read(m, 100, NOW);
    expectOnlyNumbers(stdout, m);
    expect(sumOf(trail, 'written')).toBe(3300);
    expect(sumOf(trail, 'readNew')).toBe(26);
    expect(sumOf(trail, 'readCached')).toBe(100);
    expect(sumOf(trail, 'toolCalls')).toBe(3);
    expect(helperSum(trail, 'written')).toBe(3000);
    expect(helperSum(trail, 'readNew')).toBe(15);
    expect(helperSum(trail, 'readCached')).toBe(70);
    expect(helperSum(trail, 'toolCalls')).toBe(2);
    expect(trail.buckets[0]?.helpers).toBeUndefined();
    expect(Array.from(trail.context.used)).toEqual([15, 26]);
    expect(trail.resets).toEqual([]);
    expect(trail.helpersFromMs).toBeUndefined();
  });

  test('a hundred agree with a separate count and stay one short line between runs', () => {
    const m = machine();
    m.claude(100, [claudeAnswer(NOW - 9 * HOUR, { id: 'a', out: 1 })]);
    let written = 0;
    for (let i = 0; i < 100; i += 1) {
      const lines: string[] = [];
      for (let n = 0; n < 20; n += 1) {
        const out = 1 + ((i * 31 + n * 17) % 400);
        written += out;
        lines.push(side(NOW - 8 * HOUR + i * 4 * MINUTE + n * 1000, { id: `h${i}-${n}`, out }));
      }
      m.helper('session-100', String(i), lines, NOW - 8 * HOUR + i * 4 * MINUTE + 20_000);
    }
    const { trail, stdout, files } = read(m, 100, NOW);
    expect(helperSum(trail, 'written')).toBe(written);
    expect(sumOf(trail, 'written')).toBe(written + 1);
    expect(stdout.split('\n').filter((row) => row.startsWith('F '))).toHaveLength(2);
    expect(stdout.length).toBeLessThan(8000);
    expect(trailArgument(100, files.values()).length).toBeLessThan(150);
  });

  test('run after run equals one fresh reading while helpers come, grow, and finish', () => {
    const m = machine();
    const start = NOW - 3 * HOUR;
    const own = m.claude(100, [claudeAnswer(start, { id: 'own', out: 1 })]);
    let files: TrailFiles = new Map();
    let reopened = 0;
    const saved = new Map<string, string>();
    for (let step = 1; step <= 30; step += 1) {
      const at = start + step * 5 * MINUTE;
      if (step % 3 === 0)
        appendFileSync(own, claudeAnswer(at - 1000, { id: `o${step}`, out: step }));
      // Helper k works from step 2k to 2k + 5; one answer spans two runs.
      for (let k = 0; k < 14; k += 1) {
        if (step < 2 * k || step > 2 * k + 5) continue;
        const span = { id: `h${k}-${step}`, out: 10 * step + k, tool: `t${k}-${step}` };
        const lines = [
          side(at - 1000, { id: `h${k}-${step - 1}`, out: 10 * (step - 1) + k + 100 }),
          side(at - 500, span),
        ];
        const path = m.helper('session-100', `${k}`, [], at);
        const before = saved.get(path) ?? '';
        saved.set(path, before + lines.join(''));
        writeFileSync(path, saved.get(path) ?? '');
        utimesSync(path, at / 1000, at / 1000);
      }
      const next = read(m, 100, at, files);
      files = next.files;
      if (next.helpersAnew) reopened += 1;
      const fresh = read(m, 100, at);
      for (const part of ['written', 'readNew', 'readCached', 'toolCalls'] as const) {
        expect(sumOf(next.trail, part)).toBe(sumOf(fresh.trail, part));
        expect(helperSum(next.trail, part)).toBe(helperSum(fresh.trail, part));
      }
      expect(next.trail.buckets).toEqual(fresh.trail.buckets);
    }
    expect(reopened).toBe(1);
  });

  test('opens a file again only when it changed', () => {
    const m = machine();
    m.claude(100, [claudeAnswer(NOW - 9 * HOUR, { id: 'a', out: 1 })]);
    const path = m.helper(
      'session-100',
      'done',
      [side(NOW - HOUR, { id: 'h', out: 5 })],
      NOW - HOUR,
    );
    const first = read(m, 100, NOW);
    // One that cannot be opened would be told as left out.
    chmodSync(path, 0);
    const second = read(m, 100, NOW + 5 * MINUTE, first.files);
    expect(second.trail.helpersFromMs).toBeUndefined();
    expect(helperSum(second.trail, 'written')).toBe(5);
    expect(read(m, 100, NOW).trail.helpersFromMs).toBe(NOW - HOUR);
  });

  test('an answer repeated from the parent or another helper counts once, in later runs too', () => {
    const m = machine();
    const shared = [
      { id: 'a', out: 100, tool: 't1' },
      { id: 'b', out: 200, tool: 't2' },
    ];
    m.claude(100, [
      claudeAnswer(NOW - HOUR, shared[0] as Answer),
      claudeAnswer(NOW - 10 * MINUTE, shared[1] as Answer),
      // More than the script reads again for the parent's own sake.
      ...Array.from({ length: 12 }, (_, i) =>
        claudeAnswer(NOW - 9 * MINUTE + i * 1000, { id: `n${i}`, out: 0 }),
      ),
    ]);
    const first = read(m, 100, NOW);
    const withoutHelpers = new Map([...first.files].filter(([id]) => id !== '0:0'));
    const forked = [
      side(NOW - HOUR, shared[0] as Answer),
      side(NOW - 10 * MINUTE, shared[1] as Answer),
      side(NOW + MINUTE, { id: 'h', out: 7 }),
    ];
    m.helper('session-100', 'one', forked, NOW + MINUTE);
    m.helper('session-100', 'two', forked, NOW + MINUTE);
    for (const known of [first.files, withoutHelpers, undefined]) {
      const { trail } = read(m, 100, NOW + 2 * MINUTE, known);
      expect(sumOf(trail, 'written')).toBe(307);
      expect(sumOf(trail, 'toolCalls')).toBe(2);
      expect(helperSum(trail, 'written')).toBe(7);
    }
  });

  test('a damaged one costs its damaged lines, and a new process finds them all again', () => {
    const m = machine();
    const own = [claudeAnswer(NOW - HOUR, { id: 'a', out: 1 })];
    m.claude(100, own, 'kept');
    m.helper(
      'kept',
      'bad',
      ['{"usage":\n[1]\n\0\n', side(NOW - MINUTE, { id: 'h', out: 5 }), '{"message":{"usage"'],
      NOW,
    );
    const before = read(m, 100, NOW).trail;
    expect(helperSum(before, 'written')).toBe(5);
    m.claude(300, own, 'kept');
    expect(read(m, 300, NOW).trail).toEqual(before);
  });

  test('reads all that was added, however much, and keeps unnamed answers of two files apart', () => {
    const m = machine();
    m.claude(100, [claudeAnswer(NOW - HOUR, { id: 'a', out: 1 })]);
    const first = read(m, 100, NOW);
    const at = NOW + 4 * MINUTE;
    const filler = line({ type: 'user', timestamp: iso(at - 1000), text: 'x'.repeat(5_000_000) });
    const unnamed = (out: number) => side(at - 2000, { id: '', out });
    m.helper('session-100', 'one', [unnamed(5), filler, side(at, { id: 'h', out: 7 })], at);
    m.helper('session-100', 'two', [unnamed(6)], at);
    expect(helperSum(read(m, 100, at, first.files).trail, 'written')).toBe(18);
  });

  test('another session in the same terminal drops the helpers of the last one', () => {
    const m = machine();
    m.claude(100, [claudeAnswer(NOW - HOUR, { id: 'a', out: 1 })], 'first');
    m.helper('first', 'x', [side(NOW - HOUR, { id: 'h', out: 50 })], NOW - HOUR);
    const first = read(m, 100, NOW);
    m.claude(100, [claudeAnswer(NOW - HOUR, { id: 'c', out: 2 })], 'second');
    m.helper('second', 'y', [side(NOW - HOUR, { id: 'i', out: 60 })], NOW - HOUR);
    const second = read(m, 100, NOW, first.files);
    expect(second.helpersAnew).toBe(true);
    expect(sumOf(second.trail, 'written')).toBe(62);
  });

  test('says up to when helpers were left out once the time ran out', () => {
    const m = machine();
    m.claude(100, [claudeAnswer(NOW - 9 * HOUR, { id: 'a', out: 1 })]);
    m.helper('session-100', 'old', [side(NOW - 5 * HOUR, { id: 'h1', out: 5 })], NOW - 5 * HOUR);
    m.helper('session-100', 'new', [side(NOW - HOUR, { id: 'h2', out: 6 })], NOW - HOUR);
    const cut = read(m, 100, NOW, undefined, 0);
    expect(cut.trail.helpersFromMs).toBe(NOW - HOUR);
    expect(helperSum(cut.trail, 'written')).toBe(0);
    // Read in time later on, the older hole stays told.
    m.helper('session-100', 'later', [side(NOW, { id: 'h3', out: 7 })], NOW);
    const next = read(m, 100, NOW + MINUTE, cut.files);
    expect(next.trail.helpersFromMs).toBe(NOW - HOUR);
    expect(helperSum(next.trail, 'written')).toBe(7);
  });
});

describe('pull requests a session is linked to', () => {
  const KNOWN = ['acme/engine', 'acme/site'];
  const answer = (atMs: number, id: string) => claudeAnswer(atMs, { id });
  const at = (minutes: number) => NOW - minutes * MINUTE;

  test('says position, number, and first time of known ones, and only counts the others', () => {
    const m = machine();
    m.claude(100, [
      answer(at(60), 'a'),
      prLink(at(50), 'Acme/Site', 12),
      prLink(at(55), 'acme/site', 12),
      prLink(at(40), 'acme/engine', 7),
      prLink(at(30), `${SECRET}/one`, 3),
      prLink(at(29), `${SECRET}/ONE`, 3),
      prLink(at(28), `${SECRET}/one`, 4),
      answer(at(10), 'b'),
    ]);
    const { trail, stdout } = read(m, 100, NOW, new Map(), undefined, KNOWN);
    expect(trail.pullRequests).toEqual({
      links: [
        { repository: 'acme/site', number: 12, firstMs: at(55) },
        { repository: 'acme/engine', number: 7, firstMs: at(40) },
      ],
      elsewhere: 2,
      atLeast: false,
    });
    for (const row of stdout.trimEnd().split('\n')) expect(row).toMatch(/^[CFNW] [0-9:,\- ]+$/);
  });

  test('tells none yet from a program that notes none', () => {
    const m = machine();
    m.claude(100, [answer(at(60), 'a')]);
    m.codex(200, 'own', [codexMeta(at(60)), prLink(at(50), 'acme/site', 1)]);
    expect(read(m, 100, NOW, new Map(), undefined, KNOWN).trail.pullRequests).toEqual({
      links: [],
      elsewhere: 0,
      atLeast: false,
    });
    expect(read(m, 200, NOW, new Map(), undefined, KNOWN).trail.pullRequests).toBeNull();
  });

  test('skips a line with a missing or odd field, and words that only look like one', () => {
    const m = machine();
    m.claude(100, [
      answer(at(60), 'a'),
      prLink(at(50), 'acme/site', '12'),
      prLink(at(50), 'acme/site', 0),
      prLink(at(50), 'acme/site', 1.5),
      prLink(at(50), 'acme/site', true),
      prLink(at(50), 'acme/site', undefined),
      prLink(at(50), undefined, 5),
      prLink(at(50), ['acme/site'], 5),
      prLink(at(50), 'acme/site', 5, { timestamp: undefined }),
      prLink(at(50), 'acme/site', 5, { timestamp: SECRET }),
      line({ type: 'user', timestamp: iso(at(50)), message: prLink(at(50), 'acme/site', 5) }),
      `${prLink(at(50), 'acme/site', 5).slice(0, 60)}\n`,
      prLink(at(45), 'acme/site', 6),
      claudeAnswer(at(10), { id: 'b', out: 70 }),
    ]);
    const { trail } = read(m, 100, NOW, new Map(), undefined, KNOWN);
    expect(trail.pullRequests).toEqual({
      links: [{ repository: 'acme/site', number: 6, firstMs: at(45) }],
      elsewhere: 0,
      atLeast: false,
    });
    expect(sumOf(trail, 'written')).toBe(75);
  });

  /** A record whose older lines, links among them, lie before the place the next run starts. */
  const long = (from: number) => [
    prLink(at(from), 'acme/site', 12),
    prLink(at(from), `${SECRET}/one`, 3),
    ...Array.from({ length: 30 }, (_, i) => answer(at(from - 1 - i), `${from}-${i}`)),
  ];

  test('counts each once over several runs, and judges all of them by the list of the run', () => {
    const m = machine();
    const path = m.claude(100, long(200));
    const first = read(m, 100, NOW, new Map(), undefined, KNOWN);
    expect([...first.files.values()][0]?.offset).toBeGreaterThan(1000);
    appendFileSync(path, prLink(at(20), 'acme/site', 12) + prLink(at(19), `${SECRET}/one`, 3));
    appendFileSync(path, prLink(at(18), 'acme/tools', 9));
    const second = read(m, 100, NOW, first.files, undefined, KNOWN);
    expect(second.anew).toEqual([false]);
    expect(second.trail.pullRequests).toEqual({
      links: [{ repository: 'acme/site', number: 12, firstMs: at(200) }],
      elsewhere: 2,
      atLeast: false,
    });
    // Another list, in another order: nothing of the last run's positions is left.
    const third = read(m, 100, NOW, second.files, undefined, ['acme/tools', 'acme/engine']);
    expect(third.anew).toEqual([false]);
    expect(third.trail.pullRequests).toEqual({
      links: [{ repository: 'acme/tools', number: 9, firstMs: at(18) }],
      elsewhere: 2,
      atLeast: false,
    });
    expect(third.trail.buckets).toEqual(first.trail.buckets);
    expect(read(m, 100, NOW, third.files).trail.pullRequests).toMatchObject({
      links: [],
      elsewhere: 3,
    });
  });

  test('drops the places of links with the record they belong to', () => {
    const m = machine();
    const path = m.claude(100, long(200));
    const { files } = read(m, 100, NOW, new Map(), undefined, KNOWN);
    writeFileSync(path, [answer(at(90), 'x'), prLink(at(80), 'acme/engine', 1)].join(''));
    const cut = read(m, 100, NOW, files, undefined, KNOWN);
    expect(cut.anew).toEqual([true]);
    expect(cut.trail.pullRequests).toMatchObject({
      links: [{ repository: 'acme/engine', number: 1, firstMs: at(80) }],
      elsewhere: 0,
    });
  });

  test('reads the record anew when a place is not in it or holds no whole link line', () => {
    const m = machine();
    const path = m.claude(100, long(200));
    const { files, trail } = read(m, 100, NOW, new Map(), undefined, KNOWN);
    const own = [...files.values()][0];
    if (own === undefined) throw new Error('no record');
    const [first = 0, second = 0] = own.linkOffsets;
    const wrong = [first + 1, second - 1, own.size, own.size * 9, own.offset];
    for (const place of [...wrong, 2 ** 53 - 1]) {
      const moved = new Map([[own.id, { ...own, linkOffsets: [first, place] }]]);
      const again = read(m, 100, NOW, moved, undefined, KNOWN);
      expect(again.anew).toEqual([true]);
      expect(again.trail.pullRequests).toEqual(trail.pullRequests);
      expect(again.trail.buckets).toEqual(trail.buckets);
    }
    // The end of a line that reads as a link line by itself is not one either.
    writeFileSync(path, `x${long(200).join('')}`);
    const joined = read(m, 100, NOW, new Map(), undefined, KNOWN);
    const [other] = joined.files.values();
    if (other === undefined) throw new Error('no record');
    const inside = new Map([[other.id, { ...other, linkOffsets: [1, ...other.linkOffsets] }]]);
    expect(read(m, 100, NOW, inside, undefined, KNOWN)).toMatchObject({
      anew: [true],
      trail: { pullRequests: joined.trail.pullRequests },
    });
    writeFileSync(path, long(200).join(''));
    // Something that is no number is not used either, nor is what stands beside it.
    const argument = trailArgument(100, [own]);
    for (const odd of ['-', '-5', '1e3', 'x', '']) {
      const [file] = parseTrailStdout(m.trail([`${argument}:${odd}`], NOW)).files.get(100) ?? [];
      expect(file).toMatchObject({ anew: true, pullRequests: { elsewhere: 2 } });
    }
    // The same length and the same times, but one link became something else.
    const damaged = long(200).join('').replace('pr-link', 'pr-kink');
    writeFileSync(path, damaged);
    const changed = read(m, 100, NOW, files, undefined, KNOWN);
    expect(changed.anew).toEqual([true]);
    expect(changed.trail.pullRequests).toMatchObject({ links: [], elsewhere: 1 });
  });

  test('says "at least" above the ceiling, now and in every later run', () => {
    const m = machine();
    const count = AGENT_TRAIL_MAX_LINKS + 1;
    const links = Array.from({ length: count }, (_, i) =>
      prLink(NOW - 5 * HOUR + i * 1000, i % 2 ? 'acme/site' : SECRET, i + 1),
    );
    const answers = Array.from({ length: 30 }, (_, i) => answer(at(100 - i), `r${i}`));
    const path = m.claude(100, [answer(at(400), 'a'), ...links, ...answers]);
    let last = read(m, 100, NOW, new Map(), undefined, KNOWN);
    expect(last.trail.pullRequests).toMatchObject({ atLeast: true, elsewhere: 250 });
    expect(last.trail.pullRequests?.links).toHaveLength(250);
    expect([...last.files.values()][0]?.linkOffsets).toHaveLength(AGENT_TRAIL_MAX_LINKS);
    for (const id of ['x', 'y']) {
      appendFileSync(path, answer(at(5), id));
      const next = read(m, 100, NOW, last.files, undefined, KNOWN);
      // Only what was added is read: the links themselves lie before that.
      expect(next.anew).toEqual([false]);
      expect(next.trail.pullRequests).toEqual(last.trail.pullRequests);
      last = next;
    }
  });

  test('says "at least" when the record was not read back to its start, until it was', () => {
    const m = machine();
    // Several pieces of 4 MB; the first one read holds the newer link.
    const filler = Array.from({ length: 120 }, (_, i) =>
      line({ type: 'user', timestamp: iso(at(300 - i)), message: 'x'.repeat(100_000) }),
    );
    const newest = Array.from({ length: 30 }, (_, i) => answer(at(100 - i), `r${i}`));
    const path = m.claude(100, [
      answer(at(400), 'a'),
      prLink(at(399), 'acme/site', 1),
      ...filler,
      prLink(at(110), 'acme/site', 2),
      ...newest,
    ]);
    const cut = read(m, 100, NOW, new Map(), 0, KNOWN);
    const partly = {
      links: [{ repository: 'acme/site', number: 2, firstMs: at(110) }],
      elsewhere: 0,
      atLeast: true,
    };
    expect(cut.trail.pullRequests).toEqual(partly);
    appendFileSync(path, answer(at(5), 'x'));
    const next = read(m, 100, NOW, cut.files, undefined, KNOWN);
    expect(next.anew).toEqual([false]);
    expect(next.trail.pullRequests).toEqual(partly);
    const whole = read(m, 100, NOW, new Map(), undefined, KNOWN);
    expect(whole.trail.pullRequests).toMatchObject({ atLeast: false, elsewhere: 0 });
    expect(whole.trail.pullRequests?.links).toHaveLength(2);
  });

  test('says "at least" for a record older than the trail reaches', () => {
    const m = machine();
    const old = NOW - AGENT_TRAIL_MAX_SPAN_MS - HOUR;
    m.claude(100, [answer(old, 'a'), prLink(old, 'acme/site', 1), answer(at(5), 'b')]);
    expect(read(m, 100, NOW, new Map(), undefined, KNOWN).trail.pullRequests).toEqual({
      links: [],
      elsewhere: 0,
      atLeast: true,
    });
  });

  test('takes any name for a name and nothing else', () => {
    const m = machine();
    const trap = join(m.home, 'trap');
    const odd = [
      `"; touch ${trap}; "`,
      `$(touch ${trap})`,
      `\`touch ${trap}\``,
      `'; touch ${trap}; '`,
      `\nPY\ntouch ${trap}\n`,
      `__import__("os").system("touch ${trap}")`,
      '--help',
      '100,1:2:3:4:5:6',
      ']',
      '["acme/site"]',
      '\\',
      'a\u0000b',
      '\ud800',
      'caf\u00e9/\u{1f680}',
      'CAF\u00c9/\u0130\u212a',
      '',
      '%s{0}*?~',
    ];
    const names = [...odd, 'acme/site'];
    m.claude(100, [
      answer(at(60), 'a'),
      ...names.map((name, i) => prLink(at(50 - i), name, i + 1)),
    ]);
    const { trail, stdout } = read(m, 100, NOW, new Map(), undefined, names);
    // An empty name is an odd field, not a repository; half a character is no name of the list.
    const expected = names.flatMap((repository, i) =>
      repository === '' || repository === '\ud800'
        ? []
        : [{ repository, number: i + 1, firstMs: at(50 - i) }],
    );
    expect(trail.pullRequests).toEqual({ links: expected, elsewhere: 1, atLeast: false });
    expect(stdout.split('\n').filter((row) => row !== '')).toHaveLength(3);
    expect(existsSync(trap)).toBe(false);
    // A list that is not one costs the names, not the reading.
    for (const broken of ['r', 'r,', `r,${SALT}`, `r,${SALT},,`, `${SALT},acme/site`]) {
      const files = parseTrailStdout(m.trail(['100', broken], NOW), names).files.get(100);
      expect(files?.[0]?.pullRequests).toMatchObject({ links: [], elsewhere: names.length - 1 });
    }
  });

  test('reads each answer by the list of its own request while another is under way', async () => {
    const r = rig([agentTerminal('t1', 100), agentTerminal('far/t2', 200)]);
    r.m.claude(100, [answer(at(60), 'a'), prLink(at(50), 'acme/engine', 1)]);
    r.m.claude(200, [answer(at(60), 'b'), prLink(at(50), 'acme/site', 2)]);
    const real = r.state.exec;
    const held: (() => void)[] = [];
    r.state.exec = (args) =>
      new Promise((resolve) => {
        const result = real(args);
        held.push(() => resolve(result));
      });
    r.state.repositories = ['acme/engine', 'acme/site'];
    r.poller.want(['t1']);
    r.tick();
    while (held.length < 1) await Promise.resolve();
    // One came and stands first now; the second machine is asked with the new list.
    r.state.repositories = ['acme/another', 'acme/engine', 'acme/site'];
    r.poller.want(['t1', 'far/t2']);
    r.tick();
    while (held.length < 2) await Promise.resolve();
    held[1]?.();
    held[0]?.();
    await r.settle();
    const links = (address: string) => {
      const state = r.poller.trail(address);
      return state.kind === 'ready' ? state.trail.pullRequests?.links : undefined;
    };
    expect(links('t1')).toEqual([{ repository: 'acme/engine', number: 1, firstMs: at(50) }]);
    expect(links('far/t2')).toEqual([{ repository: 'acme/site', number: 2, firstMs: at(50) }]);
  });

  test('judges links again soon after the list changed, and only where there are some', async () => {
    const r = rig([agentTerminal('t1', 100), agentTerminal('t2', 200)]);
    r.m.claude(100, [answer(at(60), 'a'), prLink(at(50), 'acme/site', 1)]);
    r.m.claude(200, [answer(at(60), 'b')]);
    r.poller.want(['t1', 't2']);
    r.tick();
    await r.settle();
    expect(r.calls[0]?.args).toHaveLength(2);
    expect(r.poller.trail('t1')).toMatchObject({
      trail: { pullRequests: { links: [], elsewhere: 1 } },
    });
    r.state.repositories = ['acme/site'];
    r.state.now += AGENT_TRAIL_LIST_CHANGED_MS - 1;
    r.tick();
    expect(r.calls).toHaveLength(1);
    r.state.now += 1;
    r.tick();
    await r.settle();
    expect(r.calls).toHaveLength(2);
    expect(r.calls[1]?.args).toEqual([
      expect.stringMatching(/^100,/),
      expect.stringMatching(/^r,[0-9a-f]{32},[0-9a-f]{16}$/),
    ]);
    expect(r.poller.trail('t1')).toMatchObject({
      trail: { pullRequests: { links: [{ repository: 'acme/site', number: 1 }], elsewhere: 0 } },
    });
    r.state.now += AGENT_TRAIL_LIST_CHANGED_MS;
    r.tick();
    await r.settle();
    expect(r.calls).toHaveLength(2);
  });

  test('names no repository in an argument, and tells every window its own digests', async () => {
    const names = ['acme/engine', 'Acme/Site', 'harbor-lab/tide'];
    const lists: string[] = [];
    for (let window = 0; window < 2; window += 1) {
      const r = rig([agentTerminal('t1', 100)]);
      r.m.claude(100, [answer(at(60), 'a'), prLink(at(50), 'acme/SITE', 1)]);
      r.poller.want(['t1']);
      for (const repositories of [names, [...names]]) {
        r.state.repositories = repositories;
        r.tick();
        await r.settle();
        r.state.now += AGENT_TRAIL_INTERVAL_MS;
      }
      expect(r.poller.trail('t1')).toMatchObject({
        trail: { pullRequests: { links: [{ repository: 'Acme/Site', number: 1 }], elsewhere: 0 } },
      });
      const said = r.calls.map(({ args }) => args.join(' ').toLowerCase());
      expect(said).toHaveLength(2);
      for (const part of names.flatMap((name) => name.toLowerCase().split('/'))) {
        for (const args of said) expect(args).not.toContain(part);
      }
      lists.push(...r.calls.map(({ args }) => args.at(-1) ?? ''));
    }
    // The same within a window, and nothing in common between two but the tag.
    expect(lists[1]).toBe(lists[0] ?? '');
    expect(lists[3]).toBe(lists[2] ?? '');
    const other = new Set(lists[2]?.split(','));
    expect(lists[0]?.split(',').filter((field) => other.has(field))).toEqual(['r']);
  });

  test('sends no more names than the script is sure to take', async () => {
    const r = rig([agentTerminal('t1', 100)]);
    r.m.claude(100, [answer(at(60), 'a'), prLink(at(50), 'acme/r7', 1)]);
    const many = Array.from({ length: 5000 }, (_, i) => `acme/r${i}`);
    r.state.repositories = many;
    r.poller.want(['t1']);
    r.tick();
    await r.settle();
    const sent = r.calls[0]?.args[1] ?? '';
    expect(sent.length).toBeLessThan(10_000);
    // Behind the tag and the salt.
    expect(sent.split(',')).toHaveLength(502);
    expect(r.poller.trail('t1')).toMatchObject({
      trail: { pullRequests: { links: [{ repository: 'acme/r7', number: 1 }], elsewhere: 0 } },
    });
  });
});
