import { describe, expect, test } from 'bun:test';
import { buildActivity } from '../../../../src/mods/simian-space/model/activity/build.ts';
import { flowWindows, liveWindows } from '../../../../src/mods/simian-space/model/flow/live.ts';
import {
  formatActivityTiles,
  formatStretchState,
} from '../../../../src/mods/simian-space/model/format/activity.ts';
import { summarizeAllAgentsForDay } from '../../../../src/mods/simian-space/model/history/aggregate.ts';
import { sliceChangesAndSpans } from '../../../../src/mods/simian-space/model/history/observed.ts';
import {
  mergeDayRecords,
  readDayText,
  serializeDayRecordBounded,
} from '../../../../src/mods/simian-space/model/history/record.ts';
import type { HistoryDayRecord } from '../../../../src/mods/simian-space/model/history/types.ts';
import { buildSystemDay } from '../../../../src/mods/simian-space/model/system/day.ts';
import type { LiveInput, RawMachine } from '../../../../src/mods/simian-space/model/types.ts';
import { installKitStandin } from '../kit-standin.ts';
import { afterwards, agentKey, agentNow, localMs, MINUTE } from '../model/activity/fixtures.ts';

await installKitStandin();
const { HistoryRecorder } = await import(
  '../../../../src/mods/simian-space/runtime/history-recorder.ts'
);

const START = localMs(2026, 6, 15, 10);
const BORN = START - MINUTE;
const NEAR = agentKey('t1', BORN);
const FAR = agentKey('t2', BORN, 'desk');

type Status = 'working' | 'blocked' | 'done' | 'idle' | 'unknown';
/** An agent in one look: its status and turn. */
type Seen = readonly [Status, number];

/** What Herdr lists in a look: no row for an agent that is null, and the state of its machine. */
interface Look {
  readonly near: Seen | null;
  readonly far: Seen | null;
  readonly desk?: RawMachine['layout'] | 'not-listed';
  readonly here?: RawMachine['layout'];
  readonly isFarUnclear?: boolean;
}

const at = (minute: number): number => START + minute * MINUTE;

function inputOf({ near, far, desk = 'ready', here = 'ready', isFarUnclear }: Look): LiveInput {
  const row = (address: string, seen: Seen | null) =>
    seen === null
      ? []
      : [{ address, state: 'live', status: seen[0], turn: seen[1], createdMs: BORN }];
  return {
    machines: [
      { name: null, layout: here },
      ...(desk === 'not-listed' ? [] : [{ name: 'desk', layout: desk }]),
    ],
    spaces: [],
    agents: [],
    panes: [],
    terminals: [
      ...row('t1', near),
      ...row('desk/t2', far),
      ...(isFarUnclear === true ? [{ address: 'desk/t2', state: 'unknown', status: null }] : []),
    ],
  } as unknown as LiveInput;
}

/** One hour from ten o'clock, a look every 15 seconds unless the window is closed. */
function hour(lookAt: (minute: number) => Look | null): HistoryDayRecord {
  const recorder = new HistoryRecorder({ isChecking: () => false });
  for (let minute = 0; minute <= 60; minute += 0.25) {
    const look = lookAt(minute);
    if (look !== null) recorder.observe(inputOf(look), [], at(minute));
  }
  const day = recorder.pendingRecords().reduce(mergeDayRecords);
  recorder.close();
  return day;
}

/** What Activity shows of an agent at eleven, in minutes after ten. */
function laneOf(
  day: HistoryDayRecord,
  terminal: string,
  present: readonly string[],
  lastVisitMs = at(0),
) {
  const agents = [agentNow(NEAR, 'near'), agentNow(FAR, 'far')].filter(({ address }) =>
    present.includes(address),
  );
  const view = buildActivity({
    days: [day],
    factories: [],
    agents,
    nowMs: at(60),
    range: '1h',
    lastVisitMs,
  });
  const lane = view.agentLanes.find(
    ({ identity }) => identity.kind === 'terminal' && identity.agent.terminal === terminal,
  );
  if (lane === undefined) throw new Error(`no lane for ${terminal}`);
  return {
    view,
    lane,
    words: lane.stretches.map(
      (stretch) =>
        `${(stretch.fromMs - START) / MINUTE} to ${(stretch.toMs - START) / MINUTE}: ${formatStretchState(stretch)}`,
    ),
  };
}

