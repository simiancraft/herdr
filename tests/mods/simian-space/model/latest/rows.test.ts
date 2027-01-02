import { describe, expect, test } from 'bun:test';
import type {
  HistoryAgentState,
  HistoryDayRecord,
} from '../../../../../src/mods/simian-space/model/history/types.ts';
import {
  countLatest,
  groupLatestBySystem,
  isShownByFilter,
} from '../../../../../src/mods/simian-space/model/latest/rows.ts';
import type { LatestKind } from '../../../../../src/mods/simian-space/model/latest/types.ts';
import { agentKey, change, day, MINUTE } from '../activity/fixtures.ts';
import { agentNow, at, inShort, latestOf, stateRows } from './fixtures.ts';

const OPEN = { startMs: at(9), endMs: at(13) };
const crew = Array.from({ length: 12 }, (_, i) => agentKey(`t${i + 1}`, at(7)));
const keyOf = (i: number) => crew[i] ?? agentKey('t99', at(7));

/** One finished turn per entry: which agent, and when. */
function finishedAt(...turns: readonly [number, number][]): HistoryDayRecord {
  const sorted = [...turns].sort((a, b) => a[1] - b[1]);
  return day(
    [OPEN],
    sorted.flatMap(([i, ms]) => [
      change(ms - 1_000, keyOf(i), 'idle', 'working'),
      change(ms, keyOf(i), 'working', 'done'),
    ]),
  );
}
const there = crew.map((key) => agentNow(key, { status: 'done' }));

describe('what belongs together is one row', () => {
  test('twelve agents that finish within a few minutes are one row', () => {
    const turns = crew.map((_, i): [number, number] => [i, at(10, 11) + i * 20_000]);
    const { rows, news } = latestOf([finishedAt(...turns)], { agents: there, lastVisitMs: at(9) });
    expect(inShort(rows)).toEqual(['finished@10:14']);
    expect(stateRows(rows)[0]?.agents).toHaveLength(12);
    expect(rows[0]?.fromMs).toBe(at(10, 11));
    expect(news?.finished).toBe(12);
  });

  test('two agents stay two rows, and one agent that finishes often is one row', () => {
    const { rows } = latestOf(
      [finishedAt([0, at(10)], [0, at(10, 2)], [0, at(10, 4)], [1, at(10, 1)])],
      { agents: there },
    );
    expect(stateRows(rows).map((row) => [row.agents.length, row.changes.length])).toEqual([
      [1, 3],
      [1, 1],
    ]);
  });

  test('not across systems, a longer pause, or the last visit', () => {
    const three = (ms: number): [number, number][] => [0, 1, 2].map((i) => [i, ms + i * 1_000]);
    const days = [finishedAt(...three(at(10)), ...three(at(10, 4)), ...three(at(10, 30)))];
    const size = (fields: Parameters<typeof latestOf>[1]) =>
      stateRows(latestOf(days, { agents: there, ...fields }).rows).map((row) => row.changes.length);
    expect(size({})).toEqual([3, 6]);
    expect(size({ lastVisitMs: at(10, 2) })).toEqual([3, 3, 3]);
    const apart = there.map((body, i) => ({ ...body, systemId: `system:${i}` }));
    expect(size({ agents: apart })).toEqual([1, 1, 1, 2, 2, 2]);
  });

  test('a row covers at most a quarter of an hour', () => {
    const turns = Array.from({ length: 40 }, (_, i): [number, number] => [
      i % 4,
      at(10) + i * MINUTE,
    ]);
    const { rows } = latestOf([finishedAt(...turns)], { agents: there });
    expect(stateRows(rows).map((row) => row.changes.length)).toEqual([8, 16, 16]);
  });

  test('a row keeps its id while more agents join it', () => {
    const turns = [0, 1, 2, 3].map((i): [number, number] => [i, at(10) + i * 1_000]);
    const ids = [3, 4].map(
      (n) => latestOf([finishedAt(...turns.slice(0, n))], { agents: there }).rows[0]?.id,
    );
    expect(ids[1]).toBe(ids[0] ?? '');
  });

  test.each(['blocked', 'error'] as const)('questions and failures stand alone: %p', (state) => {
    const changes = crew.map((key, i) => change(at(10) + i, key, 'working', state));
    expect(latestOf([day([OPEN], changes)], { agents: there }).rows).toHaveLength(12);
  });
});

