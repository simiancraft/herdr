import { describe, expect, test } from 'bun:test';
import type { TrendPlot } from '../../../../../../src/lib/simian-herdr-ui/components/trend-chart/trend-plot.ts';
import { demoRecordState } from '../../../../../../src/mods/simian-space/model/demo/factory-records.ts';
import {
  createLifeScoreReader,
  type LifeSubject,
} from '../../../../../../src/mods/simian-space/model/factory/life.ts';
import type { ScoreAxis } from '../../../../../../src/mods/simian-space/model/factory/race.ts';
import type { ScoreMetric } from '../../../../../../src/mods/simian-space/model/factory/score.ts';
import { setupKitTestEnv } from '../../../../../lib/simian-herdr-ui/standin.ts';
import { findCollisions } from '../../../../../lib/simian-herdr-ui/trend-collisions.ts';
import { DAY, NOW, subject } from '../../../model/factory/life-fixtures.ts';

await setupKitTestEnv();

const { createTrendPlotReader } = await import(
  '../../../../../../src/lib/simian-herdr-ui/components/trend-chart/trend-plot.ts'
);

const METRICS: readonly ScoreMetric[] = ['merged', 'closed', 'opened', 'points'];
const AXES: readonly ScoreAxis[] = ['age', 'date'];
/** The chart in a wide window, in a middling one, and in one of 640 pixels. */
const WIDTHS = [1100, 692, 560, 340];

const DEMO: readonly LifeSubject[] = [
  ['fac-nebula', 'Aurora Loom'],
  ['ember-kiln', 'Ember Kiln'],
  ['tidal-archive', 'Tidal Archive'],
  ['zephyr-foundry', 'Zephyr Foundry'],
  ['solstice-array', 'Solstice Array'],
].map(([id = '', name = '']) => ({
  id,
  name,
  repositories: [`example/${id}`],
  state: demoRecordState(id, `example/${id}`, NOW),
}));

const EIGHT: readonly LifeSubject[] = [
  { ...subject('a', 210, 1, 3), name: 'Aurora Loom' },
  { ...subject('b', 175, 2, 0), name: 'Ember Kiln' },
  { ...subject('c', 900, 1, 0, 'example/c', NOW - 400 * DAY), name: 'Tidal Archive' },
  { ...subject('d', 60, 1), name: 'Copper Reef' },
  { ...subject('e', 14, 8, 5), name: 'Long Range Survey Works' },
  {
    ...subject('f', 1, 1),
    name: 'Glass Harbor',
    state: { kind: 'reading', from: null, reachesMs: NOW - 40 * DAY, items: 90 },
  },
  { ...subject('g', 1, 1), name: 'Quiet Mill', state: { kind: 'waiting', on: 'file' } },
  { ...subject('h', 1, 1), name: 'North Vault', state: { kind: 'not-started' } },
];

/** Places the chart of one opened factory as the score panel does. */
function place(
  subjects: readonly LifeSubject[],
  openedId: string,
  metric: ScoreMetric,
  axis: ScoreAxis,
  width: number,
): TrendPlot {
  const score = createLifeScoreReader()(subjects, openedId, metric, axis);
  return createTrendPlotReader()(
    {
      id: 'score',
      label: 'Score',
      emptyLabel: 'Nothing',
      domain: score.domain,
      ticks: [],
      lines: score.lines.map((line) => ({
        id: line.id,
        label: subjects.find(({ id }) => id === line.id)?.name ?? line.id,
        points: line.points,
        color: '#ffffff',
        mark: 'circle',
        dash: 'solid',
        emphasis: line.id === openedId ? 'strong' : 'normal',
      })),
      events: score.flags.map((flag) => ({
        x: flag.x,
        y: flag.selfTotal,
        lineId: openedId,
        label: flag.otherId,
        detail: '',
      })),
      formatValue: (value) => String(Math.round(value)),
    },
    width,
    210,
  );
}

describe('views/factory/life/score: names, flags, and marks of real scores', () => {
  test.each([
    ['the five demo factories', DEMO],
    ['eight factories, three without a record', EIGHT],
  ] as const)('%s keep clear of each other, whichever is open', (_name, subjects) => {
    const seen = { flags: 0, inside: 0, column: 0 };
    const problems: string[] = [];
    for (const { id } of subjects) {
      for (const metric of METRICS) {
        for (const axis of AXES) {
          for (const width of WIDTHS) {
            const plot = place(subjects, id, metric, axis, width);
            const where = `${id} ${metric} ${axis} ${width}`;
            problems.push(...findCollisions(plot).map((problem) => `${where}: ${problem}`));
            seen.flags += plot.flags.length;
            for (const { side } of plot.names) seen[side === 'column' ? 'column' : 'inside'] += 1;
          }
        }
      }
    }
    expect(problems).toEqual([]);
    expect(Math.min(seen.flags, seen.inside, seen.column)).toBeGreaterThan(0);
  });
});
