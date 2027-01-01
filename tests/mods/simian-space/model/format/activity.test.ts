import { describe, expect, test } from 'bun:test';
import { buildActivity } from '../../../../../src/mods/simian-space/model/activity/build.ts';
import type {
  ActivityInput,
  ActivityView,
} from '../../../../../src/mods/simian-space/model/activity/types.ts';
import {
  type ActivityTileKind,
  formatActivityDay,
  formatActivitySince,
  formatActivityTiles,
  formatActivityTime,
  formatActivityWindow,
  formatAgentTail,
  formatEntryText,
  formatFactoryGap,
  formatFactoryTail,
  formatMarks,
  formatMoreLanes,
  formatStretchReading,
  formatStretchState,
  formatTimeSpan,
  formatTurnMoment,
} from '../../../../../src/mods/simian-space/model/format/activity.ts';
import {
  activity,
  agentKey,
  agentNow,
  change,
  day,
  HOUR,
  localMs,
  MINUTE,
  moment,
} from '../activity/fixtures.ts';

const now = localMs(2026, 6, 16, 9, 30);
const AGENT = agentKey('t1', now - 20 * HOUR);

function view(input: Partial<ActivityInput> = {}): ActivityView {
  return buildActivity({
    days: [],
    factories: [],
    agents: [],
    nowMs: now,
    range: '24h',
    lastVisitMs: now - 2 * HOUR,
    ...input,
  });
}

/** What the four tiles say, as one line each. */
function tiles(shown: ActivityView): Record<ActivityTileKind, string> {
  const lines = formatActivityTiles(shown.tiles, () => 'Builder', now).map((tile) => [
    tile.kind,
    [tile.atLeast ? 'at least' : '', tile.headline, tile.noun, '|', tile.detail, '|', tile.period]
      .filter((word) => word !== '')
      .join(' '),
  ]);
  return Object.fromEntries(lines);
}

/** A turn that ended `ago` minutes before now, watched from two hours ago or since `from`. */
function turnDay(ago: number, from = 2 * HOUR) {
  return day(
    [{ startMs: now - from, endMs: now }],
    [
      change(now - from, AGENT, null, 'working', 0),
      change(now - ago * MINUTE, AGENT, 'working', 'done', 1),
    ],
  );
}

describe('model/format/activity: times', () => {
  test('spans name two units at most and never read as zero', () => {
    expect([0, 59_999, MINUTE, 59 * MINUTE].map(formatTimeSpan)).toEqual([
      'under 1 min',
      'under 1 min',
      '1 min',
      '59 min',
    ]);
    expect([HOUR, 9 * HOUR + 15 * MINUTE, 24 * HOUR, 76 * HOUR].map(formatTimeSpan)).toEqual([
      '1 h',
      '9 h 15 min',
      '1 d',
      '3 d 4 h',
    ]);
  });

  test('days are today, yesterday, or a date, also just before and after midnight', () => {
    const midnight = localMs(2026, 6, 16);
    expect(formatActivityDay(midnight, now)).toBe('Today');
    expect(formatActivityDay(midnight - 1, now)).toBe('Yesterday');
    expect(formatActivityDay(midnight - 24 * HOUR - 1, now)).toBe('Jun 14');
    expect(formatActivityTime(midnight, now)).toBe('00:00');
    expect(formatActivityWindow(midnight - HOUR, midnight, now)).toBe('Yesterday 23:00 to 00:00');
    expect(formatActivityWindow(now - HOUR, now - MINUTE, now)).toBe('08:30 to 09:29');
    expect(formatActivityWindow(now, now, now)).toBe('09:30');
  });

  test('says since when the numbers count, or that this is the first visit', () => {
    const since = formatActivitySince({ kind: 'since', fromMs: now - 11 * HOUR, toMs: now }, now);
    expect(since).toEqual({
      title: 'While you were away',
      text: 'Since yesterday at 22:30 · 11 h',
    });
    const first = formatActivitySince(
      { kind: 'range', range: '24h', fromMs: now - 24 * HOUR, toMs: now },
      now,
    );
    expect(first.title).toBe('First visit');
    expect(first.text).toContain('last 24 hours');
  });
});

describe('model/format/activity: tiles', () => {
  test('what nobody watched is a reason in words, never a zero', () => {
    expect(tiles(view())).toEqual({
      'needs-you': '0 agents | Nobody needs you | Now',
      'finished-turns': 'Not observed | Simian Space was not open | Since 07:30',
      merged: 'No factories | Add one in Settings | Since 07:30',
      closed: 'No factories | Add one in Settings | Since 07:30',
    });
  });

  test('a time watched as a whole gives an exact number, a part of it a lower bound', () => {
    const agents = [agentNow(AGENT, 'Builder', { status: 'done' })];
    expect(tiles(view({ days: [turnDay(30)], agents }))['finished-turns']).toBe(
      '1 turn | 1 agent | Since 07:30',
    );
    const lastVisitMs = now - 4 * HOUR;
    expect(tiles(view({ days: [turnDay(30)], agents, lastVisitMs }))['finished-turns']).toBe(
      'at least 1 turn | 1 agent | Since 05:30',
    );
    const early = view({ days: [turnDay(5 * 60, 6 * HOUR)], agents, lastVisitMs: now - 12 * HOUR });
    expect(tiles(early)['finished-turns']).toStartWith('at least 1 turn');
  });

  test('an old or cut read of GitHub makes merges a lower bound, a missing one unknown', () => {
    const works = (readAt: number, ...ago: number[]) => ({
      id: 'demo',
      name: 'Demo works',
      repositoryActivity: activity(
        readAt,
        ago.map((minutes, i) => moment('merged-pull-request', now - minutes * MINUTE, i + 1)),
      ),
    });
    expect(tiles(view({ factories: [works(now, 20, 40)] })).merged).toBe(
      '2 pull requests | 1 factory | Since 07:30',
    );
    expect(tiles(view({ factories: [works(now, 20, 40)] })).closed).toBe(
      '0 issues | All factories read | Since 07:30',
    );
    const old = tiles(view({ factories: [works(now - 11 * MINUTE, 40)] }));
    expect(old.merged).toBe('at least 1 pull request | 1 factory · read 09:19 | Since 07:30');
    expect(old.closed).toStartWith('None known');
    const unread = { id: 'demo', name: 'Demo works', repositoryActivity: null };
    expect(tiles(view({ factories: [unread] })).merged).toBe(
      'Not known yet | GitHub was not read yet | Since 07:30',
    );
  });

  test('the longest wait is named with its time, or said to be unknown', () => {
    const waiting = (sinceMs: number | null) =>
      view({ agents: [agentNow(AGENT, 'Builder', { status: 'blocked', sinceMs })] });
    expect(tiles(waiting(now - 12 * MINUTE))['needs-you']).toBe('1 agent | Builder · 12 min | Now');
    expect(tiles(waiting(null))['needs-you']).toBe('1 agent | Start not reported | Now');
  });
});