const WORKING: Seen = ['working', 5];

/** The machine is away for twenty minutes, in which its agent goes from turn 5 to turn 7. */
const away = (minute: number): Look =>
  minute >= 20 && minute < 40
    ? { near: WORKING, far: null, desk: 'unavailable' }
    : { near: WORKING, far: minute < 20 ? WORKING : ['working', 7] };

test('an agent that is gone works no longer, and is said to be not there', () => {
  const day = hour((minute) => ({ near: WORKING, far: minute < 15 ? WORKING : null }));
  const { lane, words } = laneOf(day, 't2', ['t1']);
  expect(words).toEqual(['0 to 15: Working', '15 to 60: Not there']);
  expect(lane.working).toEqual({ known: true, ms: 15 * MINUTE, atLeast: false });
  expect(lane.finishedTurns).toEqual({ known: true, count: 0, atLeast: false });
  expect(lane.coverage).toEqual({ coverage: 'full' });
  expect(laneOf(day, 't1', ['t1']).words).toEqual(['0 to 60: Working']);
});

test('an agent out of reach is not observed, its counts say at least, and others go on', () => {
  const day = hour(away);
  const { view, lane, words } = laneOf(day, 't2', ['t1', 'desk/t2']);
  expect(words).toEqual([
    '0 to 20: Working',
    '20 to 40: Not observed: Herdr did not report a state',
    '40 to 60: Working',
  ]);
  expect(lane.working).toEqual({ known: true, ms: 40 * MINUTE, atLeast: true });
  expect(lane.finishedTurns).toEqual({ known: true, count: 0, atLeast: true });
  expect(view.tiles.finishedTurns.data).toMatchObject({ known: true, atLeast: true });
  const sinceReturn = laneOf(day, 't2', ['t1', 'desk/t2'], at(45)).view.tiles.finishedTurns.data;
  expect(sinceReturn).toMatchObject({ known: true, atLeast: false });
  const other = laneOf(day, 't1', ['t1', 'desk/t2']);
  expect(other.words).toEqual(['0 to 60: Working']);
  expect(other.lane.working).toEqual({ known: true, ms: 60 * MINUTE, atLeast: false });
});

test.each(['loading', 'unavailable', 'unknown', 'not-listed'] as const)(
  'a machine that is %s says nothing of its agents',
  (desk) => {
    const day = hour((minute) =>
      minute < 30 ? { near: null, far: WORKING } : { near: null, far: null, desk },
    );
    expect(laneOf(day, 't2', []).words).toEqual([
      '0 to 30: Working',
      '30 to 60: Not observed: Herdr did not report a state',
    ]);
  },
);

test('a row of which nobody can tell whether it runs is not gone', () => {
  const day = hour((minute) =>
    minute < 30 ? { near: null, far: WORKING } : { near: null, far: null, isFarUnclear: true },
  );
  expect(laneOf(day, 't2', []).words[1]).toBe(
    '30 to 60: Not observed: Herdr did not report a state',
  );
});

test('an agent missing when its machine answers again is gone from then on', () => {
  for (const status of ['blocked', 'unknown'] as const) {
    const day = hour((minute) =>
      minute < 20
        ? { near: null, far: [status, 5] }
        : { near: null, far: null, desk: minute < 40 ? 'unavailable' : 'ready' },
    );
    expect(laneOf(day, 't2', []).words.slice(-2)).toEqual([
      `${status === 'unknown' ? 0 : 20} to 40: Not observed: Herdr did not report a state`,
      '40 to 60: Not there',
    ]);
  }
});

