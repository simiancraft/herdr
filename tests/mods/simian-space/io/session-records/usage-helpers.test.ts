import { afterEach, describe, expect, test } from 'bun:test';
import {
  appendFileSync,
  chmodSync,
  mkdirSync,
  mkdtempSync,
  rmSync,
  symlinkSync,
  utimesSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  type ParsedPidUsageRecord,
  parseAgentUsageStdout,
  projectBodyUsageOverlay,
} from '../../../../../src/mods/simian-space/io/session-records/usage-parse.ts';
import { AGENT_USAGE_SH_SCRIPT } from '../../../../../src/mods/simian-space/io/session-records/usage-script.ts';
import {
  rateWords,
  usageSummary,
  usageText,
} from '../../../../../src/mods/simian-space/model/format/usage.ts';
import { buildLiveSnapshot } from '../../../../../src/mods/simian-space/model/live/snapshot.ts';
import type { RawTerminal } from '../../../../../src/mods/simian-space/model/types.ts';
import { importMod, installKitStandin } from '../../kit-standin.ts';

await installKitStandin();
const { AtlasPositions } = await importMod<
  typeof import('../../../../../src/mods/simian-space/views/atlas/positions.ts')
>('views/atlas/positions.ts');

const NOW = Date.parse('2026-12-31T06:00:00.000Z');
const SECRET = 'SECRET_WORDS';
const roots: string[] = [];

afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
});

interface Tokens {
  readonly out: number;
  readonly fresh: number;
  readonly cached: number;
}

/** One answer as Claude Code writes it: a line per part, each with the counts so far. */
function answer(id: string, secondsAgo: number, tokens: Tokens, extra: object = {}): string {
  const line = (out: number) =>
    JSON.stringify({
      timestamp: new Date(NOW - secondsAgo * 1000).toISOString(),
      requestId: id,
      type: 'assistant',
      ...extra,
      message: {
        content: SECRET,
        usage: {
          input_tokens: 2,
          cache_creation_input_tokens: tokens.fresh - 2,
          cache_read_input_tokens: tokens.cached,
          output_tokens: out,
        },
      },
    });
  return `${line(1)}\n${line(tokens.out)}\n`;
}

const side = { isSidechain: true, agentId: `${SECRET}-id` };

function machine() {
  const root = mkdtempSync(join(tmpdir(), 'simian-usage-helpers-'));
  roots.push(root);
  const claude = join(root, 'home', '.claude');
  const project = join(claude, 'projects', `${SECRET}-project`);
  mkdirSync(join(claude, 'sessions'), { recursive: true });
  mkdirSync(project, { recursive: true });
  const proc = join(root, 'proc');
  const stat = (pid: number, ppid = 1) => {
    mkdirSync(join(proc, String(pid), 'fd'), { recursive: true });
    const rest = ['S', ppid, ...Array.from({ length: 17 }, () => 0), pid * 10, 0, 0];
    writeFileSync(join(proc, String(pid), 'stat'), `${pid} (agent) ${rest.join(' ')}\n`);
  };
  return {
    project,
    proc,
    stat,
    session(pid: number, id: string) {
      stat(pid);
      writeFileSync(
        join(claude, 'sessions', `${pid}.json`),
        JSON.stringify({ pid, procStart: String(pid * 10), sessionId: id }),
      );
    },
    record: (id: string, text: string) => writeFileSync(join(project, `${id}.jsonl`), text),
    helper(id: string, name: string, text: string, secondsAgo = 5) {
      const folder = join(project, id, 'subagents');
      mkdirSync(folder, { recursive: true });
      const path = join(folder, `${name}.jsonl`);
      writeFileSync(path, text);
      const at = (NOW - secondsAgo * 1000) / 1000;
      utimesSync(path, at, at);
      return path;
    },
    run(...pids: number[]): Map<number, ParsedPidUsageRecord> {
      const res = Bun.spawnSync(['sh', '-c', AGENT_USAGE_SH_SCRIPT, ...pids.map(String)], {
        env: {
          PATH: process.env.PATH ?? '',
          HOME: join(root, 'home'),
          SIMIAN_PROC_ROOT: proc,
          SIMIAN_NOW_MS: String(NOW),
        },
      });
      const stdout = res.stdout.toString();
      expect(res.exitCode).toBe(0);
      expect(res.stderr.toString()).toBe('');
      expect(stdout).toMatch(/^[0-9 :,\-\n]*$/);
      return parseAgentUsageStdout(stdout);
    },
  };
}