describe('model/format/activity: lanes and entries', () => {
  test('the button says how many hidden agents are still there, and only when there are some', () => {
    expect(formatMoreLanes(9, 3)).toEqual({
      label: '+ 9 more · 3 still there',
      tooltip: 'Show every agent of this time; 3 of the 9 hidden ones have not ended',
    });
    expect(formatMoreLanes(9, 1).tooltip).toContain('1 of the 9 hidden ones has not ended');
    expect(formatMoreLanes(9, 0)).toEqual({
      label: '+ 9 more',
      tooltip: 'Show every agent of this time; the hidden ones have ended',
    });
    expect(formatMoreLanes(0, 0).label).toBe('Show fewer');
  });

  test('beside a lane: the wait, or the turns and the state', () => {
    const tail = (input: Partial<ActivityInput>) => {
      const [lane] = view(input).agentLanes;
      return lane === undefined ? null : Object.values(formatAgentTail(lane)).join(' | ');
    };
    const blocked = (sinceMs: number | null) => [
      agentNow(AGENT, 'Builder', { status: 'blocked', sinceMs }),
    ];
    expect(tail({ agents: blocked(now - HOUR) })).toBe('1 h | needs you');
    expect(tail({ agents: blocked(null) })).toBe('needs you | start not reported | needs you');
    expect(tail({ agents: [agentNow(AGENT, 'Builder')] })).toBe(
      'not observed | idle | not observed',
    );
    expect(tail({ days: [turnDay(30)] })).toMatch(/at least · ended \| at least \d+ turns?$/);
  });

  test('beside a factory: its merges and the latest, or why they are not known', () => {
    const tail = (repositoryActivity: ReturnType<typeof activity> | null) => {
      const shown = view({ factories: [{ id: 'demo', name: 'Demo works', repositoryActivity }] });
      const [lane] = shown.factoryLanes;
      return lane === undefined
        ? null
        : Object.values(formatFactoryTail(lane, shown.axis)).join(' | ');
    };
    const merges = [moment('merged-pull-request', now - 20 * MINUTE, 2)];
    expect(tail(activity(now, merges))).toBe('1 merged | latest 09:10 | 1 merged · 09:10');
    expect(tail(activity(now, merges, true))).toMatch(
      /^1 merged \| at least · .+ \| at least 1 merged$/,
    );
    expect(tail(activity(now, []))).toBe('no merge | read 09:30 | no merge');
    expect(tail(null)).toBe('not known | not read yet | not known');
    expect(tail(activity(now))).toBe('not known | no times kept | not known');
    expect(formatFactoryGap('after-read')).toContain('after the last read');
  });

  test('readings say the state, its time, and how long', () => {
    const label = formatStretchState({
      state: 'unobserved',
      reason: 'not-recording',
      fromMs: 0,
      toMs: 1,
    });
    expect(label).toBe('Not observed: Simian Space was not open');
    const stretch = { label: 'Working', fromMs: now - 40 * MINUTE, toMs: now - 10 * MINUTE };
    expect(formatStretchReading(stretch, now)).toBe('Working · 08:50 to 09:20 · 30 min');
    expect(formatStretchReading({ ...stretch, toMs: now }, now)).toBe(
      'Working · 08:50 to now · 40 min',
    );
    const mark = (ago: number) => ({
      label: formatTurnMoment('observed'),
      atMs: now - ago * MINUTE,
    });
    expect(formatMarks([mark(5)], 'turns finished', now)).toBe('Turn finished · 09:25');
    expect(formatMarks([mark(15), mark(5)], 'turns finished', now)).toBe(
      '2 turns finished · 09:15 to 09:25',
    );
    expect(formatMarks([], 'turns finished', now)).toBe('');
  });

  test('an entry counts only the turns that are shown', () => {
    const shown = view({
      days: [
        day(
          [{ startMs: now - 2 * HOUR, endMs: now }],
          [
            change(now - 25 * MINUTE, AGENT, null, 'working', 0),
            change(now - 20 * MINUTE, AGENT, 'working', 'done', 1),
            change(now - 15 * MINUTE, AGENT, 'done', 'working', 1),
            change(now - 10 * MINUTE, AGENT, 'working', 'done', 2),
          ],
        ),
      ],
    });
    const [entry] = shown.entries;
    if (entry === undefined) throw new Error('two turns make an entry');
    expect(formatEntryText(entry, 2, now)).toBe('2 turns finished between 09:00 and 09:20');
    expect(formatEntryText(entry, 1, now)).toBe('1 turn finished');
  });
});