test('a new turn in a state that Herdr does not know is no sign that an agent is gone', () => {
  const day = hour((minute) => ({ near: null, far: ['unknown', minute < 30 ? 5 : 6] }));
  expect(day.changes).toHaveLength(2);
  expect(laneOf(day, 't2', []).words).toEqual([
    '0 to 60: Not observed: Herdr did not report a state',
  ]);
});

describe('a machine that is lost at 20 minutes, as seen with two real cores', () => {
  const back: Look = { near: WORKING, far: ['working', 7] };
  const wordsOf = (lost: (minute: number) => Look) =>
    laneOf(
      hour((minute) => (minute < 20 ? { near: WORKING, far: WORKING } : lost(minute))),
      't2',
      ['t1', 'desk/t2'],
    ).words;
  const UNSEEN = 'Not observed: Herdr did not report a state';

  test('its core ends: the rows go in the same look', () => {
    const lost: Look = { near: WORKING, far: null, desk: 'unavailable' };
    expect(wordsOf((minute) => (minute < 40 ? lost : back))).toEqual([
      '0 to 20: Working',
      `20 to 40: ${UNSEEN}`,
      '40 to 60: Working',
    ]);
  });

  // Herdr needs 45 seconds to notice; then it keeps the row, live and working.
  const silent = (minute: number): Look => ({
    near: WORKING,
    far: WORKING,
    desk: minute < 20.75 ? 'ready' : 'unavailable',
  });

  test('the line freezes and a new one is refused: the row that Herdr keeps is not seen', () => {
    expect(wordsOf((minute) => (minute < 40 ? silent(minute) : back))).toEqual([
      '0 to 20.75: Working',
      `20.75 to 40: ${UNSEEN}`,
      '40 to 60: Working',
    ]);
  });

  test('the line freezes and a new one hangs: the same, for as long as it lasts', () => {
    expect(wordsOf(silent)).toEqual(['0 to 20.75: Working', `20.75 to 60: ${UNSEEN}`]);
  });

  test('the line freezes and a new one works: Herdr shows nothing of it', () => {
    expect(wordsOf(() => ({ near: WORKING, far: WORKING }))).toEqual(['0 to 60: Working']);
  });
});

test('this computer, loading for a moment while its core restarts, misses one look', () => {
  const day = hour((minute) => ({
    near: WORKING,
    far: WORKING,
    here: minute === 30 ? 'loading' : 'ready',
  }));
  expect(laneOf(day, 't1', ['t1', 'desk/t2']).words).toEqual([
    '0 to 30: Working',
    '30 to 30.25: Not observed: Herdr did not report a state',
    '30.25 to 60: Working',
  ]);
  expect(laneOf(day, 't2', ['t1', 'desk/t2']).words).toEqual(['0 to 60: Working']);
});

test('a row counts while its machine says a word that this build does not know', () => {
  const day = hour(() => ({ near: null, far: WORKING, desk: 'unknown' }));
  expect(laneOf(day, 't2', ['desk/t2']).words).toEqual(['0 to 60: Working']);
});

test('a row of a machine that Herdr does not list is not seen', () => {
  const day = hour((minute) => ({
    near: null,
    far: WORKING,
    desk: minute < 30 ? 'ready' : 'not-listed',
  }));
  expect(laneOf(day, 't2', []).words[1]).toBe(
    '30 to 60: Not observed: Herdr did not report a state',
  );
});

test('an agent that only the list of agents names is not seen on a lost machine either', () => {
  const recorder = new HistoryRecorder({ isChecking: () => false });
  for (const desk of ['ready', 'unavailable'] as const) {
    const agents = [{ address: 'desk/t2', status: 'working' }];
    const input = { ...inputOf({ near: null, far: null, desk }), agents } as unknown as LiveInput;
    recorder.observe(input, [], at(desk === 'ready' ? 0 : 0.25));
  }
  expect(recorder.pendingRecords()[0]?.changes.map(({ to }) => to)).toEqual(['working', 'unknown']);
});

