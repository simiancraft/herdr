import { describe, expect, test } from 'bun:test';
import { buildActivity } from '../../../../../src/mods/simian-space/model/activity/build.ts';
import type {
  ActivityCounted,
  ActivityInput,
  ActivityView,
} from '../../../../../src/mods/simian-space/model/activity/types.ts';
import type {
  HistoryAgentChange,
  HistoryDayRecord,
} from '../../../../../src/mods/simian-space/model/history/types.ts';
import type { RepositoryMoment } from '../../../../../src/mods/simian-space/model/types.ts';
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
} from './fixtures.ts';

const at = (date: number, hour: number, min = 0) => localMs(2026, 6, date, hour, min);
const now = at(16, 9);
const BUILDER = agentKey('t1', at(15, 8));
const SPAN_15 = { startMs: at(15, 9), endMs: at(15, 18) };
const SPAN_16 = { startMs: at(16, 8), endMs: now };

function nightDays(recovered: boolean): HistoryDayRecord[] {
  return [
    day(
      [SPAN_15],
      [
        change(at(15, 9), BUILDER, null, 'working', 0),
        change(at(15, 10), BUILDER, 'working', 'done', 1),
        change(at(15, 11), BUILDER, 'done', 'working', 1),
        change(at(15, 17), BUILDER, 'working', 'done', 2),
      ],
      recovered ? [afterwards(BUILDER, [at(15, 23)])] : undefined,
    ),
    day(
      [SPAN_16],
      [
        change(at(16, 8), BUILDER, null, 'idle', 2),
        change(at(16, 8, 30), BUILDER, 'idle', 'working', 2),
        change(at(16, 8, 45), BUILDER, 'working', 'done', 3),
      ],
      recovered ? [afterwards(BUILDER, [at(16, 1, 30)])] : undefined,
    ),
  ];
}

function input(fields: Partial<ActivityInput>): ActivityInput {
  return {
    days: [],
    factories: [],
    agents: [],
    nowMs: now,
    range: '24h',
    lastVisitMs: null,
    ...fields,
  };
}

function everyCounted(view: ActivityView): ActivityCounted[] {
  const { needsYou, finishedTurns, merged, closed } = view.tiles;
  const out: ActivityCounted[] = [needsYou.agents];
  if (finishedTurns.data.known) {
    const d = finishedTurns.data;
    out.push(d.turns, d.agents, d.ended, d.readAfterwards);
  }
  for (const tile of [merged, closed]) {
    out.push(tile.data.factoriesWithoutTimes);
    if (tile.data.known) out.push(tile.data.items, tile.data.factories);
  }
  return out;
}

