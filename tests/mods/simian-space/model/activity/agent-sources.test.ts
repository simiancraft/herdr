import { expect, test } from 'bun:test';
import { collectAgentSources } from '../../../../../src/mods/simian-space/model/activity/agent-sources.ts';
import { buildRecordTimelines } from '../../../../../src/mods/simian-space/model/history/aggregate.ts';
import type { HistoryDayRecord } from '../../../../../src/mods/simian-space/model/history/types.ts';
import { afterwards, agentKey, agentNow, change, day, localMs } from './fixtures.ts';

const at = (date: number, hour: number, min = 0) => localMs(2026, 6, date, hour, min);
const now = at(16, 9);
const span = { startMs: at(16, 8), endMs: now };
const worker = agentKey('t4', at(15, 8));

function sources(
  days: readonly HistoryDayRecord[],
  agents: Parameters<typeof collectAgentSources>[2],
) {
  return collectAgentSources(buildRecordTimelines(days), days, agents, now);
}

test('ended records never matched to a terminal join one lane per machine and software', () => {
  const ended = [
    afterwards(null, [at(16, 8, 10), at(16, 8, 20)], 'north'),
    afterwards(null, [at(16, 8, 30)], 'north'),
  ];
  const found = sources([day([span], [], ended)], []);
  expect(found).toHaveLength(1);
  expect(found[0]).toMatchObject({
    key: 'ended:north|claude-code',
    identity: { kind: 'ended-sessions', machine: 'north', software: 'claude-code' },
    label: 'Ended Claude Code sessions',
    machineName: 'north',
    lifeFromMs: null,
    lifeToMs: null,
    now: { present: false },
  });
  expect(found[0]?.turns.map((t) => [t.atMs, t.source])).toEqual([
    [at(16, 8, 10), 'read-afterwards'],
    [at(16, 8, 20), 'read-afterwards'],
    [at(16, 8, 30), 'read-afterwards'],
  ]);
});

test('a record or a snapshot agent without a start time joins the agent last seen at its address', () => {
  const record = { ...afterwards(worker, [at(16, 7)]), startMs: null };
  const days = [day([span], [change(span.startMs, worker, null, 'working', 0)], [record])];
  const body = { ...agentNow(worker, 'Worker'), createdMs: null };
  const one = sources(days, [body]);
  expect(one).toHaveLength(1);
  expect(one[0]?.label).toBe('Worker');
  expect(one[0]?.turns.map((t) => t.atMs)).toEqual([at(16, 7)]);

  const older = agentKey('t4', at(14, 8));
  const twoDays = [
    day([{ startMs: at(14, 8), endMs: at(14, 9) }], [change(at(14, 8), older, null, 'idle')]),
    ...days,
  ];
  const many = sources(twoDays, [body]);
  expect(many.find((s) => s.body !== null)?.identity).toMatchObject({ agent: worker });
  const gone = many.find((s) => s.identity.kind === 'terminal' && s.identity.agent === older);
  expect(gone?.now).toEqual({ present: false });
  expect(gone?.lifeToMs).toBe(span.startMs);
});
