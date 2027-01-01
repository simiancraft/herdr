import { expect, test } from 'bun:test';
import { ICONS } from '../../../../../src/mods/simian-space/model/assets.ts';
import { BURNDOWN_BLUEPRINT } from '../../../../../src/mods/simian-space/model/blueprint.data.ts';
import { buildDemoSnapshot } from '../../../../../src/mods/simian-space/model/demo.ts';
import {
  bandRange,
  factoryActivity,
  factoryHome,
  factoryLayout,
  overviewDifference,
  phaseDisplay,
} from '../../../../../src/mods/simian-space/model/factory/activity.ts';
import {
  boardCounts,
  buildFactorySnapshot,
} from '../../../../../src/mods/simian-space/model/factory/snapshot.ts';
import {
  factoryTotals,
  overviewCounts,
  stationCountLabel,
} from '../../../../../src/mods/simian-space/model/factory/totals.ts';
import { unmatchedReason } from '../../../../../src/mods/simian-space/model/format/card.ts';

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

test('only open decisions survive the transition from summary to full board', () => {
  const status = { name: 'Needs decision' };
  const nodes = ['OPEN', 'CLOSED', null].map((state, i) => ({
    id: String(i),
    status,
    content: { __typename: 'Issue', state },
  }));
  const page = {
    data: {
      organization: {
        projectV2: {
          fields: { nodes: [{ name: 'Status', options: [status] }] },
          items: { totalCount: nodes.length, nodes },
        },
      },
    },
  };
  const snapshot = buildFactorySnapshot([page], BURNDOWN_BLUEPRINT, now);
  expect(boardCounts([page], BURNDOWN_BLUEPRINT).review).toBe(1);
  expect(snapshot.decisionCount).toBe(1);
  expect(factoryTotals(snapshot).decisionCount).toBe(1);
  expect(overviewCounts(snapshot).review).toBe(1);
  const human = snapshot.stations.find((s) => s.role === 'decision' && s.cardIds.length);
  if (!human) throw new Error('Missing decision station');
  expect(stationCountLabel(human, snapshot.cards)).toBe('3 cards · 1 open');
  expect(stationCountLabel(human, snapshot.cards, true)).toBe('1 of 3 open');
});
test('distinguish missing statuses and unknown columns in the same tray', () => {
  const note = unmatchedReason([
    { boardStatus: null },
    { boardStatus: 'Sign off' },
    { boardStatus: 'Sign off' },
  ]);
  expect(note).toContain('1 card has no status on the board');
  expect(note).toContain('2 cards are in unmapped columns (Sign off)');
});

test('only explain count differences when a matching overview label exists', () => {
  const board = buildDemoSnapshot(now).factories[0];
  if (!board) throw new Error('No board');
  const factory = {
    ...board,
    summary: { open: 3, review: 0, unknown: 0, phases: { Ready: 0, Human: 3 } },
  };
  expect(overviewDifference(factory, 'phase-ready', 6)).toContain('0 open cards');
  expect(overviewDifference(factory, 'phase-human', 3)).toBeNull();
  expect(overviewDifference(factory, 'phase-custom', 1)).toBeNull();
});

test('orange rows sum to board decisions across renamed, parked-only, and decision-only boards', () => {
  const blueprint = {
    ...BURNDOWN_BLUEPRINT,
    lanes: BURNDOWN_BLUEPRINT.lanes.map((lane) => {
      const name = lane.key === 'H1' ? 'Approval' : lane.key === 'H3' ? 'Shelf' : null;
      return name ? { ...lane, name, label: name } : lane;
    }),
  };
  function board(options: string[]) {
    const nodes = options.flatMap((name) =>
      ['OPEN', 'CLOSED', null].map((state, i) => ({
        id: name + i,
        status: { name },
        phase: { name: 'Human' },
        content: { __typename: 'Issue', state },
      })),
    );
    const projectV2 = {
      fields: { nodes: [{ name: 'Status', options: options.map((name) => ({ name })) }] },
      items: { nodes, totalCount: nodes.length },
    };
    const pages = [{ data: { organization: { projectV2 } } }];
    const summary = boardCounts(pages, blueprint);
    const full = buildFactorySnapshot(pages, blueprint, now);
    const row = factoryActivity({ ...full, stations: [], cards: [], summary }, now);
    expect(row.phases).toEqual(factoryActivity(full, now).phases.filter((p) => p[2]));
    return row;
  }
  const rows = [board(['Approval', 'Shelf']), board(['Shelf']), board(['Approval'])];
  expect(rows.map((row) => row.phases.filter((p) => p[2]).map((p) => [p[0], p[1]]))).toEqual([
    [
      ['Decisions', 1],
      ['Parked', 1],
    ],
    [['Parked', 1]],
    [['Decisions', 1]],
  ]);
  const orange = rows
    .flatMap((row) => row.phases)
    .filter((p) => p[2] === 'decision')
    .reduce((n, p) => n + p[1], 0);
  expect(orange).toBe(rows.reduce((n, row) => n + (row.counts?.review ?? 0), 0));
});

test('the way to the factories in the folded rail is a drawing, or the number of factories', () => {
  const snapshot = buildDemoSnapshot(now);
  const mark = (factoryRegister: number | 'pending' | 'failed') =>
    factoryHome({ ...snapshot, factoryRegister }, now).mark;
  expect(mark('pending')).toEqual({ icon: ICONS.factory });
  expect(mark('failed')).toEqual({ icon: ICONS.failed });
  expect(mark(0)).toEqual({ icon: ICONS.plus });
  expect(mark(3)).toEqual({ label: '3' });
});