describe('activity', () => {
  test('a first visit without a stored one covers the chosen range', () => {
    const view = buildActivity(
      input({ days: nightDays(false), agents: [agentNow(BUILDER, 'Builder')] }),
    );
    expect(view.axis.lastVisit).toEqual({ kind: 'not-stored' });
    const range = {
      kind: 'range',
      range: '24h',
      fromMs: now - 24 * HOUR,
      toMs: now,
    } as const;
    expect(view.tiles.finishedTurns.period).toEqual(range);
    expect(view.tiles.merged.period).toEqual(range);
    expect(view.tiles.needsYou.period).toEqual({ kind: 'now', atMs: now });
  });

  test('a night away with session reading off: a gap, lower bounds, and no recovered moments', () => {
    const view = buildActivity(
      input({
        days: nightDays(false),
        agents: [agentNow(BUILDER, 'Builder')],
        lastVisitMs: at(15, 18),
      }),
    );
    expect(view.coverage).toEqual({ coverage: 'part', observedShare: 10 / 24 });
    const lane = view.agentLanes[0];
    expect(lane?.label).toBe('Builder');
    expect(lane?.finishedTurns).toEqual({ known: true, count: 3, atLeast: true });
    expect(lane?.moments.every((m) => m.source === 'observed')).toBe(true);
    expect(lane?.readAfterwardsTurns).toBe(0);
    expect(lane?.stretches).toContainEqual({
      state: 'unobserved',
      reason: 'not-recording',
      fromMs: at(15, 18),
      toMs: at(16, 8),
    });
    expect(lane?.working).toEqual({ known: true, ms: 7 * HOUR + 15 * MINUTE, atLeast: true });
    expect(view.axis.lastVisit).toEqual({ kind: 'in-range', atMs: at(15, 18) });
    const turns = view.tiles.finishedTurns;
    expect(turns.period).toEqual({ kind: 'since', fromMs: at(15, 18), toMs: now });
    expect(turns.data).toMatchObject({
      known: true,
      turns: { count: 1 },
      readAfterwards: { count: 0 },
      atLeast: true,
      coverage: { coverage: 'part', observedShare: 1 / 15 },
    });
    expect(view.entries.map((e) => [e.kind, e.atMs])).toEqual([
      ['turns', at(16, 8, 45)],
      ['turns', at(15, 17)],
      ['turns', at(15, 10)],
    ]);
  });

  test('a partly recovered night with a merge inside the gap', () => {
    const merge = moment('merged-pull-request', at(16, 2), 41, 'Speed up the parser');
    const readAtMs = now - 10 * MINUTE;
    const view = buildActivity(
      input({
        days: nightDays(true),
        agents: [agentNow(BUILDER, 'Builder')],
        factories: [
          { id: 'f-one', name: 'Demo line', repositoryActivity: activity(readAtMs, [merge]) },
        ],
        lastVisitMs: at(15, 18),
      }),
    );
    const lane = view.agentLanes[0];
    expect(lane?.finishedTurns).toEqual({ known: true, count: 5, atLeast: true });
    expect(lane?.readAfterwardsTurns).toBe(2);
    const gap = lane?.stretches.find(
      (s) => s.state === 'unobserved' && s.reason === 'not-recording',
    );
    const read = lane?.moments.filter((m) => m.source === 'read-afterwards') ?? [];
    expect(read.map((m) => m.atMs)).toEqual([at(15, 23), at(16, 1, 30)]);
    expect(read.every((m) => m.atMs > (gap?.fromMs ?? 0) && m.atMs < (gap?.toMs ?? 0))).toBe(true);
    const times = view.factoryLanes[0]?.times;
    expect(times).toMatchObject({ known: true, atLeast: false, readAtMs });
    expect(times?.known === true ? times.moments.map((m) => m.atMs) : null).toEqual([at(16, 2)]);
    const merged = view.tiles.merged.data;
    expect(merged).toMatchObject({ known: true, items: { count: 1 }, factories: { count: 1 } });
    expect(view.tiles.closed.data).toMatchObject({ known: true, items: { count: 0 } });
    expect(view.tiles.finishedTurns.data).toMatchObject({
      turns: { count: 3 },
      readAfterwards: { count: 2 },
    });
    const entry = view.entries.find((e) => e.kind === 'merged-pull-request');
    expect(entry).toMatchObject({
      title: 'Speed up the parser',
      factoryName: 'Demo line',
      target: { kind: 'url', url: 'https://github.com/example-org/demo/pull/41' },
    });
    const flagged = view.entries.filter((e) => e.kind === 'turns' && e.readAfterwards);
    expect(flagged.map((e) => e.atMs)).toEqual([at(16, 1, 30), at(15, 23)]);
  });

  test('every tile number equals the count of its evidence, and the evidence can be found', () => {
    const view = buildActivity(
      input({
        days: nightDays(true),
        agents: [agentNow(BUILDER, 'Builder', { status: 'blocked', sinceMs: now - HOUR })],
        factories: [
          {
            id: 'f-one',
            name: 'Demo line',
            repositoryActivity: activity(now, [
              moment('closed-issue', at(16, 3), 7),
              moment('merged-pull-request', at(16, 2), 41),
            ]),
          },
          { id: 'f-old', name: 'Old line', repositoryActivity: activity(now) },
        ],
        lastVisitMs: at(15, 18),
      }),
    );
    const laneKeys = new Set([
      ...view.agentLanes.map((l) => l.key),
      ...view.factoryLanes.map((l) => l.key),
    ]);
    const momentKeys = new Set(view.entries.flatMap((e) => e.momentKeys));
    const counted = everyCounted(view);
    expect(counted.length).toBeGreaterThan(8);
    for (const item of counted) {
      expect(item.count).toBe(item.keys.length);
      for (const key of item.keys) expect(laneKeys.has(key) || momentKeys.has(key)).toBe(true);
    }
    expect(view.tiles.needsYou.agents.count).toBe(1);
    expect(view.tiles.merged.data).toMatchObject({ known: true, atLeast: true });
  });

  test('an agent that waits now comes first; one that waited earlier does not ask again', () => {
    const reviewer = agentKey('t2', at(15, 8));
    const planner = agentKey('t3', at(15, 8));
    const changes: HistoryAgentChange[] = [
      change(at(16, 8), reviewer, null, 'working', 0),
      change(at(16, 8, 40), reviewer, 'working', 'blocked', 0),
      change(at(16, 8), planner, null, 'working', 0),
      change(at(16, 8, 10), planner, 'working', 'blocked', 0),
      change(at(16, 8, 20), planner, 'blocked', 'working', 0),
      change(at(16, 8, 30), planner, 'working', 'done', 1),
      change(at(16, 8, 35), planner, 'done', 'working', 1),
      change(at(16, 8, 50), planner, 'working', 'done', 2),
    ];
    const view = buildActivity(
      input({
        days: [day([SPAN_16], changes)],
        range: '1h',
        agents: [
          agentNow(planner, 'Planner'),
          agentNow(reviewer, 'Reviewer', {
            status: 'blocked',
            sinceMs: at(16, 8, 40),
            blockedRequest: '  May I run the migration?  ',
          }),
        ],
      }),
    );
    expect(view.coverage).toEqual({ coverage: 'full' });
    expect(view.agentLanes.map((l) => l.label)).toEqual(['Reviewer', 'Planner']);
    expect(view.agentLanes[1]?.finishedTurns).toEqual({ known: true, count: 2, atLeast: false });
    expect(view.agentLanes[1]?.stretches).toContainEqual({
      state: 'waiting',
      status: 'blocked',
      fromMs: at(16, 8, 10),
      toMs: at(16, 8, 20),
    });
    expect(view.agentLanes[0]?.now).toEqual({
      present: true,
      bodyId: 'body:t2',
      status: 'blocked',
      waiting: { startKnown: true, sinceMs: at(16, 8, 40), forMs: 20 * MINUTE },
    });
    expect(view.tiles.needsYou.agents.keys).toEqual([view.agentLanes[0]?.key ?? 'missing']);
    expect(view.tiles.needsYou.longestWait).toMatchObject({ known: true, forMs: 20 * MINUTE });
    const requests = view.entries.filter((e) => e.kind === 'request');
    expect(requests).toHaveLength(1);
    expect(requests[0]).toMatchObject({
      label: 'Reviewer',
      text: 'May I run the migration?',
      isReportedText: true,
      waitingSinceMs: at(16, 8, 40),
      target: { kind: 'agent', bodyId: 'body:t2' },
    });
  });

  test('the same agent key on two machines stays two lanes', () => {
    const north = agentKey('t3', at(15, 8), 'north');
    const south = agentKey('t3', at(15, 8), 'south');
    const view = buildActivity(
      input({
        range: '1h',
        days: [
          day(
            [SPAN_16],
            [change(at(16, 8), north, null, 'working'), change(at(16, 8), south, null, 'idle')],
          ),
        ],
        agents: [agentNow(north, 'North builder'), agentNow(south, 'South builder')],
      }),
    );
    expect(view.agentLanes).toHaveLength(2);
    const byLabel = new Map(view.agentLanes.map((l) => [l.label, l]));
    const northLane = byLabel.get('North builder');
    const southLane = byLabel.get('South builder');
    expect(northLane?.identity).toMatchObject({ kind: 'terminal', agent: north });
    expect(southLane?.identity).toMatchObject({ kind: 'terminal', agent: south });
    expect(northLane?.working).toEqual({ known: true, ms: HOUR, atLeast: false });
    expect(southLane?.working).toEqual({ known: true, ms: 0, atLeast: false });
  });

  test('an empty day says nothing is known instead of zero', () => {
    const view = buildActivity(input({}));
    expect(view.coverage).toEqual({ coverage: 'none' });
    expect(view.agentLanes).toEqual([]);
    expect(view.factoryLanes).toEqual([]);
    expect(view.entries).toEqual([]);
    expect(view.tiles.finishedTurns.data).toEqual({ known: false });
    expect(view.tiles.merged.data).toMatchObject({ known: false, reason: 'no-factories' });
    expect(view.tiles.needsYou.longestWait).toEqual({ known: false, reason: 'nobody-waiting' });
    const lone = buildActivity(input({ agents: [agentNow(BUILDER, 'Builder')] }));
    expect(lone.agentLanes[0]?.finishedTurns).toEqual({ known: false });
    expect(lone.agentLanes[0]?.coverage).toEqual({ coverage: 'none' });
  });

  test('a merge without a time from an old cache draws no mark and keeps the daily count', () => {
    const old = activity(now - 5 * MINUTE);
    old.merged[13] = 2;
    const view = buildActivity(
      input({ factories: [{ id: 'f-old', name: 'Old line', repositoryActivity: old }] }),
    );
    const times = view.factoryLanes[0]?.times;
    expect(times).toMatchObject({ known: false, reason: 'times-not-kept' });
    const days = times?.known === false && times.reason === 'times-not-kept' ? times.days : [];
    expect(days.map((d) => [d.date, d.merged])).toEqual([
      ['2026-06-15', 0],
      ['2026-06-16', 2],
    ]);
    expect(view.tiles.merged.data).toEqual({
      known: false,
      reason: 'times-not-known',
      factoriesWithoutTimes: { count: 1, keys: ['factory:f-old'] },
    });
    expect(view.entries).toEqual([]);
  });

  test('stretches cover the range exactly across a clock change', () => {
    const nowMs = localMs(2026, 11, 1, 12);
    const agent = agentKey('t5', localMs(2026, 10, 31, 6));
    const span = { startMs: localMs(2026, 10, 31, 22), endMs: localMs(2026, 11, 1, 6) };
    const view = buildActivity(
      input({
        nowMs,
        days: [
          day([span], [change(span.startMs, agent, null, 'working', 0)]),
          day(
            [{ startMs: localMs(2026, 11, 1, 9), endMs: nowMs }],
            [change(localMs(2026, 11, 1, 9), agent, null, 'idle', 4)],
          ),
        ],
      }),
    );
    const stretches = view.agentLanes[0]?.stretches ?? [];
    expect(stretches[0]?.fromMs).toBe(nowMs - 24 * HOUR);
    expect(stretches.at(-1)?.toMs).toBe(nowMs);
    let total = 0;
    for (let i = 0; i < stretches.length; i += 1) {
      const s = stretches[i];
      total += (s?.toMs ?? 0) - (s?.fromMs ?? 0);
      if (i > 0) expect(s?.fromMs).toBe(stretches[i - 1]?.toMs);
    }
    expect(total).toBe(24 * HOUR);
    expect(view.agentLanes[0]?.working).toMatchObject({ ms: span.endMs - span.startMs });
  });

  test('50 agents, 14 days, and 1,500 changes a day take well under 16 ms per call', () => {
    const big = largeInput();
    // Other processes can only make a run slower, so the fastest one tells what the work costs.
    let fastestMs = Infinity;
    for (let i = 0; i < 25 && fastestMs >= 16; i += 1) {
      const start = performance.now();
      const view = buildActivity(big);
      fastestMs = Math.min(fastestMs, performance.now() - start);
      expect(view.agentLanes).toHaveLength(50);
    }
    expect(fastestMs).toBeLessThan(16);
  }, 30_000);
});

