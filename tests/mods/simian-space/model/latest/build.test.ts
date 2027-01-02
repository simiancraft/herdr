import { describe, expect, test } from 'bun:test';
import type { HistoryAgentState } from '../../../../../src/mods/simian-space/model/history/types.ts';
import { rememberAgents } from '../../../../../src/mods/simian-space/model/latest/memory.ts';
import type {
  LatestAgentNow,
  LatestMemory,
} from '../../../../../src/mods/simian-space/model/latest/types.ts';
import { agentKey, change, day, MINUTE } from '../activity/fixtures.ts';
import { agentNow, at, inShort, latestOf, stateRows } from './fixtures.ts';

const relay = agentKey('t5', at(7));
const OPEN = { startMs: at(9), endMs: at(13) };
const firstChange = (latest: ReturnType<typeof latestOf>) =>
  stateRows(latest.rows)[0]?.changes[0] ?? null;

describe('a state that was there when the record began', () => {
  const states: HistoryAgentState[] = ['working', 'done', 'idle'];
  test.each(states)('is no change: %p', (state) => {
    const latest = latestOf([day([OPEN], [change(at(9), relay, null, state)])], {
      agents: [agentNow(relay, { status: state })],
      lastVisitMs: at(8),
    });
    expect(latest.rows).toEqual([]);
    expect(latest.agentsWithoutChange).toBe(1);
    expect(latest.recordedFromMs).toBe(at(9));
  });

  test.each(['blocked', 'error'] as const)('is listed when it waits, and is never new: %p', (s) => {
    const latest = latestOf([day([OPEN], [change(at(9), relay, null, s)])], {
      agents: [agentNow(relay, { status: s })],
      lastVisitMs: at(8),
    });
    expect(firstChange(latest)?.when).toEqual({ kind: 'before', toMs: at(9) });
    expect(latest.rows[0]).toMatchObject({ isNew: false, isOpen: true });
    expect(latest.news).toEqual({ asks: 0, failed: 0, finished: 0, began: 0, quiet: 0, wrote: 0 });
    expect(latest.olderOpen[s === 'blocked' ? 'asks' : 'failed']).toBe(1);
  });

  test('is a change at the time that Herdr gives for it', () => {
    const latest = latestOf([day([OPEN], [change(at(9), relay, null, 'done')])], {
      agents: [agentNow(relay, { status: 'done', sinceMs: at(8, 20) })],
      lastVisitMs: at(8),
    });
    expect(firstChange(latest)).toMatchObject({
      kind: 'finished',
      when: { kind: 'at', atMs: at(8, 20) },
      from: null,
      worked: null,
      isNew: true,
    });
  });

  test('is a beginning when its terminal has only just been opened', () => {
    const fresh = agentKey('t9', at(10) - MINUTE);
    const latest = latestOf([day([OPEN], [change(at(10), fresh, null, 'working')])]);
    expect(inShort(latest.rows)).toEqual(['began@10:00']);
    expect(stateRows(latest.rows)[0]?.agents[0]).toMatchObject({
      name: null,
      system: null,
      bodyId: null,
      address: 't9',
    });
  });
});

describe('a time in which nobody looked', () => {
  const before = { startMs: at(9), endMs: at(10) };
  const after = { startMs: at(12), endMs: at(13) };

  test('another state after it: the change lies between the two looks', () => {
    const latest = latestOf(
      [
        day(
          [before, after],
          [change(at(9, 30), relay, 'idle', 'working'), change(at(12), relay, null, 'done')],
        ),
      ],
      { lastVisitMs: at(10) },
    );
    expect(inShort(latest.rows)).toEqual(['finished@12:00']);
    expect(firstChange(latest)).toMatchObject({
      when: { kind: 'between', fromMs: at(9, 30), toMs: at(12) },
      from: 'working',
      worked: null,
      isNew: true,
      end: { kind: 'not-seen' },
    });
  });

  test('the same state after it is nothing new, nor is "idle" after "finished"', () => {
    for (const to of ['done', 'idle'] as const) {
      const latest = latestOf(
        [
          day(
            [before, after],
            [change(at(9, 30), relay, 'working', 'done'), change(at(12), relay, null, to)],
          ),
        ],
        { agents: [agentNow(relay, { status: to, sinceMs: at(9, 30) - 900 })] },
      );
      expect(inShort(latest.rows)).toEqual(['finished@09:30']);
      expect(firstChange(latest)?.end).toEqual({ kind: 'still-so' });
    }
  });

  test('the same state, but Herdr dates it later: it happened once more', () => {
    const latest = latestOf(
      [
        day(
          [before, after],
          [change(at(9, 30), relay, 'working', 'done'), change(at(12), relay, null, 'done')],
        ),
      ],
      { agents: [agentNow(relay, { status: 'done', sinceMs: at(11, 5) })] },
    );
    expect(inShort(latest.rows)).toEqual(['finished@11:05', 'finished@09:30']);
  });

  test('the last look counts, not the last change', () => {
    const latest = latestOf([
      day(
        [before, after, { startMs: at(15), endMs: at(16) }],
        [
          change(at(9, 30), relay, 'working', 'done'),
          change(at(12), relay, null, 'done'),
          change(at(15), relay, null, 'working'),
        ],
      ),
    ]);
    expect(firstChange(latest)?.when).toEqual({ kind: 'between', fromMs: at(12), toMs: at(15) });
  });

  test('time worked is not counted across it', () => {
    const latest = latestOf([
      day(
        [before, after],
        [
          change(at(9, 30), relay, 'idle', 'working'),
          change(at(12), relay, null, 'working'),
          change(at(12, 10), relay, 'working', 'done'),
        ],
      ),
    ]);
    expect(firstChange(latest)?.worked).toEqual({ ms: 10 * MINUTE, isAtLeast: true });
  });
});