test('a gone agent is still gone after a pause, and the pause stays not observed', () => {
  const day = hour((minute) =>
    minute > 30 && minute < 40 ? null : { near: WORKING, far: minute < 20 ? WORKING : null },
  );
  expect(laneOf(day, 't2', ['t1']).words).toEqual([
    '0 to 20: Working',
    '20 to 30: Not there',
    '30 to 40: Not observed: Simian Space was not open',
    '40 to 60: Not there',
  ]);
});

test('an agent that closes while nobody looks keeps the words of a record that cannot tell', () => {
  const day = hour((minute) =>
    minute > 30 && minute < 40 ? null : { near: WORKING, far: minute <= 30 ? WORKING : null },
  );
  expect(laneOf(day, 't2', ['t1']).words.at(-1)).toBe('40 to 60: Not there, or not reported');
});

test('the charts of a system and of an agent count only the time in reach', () => {
  const waiting = (minute: number): Look => ({
    ...away(minute),
    far: away(minute).far === null ? null : ['blocked', 5],
  });
  const days = [hour(waiting)];
  const planets = [agentNow(NEAR, 'near'), agentNow(FAR, 'far')];
  const planet = buildSystemDay({ days, planets, nowMs: at(60) }).planets.get('body:desk/t2');
  expect(planet?.waiting.at(-1)?.y).toBe(40);
  expect(planet?.atLeast).toBe(true);
  const reading = liveWindows(days, FAR, at(60));
  let result = reading.next();
  while (result.done !== true) result = reading.next();
  expect(result.value['24h']).toMatchObject({ waitingSeconds: 40 * 60, coveredSeconds: 40 * 60 });
  expect(result.value['30m'].complete).toBe(false);
  expect(result.value['30m'].buckets.map((bucket) => bucket.waitingSeconds)).toEqual([
    null,
    null,
    300,
    300,
    300,
    300,
  ]);
  expect(flowWindows(at(60), [])['24h'].waitingSeconds).toBeNull();
});

test('turns read afterwards fill the time out of reach, and only that', () => {
  const day = hour(away);
  const turns = [10, 25, 35, 50].map(at);
  for (const agent of [FAR, null]) {
    const read = {
      ...day,
      changes: [],
      spans: [],
      readAfterwards: [afterwards(agent, turns, 'desk')],
    };
    const kept = mergeDayRecords(day, read).readAfterwards?.flatMap((record) => record.turns);
    expect(kept?.map((turn) => (turn.atMs - START) / MINUTE)).toEqual([25, 35]);
  }
  const lost = hour((minute) => (minute < 20 ? away(minute) : away(20)));
  const unread = mergeDayRecords(lost, {
    ...lost,
    readAfterwards: [afterwards(FAR, turns)],
  });
  expect(unread.readAfterwards?.[0]?.turns.map((turn) => turn.atMs)).toEqual([25, 35, 50].map(at));
  const near = { ...day, changes: [], spans: [], readAfterwards: [afterwards(NEAR, turns)] };
  expect(mergeDayRecords(day, near).readAfterwards).toBeUndefined();
  const { lane } = laneOf(
    mergeDayRecords(day, { ...day, readAfterwards: [afterwards(FAR, turns)] }),
    't2',
    ['desk/t2'],
  );
  expect(lane.finishedTurns).toEqual({ known: true, count: 2, atLeast: true });
});

/** When the turns ended that are kept of those read afterwards, in the file of one day. */
function keptOf(
  day: HistoryDayRecord,
  times: readonly number[],
  machine: string | null = 'desk',
): readonly number[] {
  const read = { ...day, readAfterwards: [afterwards(null, times, machine)] };
  return (mergeDayRecords(day, read).readAfterwards ?? []).flatMap(({ turns }) =>
    turns.map(({ atMs }) => atMs),
  );
}

