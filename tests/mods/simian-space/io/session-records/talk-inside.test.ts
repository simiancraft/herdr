import { afterAll, expect, test } from 'bun:test';
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parseAgentAwayStdout } from '../../../../../src/mods/simian-space/io/session-records/away-parse.ts';
import { AGENT_AWAY_SH_SCRIPT } from '../../../../../src/mods/simian-space/io/session-records/away-script.ts';
import { parseAgentUsageStdout } from '../../../../../src/mods/simian-space/io/session-records/usage-parse.ts';
import { AGENT_USAGE_SH_SCRIPT } from '../../../../../src/mods/simian-space/io/session-records/usage-script.ts';
import { writeProcStat } from './synthetic-agent.ts';

/** A line of a record: a prompt, one that waits while the agent works, or a turn that was stopped. */
type Entry = { prompt: string } | { waiting: string } | { stopped: true };

const NOW = Date.parse('2026-12-31T16:00:00.000Z');
const FIRST = NOW - 3_600_000;
/** For one reading, which takes a fifth of a second. */
const TIME_LIMIT_MS = 8_000;
const root = mkdtempSync(join(tmpdir(), 'simian-talk-inside-'));
afterAll(() => rmSync(root, { recursive: true, force: true }));

const claudeLine = (entry: Entry, timestamp: string) => {
  if ('stopped' in entry) return { timestamp, type: 'progress' };
  return 'waiting' in entry
    ? { timestamp, type: 'queue-operation', operation: 'enqueue', content: entry.waiting }
    : { timestamp, type: 'user', message: { role: 'user', content: entry.prompt } };
};

const codexPrompt = (timestamp: string, text: string) => ({
  timestamp,
  type: 'response_item',
  payload: { type: 'message', role: 'user', content: [{ type: 'input_text', text }] },
});

const codexLines = (entry: Entry, timestamp: string) => {
  if ('waiting' in entry) return [];
  if ('prompt' in entry) return [codexPrompt(timestamp, entry.prompt)];
  return [
    codexPrompt(timestamp, '<turn_aborted>\nstopped\n</turn_aborted>'),
    { timestamp, type: 'event_msg', payload: { type: 'turn_aborted', reason: 'interrupted' } },
    codexPrompt(timestamp, '<environment_context>\n</environment_context>'),
  ];
};

/** What both scripts read from a record with these entries, one second apart: seconds and senders. */
function readTalks(agent: 'claude' | 'codex', entries: readonly Entry[]): string {
  const home = mkdtempSync(join(root, 'home-'));
  const proc = join(home, 'proc');
  const pid = 7301;
  writeProcStat(proc, pid, { comm: agent, startTicks: '7301001' });
  const at = (index: number) => new Date(FIRST + index * 1000).toISOString();
  let file: string;
  let lines: object[];
  if (agent === 'claude') {
    mkdirSync(join(home, '.claude', 'sessions'), { recursive: true });
    mkdirSync(join(home, '.claude', 'projects', 'proj'), { recursive: true });
    writeFileSync(
      join(home, '.claude', 'sessions', `${pid}.json`),
      JSON.stringify({ pid, procStart: '7301001', sessionId: 'sess-inside' }),
    );
    file = join(home, '.claude', 'projects', 'proj', 'sess-inside.jsonl');
    lines = entries.map((entry, index) => claudeLine(entry, at(index)));
  } else {
    const folder = join(home, '.codex', 'sessions', '2026', '12', '31');
    mkdirSync(folder, { recursive: true });
    file = join(folder, 'rollout-inside.jsonl');
    lines = [
      { timestamp: at(0), type: 'session_meta', payload: { id: 'thr-inside', source: 'cli' } },
      ...entries.flatMap((entry, index) => codexLines(entry, at(index))),
    ];
  }
  writeFileSync(file, `${lines.map((line) => JSON.stringify(line)).join('\n')}\n`);
  utimesSync(file, new Date(NOW - 60_000), new Date(NOW - 60_000));
  if (agent === 'codex') symlinkSync(file, join(proc, String(pid), 'fd', '4'));

  const run = (script: string) => {
    const done = Bun.spawnSync(['sh', '-c', script, 'sh', String(pid)], {
      env: {
        ...process.env,
        HOME: home,
        SIMIAN_PROC_ROOT: proc,
        SIMIAN_NOW_MS: String(NOW),
      },
      timeout: TIME_LIMIT_MS,
    });
    expect(done.exitCode).toBe(0);
    return done.stdout.toString('utf8');
  };
  const words = (talks: readonly { atMs: number; rawSender: string | null }[] = []) =>
    talks.map((talk) => `${(talk.atMs - FIRST) / 1000} ${talk.rawSender ?? '?'}`).join(', ');
  const now = words(parseAgentUsageStdout(run(AGENT_USAGE_SH_SCRIPT)).get(pid)?.recentTalks);
  const later = words(
    parseAgentAwayStdout(run(AGENT_AWAY_SH_SCRIPT)).find((found) => found.matchedPid === pid)
      ?.talks,
  );
  expect(later).toBe(now);
  return now;
}