const rates = (record: ParsedPidUsageRecord | undefined) =>
  projectBodyUsageOverlay(record, null, true, NOW);
const perMin = (...all: Tokens[]) => ({
  readPerMin: all.reduce((sum, a) => sum + a.fresh + a.cached, 0) / 5,
  writtenPerMin: all.reduce((sum, a) => sum + a.out, 0) / 5,
});

const OWN: Tokens = { out: 1000, fresh: 500, cached: 40_000 };
const ONE: Tokens = { out: 3000, fresh: 700, cached: 9000 };
const TWO: Tokens = { out: 4000, fresh: 900, cached: 11_000 };

describe('helpers of a Claude Code session in files of their own', () => {
  test('without a helper there is no share', () => {
    const m = machine();
    m.session(100, 'own');
    m.record('own', answer('r1', 60, OWN));
    const overlay = rates(m.run(100).get(100));
    expect(overlay).toMatchObject({ ...perMin(OWN), contextUsed: 40_500, rateCovered: true });
    expect(overlay.helpers).toBeUndefined();
  });

  test('two helpers add to Read and Written, and to neither context nor messages', () => {
    const m = machine();
    m.session(100, 'own');
    m.record('own', answer('r1', 60, OWN));
    m.helper('own', 'agent-a1', answer('h1', 50, ONE, side));
    // Not marked by the program: the folder alone says that it is a helper.
    const message = JSON.stringify({
      timestamp: new Date(NOW - 20_000).toISOString(),
      type: 'user',
      message: { content: '<hc from="t9">hello</hc>' },
    });
    m.helper('own', 'agent-a2', `${message}\n${answer('h2', 10, TWO)}`);
    const record = m.run(100).get(100);
    expect(record?.recentTalks).toEqual([]);
    expect(rates(record)).toMatchObject({
      ...perMin(OWN, ONE, TWO),
      contextUsed: 40_500,
      helpers: perMin(ONE, TWO),
      rateCovered: true,
    });
  });

  test('a hundred helpers agree with a separate count', () => {
    const m = machine();
    m.session(100, 'own');
    m.record('own', answer('r1', 60, OWN));
    const all: Tokens[] = [];
    for (let i = 0; i < 100; i += 1) {
      const tokens = { out: 10 + i, fresh: 20 + 3 * i, cached: 1000 * i };
      all.push(tokens);
      m.helper('own', `agent-${i}`, answer(`h${i}`, 10 + i, tokens, side), i);
    }
    expect(rates(m.run(100).get(100))).toMatchObject({
      ...perMin(OWN, ...all),
      helpers: perMin(...all),
    });
  });

  test('a finished helper counts while its answers lie in the window, and one that grows at once', () => {
    const m = machine();
    m.session(100, 'own');
    m.record('own', answer('r1', 60, OWN));
    m.helper('own', 'agent-done', answer('h0', 200, ONE, side), 190);
    // Not even opened: a file that cannot be read would make the rate a lower bound.
    chmodSync(m.helper('own', 'agent-long-done', answer('h9', 900, TWO, side), 890), 0);
    const growing = m.helper('own', 'agent-grows', answer('h1', 40, ONE, side));
    expect(rates(m.run(100).get(100))).toMatchObject({
      helpers: perMin(ONE, ONE),
      rateCovered: true,
    });
    appendFileSync(growing, answer('h2', 2, TWO, side));
    expect(rates(m.run(100).get(100)).helpers).toEqual(perMin(ONE, ONE, TWO));
  });

  test('a damaged helper loses only its damaged lines', () => {
    const m = machine();
    m.session(100, 'own');
    m.record('own', answer('r1', 60, OWN));
    m.helper(
      'own',
      'agent-bad',
      `{"usage": ${SECRET}\n\0\xff\n[1]\n${answer('h1', 9, ONE, side)}{"message":{"usage":{"output_to`,
    );
    m.helper('own', 'agent-empty', '');
    expect(rates(m.run(100).get(100))).toMatchObject({
      helpers: perMin(ONE),
      contextUsed: 40_500,
    });
  });

  test('a session resumed under a new process keeps its helpers', () => {
    const m = machine();
    m.session(100, 'own');
    m.record('own', answer('r1', 60, OWN));
    m.helper('own', 'agent-a1', answer('h1', 50, ONE, side));
    const before = rates(m.run(100).get(100));
    rmSync(join(m.proc, '100'), { recursive: true });
    m.session(300, 'own');
    const after = m.run(100, 300);
    expect(after.get(100)).toBeUndefined();
    expect(rates(after.get(300))).toEqual(before);
  });

  test('an answer that helpers repeat from their parent or from each other counts once', () => {
    const m = machine();
    m.session(100, 'own');
    m.record('own', answer('r1', 60, OWN));
    m.helper('own', 'agent-a1', answer('r1', 60, OWN, side) + answer('h1', 50, ONE, side));
    m.helper('own', 'agent-a2', answer('h1', 50, ONE, side) + answer('h2', 40, TWO, side));
    expect(rates(m.run(100).get(100))).toMatchObject({
      ...perMin(OWN, ONE, TWO),
      helpers: perMin(ONE, TWO),
    });
  });

  test('opens nothing else in or beside the folder, nor a link that leads out of it', () => {
    const m = machine();
    m.session(100, 'own');
    m.record('own', answer('r1', 60, OWN));
    const other = answer('x', 5, TWO, side);
    m.helper('other', 'agent-b1', other);
    m.helper('own', 'agent-a1.meta', other);
    m.helper('own', 'journal', other);
    m.helper('own/subagents/deeper', 'agent-c1', other);
    const folder = join(m.project, 'own', 'subagents');
    writeFileSync(join(folder, 'agent-a1.meta.json'), other);
    symlinkSync(
      join(m.project, 'other', 'subagents', 'agent-b1.jsonl'),
      join(folder, 'agent-l.jsonl'),
    );
    mkdirSync(join(folder, 'agent-dir.jsonl'));
    rmSync(join(folder, 'agent-a1.meta.jsonl'));
    expect(rates(m.run(100).get(100)).helpers).toBeUndefined();

    m.session(200, 'linked');
    m.record('linked', answer('r2', 60, OWN));
    symlinkSync(join(m.project, 'other'), join(m.project, 'linked'));
    expect(rates(m.run(200).get(200)).helpers).toBeUndefined();
  });

  test('says at least when a limit cuts helpers off, and still reads every own record', () => {
    const m = machine();
    m.session(100, 'own');
    m.session(200, 'second');
    m.record('own', answer('r1', 60, OWN));
    m.record('second', answer('r2', 60, ONE));
    const filler = `${JSON.stringify({ timestamp: new Date(NOW - 9000).toISOString(), text: 'x'.repeat(1_000_000) })}\n`;
    const big = filler.repeat(9);
    const all = Array.from({ length: 9 }, (_, i) => ({ ...ONE, out: 1000 + 2 ** i }));
    for (const [i, tokens] of all.entries())
      m.helper('own', `agent-${i}`, big + answer(`h${i}`, 5, tokens, side), i);
    const read = m.run(100, 200);
    const cut = rates(read.get(100));
    expect(cut).toMatchObject({ contextUsed: 40_500, rateCovered: false });
    // Eight files of 8 MB use up all 64 MB: the own records came first, the oldest helper last.
    expect(cut.helpers).toEqual(perMin(...all.slice(0, 8)));
    expect(rates(read.get(200))).toMatchObject({ contextUsed: 9700, rateCovered: true });
  });
});