function largeInput(): ActivityInput {
  const agents = Array.from({ length: 50 }, (_, i) => agentKey(`t${i + 1}`, now - 20 * 24 * HOUR));
  const days: HistoryDayRecord[] = [];
  for (let d = 13; d >= 0; d -= 1) {
    const start = localMs(2026, 6, 16 - d, 0);
    const spans = [0, 6, 12, 18]
      .map((h) => ({ startMs: start + h * HOUR, endMs: Math.min(start + (h + 5.5) * HOUR, now) }))
      .filter((s) => s.startMs < now);
    const changes: HistoryAgentChange[] = [];
    // Parsed days share one key object per agent and file, like these copies.
    const keys = agents.map((a) => ({ ...a }));
    for (let n = 0; n < 1500; n += 1) {
      const index = n % 50;
      const step = Math.floor(n / 50);
      const key = keys[index] ?? agents[0];
      if (key === undefined) continue;
      const atMs = start + Math.floor((step * 24 * HOUR) / 30) + index * 1000;
      if (atMs > now) break;
      const working = step % 2 === 0;
      changes.push(
        change(atMs, key, working ? 'done' : 'working', working ? 'working' : 'done', step >> 1),
      );
    }
    days.push(day(spans, changes));
  }
  const moments: RepositoryMoment[] = Array.from({ length: 200 }, (_, i) =>
    moment(i % 2 === 0 ? 'merged-pull-request' : 'closed-issue', now - i * 30 * MINUTE, i + 1),
  );
  return input({
    days,
    range: '14d',
    agents: agents.map((a, i) => agentNow(a, `Agent ${i + 1}`)),
    factories: Array.from({ length: 5 }, (_, i) => ({
      id: `f-${i}`,
      name: `Line ${i}`,
      repositoryActivity: activity(now, moments),
    })),
  });
}