describe('messages', () => {
  const [a, b] = [keyOf(0), keyOf(1)];
  const talk = (ms: number, from: string | null, to: string) => ({ atMs: ms, from, to });

  test('both ways are one row, each message within ten minutes of the next', () => {
    const talks = [
      talk(at(10), 't1', 't2'),
      talk(at(10, 9), 't2', 't1'),
      talk(at(10, 18), 't1', 't2'),
      talk(at(10, 29), 't2', 't1'),
      talk(at(10, 30), null, 't1'),
    ];
    const stored = [{ ...day([OPEN], []), talks: talks.slice(0, 3) }];
    const latest = latestOf(stored, { talks, agents: there, lastVisitMs: at(10, 20) });
    expect(latestOf(stored, { lastVisitMs: at(10, 5) }).news?.wrote).toBe(2);
    expect(latest.rows).toMatchObject([
      { from: { address: 't2' }, to: { address: 't1' }, forward: 1, back: 0, isNew: true },
      { from: { address: 't1' }, to: { address: 't2' }, forward: 2, back: 1, isNew: false },
    ]);
    expect(latest.news?.wrote).toBe(1);
    expect(latest.messagesWithoutSender).toBe(1);
  });

  test('the writer is who had the terminal then, not who has it now', () => {
    const now = agentNow(agentKey('t1', at(11)));
    const days = [day([OPEN], [change(at(9), a, null, 'idle'), change(at(9), b, null, 'idle')])];
    const { rows } = latestOf(days, { agents: [now], talks: [talk(at(10), 't1', 't2')] });
    expect(rows[0]).toMatchObject({ from: { bodyId: null, name: null, address: 't1' } });
    const later = latestOf(days, { agents: [now], talks: [talk(at(12), 't1', 't2')] });
    expect(later.rows[0]).toMatchObject({ from: { bodyId: 'body:t1', name: 'name-t1' } });
  });
});

describe('by system', () => {
  test('a message stands under both, and who is gone stands last', () => {
    const agents = [
      agentNow(keyOf(0), { status: 'idle' }),
      agentNow(keyOf(1), { status: 'done', systemId: 'system:prism', systemName: 'Prism' }),
    ];
    const { rows } = latestOf([finishedAt([1, at(10)], [5, at(12)])], {
      agents,
      talks: [{ atMs: at(11), from: 't1', to: 't2' }],
    });
    const groups = groupLatestBySystem(rows);
    expect(groups.map((g) => [g.system?.name ?? null, ...inShort(g.rows)])).toEqual([
      ['Harbor', 'wrote@11:00'],
      ['Prism', 'wrote@11:00', 'finished@10:00'],
      [null, 'finished@12:00'],
    ]);
  });
});

// What the sentence counts must be what the filters show, whatever happened.
test('the news are exactly the new rows that the filters show, in 300 made-up days', () => {
  const states: readonly HistoryAgentState[] = ['working', 'blocked', 'done', 'idle', 'error'];
  const filters = [
    ['blocked', 'asks'],
    ['working', 'began'],
    ['done', 'finished'],
    ['idle', 'quiet'],
    ['error', 'failed'],
  ] as const satisfies readonly (readonly [HistoryAgentState, LatestKind])[];
  let seed = 7;
  const random = (n: number) => {
    seed = (seed * 48_271) % 2_147_483_647;
    return seed % n;
  };
  let listed = 0;
  for (let round = 0; round < 300; round += 1) {
    const state = new Map<number, HistoryAgentState>();
    const changes = Array.from({ length: 40 }, (_, step) => {
      const who = random(6);
      const to = states[random(states.length)] ?? 'idle';
      const from = random(8) === 0 ? null : (state.get(who) ?? null);
      state.set(who, to);
      return change(at(9) + step * 5 * MINUTE + random(MINUTE), keyOf(who), from, to);
    });
    const agents = [0, 1, 2, 3].map((i) =>
      agentNow(keyOf(i), { status: state.get(i) ?? 'idle', systemId: `system:${i % 2}` }),
    );
    const lastVisitMs = at(9 + random(4));
    const { rows, news, olderOpen } = latestOf([day([OPEN], changes)], { agents, lastVisitMs });
    listed += rows.length;
    for (const [filter, kind] of filters) {
      const shown = rows.filter((row) => isShownByFilter(row, filter));
      expect(shown.every((row) => row.kind === kind)).toBe(true);
      expect(countLatest(shown.filter((row) => row.isNew))[kind]).toBe(news?.[kind] ?? -1);
    }
    expect(rows.filter((row) => isShownByFilter(row, 'all'))).toHaveLength(rows.length);
    // No agent that waits is ever missing, and none is open that does not wait.
    const waiting = agents.filter((body) => body.status === 'blocked' || body.status === 'error');
    const open = stateRows(rows).filter((row) => row.isOpen);
    expect(new Set(open.map((row) => row.agents[0]?.bodyId))).toEqual(
      new Set(waiting.map((body) => body.id)),
    );
    expect(open.length).toBe(waiting.length);
    expect(new Set(rows.map((row) => row.id)).size).toBe(rows.length);
    expect(olderOpen.asks + olderOpen.failed).toBe(open.filter((row) => !row.isNew).length);
  }
  expect(listed).toBeGreaterThan(1_000);
});