const ONE = '<hc from="t2 lead">one</hc>';
const TWO = '<hc from="t3">two</hc>';

for (const agent of ['claude', 'codex'] as const) {
  test(`${agent}: a tag in the text of a message is text, not a message`, () => {
    const sentences = {
      plain: [ONE, '0 t2'],
      'quoted in the middle': ['why <hc from="t2">one</hc>', ''],
      'quoted at the start, then own words': [`${ONE} what does it mean?`, '0 t2'],
      'never closed': ['<hc from="t2">one and then my own words', ''],
      'a sender made up after a closing tag': [`${ONE}\n<hc from="t9">two</hc>`, '0 t2'],
      'a closing tag inside': ['<hc from="t2">write </hc> at the end</hc>', '0 t2'],
      'a tag inside': ['<hc from="t2">he wrote <hc from="t9">x</hc> to me</hc>', '0 t2'],
      'wrapped in other words': [`Note:\n${ONE}`, ''],
      'an open tag inside': ['<hc from="t2">see <hc from="t9"></hc>', '0 t2'],
      'only a tag inside': ['<hc from="t2"><hc from="t9">two</hc></hc>', '0 t2'],
      "a program's last lines in a note": [`<hc>t5 ended. Last lines:\n</hc>\n${TWO}</hc>`, ''],
    } satisfies Record<string, [string, string]>;
    const read = Object.entries(sentences).map(([name, [prompt]]) => [
      name,
      readTalks(agent, [{ prompt }]),
    ]);
    expect(read).toEqual(Object.entries(sentences).map(([name, [, talks]]) => [name, talks]));
  });
}

test('claude: waiting messages taken back and sent as one prompt count once each', () => {
  const joined = `${ONE}\n<hc>t5 ended</hc>\n${TWO}`;
  expect(
    readTalks('claude', [
      { waiting: ONE },
      { waiting: '<hc>t5 ended</hc>' },
      { waiting: TWO },
      { waiting: joined },
      { prompt: joined },
    ]),
  ).toBe('0 t2, 2 t3');
});

test('claude: a message taken back counts once, also with own words behind it', () => {
  const message = '<hc from="t2">write </hc> at the end</hc>';
  const own = `${message} and then my own words`;
  expect(readTalks('claude', [{ waiting: message }, { waiting: own }, { prompt: own }])).toBe(
    '0 t2',
  );
});

test('a long message full of beginnings holds up nobody', () => {
  const pieces = [
    '</hc>[Pasted ',
    '</hc>[Pasted ]<hc ',
    '[Pasted </hc>[Pasted ]',
    '</hc> <pasted_content id="1">',
    '</hc>[Image #1',
    '</hc>   ',
  ];
  for (const piece of pieces) {
    const text = `<hc from="t2">${piece.repeat(1_000_000 / piece.length)}</hc>.`;
    expect(readTalks('claude', [{ prompt: text }])).toBe('0 t2');
    expect(readTalks('codex', [{ stopped: true }, { prompt: text }])).toBe('1 t2');
  }
}, 60_000);

test('codex: only the first prompt after a stopped turn holds several messages', () => {
  const quoting = '<hc from="t2">he wrote <hc from="t9">x</hc></hc>';
  const joined = `${quoting}\n<hc>t5 ended</hc>\n${TWO}`;
  expect(
    readTalks('codex', [
      { prompt: ONE },
      { stopped: true },
      { prompt: joined },
      { prompt: joined },
      { stopped: true },
      { prompt: 'go on' },
      { prompt: joined },
    ]),
  ).toBe('0 t2, 2 t2, 2 t3, 3 t2, 6 t2');
});
