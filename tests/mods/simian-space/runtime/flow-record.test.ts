import { expect, test } from 'bun:test';
import { buildDemoSnapshot } from '../../../../src/mods/simian-space/model/demo.ts';
import type {
  FlowRange,
  FlowSummary,
} from '../../../../src/mods/simian-space/model/flow/summary.ts';
import {
  HISTORY_SCHEMA_VERSION,
  type HistoryAgentChange,
  type HistoryAgentKey,
  type HistoryDayRecord,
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
  version: HISTORY_SCHEMA_VERSION,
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
type Load = (
  now: number,
  fail: (reason: string, day: string) => void,
) => Promise<HistoryDayRecord[]>;
const { FlowRecord } = await importMod<{
  FlowRecord: new (
    load: Load,
  ) => {
    tick(snapshot: ReturnType<typeof input>, bodies: Body[], now: number, cx: unknown): void;
    summary(body: Body, range: FlowRange, now: number): FlowSummary;
    reset(): void;
  };
}>('runtime/flow-record.ts');
function harness(load: Load) {
  const row = buildDemoSnapshot(now).bodies[0];
  if (!row) throw new Error('Missing test body');
  const body: Body = { ...row, address: 'blue/t1', createdMs: epoch };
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
});
test('reused or unidentified terminals and late reads never borrow prior results', async () => {
  const records = [record([change(25, null, 'blocked', 1)])];
  const h = harness(async () => records);
  h.tick();
  const replacement = { ...h.body, createdMs: epoch + 1 };
  h.tick(epoch + 1, replacement);
  await Promise.all(h.tasks);
  expect(h.notifications()).toBe(1);
  expect(h.view.summary(h.body, '30m', now).waitingSeconds).toBeNull();
  expect(h.view.summary(replacement, '30m', now).waitingSeconds).toBeNull();
  h.tick();
  await Promise.all(h.tasks);
  expect(h.view.summary(h.body, '30m', now).waitingSeconds).toBe(25 * 60);
  expect(h.view.summary(replacement, '30m', now).waitingSeconds).toBeNull();
  h.tick(null);
  expect(h.view.summary(h.body, '30m', now).waitingSeconds).toBeNull();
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

test('only unreadable local days in the window flag observed totals, and recovery clears the flag', async () => {
  const days = ['2026-12-14'];
  const h = harness((_now, fail) => {
    for (const day of days) fail('unreadable', day);
    return Promise.resolve([
      record([change(29, null, 'working', 1), change(25, 'working', 'done', 2)]),
    ]);
  });
  const summary = (range: FlowRange, at = now) => h.view.summary(h.body, range, at);
  h.tick();
  await Promise.all(h.tasks);
  expect(summary('30m').readFailure).toBeUndefined();
  expect(summary('24h').readFailure).toBeUndefined();
  expect(summary('14d').finishedTurns).toBe(1);
  expect(summary('14d').readFailure).toContain('Dec 14');
  days.push('2026-12-17', '2026-12-14');
  h.tick(epoch, h.body, now + minute * 2);
  await Promise.all(h.tasks);
  expect(summary('14d').readFailure).toContain('2 daily records');
  expect(summary('14d').readFailure).toContain('Dec 17');
  days.length = 0;
  h.tick(epoch, h.body, now + minute * 4);
  await Promise.all(h.tasks);
  expect(summary('14d').readFailure).toBeUndefined();
  expect(summary('14d').finishedTurns).toBe(1);
});

test('a window ending at local midnight excludes the next record', async () => {
  const midnight = new Date(2026, 11, 21).getTime();
  const h = harness((_now, fail) => {
    fail('unreadable', '2026-12-21');
    return Promise.resolve([]);
  });
  h.tick(epoch, h.body, midnight);
  await Promise.all(h.tasks);
  expect(h.view.summary(h.body, '30m', midnight).readFailure).toBeUndefined();
  expect(h.view.summary(h.body, '30m', midnight + 5 * minute).readFailure).toContain('Dec 21');
});

const observed = () =>
  Promise.resolve([record([change(29, null, 'working', 1), change(25, 'working', 'done', 2)])]);

test('new snapshot objects keep the reading before the next tick', async () => {
  const h = harness(observed);
  h.tick();
  await Promise.all(h.tasks);
  const fresh = { ...h.body, contextUsed: 12 };
  expect(h.view.summary(fresh, '30m', now).finishedTurns).toBe(1);
});

test('the last reading stays across a step boundary until the new one is read', async () => {
  const h = harness(observed);
  h.tick();
  await Promise.all(h.tasks);
  const next = now + 5 * minute;
  expect(h.view.summary(h.body, '30m', next).finishedTurns).toBe(1);
  h.tick(epoch, h.body, next);
  expect(h.view.summary(h.body, '30m', next).finishedTurns).toBe(1);
  await Promise.all(h.tasks);
  expect(h.view.summary(h.body, '30m', next).endMs).toBe(next);
  expect(h.view.summary(h.body, '30m', next + 60 * minute).finishedTurns).toBeNull();
});

test('an agent restarted at the same address never shows its predecessor', async () => {
  const h = harness(observed);
  h.tick();
  await Promise.all(h.tasks);
  const restarted = { ...h.body, createdMs: now - minute };
  expect(h.view.summary(restarted, '30m', now).finishedTurns).toBeNull();
  h.tick(restarted.createdMs, restarted);
  expect(h.view.summary(restarted, '30m', now).finishedTurns).toBeNull();
  await Promise.all(h.tasks);
  expect(h.view.summary(restarted, '30m', now).finishedTurns).toBeNull();
});
