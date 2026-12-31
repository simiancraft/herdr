import { describe, expect, test } from 'bun:test';
import { collectAgentSources } from '../../../../../src/mods/simian-space/model/activity/agent-sources.ts';
import { buildActivityAxis } from '../../../../../src/mods/simian-space/model/activity/axis.ts';
import { collectFactorySources } from '../../../../../src/mods/simian-space/model/activity/factory-lanes.ts';
import {
  activityPeriod,
  buildTiles,
} from '../../../../../src/mods/simian-space/model/activity/tiles.ts';
import type { ActivityAgentNow } from '../../../../../src/mods/simian-space/model/activity/types.ts';
import { buildRecordTimelines } from '../../../../../src/mods/simian-space/model/history/aggregate.ts';
import { activity, agentKey, agentNow, HOUR, localMs, MINUTE, moment } from './fixtures.ts';

const now = localMs(2026, 6, 16, 9);
const axis = buildActivityAxis('24h', now, null);
const period = activityPeriod(axis, null, now);

function tilesFor(agents: readonly ActivityAgentNow[], factories = collectFactorySources([])) {
  const sources = collectAgentSources(buildRecordTimelines([]), [], agents, now);
  return buildTiles(sources, [], factories, period, now);
}

describe('activity tiles', () => {
  test('cover the time since the last visit, or the range when no visit is stored', () => {
    expect(period).toEqual({ kind: 'range', range: '24h', fromMs: now - 24 * HOUR, toMs: now });
    expect(activityPeriod(axis, now - 72 * HOUR, now)).toEqual({
      kind: 'since',
      fromMs: now - 72 * HOUR,
      toMs: now,
    });
    expect(activityPeriod(axis, now + 1, now).kind).toBe('range');
  });

  test('needs you counts agents waiting now; the longest wait is known only with its start', () => {
    const waiting = agentNow(agentKey('t1', now - 5 * HOUR), 'Asker', {
      status: 'blocked',
      sinceMs: now - 30 * MINUTE,
    });
    const silent = agentNow(agentKey('t2', now - 5 * HOUR), 'Quiet', { status: 'blocked' });
    const busy = agentNow(agentKey('t3', now - 5 * HOUR), 'Busy', { status: 'working' });
    const tiles = tilesFor([waiting, silent, busy]);
    expect(tiles.needsYou.agents.count).toBe(2);
    expect(tiles.needsYou.longestWait).toMatchObject({
      known: true,
      forMs: 30 * MINUTE,
      othersUnknown: true,
    });
    expect(tilesFor([silent]).needsYou.longestWait).toEqual({
      known: false,
      reason: 'start-not-reported',
    });
  });

  test('repository tiles are lower bounds while a factory lacks times, and unknown when all do', () => {
    const factories = collectFactorySources([
      {
        id: 'f-a',
        name: 'A line',
        repositoryActivity: activity(now, [moment('closed-issue', now - HOUR, 3)]),
      },
      { id: 'f-b', name: 'B line', repositoryActivity: null },
    ]);
    const tiles = tilesFor([], factories);
    expect(tiles.closed.data).toMatchObject({
      known: true,
      items: { count: 1 },
      factories: { count: 1, keys: ['factory:f-a'] },
      factoriesWithoutTimes: { count: 1, keys: ['factory:f-b'] },
      atLeast: true,
      knownUntilMs: now,
    });
    expect(tiles.merged.data).toMatchObject({ known: true, items: { count: 0 }, atLeast: true });
    const without = [{ id: 'f-b', name: 'B line', repositoryActivity: null }];
    const unknown = tilesFor([], collectFactorySources(without));
    expect(unknown.merged.data).toMatchObject({ known: false, reason: 'times-not-known' });
  });
});
