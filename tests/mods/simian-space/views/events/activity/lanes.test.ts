import { describe, expect, test } from 'bun:test';
import { buildActivity } from '../../../../../../src/mods/simian-space/model/activity/build.ts';
import type { RepositoryActivity } from '../../../../../../src/mods/simian-space/model/types.ts';
import {
  agentChartLane,
  chartAxis,
  factoryChartLane,
  formatLaneReading,
} from '../../../../../../src/mods/simian-space/views/events/activity/lanes.ts';
import {
  activity,
  afterwards,
  agentKey,
  agentNow,
  change,
  day,
  HOUR,
  localMs,
  MINUTE,
  moment,
} from '../../../model/activity/fixtures.ts';

const now = localMs(2026, 6, 16, 9, 30);
const AGENT = agentKey('t1', now - 20 * HOUR);

function view(repositoryActivity: RepositoryActivity | null) {
  return buildActivity({
    days: [
      day(
        [{ startMs: now - 4 * HOUR, endMs: now }],
        [
          change(now - 3 * HOUR, AGENT, null, 'working', 0),
          change(now - 2 * HOUR, AGENT, 'working', 'done', 1),
          change(now - HOUR, AGENT, 'done', 'working', 1),
          change(now - 10 * MINUTE, AGENT, 'working', 'blocked', 1),
        ],
        [afterwards(AGENT, [now - 5 * HOUR])],
      ),
    ],
    factories: [{ id: 'demo', name: 'Demo works', repositoryActivity }],
    agents: [agentNow(AGENT, 'Builder', { status: 'blocked', sinceMs: now - 10 * MINUTE })],
    nowMs: now,
    range: '24h',
    lastVisitMs: now - 12 * HOUR,
  });
}

describe('views/events/activity/lanes', () => {
  test('the axis names midnight by its date and marks the last visit', () => {
    const shown = view(null);
    const axis = chartAxis(shown);
    expect([axis.fromMs, axis.toMs]).toEqual([now - 24 * HOUR, now]);
    expect(axis.midnights).toEqual([localMs(2026, 6, 16)]);
    expect(axis.ticks.find((tick) => tick.atMs === localMs(2026, 6, 16))?.label).toBe('Jun 16');
    expect(axis.lastVisitMs).toBe(now - 12 * HOUR);
  });

  test('each state has its own look, and time nobody watched is hatched or absent', () => {
    const [lane] = view(null).agentLanes;
    if (lane === undefined) throw new Error('the agent has a lane');
    const chart = agentChartLane(lane);
    const tones = chart.stretches.map((stretch) => stretch.tone);
    expect(tones.slice(-4)).toEqual(['solid', 'thin', 'solid', 'alert']);
    expect(new Set(tones.slice(0, -4))).toEqual(new Set(['absent', 'hatched']));
    expect(chart.stretches[0]?.fromMs).toBe(now - 24 * HOUR);
    expect(chart.stretches.at(-1)?.toMs).toBe(now);
    expect(chart.moments.map((item) => item.shape)).toEqual(['ring', 'dot']);
    expect(chart.attention).toBe(true);
    expect(chart.label).toBe('Builder, 10 min, needs you');
  });

  test('merges are diamonds, closed issues are quiet dots, and unread time is hatched', () => {
    const shown = view(
      activity(
        now - HOUR,
        [
          moment('merged-pull-request', now - 2 * HOUR, 2),
          moment('closed-issue', now - 3 * HOUR, 1),
        ],
        true,
      ),
    );
    const [lane] = shown.factoryLanes;
    if (lane === undefined) throw new Error('the factory has a lane');
    const chart = factoryChartLane(lane, shown);
    expect(chart.moments.map(({ shape, tone }) => [shape, tone])).toEqual([
      ['dot', 'neutral'],
      ['diamond', undefined],
    ]);
    expect(chart.stretches.map(({ tone, fromMs, toMs }) => [tone, fromMs, toMs])).toEqual([
      ['hatched', now - 24 * HOUR, now - 3 * HOUR],
      ['hatched', now - HOUR, now],
    ]);
  });

  test('a factory that was never read is unknown from end to end', () => {
    const shown = view(null);
    const [lane] = shown.factoryLanes;
    if (lane === undefined) throw new Error('the factory has a lane');
    const { stretches, moments, label } = factoryChartLane(lane, shown);
    expect(moments).toEqual([]);
    expect(stretches).toEqual([
      {
        id: now - 24 * HOUR,
        tone: 'hatched',
        label: 'Not known: GitHub was not read yet',
        fromMs: now - 24 * HOUR,
        toMs: now,
      },
    ]);
    expect(label).toBe('Demo works, not known, not read yet');
  });

  test('a mark for several moments says whether they are turns or merges', () => {
    const shown = view(
      activity(now, [
        moment('merged-pull-request', now - HOUR, 2),
        moment('merged-pull-request', now - 2 * HOUR, 1),
      ]),
    );
    const [works] = shown.factoryLanes;
    const [builder] = shown.agentLanes;
    if (works === undefined || builder === undefined) throw new Error('both have a lane');
    const reading = (moments: ReturnType<typeof agentChartLane>['moments']) =>
      formatLaneReading(
        { kind: 'moments', mark: { moments } } as unknown as Parameters<
          typeof formatLaneReading
        >[0],
        now,
      );
    expect(reading(factoryChartLane(works, shown).moments)).toBe(
      '2 merged or closed · 07:30 to 08:30',
    );
    expect(reading(agentChartLane(builder).moments)).toBe('2 turns finished · 04:30 to 07:30');
  });
});
