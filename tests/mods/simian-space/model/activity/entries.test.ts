import { describe, expect, test } from 'bun:test';
import { collectAgentSources } from '../../../../../src/mods/simian-space/model/activity/agent-sources.ts';
import { buildEntries } from '../../../../../src/mods/simian-space/model/activity/entries.ts';
import { collectFactorySources } from '../../../../../src/mods/simian-space/model/activity/factory-lanes.ts';
import type { ActivityAgentNow } from '../../../../../src/mods/simian-space/model/activity/types.ts';
import { buildRecordTimelines } from '../../../../../src/mods/simian-space/model/history/aggregate.ts';
import type { HistoryDayRecord } from '../../../../../src/mods/simian-space/model/history/types.ts';
import {
  activity,
  afterwards,
  agentKey,
  agentNow,
  change,
  day,
  localMs,
  moment,
} from './fixtures.ts';

const at = (hour: number, min = 0) => localMs(2026, 6, 16, hour, min);
const now = at(9);
const worker = agentKey('t1', at(5));

function entries(
  days: readonly HistoryDayRecord[],
  agents: readonly ActivityAgentNow[],
  factories = collectFactorySources([]),
) {
  const sources = collectAgentSources(buildRecordTimelines(days), days, agents, now);
  return buildEntries(sources, factories, at(6), now, now);
}

describe('activity entries', () => {
  test('group finished turns by agent and local hour, apart when they were read afterwards', () => {
    const days = [
      day(
        [{ startMs: at(8), endMs: now }],
        [
          change(at(8), worker, null, 'working', 0),
          change(at(8, 10), worker, 'working', 'done', 1),
          change(at(8, 15), worker, 'done', 'working', 1),
          change(at(8, 20), worker, 'working', 'done', 2),
        ],
        [afterwards(worker, [at(7, 15), at(7, 40), at(8, 5)])],
      ),
    ];
    const list = entries(days, [agentNow(worker, 'Worker')]);
    const turns = list.flatMap((e) => (e.kind === 'turns' ? [e] : []));
    expect(turns).toHaveLength(list.length);
    expect(turns.map((e) => [e.atMs, e.hourStartMs, e.count, e.readAfterwards])).toEqual([
      [at(8, 20), at(8), 2, false],
      [at(8, 5), at(8), 1, true],
      [at(7, 40), at(7), 2, true],
    ]);
    expect(turns[0]?.momentKeys).toHaveLength(2);
    expect(list[0]?.target).toMatchObject({ kind: 'agent', bodyId: 'body:t1' });
  });

  test('a current request reads as Events shows it, and a merge without an address targets its factory', () => {
    const asking = agentNow(worker, 'Worker', {
      status: 'blocked',
      sinceMs: at(8, 50),
      blockedKind: 'permission',
    });
    const silent = agentNow(agentKey('t2', at(5)), 'Silent', { status: 'blocked' });
    const noAddress = { ...moment('merged-pull-request', at(7), 9), url: null };
    const factories = collectFactorySources([
      { id: 'f-a', name: 'A line', repositoryActivity: activity(now, [noAddress]) },
    ]);
    const list = entries([], [asking, silent], factories);
    expect(list.map((e) => e.kind)).toEqual(['request', 'request', 'merged-pull-request']);
    expect(list[0]).toMatchObject({ label: 'Silent', text: null, waitingSinceMs: null, atMs: now });
    expect(list[1]).toMatchObject({ text: 'Asks for permission', isReportedText: false });
    expect(list[2]?.target).toEqual({ kind: 'factory', factoryId: 'f-a' });
  });
});
