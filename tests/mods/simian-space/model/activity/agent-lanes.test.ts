import { expect, test } from 'bun:test';
import { buildAgentLanes } from '../../../../../src/mods/simian-space/model/activity/agent-lanes.ts';
import { collectAgentSources } from '../../../../../src/mods/simian-space/model/activity/agent-sources.ts';
import type { ActivityAgentNow } from '../../../../../src/mods/simian-space/model/activity/types.ts';
import { buildRecordTimelines } from '../../../../../src/mods/simian-space/model/history/aggregate.ts';
import type { HistoryDayRecord } from '../../../../../src/mods/simian-space/model/history/types.ts';
import { agentKey, agentNow, change, day, HOUR, localMs, MINUTE } from './fixtures.ts';

const at = (hour: number, min = 0) => localMs(2026, 6, 16, hour, min);
const now = at(9);

function lanes(days: readonly HistoryDayRecord[], agents: readonly ActivityAgentNow[]) {
  const timelines = buildRecordTimelines(days, now);
  const sources = collectAgentSources(timelines, days, agents, now);
  return buildAgentLanes(sources, timelines.spans, now - HOUR, now);
}

test('lanes come by finished turns, then working time, then name, and leave out agents not there', () => {
  const alpha = agentKey('t1', at(7));
  const bravo = agentKey('t2', at(7));
  const charlie = agentKey('t3', at(7));
  const delta = agentKey('t4', at(7));
  const gone = agentKey('t9', localMs(2026, 6, 15, 7));
  const days = [
    day(
      [{ startMs: localMs(2026, 6, 15, 8), endMs: localMs(2026, 6, 15, 9) }],
      [change(localMs(2026, 6, 15, 8), gone, null, 'working')],
    ),
    day(
      [{ startMs: at(8), endMs: now }],
      [
        change(at(8), alpha, null, 'working', 0),
        change(at(8, 10), alpha, 'working', 'done', 1),
        change(at(8), bravo, null, 'working', 0),
        change(at(8, 40), bravo, 'working', 'done', 1),
        change(at(8), charlie, null, 'idle'),
        change(at(8), delta, null, 'idle'),
      ],
    ),
  ];
  const result = lanes(days, [
    agentNow(delta, 'Delta'),
    agentNow(charlie, 'Charlie'),
    agentNow(alpha, 'Alpha'),
    agentNow(bravo, 'Bravo'),
  ]);
  expect(result.map((l) => l.label)).toEqual(['Bravo', 'Alpha', 'Charlie', 'Delta']);
  expect(result[0]?.working).toEqual({ known: true, ms: 40 * MINUTE, atLeast: false });
  expect(result[0]?.coverage).toEqual({ coverage: 'full' });
});

test('counts are lower bounds only for time in which the agent could have been there', () => {
  const old = agentKey('t5', localMs(2026, 6, 15, 7));
  const fresh = agentKey('t6', at(8, 30));
  const days = [
    day(
      [{ startMs: at(8, 20), endMs: now }],
      [
        change(at(8, 20), old, null, 'working', 0),
        change(at(8, 50), old, 'working', 'done', 1),
        change(at(8, 30), fresh, null, 'working', 0),
        change(at(8, 45), fresh, 'working', 'done', 1),
      ],
    ),
  ];
  const result = lanes(days, [agentNow(old, 'Old'), agentNow(fresh, 'Fresh')]);
  const byLabel = new Map(result.map((l) => [l.label, l]));
  expect(byLabel.get('Old')?.finishedTurns).toEqual({ known: true, count: 1, atLeast: true });
  expect(byLabel.get('Old')?.coverage).toEqual({ coverage: 'part', observedShare: 40 / 60 });
  expect(byLabel.get('Fresh')?.finishedTurns).toEqual({ known: true, count: 1, atLeast: false });
  expect(byLabel.get('Fresh')?.coverage).toEqual({ coverage: 'full' });
});
