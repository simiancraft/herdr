import { expect, test } from 'bun:test';
import {
  buildFactoryLane,
  collectFactorySources,
} from '../../../../../src/mods/simian-space/model/activity/factory-lanes.ts';
import type { RepositoryActivity } from '../../../../../src/mods/simian-space/model/types.ts';
import { activity, HOUR, localMs, moment } from './fixtures.ts';

const readAt = localMs(2026, 6, 16, 9);
const kept = [
  moment('closed-issue', readAt - HOUR, 2),
  moment('merged-pull-request', readAt - 3 * HOUR, 1),
];

function times(repositoryActivity: RepositoryActivity | null, fromMs: number) {
  const [source] = collectFactorySources([{ id: 'f-a', name: 'A line', repositoryActivity }]);
  return source === undefined ? undefined : buildFactoryLane(source, fromMs, readAt).times;
}

test('a kept list draws each moment at its time, oldest first', () => {
  const lane = times(activity(readAt, kept), readAt - 24 * HOUR);
  expect(lane).toMatchObject({ known: true, atLeast: false, readAtMs: readAt });
  expect(lane?.known === true ? lane.moments.map((m) => [m.number, m.kind]) : null).toEqual([
    [1, 'merged-pull-request'],
    [2, 'closed-issue'],
  ]);
  expect(lane?.known === true ? lane.moments[0]?.key : null).toBe(
    `factory:f-a/pr/example-org/demo#1@${readAt - 3 * HOUR}`,
  );
});

test('says when older moments were left out and may fall inside the window', () => {
  const cut = activity(readAt, kept, true);
  expect(times(cut, readAt - 24 * HOUR)).toMatchObject({ known: true, atLeast: true });
  expect(times(cut, readAt - 2 * HOUR)).toMatchObject({ known: true, atLeast: false });
  expect(times(activity(readAt, kept), readAt - 20 * 24 * HOUR)).toMatchObject({ atLeast: true });
});

test('a factory not read yet says so and carries nothing', () => {
  expect(times(null, readAt - HOUR)).toEqual({ known: false, reason: 'not-read' });
});