test('turns from a time out of reach are kept in the next day, and after a cut', () => {
  const recorder = new HistoryRecorder({ isChecking: () => false });
  const midnight = localMs(2026, 6, 16, 0);
  for (let minute = -60; minute <= 120; minute += 0.25) {
    const isAway = minute >= -20 && minute < 60;
    const look: Look = isAway
      ? { near: WORKING, far: null, desk: 'unavailable' }
      : { near: WORKING, far: WORKING };
    recorder.observe(inputOf(look), [], midnight + minute * MINUTE);
  }
  const [, nextDay] = recorder.pendingRecords();
  if (nextDay === undefined) throw new Error('no second day');
  const times = [0.1, 30, 90].map((minute) => midnight + minute * MINUTE);
  expect(keptOf(nextDay, times)).toEqual(times.slice(0, 2));

  const long = hour((minute) => ({
    ...away(minute),
    near: [Math.floor(minute) % 2 === 0 ? 'working' : 'idle', 5],
  }));
  const cut = { ...long, ...sliceChangesAndSpans(long.spans, long.changes, 30) };
  expect(cut.spans[0]?.startMs).toBeGreaterThan(at(20));
  expect(keptOf(cut, [38, 39, 50].map(at))).toEqual([38, 39].map(at));
});

test('a turn seen just after midnight counts once, though its agent began the day before', () => {
  const recorder = new HistoryRecorder({ isChecking: () => false });
  const midnight = localMs(2026, 6, 16, 0);
  for (let minute = -60; minute <= 60; minute += 0.25) {
    const far: Seen = minute < 30 ? WORKING : ['done', 5];
    recorder.observe(inputOf({ near: null, far }), [], midnight + minute * MINUTE);
  }
  const nextDay = recorder.pendingRecords()[1];
  if (nextDay === undefined) throw new Error('no second day');
  expect(keptOf(nextDay, [midnight + 29.9 * MINUTE])).toEqual([]);
});

test('a machine that answers is observed, also while nobody is there', () => {
  const closed = hour((minute) => ({ near: null, far: minute < 20 ? ['unknown', 5] : null }));
  expect(keptOf(closed, [at(10), at(30)])).toEqual([at(10)]);
  const opened = hour((minute) => ({ near: minute < 30 ? null : WORKING, far: null }));
  expect(keptOf(opened, [at(10)], null)).toEqual([]);
});

test('what was seen before a pause, or after it, says nothing of the pause', () => {
  const day = (after: (minute: number) => Look) =>
    hour((minute) => {
      if (minute >= 20 && minute < 40) return null;
      return minute < 20 ? { near: null, far: WORKING } : after(minute);
    });
  const lost: Look = { near: null, far: null, desk: 'unavailable' };
  const times = [10, 30, 45, 55].map(at);
  const seenAgain = day((minute) => (minute < 50 ? { near: null, far: WORKING } : lost));
  expect(keptOf(seenAgain, times)).toEqual([30, 55].map(at));
  expect(
    keptOf(
      day(() => lost),
      times,
    ),
  ).toEqual([30, 45, 55].map(at));
});

test('an agent that has gone does not keep its machine observed', () => {
  const recorder = new HistoryRecorder({ isChecking: () => false });
  for (let minute = 0; minute <= 60; minute += 0.25) {
    const isAway = minute >= 30 && minute < 50;
    const input = inputOf({
      near: null,
      far: isAway ? null : WORKING,
      desk: isAway ? 'unavailable' : 'ready',
    });
    const closed = { address: 'desk/t3', state: 'live', status: 'idle', createdMs: BORN, turn: 2 };
    const terminals = minute < 10 ? [...input.terminals, closed] : input.terminals;
    recorder.observe({ ...input, terminals } as unknown as LiveInput, [], at(minute));
  }
  const day = recorder.pendingRecords().reduce(mergeDayRecords);
  expect(keptOf(day, [20, 40, 55].map(at))).toEqual([at(40)]);
});

test('an agent of unknown state does not put its neighbours out of reach', () => {
  const recorder = new HistoryRecorder({ isChecking: () => false });
  for (let minute = 0; minute <= 60; minute += 0.25) {
    const input = inputOf({ near: null, far: ['working', minute < 30 ? 1 : 2] });
    const row = { address: 'desk/t3', state: 'live', createdMs: BORN, turn: null };
    const other = minute < 10 ? { ...row, status: 'working' } : { ...row, status: 'unknown' };
    const terminals = minute < 40 ? [...input.terminals, other] : input.terminals;
    recorder.observe({ ...input, terminals } as unknown as LiveInput, [], at(minute));
  }
  const day = recorder.pendingRecords().reduce(mergeDayRecords);
  expect(keptOf(day, [at(30.1), at(35)])).toEqual([]);
});

