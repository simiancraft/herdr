import { expect, test } from 'bun:test';
import { buildDemoSnapshot } from '../../../../src/mods/simian-space/model/demo.ts';
import {
  needsOf,
  needsYouHint,
  nextNeed,
} from '../../../../src/mods/simian-space/model/next-need.ts';
import { indexSnapshot } from '../../../../src/mods/simian-space/model/select/snapshot-index.ts';
import type { Body } from '../../../../src/mods/simian-space/model/types.ts';

const demo = buildDemoSnapshot(120000);
const source = demo.bodies[0];
const request = demo.attentionQueue[0];
if (!(source && request)) throw new Error('Missing demo data');

/** One agent per entry: its name, its state, and since when. */
const crew = (...entries: readonly (readonly [string, Body['status'], number | null])[]) => {
  const bodies = entries.map(([id, status, sinceMs]) => ({
    ...source,
    id,
    address: id,
    status,
    sinceMs,
  })) as Body[];
  const attentionQueue = bodies
    .filter((body) => body.status === 'blocked')
    .map((body) => ({ ...request, id: `att:${body.id}`, bodyId: body.id }));
  return indexSnapshot({ ...demo, bodies, attentionQueue });
};
const ids = (index: ReturnType<typeof crew>) => needsOf(index).map((need) => need.id);

test('those that wait come first, the longest first; then those that failed; nobody else', () => {
  const index = crew(
    ['failed-new', 'error', 9],
    ['calm', 'working', 1],
    ['late', 'blocked', 8],
    ['undated', 'blocked', null],
    ['failed-old', 'error', 2],
    ['early', 'blocked', 5],
  );
  expect(ids(index)).toEqual(['early', 'late', 'undated', 'failed-old', 'failed-new']);
});

test('each press goes to the next one, and after the last to the first', () => {
  const needs = needsOf(crew(['a', 'blocked', 1], ['b', 'blocked', 2], ['c', 'error', 1]));
  const seen: (string | undefined)[] = [];
  let last = nextNeed(needs, null);
  for (let press = 0; press < 5; press += 1) {
    seen.push(last?.id);
    last = nextNeed(needs, last);
  }
  expect(seen).toEqual(['a', 'b', 'c', 'a', 'b']);
  expect(nextNeed([], last)).toBeNull();
});

test('one that no longer waits is passed over, and a new one joins by its time', () => {
  const [first = null, second = null] = needsOf(
    crew(['a', 'blocked', 1], ['b', 'blocked', 2], ['d', 'blocked', 4]),
  );
  // "b" was answered while it was shown: its time still says who is next.
  const later = needsOf(crew(['a', 'blocked', 1], ['c', 'blocked', 3], ['d', 'blocked', 4]));
  expect(nextNeed(later, second)?.id).toBe('c');
  expect(nextNeed(later, first)?.id).toBe('c');
  expect(nextNeed(needsOf(crew(['a', 'blocked', 1])), second)?.id).toBe('a');
});

test('the hint says what a press does, and only Agents has a next one', () => {
  const six = crew(
    ['a', 'blocked', 1],
    ['b', 'blocked', 2],
    ['c', 'blocked', 3],
    ['d', 'blocked', 4],
    ['e', 'blocked', 5],
    ['f', 'blocked', 6],
  );
  expect(needsYouHint(six, 'agents')).toBe('Go to the next of 6 that need you');
  expect(needsYouHint(six, 'universe')).toBe(
    'Needs you: agents that ask for your input, oldest first',
  );
  const mixed = crew(['a', 'blocked', 1], ['b', 'error', 2]);
  expect(needsYouHint(mixed, 'agents')).toBe('Go to the next of 2 that need you (1 failed)');
  expect(needsYouHint(mixed, 'universe')).toBe('1 needs you, 1 failed');
  expect(needsYouHint(crew(['a', 'blocked', 1]), 'agents')).toBe('Go to the one that needs you');
  expect(needsYouHint(crew(['a', 'idle', 1]), 'agents')).toBe(
    'Needs you: agents that ask for your input, oldest first',
  );
});