describe('what one agent did', () => {
  test('the later change tells of the beginning, and an answer is the end of the question', () => {
    const latest = latestOf([
      day(
        [OPEN],
        [
          change(at(9), relay, null, 'idle'),
          change(at(10), relay, 'idle', 'working'),
          change(at(10, 20), relay, 'working', 'blocked'),
          change(at(10, 50), relay, 'blocked', 'working'),
          change(at(11), relay, 'working', 'done'),
        ],
      ),
    ]);
    expect(inShort(latest.rows)).toEqual(['finished@11:00', 'asks@10:20']);
    const [finished, asked] = stateRows(latest.rows);
    expect(finished?.changes[0]?.worked).toEqual({ ms: 30 * MINUTE, isAtLeast: false });
    expect(asked?.changes[0]).toMatchObject({
      worked: { ms: 20 * MINUTE, isAtLeast: false },
      end: { kind: 'ended', when: { kind: 'at', atMs: at(10, 50) } },
    });
    expect(asked?.isOpen).toBe(false);
  });

  test('going on after an answer is no row of its own', () => {
    const latest = latestOf(
      [
        day(
          [OPEN],
          [
            change(at(10), relay, 'working', 'blocked'),
            change(at(10, 9), relay, 'blocked', 'working'),
          ],
        ),
      ],
      { agents: [agentNow(relay, { status: 'working', sinceMs: at(10, 9) })] },
    );
    expect(inShort(latest.rows)).toEqual(['asks@10:00']);
    expect(latest.rows[0]?.isOpen).toBe(false);
  });

  test('a clock that runs half a minute ahead makes no second change and none in the future', () => {
    const body = agentNow(relay, { status: 'done', sinceMs: at(10, 0, 30) });
    for (const from of ['working', null] as const) {
      const { rows } = latestOf([day([OPEN], [change(at(10), relay, from, 'done')])], {
        agents: [body],
      });
      expect(rows.map((row) => row.atMs)).toEqual([at(10)]);
    }
  });

  test.each([5, -5])('a clock that is %p minutes off gives the rows of a right one', (off) => {
    const rowsWithClock = (offMin: number) => {
      const asks = (sinceMin: number, question: string) =>
        agentNow(relay, {
          status: 'blocked',
          sinceMs: at(12, sinceMin + offMin),
          blockedRequest: question,
        });
      // The second question came between two looks, so that only Herdr's time tells of it.
      const looks: [min: number, LatestAgentNow][] = [
        [0, asks(0, 'Left?')],
        [1, asks(0, 'Left?')],
        [20, asks(20, 'Right?')],
        [21, asks(20, 'Right?')],
      ];
      let memory: LatestMemory = new Map();
      for (const [min, seen] of looks) memory = rememberAgents(memory, [seen], at(12, min), at(0));
      const { rows } = latestOf([day([OPEN], [change(at(12), relay, 'working', 'blocked')])], {
        memory,
        agents: [asks(20, 'Right?')],
        nowMs: at(12, 21),
      });
      return stateRows(rows).map((row) => [row.changes[0]?.question, row.isOpen, row.atMs]);
    };
    expect(rowsWithClock(0)).toEqual([
      ['Right?', true, at(12, 20)],
      ['Left?', false, at(12)],
    ]);
    // A clock that is behind dates the second one early; nothing tells that it is.
    expect(rowsWithClock(off)).toEqual([
      ['Right?', true, at(12, off < 0 ? 15 : 20)],
      ['Left?', false, at(12)],
    ]);
  });

  test('an agent without a start time is the one last seen at its address', () => {
    const older = agentKey('t5', at(6));
    const latest = latestOf(
      [
        day(
          [OPEN],
          [
            change(at(9, 10), older, 'working', 'done'),
            change(at(10), relay, 'working', 'blocked'),
          ],
        ),
      ],
      { agents: [{ ...agentNow(relay, { status: 'blocked' }), createdMs: null }] },
    );
    expect(stateRows(latest.rows).map((row) => row.agents[0]?.bodyId)).toEqual(['body:t5', null]);
    expect(latest.agentsWithoutChange).toBe(0);
  });

  test('work that began before the record is "at least"', () => {
    const latest = latestOf([
      day(
        [OPEN],
        [change(at(9), relay, null, 'working'), change(at(9, 51), relay, 'working', 'blocked')],
      ),
    ]);
    expect(firstChange(latest)?.worked).toEqual({ ms: 51 * MINUTE, isAtLeast: true });
  });

  test('looking at a finished agent is no change; stopping under your eyes is "quiet"', () => {
    const latest = latestOf([
      day(
        [OPEN],
        [
          change(at(9, 30), relay, 'working', 'done'),
          change(at(9, 40), relay, 'done', 'idle'),
          change(at(10), relay, 'idle', 'working'),
          change(at(10, 30), relay, 'working', 'idle'),
        ],
      ),
    ]);
    expect(inShort(latest.rows)).toEqual(['quiet@10:30', 'finished@09:30']);
  });

  test('two windows that both record give one change', () => {
    const latest = latestOf([
      day(
        [OPEN],
        [
          change(at(9), relay, null, 'idle'),
          change(at(10), relay, 'idle', 'working'),
          change(at(10, 5), relay, null, 'working'),
          change(at(10, 20), relay, 'working', 'done'),
          change(at(10, 20, 2), relay, 'working', 'done'),
        ],
      ),
    ]);
    expect(inShort(latest.rows)).toEqual(['finished@10:20']);
    expect(firstChange(latest)?.worked).toEqual({ ms: 20 * MINUTE, isAtLeast: false });
  });

  test('a state that was not reported for a while is seen anew', () => {
    const latest = latestOf([
      day(
        [OPEN],
        [
          change(at(9, 30), relay, 'idle', 'working'),
          change(at(9, 40), relay, 'working', 'unknown'),
          change(at(10), relay, 'unknown', 'done'),
        ],
      ),
    ]);
    expect(firstChange(latest)?.when).toEqual({
      kind: 'between',
      fromMs: at(9, 30),
      toMs: at(10),
    });
  });

  test('an open question is listed however old it is, and other old changes are not', () => {
    const other = agentKey('t6', at(7));
    const days = [
      day(
        [OPEN],
        [
          change(at(9, 10), relay, 'working', 'blocked'),
          change(at(9, 11), other, 'working', 'done'),
        ],
      ),
    ];
    const agents = [
      agentNow(relay, { status: 'blocked', blockedRequest: 'Keep the old keys?' }),
      agentNow(other, { status: 'done' }),
    ];
    const latest = latestOf(days, { agents, fromMs: at(12), lastVisitMs: at(12) });
    expect(inShort(latest.rows)).toEqual(['asks@09:10']);
    expect(firstChange(latest)?.question).toBe('Keep the old keys?');
    expect(latest.olderOpen.asks).toBe(1);
    expect(latest.agentsWithoutChange).toBe(1);
    expect(latestOf(days, { fromMs: at(12) }).rows).toEqual([]);
  });
});

