import { expect, test } from 'bun:test';
import { BURNDOWN_BLUEPRINT } from '../../../../../src/mods/simian-space/model/blueprint.data.ts';
import { buildDemoSnapshot } from '../../../../../src/mods/simian-space/model/demo.ts';
import {
  bandRange,
  factoryActivity,
  factoryLayout,
  phaseDisplay,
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

test('a repository can be moving while the line is quiet, without carrying yesterday into today', () => {
  const f = buildDemoSnapshot(now).factories[1];
  if (!f) throw new Error('Missing demo fixture');
  const { demoHistory: _, ...board } = f;
  const recent = {
    ...board,
    summary: {
      open: 0,
      review: 0,
      unknown: 0,
      phases: {},
      repositories: ['example/demo'],
      line: { stationAt: now - 58 * 86400000, boardAt: now, done: 0, total: 0 },
    },
    repositoryActivity: {
      readAt: now,
      latest: now - 120000,
      merged: Array(14).fill(1),
      closed: Array(14).fill(0),
    },
  };
  const activity = factoryActivity(recent, now);
  expect(activity.status).toBe('Moving');
  expect(activity.reason).toContain('Repository');
  expect(factoryActivity(recent, now + 86400000).history).toBeNull();
  expect(factoryActivity({ ...recent, repositoryActivity: null }, now).status).toBe('Line quiet');
});

test('only known phase names replace their leading emoji with the matching blueprint icon', () => {
  for (const phase of BURNDOWN_BLUEPRINT.phases) {
    expect(phaseDisplay(`${phase.emoji} ${phase.label}`)).toEqual({
      key: phase.key,
      label: phase.label,
      icon: `mods/simian-space/phase-${phase.key}.svg`,
    });
  }
  expect(phaseDisplay('🌱 New phase')).toEqual({ label: '🌱 New phase', key: null, icon: null });
  expect(phaseDisplay('Pre Review').icon).toBeNull();
});

test('band ranges follow the scrolled cards and clamp after resizing', () => {
  expect(bandRange(0, 210, 2, 5)).toEqual({ first: 0, end: 2 });
  expect(bandRange(217, 210, 2, 5)).toEqual({ first: 1, end: 3 });
  expect(bandRange(654, 210, 2, 5)).toEqual({ first: 3, end: 5 });
  expect(bandRange(654, 210, 4, 5)).toEqual({ first: 1, end: 5 });
});
