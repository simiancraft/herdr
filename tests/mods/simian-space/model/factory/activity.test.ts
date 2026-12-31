import { expect, test } from 'bun:test';
import { BURNDOWN_BLUEPRINT } from '../../../../../src/mods/simian-space/model/blueprint.data.ts';
import { buildDemoSnapshot } from '../../../../../src/mods/simian-space/model/demo.ts';
import {
  factoryActivity,
  factoryLayout,
} from '../../../../../src/mods/simian-space/model/factory/activity.ts';
import { boardCounts } from '../../../../../src/mods/simian-space/model/factory/snapshot.ts';

const now = Date.UTC(2026, 9, 4, 12);
test('station time is independent of edits, and every phase and done denominator survive summarizing', () => {
  const nodes = [
    {
      id: 'one',
      phase: { name: 'Human' },
      status: { name: 'Needs decision', updatedAt: new Date(now - 3600000).toISOString() },
      content: { __typename: 'Issue', state: 'OPEN' },
    },
    {
      id: 'two',
      phase: { name: 'Done' },
      status: { name: 'Done', updatedAt: new Date(now - 7200000).toISOString() },
      content: { __typename: 'Issue', state: 'CLOSED' },
    },
  ];
  const page = {
    data: {
      organization: {
        projectV2: {
          updatedAt: new Date(now).toISOString(),
          fields: {
            nodes: [
              { name: 'Phase', options: ['Human', 'Panel', 'Done'].map((name) => ({ name })) },
              { name: 'Status', options: [{ name: 'Needs decision' }] },
            ],
          },
          items: { totalCount: 2, nodes },
        },
      },
    },
  };
  const result = boardCounts([page], BURNDOWN_BLUEPRINT);
  expect(result.line).toEqual({ stationAt: now - 3600000, boardAt: now, done: 1, total: 2 });
  expect(result.phases).toEqual({ Human: 1, Panel: 0, Done: 0 });
  const f = buildDemoSnapshot(now).factories[0];
  if (!f) throw new Error('Missing demo board');
  const board = { ...f, summary: result, staleError: null };
  expect(factoryActivity(board, now).moving).toBe(true);
  expect(factoryActivity(board, now + 23 * 3600000).status).toBe('Quiet for 1d');
  expect(factoryActivity({ ...board, staleError: 'Unavailable' }, now).moving).toBe(false);
  expect(factoryActivity({ ...board, summary: null }, now).status).toBe('Not read');
});
test('five columns fit desktop, two stay compact, and narrow cards wrap', () => {
  expect(factoryLayout(1012, 890, 5).columns).toBe(5);
  expect(factoryLayout(1400, 890, 2).column).toBeLessThanOrEqual(340);
  expect(factoryLayout(320, 400, 5).columns).toBe(1);
  expect(factoryLayout(320, 400, 5).bandHeight).toBeLessThan(140);
});
