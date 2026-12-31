import { describe, expect, test } from 'bun:test';
import {
  NO_TASKS,
  observeBackgroundTasks,
  type SeenTasks,
} from '../../../../../src/mods/simian-space/model/live/background-tasks.ts';
import { parseRawTerminal } from '../../../../../src/mods/simian-space/model/live/parse.ts';
import type { RawTerminal } from '../../../../../src/mods/simian-space/model/types.ts';

function terminal(records: unknown, more: object = {}): RawTerminal {
  const parsed = parseRawTerminal({
    address: 't1',
    state: 'live',
    created_ms: 1_700_000_000_000,
    records,
    ...more,
  });
  if (parsed === null) throw new Error('no terminal');
  return parsed;
}
const working = { app: 'claude-code', state: 'working', title: 'Compare paths' };
const first = (seen: SeenTasks) =>
  seen.get('t1')?.tasks.map((task) => [task.id, task.state, task.firstSeenMs]);

describe('background tasks of a terminal', () => {
  test('parses name and state, skips entries without a state, and orders them by id', () => {
    const read = terminal({
      b: { state: 'done', title: '  ' },
      a: { ...working, msg: 'more' },
      c: { app: 'x' },
      d: null,
      e: { state: 'thinking' },
    });
    expect(read.backgroundTasks).toEqual([
      { id: 'a', app: 'claude-code', title: 'Compare paths', state: 'working' },
      { id: 'b', app: null, title: null, state: 'done' },
      { id: 'e', app: null, title: null, state: 'unknown' },
    ]);
    for (const none of [undefined, null, [], {}, 'x', { a: {} }]) {
      expect(terminal(none)).not.toHaveProperty('backgroundTasks');
    }
  });

  test('keeps when each was first seen while its name and state change', () => {
    const one = observeBackgroundTasks(NO_TASKS, [terminal({ a: working })], 1000);
    expect(first(one)).toEqual([['a', 'working', 1000]]);
    const same = observeBackgroundTasks(one, [terminal({ a: { ...working } })], 2000);
    expect(same.get('t1')?.tasks).toBe(one.get('t1')?.tasks as never);
    const two = observeBackgroundTasks(
      same,
      [terminal({ a: { ...working, state: 'done', title: 'Other' }, b: working })],
      3000,
    );
    expect(first(two)).toEqual([
      ['a', 'done', 1000],
      ['b', 'working', 3000],
    ]);
    expect(two.get('t1')?.tasks[0]?.title).toBe('Other');
  });

  test('never claims more than it saw: gone, ended, or another program starts from now', () => {
    const seen = observeBackgroundTasks(NO_TASKS, [terminal({ a: working })], 1000);
    const gone = observeBackgroundTasks(seen, [terminal({})], 2000);
    expect(gone.size).toBe(0);
    expect(first(observeBackgroundTasks(gone, [terminal({ a: working })], 3000))).toEqual([
      ['a', 'working', 3000],
    ]);
    const ended = terminal({ a: working }, { state: 'finished' });
    expect(observeBackgroundTasks(seen, [ended], 2000).size).toBe(0);
    const restarted = terminal({ a: working }, { created_ms: 1_700_000_000_001 });
    expect(first(observeBackgroundTasks(seen, [restarted], 2000))).toEqual([
      ['a', 'working', 2000],
    ]);
  });
});