test('both signs are entries that this version has always had, and survive a file', () => {
  for (const day of [hour(away), hour((m) => ({ near: WORKING, far: m < 9 ? WORKING : null }))]) {
    const { text } = serializeDayRecordBounded(day);
    expect(JSON.parse(text).changes.every((entry: unknown[]) => entry.length <= 5)).toBe(true);
    const reading = readDayText(text, day.date);
    expect(reading).toEqual({ kind: 'whole', record: day });
  }
});

test('a day that is cut does not bring back an agent that was gone by then', () => {
  const day = hour((minute) => ({
    near: [minute % 2 === 0 ? 'working' : 'idle', 5],
    far: minute < 9 ? WORKING : null,
  }));
  const kept = sliceChangesAndSpans(day.spans, day.changes, 10);
  expect(kept.changes.every(({ agent }) => agent.terminal === 't1')).toBe(true);
});

test.each([
  ['closed', { far: null }],
  ['out of reach', { far: null, desk: 'unavailable' }],
] as const)('an agent %s in the very look at which a day is cut stays so', (_, lost) => {
  const day = hour((minute) => ({
    ...(minute < 20 ? { far: WORKING } : lost),
    near: [Math.floor(minute) % 2 === 0 ? 'working' : 'idle', 5],
  }));
  const keep = day.changes.filter(({ atMs }) => atMs >= at(20)).length;
  const kept = [keep, keep - 1].map((count) => ({
    ...day,
    ...sliceChangesAndSpans(day.spans, day.changes, count),
  }));
  expect(kept.map(({ spans }) => spans[0]?.startMs)).toEqual([at(20), at(20)]);
  for (const cut of kept) {
    const [far] = summarizeAllAgentsForDay([cut], cut.date).filter(
      ({ agent }) => agent.terminal === 't2',
    );
    expect(far?.workingSec ?? 0).toBe(0);
  }
});

test('a count that misses something never stands beside the word that all was observed', () => {
  const wordsOf = (day: HistoryDayRecord) => {
    const tiles = formatActivityTiles(
      laneOf(day, 't2', ['t1', 'desk/t2']).view.tiles,
      () => '',
      at(60),
    );
    return tiles.find(({ kind }) => kind === 'finished-turns');
  };
  const oneLook = (far: (minute: number) => Seen) =>
    hour((minute) =>
      minute === 20
        ? { near: WORKING, far: null, desk: 'loading' }
        : { near: WORKING, far: far(minute) },
    );
  expect(wordsOf(oneLook(() => WORKING))).toMatchObject({
    headline: 'None seen',
    detail: 'Not everything was observed',
    tooltip: expect.stringContaining('Not everything was observed.'),
  });
  const finished = wordsOf(oneLook((minute) => ['working', minute < 30 ? 5 : 6]));
  expect(finished).toMatchObject({ atLeast: true, headline: '1' });
  expect(finished?.tooltip).toContain('Not everything was observed.');
  const whole = wordsOf(hour(() => ({ near: WORKING, far: WORKING })));
  expect(whole).toMatchObject({ atLeast: false, headline: '0' });
  expect(whole?.tooltip).toContain('All of this time was observed.');
});

test('the recorder counts an agent that goes, or is out of reach, as a change', () => {
  for (const desk of ['ready', 'unavailable'] as const) {
    const recorder = new HistoryRecorder({ isChecking: () => false });
    recorder.observe(inputOf({ near: WORKING, far: WORKING }), [], at(0));
    const before = recorder.recordedChanges;
    for (const minute of [0.25, 0.5]) {
      recorder.observe(inputOf({ near: WORKING, far: null, desk }), [], at(minute));
      expect(recorder.recordedChanges).toBe(before + 1);
    }
  }
});