describe('sums over agents', () => {
  const terminal = (address: string, parent: string | null): RawTerminal => ({
    address,
    parent,
    state: 'live',
    name: address,
    template: null,
    title: null,
    cwd: null,
    foregroundCwd: null,
    status: 'working',
    app: 'claude-code',
    statusMessage: null,
    blockedKind: null,
    statusMs: null,
    programName: 'claude',
    spaceLabel: null,
    argv: [],
    foregroundArgv: [],
  });
  const snapshot = (records: ReadonlyMap<number, ParsedPidUsageRecord>) =>
    buildLiveSnapshot(
      {
        machines: [{ name: null, layout: 'ready' }],
        spaces: [],
        agents: [],
        panes: [],
        terminals: [terminal('t1', null), terminal('t2', 't1')],
      },
      NOW,
      new Map([
        ['t1', rates(records.get(100))],
        ['t2', rates(records.get(200))],
      ]),
    );

  test('a helper that is a body of its own counts there and nowhere else', () => {
    const m = machine();
    m.session(100, 'own');
    m.session(200, 'moon');
    m.record('own', answer('r1', 60, OWN));
    // A file of the parent's helper that holds an answer of the moon as well.
    m.record('moon', answer('m1', 30, TWO));
    m.helper('own', 'agent-a1', answer('h1', 50, ONE, side) + answer('m1', 30, TWO, side));
    const live = snapshot(m.run(100, 200));
    const [parent, moon] = live.bodies;
    expect(moon?.role).toBe('moon');
    expect(parent?.rates).toMatchObject({ ...perMin(OWN, ONE), helpers: perMin(ONE) });
    expect(moon?.rates).toMatchObject(perMin(TWO));

    // Agents: 72,100 read and 8,000 written in five minutes, each answer once.
    const together = usageSummary(live.bodies);
    expect(rateWords(together.rates)).toBe('Read 12.4k · Written 1.6k / min');
    expect(together.helpers).toBe('Of which helpers 16% of read · 38% of written');
    // Universe: the machine's sum.
    const positions = new AtlasPositions();
    positions.prepare(live);
    expect([...positions.activity.values()].map((a) => a.sum * 60)).toEqual([1600]);
  });

  test('one session open in two terminals counts its helpers for one of them', () => {
    const m = machine();
    m.session(100, 'own');
    m.session(200, 'own');
    m.record('own', answer('r1', 60, OWN));
    // Without a request id only the file tells that it is the same answer.
    const unnamed = answer('', 40, TWO, side).split('\n')[1];
    m.helper('own', 'agent-a1', `${answer('h1', 50, ONE, side)}${unnamed}\n`);
    const read = m.run(100, 200);
    expect(rates(read.get(100)).helpers).toEqual(perMin(ONE, TWO));
    expect(rates(read.get(200)).helpers).toBeUndefined();
  });

  test('shows the share only as far as it is known', () => {
    const [body] = snapshot(new Map()).bodies;
    if (!body) throw new Error('no body');
    const tip = (part: number, rateCovered = true) =>
      usageText({
        ...body,
        rates: {
          readPerMin: 10_000,
          readCachedPerMin: 0,
          writtenPerMin: 1000,
          rateCovered,
          helpers: { readPerMin: part * 10, writtenPerMin: part },
        },
      }).tip;
    expect(tip(870)).toContain('\nOf which helpers 87% of read · 87% of written\n');
    expect(tip(1)).toContain('<1% of written');
    expect(tip(999)).toContain('>99% of written');
    expect(tip(1000)).toContain('100% of written');
    expect(tip(870, false)).toContain('\nIncludes helpers · share not known\n');
  });
});