describe('names, tasks, and questions', () => {
  const days = [
    day(
      [OPEN],
      [
        change(at(9), relay, null, 'idle'),
        change(at(10), relay, 'idle', 'working'),
        change(at(10, 20), relay, 'working', 'blocked'),
        change(at(10, 20, 30), relay, 'blocked', 'working'),
        change(at(10, 21), relay, 'working', 'blocked'),
        change(at(10, 30), relay, 'blocked', 'working'),
        change(at(11), relay, 'working', 'done'),
        change(at(11, 30), relay, 'done', 'working'),
      ],
    ),
  ];
  const looks: readonly [number, Partial<LatestAgentNow>][] = [
    [at(10), { status: 'working', currentTask: 'Sort the charts' }],
    [at(10, 20), { status: 'blocked', blockedRequest: 'By date?', currentTask: 'Sort the charts' }],
    [at(10, 20, 30), { status: 'working', currentTask: 'Sort the charts' }],
    [at(10, 21), { status: 'blocked' }],
    [at(10, 22), { status: 'blocked', blockedRequest: 'Or by name?' }],
    [at(10, 30), { status: 'working' }],
    [at(11), { status: 'done', label: 'sorter', currentTask: 'Sort the charts' }],
    [at(11, 30), { status: 'working', label: 'writer', currentTask: 'Write the log' }],
  ];
  const memory = looks.reduce<LatestMemory>(
    (held, [nowMs, fields]) => rememberAgents(held, [agentNow(relay, fields)], nowMs, at(0)),
    new Map(),
  );
  const now = agentNow(relay, {
    status: 'working',
    label: 'writer',
    currentTask: 'Write the log',
    systemId: 'system:prism',
    systemName: 'Prism',
  });

  test('are those of the time of the change, also for two questions in one minute', () => {
    const { rows } = latestOf(days, { memory, agents: [now] });
    const told = stateRows(rows).map(({ changes: [c] }) => [c?.agent.name, c?.task, c?.question]);
    expect(told).toEqual([
      ['writer', 'Write the log', null],
      ['sorter', 'Sort the charts', null],
      ['name-t5', null, 'Or by name?'],
      ['name-t5', 'Sort the charts', 'By date?'],
    ]);
  });

  test('a second question in the same state is a question of its own', () => {
    const asks = (min: number, question: string) =>
      agentNow(relay, { status: 'blocked', sinceMs: at(10, min), blockedRequest: question });
    const first = rememberAgents(new Map(), [asks(0, 'Left?')], at(10), at(0));
    const held = rememberAgents(first, [asks(5, 'Right?')], at(10, 5), at(0));
    const told = (answered: boolean) => {
      const asked = change(at(10), relay, 'working', 'blocked');
      const answer = change(at(10, 8), relay, 'blocked', 'working');
      const { rows } = latestOf([day([OPEN], answered ? [asked, answer] : [asked])], {
        memory: held,
        agents: [answered ? agentNow(relay) : asks(5, 'Right?')],
      });
      return stateRows(rows).map((row) => [row.atMs, row.isOpen, row.changes[0]?.question]);
    };
    expect(told(false)).toEqual([
      [at(10, 5), true, 'Right?'],
      [at(10), false, 'Left?'],
    ]);
    expect(told(true)).toEqual([
      [at(10, 5), false, 'Right?'],
      [at(10), false, 'Left?'],
    ]);
  });

  test('after a restart the name is the one of now, and no task is shown', () => {
    const fresh = rememberAgents(new Map(), [now], at(12), at(0));
    for (const held of [fresh, new Map()]) {
      const { rows } = latestOf(days, { memory: held, agents: [now] });
      expect(stateRows(rows).map((row) => row.changes[0]?.agent.name)).toEqual(
        Array(4).fill('writer'),
      );
      expect(rows.flatMap((row) => (row.kind === 'wrote' ? [] : row.changes))).toSatisfy((all) =>
        all.every((c) => c.task === null && c.question === null),
      );
    }
  });

  test('who is gone keeps the remembered name and system, and has neither after a restart', () => {
    expect(stateRows(latestOf(days, { memory }).rows)[1]?.agents[0]).toMatchObject({
      name: 'sorter',
      system: { id: 'system:harbor', name: 'Harbor' },
      bodyId: null,
    });
    expect(stateRows(latestOf(days).rows)[1]?.agents[0]).toMatchObject({
      name: null,
      system: null,
      bodyId: null,
    });
  });

  test('another agent in the same terminal later does not lend its name', () => {
    const next = agentNow(agentKey('t5', at(12)), { status: 'idle' });
    const latest = latestOf(days, { agents: [next] });
    expect(stateRows(latest.rows).map((row) => row.agents[0]?.name)).toEqual(Array(4).fill(null));
  });

  test('memory forgets what was last seen before the list begins', () => {
    expect(rememberAgents(memory, [], at(13), at(11, 45)).size).toBe(0);
    const kept = rememberAgents(memory, [now], at(13), at(11)).get([...memory.keys()][0] ?? '');
    expect(kept?.map((note) => note.state)).toEqual(['done', 'working']);
  });
});

test('an earlier visit that is not known gives no news instead of none', () => {
  const days = [day([OPEN], [change(at(10), relay, 'working', 'done')])];
  expect(latestOf(days).news).toBeNull();
  expect(latestOf(days, { lastVisitMs: at(9) }).news?.finished).toBe(1);
  expect(latestOf(days, { lastVisitMs: at(10) }).news?.finished).toBe(0);
});
