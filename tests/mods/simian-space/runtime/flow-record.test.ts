import { expect, test } from 'bun:test';
import { buildDemoSnapshot } from '../../../../src/mods/simian-space/model/demo.ts';
import type {
  FlowRange,
  FlowSummary,
} from '../../../../src/mods/simian-space/model/flow/summary.ts';
import type {
  HistoryAgentChange,
  HistoryAgentKey,
  HistoryDayRecord,
} from '../../../../src/mods/simian-space/model/history/types.ts';
import type { Body } from '../../../../src/mods/simian-space/model/types.ts';
import { importMod, installKitStandin } from '../kit-standin.ts';

await installKitStandin();
const now = Date.parse('2026-12-20T12:00:00Z');
const minute = 60_000;
const epoch = now - 48 * 60 * minute;
const agent = { machine: 'blue', terminal: 't1', startMs: epoch };
const record = (
  changes: HistoryAgentChange[],
  spans = [{ startMs: now - 30 * minute, endMs: now }],
): HistoryDayRecord => ({
  version: 1,
  date: '2026-12-20',
  spans,
  changes,
  boardHours: [],
});
const change = (
  ago: number,
  from: HistoryAgentChange['from'],
  to: HistoryAgentChange['to'],
  turn: number,
  who: HistoryAgentKey = agent,
): HistoryAgentChange => ({ atMs: now - ago * minute, from, to, turn, agent: who });
const input = (createdMs: number | null) => ({
  terminals: [{ address: 'blue/t1', state: 'live', createdMs }],
});
const { FlowRecord } = await importMod<{
  FlowRecord: new (
    load: () => Promise<HistoryDayRecord[]>,
  ) => {
    tick(snapshot: ReturnType<typeof input>, bodies: Body[], now: number, cx: unknown): void;
    summary(body: Body, range: FlowRange, now: number): FlowSummary;
    reset(): void;
  };
}>('runtime/flow-record.ts');
function harness(load: () => Promise<HistoryDayRecord[]>) {
  const row = buildDemoSnapshot(now).bodies[0];
  if (!row) throw new Error('Missing test body');
  const body = { ...row, address: 'blue/t1' };
  const tasks: Promise<void>[] = [];
  let notifications = 0;
  const cx = {
    notify: () => notifications++,
    spawn: (f: (ctx: unknown) => Promise<void>) =>
      tasks.push(f({ sleep: async () => {}, notify: () => notifications++ })),
  };
  const view = new FlowRecord(load);
  return {
    view,
    body,
    tasks,
    notifications: () => notifications,
    tick: (createdMs: number | null = epoch, current = body, at = now) =>
      view.tick(input(createdMs), [current], at, cx),
  };
}
test('only observations of this terminal instance count and a partial wait stops at a gap', async () => {
  const h = harness(async () => [
    record(
      [
        change(30, null, 'blocked', 2, { ...agent, machine: null }),
        change(29, null, 'blocked', 1, { ...agent, startMs: epoch - 1 }),
        change(25, null, 'working', 1),
        change(23, 'working', 'done', 2),
        change(22, 'done', 'blocked', 2),
        change(9, null, 'working', 15),
        change(6, 'working', 'done', 16),
      ],
      [
        { startMs: now - 30 * minute, endMs: now - 20 * minute },
        { startMs: now - 10 * minute, endMs: now },
      ],
    ),
  ]);
  h.tick();
  expect(h.view.summary(h.body, '30m', now).finishedTurns).toBeNull();
  await Promise.all(h.tasks);
  const data = h.view.summary(h.body, '30m', now);
  expect(data.finishedTurns).toBe(2);
  expect(data.waitingSeconds).toBe(120);
  expect(data.coveredSeconds).toBe(14 * 60);
  expect(data.buckets.map((b) => b.finishedTurns)).toEqual([null, 1, null, null, 1, 0]);
  expect(h.view.summary(h.body, '30m', now)).toBe(data);
  expect(h.view.summary(h.body, '24h', now).waitingSeconds).toBe(120);
  expect(h.view.summary(h.body, '14d', now).finishedTurns).toBe(2);
  expect(h.notifications()).toBe(1);
  h.tick();
  expect(h.tasks.length).toBe(1);
  expect(h.view.summary(h.body, '30m', now + 5 * minute).finishedTurns).toBeNull();
});
test('reused or unidentified terminals and late reads never borrow prior results', async () => {
  const records = [record([change(25, null, 'blocked', 1)])];
  const h = harness(async () => records);
  h.tick();
  const replacement = { ...h.body };
  h.tick(epoch + 1, replacement);
  await Promise.all(h.tasks);
  expect(h.notifications()).toBe(1);
  expect(h.view.summary(h.body, '30m', now).waitingSeconds).toBeNull();
  expect(h.view.summary(replacement, '30m', now).waitingSeconds).toBeNull();
  h.tick(epoch, replacement);
  await Promise.all(h.tasks);
  expect(h.view.summary(replacement, '30m', now).waitingSeconds).toBe(25 * 60);
  h.tick(null, replacement);
  expect(h.view.summary(replacement, '30m', now).waitingSeconds).toBeNull();
  h.tick();
  h.view.reset();
  await Promise.all(h.tasks);
  expect(h.view.summary(h.body, '30m', now).waitingSeconds).toBeNull();
  expect(h.notifications()).toBe(2);
});
test('an observed wait spanning a day boundary survives slicing without double-counting', async () => {
  const day = 24 * 60;
  const h = harness(async () => [
    record(
      [change(day + 10, null, 'blocked', 1), change(day - 5, 'blocked', 'done', 2)],
      [{ startMs: now - (day + 10) * minute, endMs: now }],
    ),
  ]);
  h.tick();
  await Promise.all(h.tasks);
  expect(h.view.summary(h.body, '24h', now).waitingSeconds).toBe(300);
  expect(h.view.summary(h.body, '14d', now).waitingSeconds).toBe(900);
  expect(h.view.summary(h.body, '14d', now).finishedTurns).toBe(1);
});
test('failed refresh removes the previous reading', async () => {
  let fail = false;
  const h = harness(() => {
    if (fail) return Promise.reject(new Error('Read failed'));
    return Promise.resolve([record([change(15, null, 'idle', 0)])]);
  });
  h.tick();
  await Promise.all(h.tasks);
  expect(h.view.summary(h.body, '30m', now).finishedTurns).toBe(0);
  fail = true;
  h.tick(epoch, h.body, now + minute);
  await Promise.all(h.tasks);
  expect(h.view.summary(h.body, '30m', now + minute).finishedTurns).toBeNull();
});

test('an empty record is distinct from a failed read and recovery clears the warning', async () => {
  let first = true;
  const h = harness(() =>
    first ? Promise.reject(new Error('private detail')) : Promise.resolve([]),
  );
  h.tick();
  await Promise.all(h.tasks);
  expect(h.view.summary(h.body, '30m', now).readFailure).toBe('Local history could not be loaded.');
  first = false;
  h.tick(epoch, h.body, now + 10 * minute);
  await Promise.all(h.tasks);
  expect(h.view.summary(h.body, '30m', now + 10 * minute).readFailure).toBeUndefined();
});
