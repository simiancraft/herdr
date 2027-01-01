import { describe, expect, spyOn, test } from 'bun:test';
import {
  buildAgentFiveMinuteSteps,
  buildFactoryPhaseSeries,
  buildRecordTimelines,
  summarizeAgentDay,
  summarizeAllAgentsForDay,
  summarizeCombinedDayActivity,
} from '../../../../../src/mods/simian-space/model/history/aggregate.ts';
import {
  deduplicateAndSortChanges,
  joinChanges,
} from '../../../../../src/mods/simian-space/model/history/observed.ts';
import {
  createEmptyDayRecord,
  mergeDayRecords,
  parseDayJsonText,
  parseDayRecord,
  serializeDayRecordBounded,
} from '../../../../../src/mods/simian-space/model/history/record.ts';
import {
  dateKeyFromHistoryFileName,
  formatLocalDateKey,
  isOwnedHistoryFileName,
  localDayBounds,
  localHourStartMs,
  parseLocalDateKey,
  recentLocalDateKeys,
  splitSpanByLocalDay,
} from '../../../../../src/mods/simian-space/model/history/time.ts';
import {
  HISTORY_MAX_BYTES_PER_DAY,
  HISTORY_RECORDED_NOTE,
  HISTORY_SCHEMA_VERSION,
  HISTORY_STEP_MS,
  type HistoryAgentChange,
  type HistoryAgentKey,
  type HistoryDayRecord,
  historyBoardKey,
} from '../../../../../src/mods/simian-space/model/history/types.ts';
import { utf8ByteLength } from '../../../../../src/mods/simian-space/model/utf8-length.ts';

function localMs(year: number, month: number, day: number, hour = 0, min = 0, sec = 0): number {
  return new Date(year, month - 1, day, hour, min, sec, 0).getTime();
}

const AGENT_A: HistoryAgentKey = { machine: null, terminal: 't10', startMs: 1_760_000_000_000 };
const AGENT_A_REUSED: HistoryAgentKey = {
  machine: null,
  terminal: 't10',
  startMs: 1_760_005_000_000,
};
const AGENT_REMOTE: HistoryAgentKey = {
  machine: 'worker-west',
  terminal: 't3',
  startMs: 1_760_000_123_000,
};

describe('model/history/time calendar, midnight, and DST boundaries', () => {
  test('validates local date keys and owned filenames strictly', () => {
    expect(parseLocalDateKey('2026-03-08')).toEqual({ year: 2026, month: 3, day: 8 });
    expect(parseLocalDateKey('2026-02-30')).toBeNull();
    expect(parseLocalDateKey('2026-13-01')).toBeNull();
    expect(parseLocalDateKey('../2026-03-08')).toBeNull();

    expect(isOwnedHistoryFileName('2026-03-08.json')).toBe(true);
    expect(dateKeyFromHistoryFileName('2026-03-08.json')).toBe('2026-03-08');
    expect(isOwnedHistoryFileName('2026-03-08.unreadable.json')).toBe(true);
    expect(dateKeyFromHistoryFileName('2026-03-08.unreadable.json')).toBe('2026-03-08');
    for (const part of ['v2', 'v10', 'part-0123456789abcdef']) {
      expect(dateKeyFromHistoryFileName(`2026-03-08.${part}.json`)).toBe('2026-03-08');
    }
    for (const other of ['v', 'v2x', 'part-0123', 'part-0123456789ABCDEF', 'copy']) {
      expect(isOwnedHistoryFileName(`2026-03-08.${other}.json`)).toBe(false);
    }
    expect(isOwnedHistoryFileName('2026-02-30.unreadable.json')).toBe(false);
    expect(isOwnedHistoryFileName('2026-02-30.json')).toBe(false);
    expect(isOwnedHistoryFileName('notes.json')).toBe(false);
    expect(isOwnedHistoryFileName('2026-03-08.json.bak')).toBe(false);
    expect(isOwnedHistoryFileName('board-config.json')).toBe(false);
  });

  test('splits spans accurately across local midnight and handles DST spring-forward and fall-back days', () => {
    const start = localMs(2026, 6, 14, 23, 50, 0);
    const midnight = localMs(2026, 6, 15, 0, 0, 0);
    const end = localMs(2026, 6, 15, 0, 20, 0);
    expect(splitSpanByLocalDay(start, end)).toEqual([
      { date: '2026-06-14', startMs: start, endMs: midnight },
      { date: '2026-06-15', startMs: midnight, endMs: end },
    ]);

    // Check DST boundaries in the runtime timezone (e.g. America/Chicago: Mar 8 is 23h, Nov 1 is 25h;
    // in UTC both are 24h, and either way exact Date bounds always match localDayBounds).
    const springBounds = localDayBounds('2026-03-08');
    const fallBounds = localDayBounds('2026-11-01');
    expect(springBounds).not.toBeNull();
    expect(fallBounds).not.toBeNull();
    const springExpected = localMs(2026, 3, 9, 0, 0, 0) - localMs(2026, 3, 8, 0, 0, 0);
    const fallExpected = localMs(2026, 11, 2, 0, 0, 0) - localMs(2026, 11, 1, 0, 0, 0);
    expect((springBounds?.endMs ?? 0) - (springBounds?.startMs ?? 0)).toBe(springExpected);
    expect((fallBounds?.endMs ?? 0) - (fallBounds?.startMs ?? 0)).toBe(fallExpected);

    // Stepping 14 local days across DST returns 14 unique consecutive local calendar dates.
    const recent = recentLocalDateKeys(localMs(2026, 11, 5, 10, 0, 0), 14);
    expect(recent).toHaveLength(14);
    expect(new Set(recent).size).toBe(14);
    expect(recent[0]).toBe('2026-11-05');
    expect(recent[13]).toBe('2026-10-23');
  });

  test('localHourStartMs stays strictly monotonic across DST fall-back', () => {
    const start = localMs(2026, 11, 1, 0, 0, 0);
    const end = localMs(2026, 11, 2, 0, 0, 0);
    const hours: number[] = [];
    let cursor = localHourStartMs(start);
    while (cursor < end) {
      hours.push(cursor);
      cursor = localHourStartMs(cursor + 3_600_000);
    }
    const expectedHourCount = Math.round((end - start) / 3_600_000);
    expect(hours).toHaveLength(expectedHourCount);
    for (let i = 1; i < hours.length; i += 1) {
      expect((hours[i] ?? 0) - (hours[i - 1] ?? 0)).toBe(3_600_000);
    }
  });
});

describe('model/history/record merge, strict parsing, privacy, and 256 KB cap', () => {
  test('joining ordered changes gives what sorting all of them gives, wherever the two overlap', () => {
    const all = Array.from({ length: 60 }, (_, i) => ({
      // Three agents at each moment, as at a first look.
      atMs: 1_780_000_000_000 + Math.floor(i / 3) * 1000,
      agent: { machine: null, terminal: `t${i % 3}`, startMs: 1 },
      from: null,
      to: 'working' as const,
      turn: i,
    }));
    const sliced = [0, 1, 20, 31, 59, 60];
    for (const from of sliced) {
      for (const to of sliced.filter((end) => end >= from)) {
        for (const other of [all.slice(0, 30), all.slice(30), all.slice(10, 40), all]) {
          const one = all.slice(from, to);
          const sorted = deduplicateAndSortChanges([...one, ...other]);
          expect(joinChanges(one, other)).toEqual(sorted);
          expect(joinChanges(other, one)).toEqual(sorted);
          expect(joinChanges([...one].reverse(), other)).toEqual(sorted);
        }
      }
    }
  });

  test('merges concurrent two-window writes without dropping or duplicating entries', () => {
    const t0 = localMs(2026, 6, 15, 9, 0, 0);
    const t1 = localMs(2026, 6, 15, 9, 2, 0);
    const t2 = localMs(2026, 6, 15, 9, 4, 0);
    const h9 = localHourStartMs(t0);
    const bKey = historyBoardKey('factory:example-org/sample-board');

    const sharedChange: HistoryAgentChange = {
      atMs: t0,
      agent: AGENT_A,
      from: null,
      to: 'working',
      turn: 10,
    };
    const win1: HistoryDayRecord = {
      version: HISTORY_SCHEMA_VERSION,
      date: '2026-06-15',
      spans: [{ startMs: t0, endMs: t1 }],
      changes: [sharedChange, { atMs: t1, agent: AGENT_A, from: 'working', to: 'done', turn: 11 }],
      boardHours: [
        { boardKey: bKey, hourMs: h9, recordedAtMs: t0, phases: new Map([['work', 4]]) },
      ],
    };
    const win2: HistoryDayRecord = {
      version: HISTORY_SCHEMA_VERSION,
      date: '2026-06-15',
      spans: [{ startMs: t0, endMs: t2 }],
      changes: [
        sharedChange,
        { atMs: t2, agent: AGENT_REMOTE, from: null, to: 'blocked', turn: 2 },
      ],
      boardHours: [
        { boardKey: bKey, hourMs: h9, recordedAtMs: t2, phases: new Map([['work', 5]]) },
      ],
    };

    const merged = mergeDayRecords(win1, win2);
    expect(merged.spans).toEqual([{ startMs: t0, endMs: t2 }]);
    expect(merged.changes).toHaveLength(3);
    expect(merged.boardHours).toHaveLength(1);
    expect(merged.boardHours[0]?.phases.get('work')).toBe(5);
  });

  test('strips unknown text fields on parse and keeps serialized JSON strictly under 256 KB', () => {
    const t0 = localMs(2026, 6, 15, 8, 0, 0);
    const bKey = historyBoardKey('https://github.com/orgs/private-org/projects/99');
    expect(bKey).toMatch(/^b-[0-9a-f]{16}$/);

    const parsed = parseDayRecord(
      {
        version: 1,
        date: '2026-06-15',
        title: 'SHOULD_BE_STRIPPED',
        spans: [[t0, t0 + 60_000]],
        changes: [
          {
            at: t0,
            m: null,
            t: 't10',
            s: AGENT_A.startMs,
            from: 'working',
            to: 'done',
            turn: 4,
            prompt: 'SECRET_PROMPT_TEXT',
            userName: 'Alice Example',
          },
        ],
        boardHours: [
          {
            b: bKey,
            h: localHourStartMs(t0),
            r: t0,
            p: { work: 3, done: 7 },
            boardName: 'SECRET_BOARD_TITLE',
          },
        ],
      },
      '2026-06-15',
    );
    expect(parsed).not.toBeNull();
    const { text } = serializeDayRecordBounded(parsed as HistoryDayRecord);
    expect(text).not.toContain('SHOULD_BE_STRIPPED');
    expect(text).not.toContain('SECRET_PROMPT_TEXT');
    expect(text).not.toContain('Alice Example');
    expect(text).not.toContain('SECRET_BOARD_TITLE');
    expect(text).not.toContain('private-org');

    // Oversized record trims oldest changes to fit strictly within HISTORY_MAX_BYTES_PER_DAY.
    const manyChanges: HistoryAgentChange[] = [];
    for (let i = 0; i < 10_000; i += 1) {
      manyChanges.push({
        atMs: t0 + i * 1000,
        agent: AGENT_A,
        from: i % 2 === 0 ? 'working' : 'done',
        to: i % 2 === 0 ? 'done' : 'working',
        turn: i,
      });
    }
    const big: HistoryDayRecord = {
      ...createEmptyDayRecord('2026-06-15'),
      spans: [{ startMs: t0, endMs: t0 + 10_000_000 }],
      changes: manyChanges,
    };
    const bounded = serializeDayRecordBounded(big, HISTORY_MAX_BYTES_PER_DAY);
    expect(bounded.trimmed).toBe(true);
    expect(bounded.bytes).toBeLessThanOrEqual(HISTORY_MAX_BYTES_PER_DAY);
    expect(utf8ByteLength(bounded.text)).toBe(bounded.bytes);
    const reparsed = parseDayRecord(JSON.parse(bounded.text), '2026-06-15');
    expect(reparsed).not.toBeNull();
    // Newest change is preserved when oldest are trimmed.
    expect(reparsed?.changes.at(-1)?.turn).toBe(9999);
  });
});

describe('a day over its limit', () => {
  const t0 = localMs(2026, 6, 15, 9, 0);
  const day = (parts: Partial<HistoryDayRecord>): HistoryDayRecord => ({
    ...createEmptyDayRecord('2026-06-15'),
    ...parts,
  });
  /** Changes of many agents; the newest ones may take more room than the average. */
  const changes = (count: number, areNewestLong: boolean): HistoryAgentChange[] =>
    Array.from({ length: count }, (_, at) => ({
      atMs: t0 + at * 1_000,
      agent: { machine: null, terminal: `t${at % 50}`, startMs: 1_760_000_000_000 },
      from: at % 2 === 0 ? 'working' : 'done',
      to: at % 2 === 0 ? 'done' : 'working',
      turn: areNewestLong && at > count * 0.6 ? 1_000_000_000 + at : at % 9,
    }));
  const spans = [{ startMs: t0, endMs: t0 + 12_000_000 }];
  const boardHours = Array.from({ length: 9_000 }, (_, at) => ({
    boardKey: historyBoardKey(`factory:demo/board-${at}`),
    hourMs: localHourStartMs(t0),
    recordedAtMs: t0 + at,
    phases: new Map([['work', at]]),
  }));
  const talks = Array.from({ length: 9_000 }, (_, at) => ({
    atMs: t0 + at * 1_000,
    from: 't2',
    to: 't10',
  }));

  test.each([
    ['changes', day({ spans, changes: changes(12_000, false) })],
    ['changes, the newest the longest', day({ spans, changes: changes(12_000, true) })],
    ['talks', day({ spans, changes: changes(200, false), talks })],
    ['boards', day({ spans, changes: changes(200, false), boardHours })],
  ])('is cut by its sizes, and written out only a few times: %s', (_name, record) => {
    const write = spyOn(JSON, 'stringify');
    const cut = serializeDayRecordBounded(record);
    const timesWritten = write.mock.calls.length;
    write.mockRestore();
    expect(timesWritten).toBeLessThanOrEqual(5);
    expect(cut.trimmed).toBe(true);
    expect(cut.bytes).toBeLessThanOrEqual(HISTORY_MAX_BYTES_PER_DAY);
    expect(cut.bytes).toBeGreaterThan(HISTORY_MAX_BYTES_PER_DAY * 0.8);
  });

  test('has room for the next saves after a cut, and keeps its newest changes', () => {
    const cut = parseDayJsonText(
      serializeDayRecordBounded(day({ spans, changes: changes(12_000, true) })).text,
    );
    if (cut === null) throw new Error('the cut day cannot be read');
    expect(cut.changes.at(-1)?.atMs).toBe(t0 + 11_999_000);
    const more = changes(500, true).map((change) => ({
      ...change,
      atMs: change.atMs + 12_000_000,
    }));
    const next = mergeDayRecords(cut, day({ changes: more }));
    expect(serializeDayRecordBounded(next).trimmed).toBe(false);
  });
});

describe('model/history/aggregate daily totals, 5-minute steps, gaps, midnight, and reused terminals', () => {
  test('computes working, waiting, longest wait, and finished turns without concluding across gaps', () => {
    const d = '2026-06-15';
    // Span 1: 09:00 to 09:10 (working 09:00-09:04, blocked 09:04-09:07 [180s], working 09:07-09:09, done 09:09 turn 5->6)
    // GAP: 09:10 to 09:20 (Simian Space closed! Must NOT count as waiting or working, and steps in 09:10-09:20 must be null!)
    // Span 2: 09:20 to 09:30 (reopened blocked 09:20-09:22 [120s], working 09:22-09:26, done 09:26 turn 9->10; jump 6->9 during gap is NOT counted!)
    const s1Start = localMs(2026, 6, 15, 9, 0, 0);
    const s1End = localMs(2026, 6, 15, 9, 10, 0);
    const s2Start = localMs(2026, 6, 15, 9, 20, 0);
    const s2End = localMs(2026, 6, 15, 9, 30, 0);

    const record: HistoryDayRecord = {
      version: HISTORY_SCHEMA_VERSION,
      date: d,
      spans: [
        { startMs: s1Start, endMs: s1End },
        { startMs: s2Start, endMs: s2End },
      ],
      changes: [
        { atMs: s1Start, agent: AGENT_A, from: null, to: 'working', turn: 5 },
        {
          atMs: localMs(2026, 6, 15, 9, 4, 0),
          agent: AGENT_A,
          from: 'working',
          to: 'blocked',
          turn: 5,
        },
        {
          atMs: localMs(2026, 6, 15, 9, 7, 0),
          agent: AGENT_A,
          from: 'blocked',
          to: 'working',
          turn: 5,
        },
        {
          atMs: localMs(2026, 6, 15, 9, 9, 0),
          agent: AGENT_A,
          from: 'working',
          to: 'done',
          turn: 6,
        },
        // After gap: initial sighting with from: null at turn 9 -> jump 6->9 across gap is NOT counted!
        { atMs: s2Start, agent: AGENT_A, from: null, to: 'blocked', turn: 9 },
        {
          atMs: localMs(2026, 6, 15, 9, 22, 0),
          agent: AGENT_A,
          from: 'blocked',
          to: 'working',
          turn: 9,
        },
        {
          atMs: localMs(2026, 6, 15, 9, 26, 0),
          agent: AGENT_A,
          from: 'working',
          to: 'done',
          turn: 10,
        },
      ],
      boardHours: [],
    };

    const summary = summarizeAgentDay([record], d, AGENT_A);
    expect(summary.finishedTurns).toBe(2);
    expect(summary.workingSec).toBe(4 * 60 + 2 * 60 + 4 * 60); // 600s
    expect(summary.waitingSec).toBe(3 * 60 + 2 * 60); // 300s
    expect(summary.longestWaitSec).toBe(180);
    expect(summary.coveredSec).toBe(1200);
    expect(summary.hasGap).toBe(true);
    expect(summary.note).toBe(HISTORY_RECORDED_NOTE);

    // 5-minute steps over 09:00..09:30 -> 6 steps; steps 2 and 3 (09:10..09:20) are honest gaps (null, NOT 0).
    const steps = buildAgentFiveMinuteSteps([record], s1Start, s2End, AGENT_A);
    expect(steps).toHaveLength(6);
    expect(steps[0]).toEqual({
      startMs: localMs(2026, 6, 15, 9, 0, 0),
      endMs: localMs(2026, 6, 15, 9, 5, 0),
      finishedTurns: 0,
      waitingSec: 60, // 09:04..09:05
      coveredSec: 300,
      coverageRatio: 1,
    });
    expect(steps[1]).toEqual({
      startMs: localMs(2026, 6, 15, 9, 5, 0),
      endMs: localMs(2026, 6, 15, 9, 10, 0),
      finishedTurns: 1, // done at 09:09
      waitingSec: 120, // 09:05..09:07
      coveredSec: 300,
      coverageRatio: 1,
    });
    // Gap steps: null, never fake zero!
    expect(steps[2]).toEqual({
      startMs: localMs(2026, 6, 15, 9, 10, 0),
      endMs: localMs(2026, 6, 15, 9, 15, 0),
      finishedTurns: null,
      waitingSec: null,
      coveredSec: 0,
      coverageRatio: 0,
    });
    expect(steps[3]?.finishedTurns).toBeNull();
    expect(steps[3]?.waitingSec).toBeNull();
    expect(steps[3]?.coveredSec).toBe(0);
    // Reopened steps:
    expect(steps[4]?.waitingSec).toBe(120);
    expect(steps[4]?.finishedTurns).toBe(0);
    expect(steps[5]?.finishedTurns).toBe(1);
    expect(steps[5]?.waitingSec).toBe(0);

    // Partial step coverage reports exact coveredSec and coverageRatio.
    const partialRec: HistoryDayRecord = {
      version: HISTORY_SCHEMA_VERSION,
      date: d,
      spans: [{ startMs: s1Start, endMs: s1Start + 90_000 }],
      changes: [{ atMs: s1Start, agent: AGENT_A, from: null, to: 'blocked', turn: 1 }],
      boardHours: [],
    };
    const partialSteps = buildAgentFiveMinuteSteps(
      [partialRec],
      s1Start,
      s1Start + HISTORY_STEP_MS,
      AGENT_A,
    );
    expect(partialSteps[0]?.coveredSec).toBe(90);
    expect(partialSteps[0]?.coverageRatio).toBeCloseTo(0.3, 5);
    expect(partialSteps[0]?.waitingSec).toBe(90);
  });

  test('carries continuous state across local midnight but never across a midnight gap', () => {
    const midnight = localMs(2026, 6, 15, 0, 0, 0);
    const day1: HistoryDayRecord = {
      version: HISTORY_SCHEMA_VERSION,
      date: '2026-06-14',
      spans: [{ startMs: localMs(2026, 6, 14, 23, 50, 0), endMs: midnight }],
      changes: [
        {
          atMs: localMs(2026, 6, 14, 23, 55, 0),
          agent: AGENT_A,
          from: null,
          to: 'working',
          turn: 3,
        },
      ],
      boardHours: [],
    };
    const day2Continuous: HistoryDayRecord = {
      version: HISTORY_SCHEMA_VERSION,
      date: '2026-06-15',
      spans: [{ startMs: midnight, endMs: localMs(2026, 6, 15, 0, 15, 0) }],
      changes: [
        {
          atMs: localMs(2026, 6, 15, 0, 10, 0),
          agent: AGENT_A,
          from: 'working',
          to: 'done',
          turn: 4,
        },
      ],
      boardHours: [],
    };

    const sum1 = summarizeAgentDay([day1, day2Continuous], '2026-06-14', AGENT_A);
    const sum2 = summarizeAgentDay([day1, day2Continuous], '2026-06-15', AGENT_A);
    expect(sum1.workingSec).toBe(5 * 60);
    expect(sum1.finishedTurns).toBe(0);
    expect(sum2.workingSec).toBe(10 * 60);
    expect(sum2.finishedTurns).toBe(1);

    // Now break continuity across midnight (gap from 23:58 to 00:05) -> nothing carried across the gap.
    const day1Gap: HistoryDayRecord = {
      ...day1,
      spans: [{ startMs: localMs(2026, 6, 14, 23, 50, 0), endMs: localMs(2026, 6, 14, 23, 58, 0) }],
    };
    const day2Gap: HistoryDayRecord = {
      version: HISTORY_SCHEMA_VERSION,
      date: '2026-06-15',
      spans: [{ startMs: localMs(2026, 6, 15, 0, 5, 0), endMs: localMs(2026, 6, 15, 0, 15, 0) }],
      changes: [
        { atMs: localMs(2026, 6, 15, 0, 10, 0), agent: AGENT_A, from: null, to: 'done', turn: 4 },
      ],
      boardHours: [],
    };
    const sum2AfterGap = summarizeAgentDay([day1Gap, day2Gap], '2026-06-15', AGENT_A);
    expect(sum2AfterGap.workingSec).toBe(0);
    expect(sum2AfterGap.finishedTurns).toBe(0);
  });

  test('keeps reused terminal addresses distinct by startMs and never fabricates turns on turn reset', () => {
    const t0 = localMs(2026, 6, 15, 10, 0, 0);
    const rec: HistoryDayRecord = {
      version: HISTORY_SCHEMA_VERSION,
      date: '2026-06-15',
      spans: [{ startMs: t0, endMs: t0 + 10 * 60_000 }],
      changes: [
        { atMs: t0, agent: AGENT_A, from: null, to: 'working', turn: 20 },
        { atMs: t0 + 2 * 60_000, agent: AGENT_A, from: 'working', to: 'done', turn: 21 },
        // Reused terminal t10 with a new startMs: completely separate agent summary!
        { atMs: t0 + 4 * 60_000, agent: AGENT_A_REUSED, from: null, to: 'working', turn: 0 },
        { atMs: t0 + 7 * 60_000, agent: AGENT_A_REUSED, from: 'working', to: 'done', turn: 1 },
      ],
      boardHours: [],
    };

    const all = summarizeAllAgentsForDay([rec], '2026-06-15');
    expect(all).toHaveLength(2);
    expect(summarizeAgentDay([rec], '2026-06-15', AGENT_A).finishedTurns).toBe(1);
    expect(summarizeAgentDay([rec], '2026-06-15', AGENT_A).workingSec).toBe(120);
    expect(summarizeAgentDay([rec], '2026-06-15', AGENT_A_REUSED).finishedTurns).toBe(1);
    expect(summarizeAgentDay([rec], '2026-06-15', AGENT_A_REUSED).workingSec).toBe(180);

    // Even when startMs is null and turn resets backwards (42 -> 0), count 0 turns, never negative.
    const noStartKey: HistoryAgentKey = { machine: null, terminal: 't99', startMs: null };
    const resetRec: HistoryDayRecord = {
      version: HISTORY_SCHEMA_VERSION,
      date: '2026-06-15',
      spans: [{ startMs: t0, endMs: t0 + 5 * 60_000 }],
      changes: [
        { atMs: t0, agent: noStartKey, from: null, to: 'working', turn: 42 },
        { atMs: t0 + 60_000, agent: noStartKey, from: 'working', to: 'done', turn: 0 },
      ],
      boardHours: [],
    };
    expect(summarizeAgentDay([resetRec], '2026-06-15', noStartKey).finishedTurns).toBe(0);
  });

  test('builds hourly factory phase series with honest null gaps and DST fall-back fidelity', () => {
    const h0 = localMs(2026, 11, 1, 0, 0, 0);
    const h3 = h0 + 4 * 3_600_000;
    const bKey = historyBoardKey('factory:demo/board-alpha');
    const rec: HistoryDayRecord = {
      version: HISTORY_SCHEMA_VERSION,
      date: formatLocalDateKey(h0),
      spans: [],
      changes: [],
      boardHours: [
        {
          boardKey: bKey,
          hourMs: h0,
          recordedAtMs: h0 + 120_000,
          phases: new Map([
            ['work', 4],
            ['done', 10],
          ]),
        },
        // Hour h0 + 1h is intentionally missing -> gap (null)!
        {
          boardKey: bKey,
          hourMs: h0 + 2 * 3_600_000,
          recordedAtMs: h0 + 2 * 3_600_000 + 60_000,
          phases: new Map([
            ['work', 3],
            ['done', 11],
          ]),
        },
      ],
    };

    const series = buildFactoryPhaseSeries([rec], 'factory:demo/board-alpha', h0, h3);
    expect(series).toHaveLength(4);
    expect(series[0]?.phases?.get('work')).toBe(4);
    expect(series[1]?.phases).toBeNull();
    expect(series[2]?.phases?.get('done')).toBe(11);
    expect(series[3]?.phases).toBeNull();
  });

  test('keeps optional readAfterwards apart from observed on version 1 and lets observed win without double counting', () => {
    const date = '2026-06-15';
    const obsStart = localMs(2026, 6, 15, 10, 0, 0);
    const obsEnd = localMs(2026, 6, 15, 11, 0, 0);

    const observed: HistoryDayRecord = {
      version: HISTORY_SCHEMA_VERSION,
      date,
      spans: [{ startMs: obsStart, endMs: obsEnd }],
      changes: [
        { atMs: obsStart, agent: AGENT_A, from: null, to: 'working', turn: 1 },
        {
          atMs: localMs(2026, 6, 15, 10, 20, 12),
          agent: AGENT_A,
          from: 'working',
          to: 'done',
          turn: 2,
        },
      ],
      boardHours: [],
    };

    const afterwardsPass1: HistoryDayRecord = {
      ...createEmptyDayRecord(date),
      readAfterwards: [
        {
          machine: null,
          software: 'claude-code',
          state: 'live',
          terminal: 't10',
          startMs: AGENT_A.startMs,
          recordAtMs: localMs(2026, 6, 15, 2, 0, 0),
          lastAtMs: localMs(2026, 6, 15, 10, 20, 5),
          turns: [
            // Unobserved overnight turn -> kept in readAfterwards.
            { atMs: localMs(2026, 6, 15, 3, 15, 0), durationMs: 42_000 },
            // Same turn observed at 10:20:12 inside [10:00, 11:00] -> observed wins!
            { atMs: localMs(2026, 6, 15, 10, 20, 5), durationMs: 18_000 },
          ],
          questions: [
            localMs(2026, 6, 15, 3, 10, 0),
            // Inside observed span -> dropped from readAfterwards.
            localMs(2026, 6, 15, 10, 15, 0),
          ],
        },
        {
          // Ended session with zero invented name (terminal: null).
          machine: null,
          software: 'codex',
          state: 'ended',
          terminal: null,
          startMs: null,
          recordAtMs: localMs(2026, 6, 15, 4, 0, 0),
          lastAtMs: localMs(2026, 6, 15, 4, 45, 0),
          turns: [{ atMs: localMs(2026, 6, 15, 4, 30, 0), durationMs: null }],
          questions: [],
        },
      ],
    };

    const merged = mergeDayRecords(observed, afterwardsPass1);
    expect(merged.version).toBe(HISTORY_SCHEMA_VERSION);
    // Re-merging a second pass (where t10 later exited) deduplicates idempotently without doubling turns.
    const afterwardsPass2: HistoryDayRecord = {
      ...createEmptyDayRecord(date),
      readAfterwards: [
        {
          machine: null,
          software: 'claude-code',
          state: 'ended',
          terminal: null,
          startMs: null,
          recordAtMs: localMs(2026, 6, 15, 2, 0, 0),
          lastAtMs: localMs(2026, 6, 15, 11, 40, 0),
          turns: [
            { atMs: localMs(2026, 6, 15, 3, 15, 0), durationMs: 42_000 },
            { atMs: localMs(2026, 6, 15, 11, 35, 0), durationMs: 25_000 },
          ],
          questions: [localMs(2026, 6, 15, 3, 10, 0)],
        },
      ],
    };
    const mergedTwice = mergeDayRecords(merged, afterwardsPass2);
    const { text } = serializeDayRecordBounded(mergedTwice);
    const reparsed = parseDayRecord(JSON.parse(text), date);
    expect(reparsed).not.toBeNull();
    expect(reparsed?.version).toBe(HISTORY_SCHEMA_VERSION);
    expect(reparsed?.readAfterwards).toHaveLength(2);

    const claudeEntry = reparsed?.readAfterwards?.find((r) => r.software === 'claude-code');
    expect(claudeEntry?.state).toBe('ended');
    expect(claudeEntry?.terminal).toBe('t10');
    expect(claudeEntry?.turns).toEqual([
      { atMs: localMs(2026, 6, 15, 3, 15, 0), durationMs: 42_000 },
      { atMs: localMs(2026, 6, 15, 11, 35, 0), durationMs: 25_000 },
    ]);
    expect(claudeEntry?.questions).toEqual([localMs(2026, 6, 15, 3, 10, 0)]);

    const codexEnded = reparsed?.readAfterwards?.find((r) => r.software === 'codex');
    expect(codexEnded?.state).toBe('ended');
    expect(codexEnded?.terminal).toBeNull();
    expect(codexEnded?.turns).toEqual([{ atMs: localMs(2026, 6, 15, 4, 30, 0), durationMs: null }]);

    // Observed flow summary stays purely observed (1 turn); combined day summary totals 1 + 3 = 4 (no double count).
    expect(summarizeAgentDay([reparsed as HistoryDayRecord], date, AGENT_A).finishedTurns).toBe(1);
    const combined = summarizeCombinedDayActivity([reparsed as HistoryDayRecord], date);
    expect(combined.observedFinishedTurns).toBe(1);
    expect(combined.afterwardsFinishedTurns).toBe(3);
    expect(combined.totalFinishedTurns).toBe(4);
    expect(combined.afterwardsQuestions).toBe(1);
  });

  test('persists optional talks on version 1, validates terminal addresses, strips text fields, and respects 256 KB cap', () => {
    const date = '2026-06-15';
    const t0 = localMs(2026, 6, 15, 14, 0, 0);

    const parsed = parseDayRecord(
      {
        version: 1,
        date,
        spans: [],
        changes: [],
        boardHours: [],
        talks: [
          { at: t0, from: 't2', to: 't1', text: 'FORBIDDEN_BODY_TEXT', length: 999 },
          { at: t0 + 5_000, from: 'east/t4', to: 'east/t8' },
          // Unrecognized sender becomes null ("sender unknown") and never persists raw sender string.
          { at: t0 + 9_000, from: 'INVALID_SENDER_MARKER', to: 't1' },
          // Duplicate entry deduplicates cleanly.
          { at: t0, from: 't2', to: 't1' },
          // Invalid receiver address is dropped cleanly.
          { at: t0 + 12_000, from: 't2', to: 'NOT_AN_ADDRESS' },
        ],
      },
      date,
    );
    expect(parsed).not.toBeNull();
    expect(parsed?.version).toBe(HISTORY_SCHEMA_VERSION);
    expect(parsed?.talks).toEqual([
      { atMs: t0, from: 't2', to: 't1' },
      { atMs: t0 + 5_000, from: 'east/t4', to: 'east/t8' },
      { atMs: t0 + 9_000, from: null, to: 't1' },
    ]);

    const serialized = serializeDayRecordBounded(parsed as HistoryDayRecord);
    expect(serialized.text).not.toContain('FORBIDDEN_BODY_TEXT');
    expect(serialized.text).not.toContain('INVALID_SENDER_MARKER');
    expect(serialized.text).not.toContain('NOT_AN_ADDRESS');
    expect(serialized.text).not.toContain('999');

    // Older files without `talks` continue to parse cleanly with `talks === undefined`.
    const older = parseDayRecord({
      version: 1,
      date,
      spans: [],
      changes: [],
      boardHours: [],
    });
    expect(older?.talks).toBeUndefined();
  });

  test('never claims dropped morning time as observed 0-turn coverage, keeps every active agent state true at a mid-span cut, and leaves boardHours, talks, and readAfterwards untouched', () => {
    const date = '2026-06-15';
    const morningStart = localMs(2026, 6, 15, 1, 0, 0);
    const morningEnd = localMs(2026, 6, 15, 3, 0, 0);
    const secondStart = localMs(2026, 6, 15, 3, 10, 0);
    const secondEnd = localMs(2026, 6, 15, 5, 0, 0);
    const bKey = historyBoardKey('factory:demo/board-morning');

    const changes: HistoryAgentChange[] = [
      // Morning span [01:00, 03:00]: AGENT_A finishes 2 turns and waits 20 minutes.
      { atMs: morningStart, agent: AGENT_A, from: null, to: 'working', turn: 1 },
      { atMs: morningStart + 30 * 60_000, agent: AGENT_A, from: 'working', to: 'blocked', turn: 1 },
      { atMs: morningStart + 50 * 60_000, agent: AGENT_A, from: 'blocked', to: 'working', turn: 1 },
      { atMs: morningStart + 60 * 60_000, agent: AGENT_A, from: 'working', to: 'done', turn: 2 },
      { atMs: morningStart + 70 * 60_000, agent: AGENT_A, from: 'done', to: 'working', turn: 2 },
      { atMs: morningStart + 90 * 60_000, agent: AGENT_A, from: 'working', to: 'done', turn: 3 },
      // Second span [03:10, 05:00]: AGENT_REMOTE is sighted blocked at 03:10 with no later change.
      { atMs: secondStart, agent: AGENT_REMOTE, from: null, to: 'blocked', turn: 4 },
      { atMs: secondStart, agent: AGENT_A, from: null, to: 'working', turn: 3 },
    ];
    for (let i = 1; i <= 300; i += 1) {
      const working = i % 2 === 0;
      changes.push({
        atMs: secondStart + i * 20_000,
        agent: AGENT_A,
        from: working ? 'done' : 'working',
        to: working ? 'working' : 'done',
        turn: 3 + Math.ceil(i / 2),
      });
    }

    const day: HistoryDayRecord = {
      version: HISTORY_SCHEMA_VERSION,
      date,
      spans: [
        { startMs: morningStart, endMs: morningEnd },
        { startMs: secondStart, endMs: secondEnd },
      ],
      changes,
      boardHours: [
        {
          boardKey: bKey,
          hourMs: localHourStartMs(morningStart),
          recordedAtMs: morningStart + 60_000,
          phases: new Map([['work', 6]]),
        },
      ],
      talks: [{ atMs: morningStart + 15 * 60_000, from: 't2', to: 't10' }],
      readAfterwards: [
        {
          machine: null,
          software: 'codex',
          state: 'ended',
          terminal: null,
          startMs: null,
          recordAtMs: morningStart + 5 * 60_000,
          lastAtMs: morningStart + 25 * 60_000,
          turns: [{ atMs: morningStart + 20 * 60_000, durationMs: 12_000 }],
          questions: [],
        },
      ],
    };

    const bounded = serializeDayRecordBounded(day, 8_192);
    expect(bounded.trimmed).toBe(true);
    expect(bounded.bytes).toBeLessThanOrEqual(8_192);

    const reparsed = parseDayRecord(JSON.parse(bounded.text), date);
    expect(reparsed).not.toBeNull();
    const record = reparsed as HistoryDayRecord;

    // Morning span [01:00, 03:00] and the dropped prefix of [03:10, 05:00] must become a gap.
    const firstSpan = record.spans[0];
    expect(firstSpan).toBeDefined();
    expect(firstSpan?.startMs).toBeGreaterThan(secondStart);
    const morningSteps = buildAgentFiveMinuteSteps([record], morningStart, morningEnd, AGENT_A);
    expect(morningSteps.length).toBeGreaterThan(0);
    for (const step of morningSteps) {
      expect(step.coveredSec).toBe(0);
      expect(step.finishedTurns).toBeNull();
      expect(step.waitingSec).toBeNull();
    }

    // AGENT_REMOTE had no change after 03:10, yet its blocked state stays true from the cut onward.
    const cutStart = firstSpan?.startMs ?? secondEnd;
    const remoteSummary = summarizeAgentDay([record], date, AGENT_REMOTE);
    expect(remoteSummary.waitingSec).toBe(Math.round((secondEnd - cutStart) / 1000));

    // Board samples, talks, and turns read afterwards from 01:00..03:00 remain untouched.
    expect(record.boardHours).toHaveLength(1);
    expect(record.talks).toEqual([{ atMs: morningStart + 15 * 60_000, from: 't2', to: 't10' }]);
    expect(record.readAfterwards?.[0]?.turns).toEqual([
      { atMs: morningStart + 20 * 60_000, durationMs: 12_000 },
    ]);
  });

  test('fits 50 agents, 100 spans, and 1,500 transitions under the 256 KB cap with nothing dropped and round-trips every agent summary', () => {
    const date = '2026-06-15';
    const baseMs = localMs(2026, 6, 15, 0, 5, 0);
    const agents: HistoryAgentKey[] = Array.from({ length: 50 }, (_, idx) => ({
      machine: idx % 2 === 0 ? null : `host-${(idx % 3) + 1}`,
      terminal: `t${idx + 1}`,
      startMs: baseMs - (idx + 1) * 60_000,
    }));
    const states = ['working', 'blocked', 'done', 'idle'] as const;

    const spans = Array.from({ length: 100 }, (_, sp) => ({
      startMs: baseMs + sp * 8 * 60_000,
      endMs: baseMs + sp * 8 * 60_000 + 6 * 60_000,
    }));

    const changes: HistoryAgentChange[] = [];
    const currentState = new Array<(typeof states)[number]>(50).fill('working');
    const currentTurn = new Array<number>(50).fill(1);

    for (let sp = 0; sp < spans.length; sp += 1) {
      const span = spans[sp];
      if (!span) continue;
      // All 50 agents sighted at the start of every span (5,000 sightings total).
      for (let a = 0; a < 50; a += 1) {
        const agent = agents[a];
        const init = states[(a + sp) % states.length];
        if (!(agent && init)) continue;
        currentState[a] = init;
        changes.push({
          atMs: span.startMs,
          agent,
          from: null,
          to: init,
          turn: currentTurn[a] ?? 1,
        });
      }
      // 15 transitions per span * 100 spans = 1,500 transitions.
      for (let k = 0; k < 15; k += 1) {
        const a = (sp * 15 + k) % 50;
        const agent = agents[a];
        const prev = currentState[a];
        if (!(agent && prev)) continue;
        const next = prev === 'working' ? 'done' : 'working';
        const nextTurn = (currentTurn[a] ?? 1) + (next === 'done' ? 1 : 0);
        currentTurn[a] = nextTurn;
        currentState[a] = next;
        changes.push({
          atMs: span.startMs + (k + 1) * 20_000,
          agent,
          from: prev,
          to: next,
          turn: nextTurn,
        });
      }
    }

    const day: HistoryDayRecord = {
      version: HISTORY_SCHEMA_VERSION,
      date,
      spans,
      changes,
      boardHours: [
        {
          boardKey: historyBoardKey('factory:demo/board-capacity'),
          hourMs: localHourStartMs(baseMs),
          recordedAtMs: baseMs + 30_000,
          phases: new Map([
            ['phase-work', 14],
            ['phase-human', 3],
          ]),
        },
      ],
      talks: [{ atMs: baseMs + 90_000, from: 't2', to: 't1' }],
    };

    const bounded = serializeDayRecordBounded(day, HISTORY_MAX_BYTES_PER_DAY);
    expect(bounded.trimmed).toBe(false);
    expect(bounded.bytes).toBeLessThanOrEqual(HISTORY_MAX_BYTES_PER_DAY);

    // Version 2 wire payload returns null under the old version === 1 parser check.
    const rawWire = JSON.parse(bounded.text) as Record<string, unknown>;
    expect(rawWire.version).toBe(2);
    const parseWithOldV1OnlyGuard = (raw: unknown): HistoryDayRecord | null => {
      if (typeof raw !== 'object' || raw === null || (raw as { version?: unknown }).version !== 1) {
        return null;
      }
      return parseDayRecord(raw, date);
    };
    expect(parseWithOldV1OnlyGuard(rawWire)).toBeNull();

    // New parser reads version 2 losslessly.
    const reparsed = parseDayJsonText(bounded.text, date);
    expect(reparsed).not.toBeNull();
    expect(reparsed?.spans).toEqual(spans);
    expect(summarizeAllAgentsForDay([reparsed as HistoryDayRecord], date)).toEqual(
      summarizeAllAgentsForDay([day], date),
    );
  });

  test('cuts a full legacy version 1 file at the start of the next span (5-of-49 partial moment fixture) while keeping boardHours, talks, and readAfterwards untouched', () => {
    const date = '2026-06-15';
    const earlySpan1: [number, number] = [
      localMs(2026, 6, 15, 1, 18, 48),
      localMs(2026, 6, 15, 2, 10, 0),
    ];
    const earlySpan2: [number, number] = [
      localMs(2026, 6, 15, 2, 12, 0),
      localMs(2026, 6, 15, 3, 19, 40),
    ];
    const partialSpan: [number, number] = [
      localMs(2026, 6, 15, 3, 20, 22),
      localMs(2026, 6, 15, 3, 25, 10),
    ];
    const nextSpanStart = localMs(2026, 6, 15, 3, 25, 50);
    const nextSpanEnd = localMs(2026, 6, 15, 8, 30, 0);

    const agents49 = Array.from({ length: 49 }, (_, idx) => ({
      m: idx % 2 === 0 ? 'node-east' : null,
      t: `t${idx + 1}`,
      s: localMs(2026, 6, 15, 0, 10, 0) + idx * 1_000,
    }));

    const rawLegacyChanges: Record<string, unknown>[] = [];
    // Only 5 of 49 sightings survived at 03:20:22 in partialSpan.
    for (let i = 44; i < 49; i += 1) {
      const a = agents49[i];
      if (!a) continue;
      rawLegacyChanges.push({
        at: partialSpan[0],
        m: a.m,
        t: a.t,
        s: a.s,
        from: null,
        to: 'working',
        turn: 1,
      });
    }
    // All 49 sightings are present at the start of the next span (03:25:50).
    for (let i = 0; i < 49; i += 1) {
      const a = agents49[i];
      if (!a) continue;
      rawLegacyChanges.push({
        at: nextSpanStart,
        m: a.m,
        t: a.t,
        s: a.s,
        from: null,
        to: i === 0 ? 'blocked' : 'working',
        turn: 2,
      });
    }

    const basePayload = {
      version: 1,
      date,
      spans: [earlySpan1, earlySpan2, partialSpan, [nextSpanStart, nextSpanEnd]],
      changes: rawLegacyChanges,
      boardHours: [
        {
          b: historyBoardKey('factory:demo/board-legacy'),
          h: localHourStartMs(earlySpan1[0]),
          r: earlySpan1[0] + 30_000,
          p: { 'phase-work': 9 },
        },
      ],
      talks: [{ at: earlySpan1[0] + 60_000, from: 't2', to: 't1' }],
      readAfterwards: [
        {
          m: null,
          sw: 'claude-code',
          st: 'ended',
          t: null,
          s: null,
          ra: earlySpan1[0] + 10_000,
          la: earlySpan1[0] + 120_000,
          turns: [[earlySpan1[0] + 90_000, 15_000]],
          q: [],
        },
      ],
    };

    // Pad valid later transitions inside [nextSpanStart, nextSpanEnd] until the v1 file sits at the 256 KB cap.
    const targetChangeCount = 2_650;
    for (let step = 1; step <= targetChangeCount; step += 1) {
      const a = agents49[(step % 48) + 1];
      if (!a) break;
      const working = step % 2 === 0;
      rawLegacyChanges.push({
        at: nextSpanStart + step * 5_000,
        m: a.m,
        t: a.t,
        s: a.s,
        from: working ? 'done' : 'working',
        to: working ? 'working' : 'done',
        turn: 2 + Math.ceil(step / 2),
      });
    }
    while (utf8ByteLength(JSON.stringify(basePayload)) > HISTORY_MAX_BYTES_PER_DAY) {
      rawLegacyChanges.pop();
    }
    while (utf8ByteLength(JSON.stringify(basePayload)) < HISTORY_MAX_BYTES_PER_DAY - 220) {
      const step = rawLegacyChanges.length;
      const a = agents49[(step % 48) + 1];
      if (!a) break;
      const working = step % 2 === 0;
      rawLegacyChanges.push({
        at: nextSpanStart + step * 5_000,
        m: a.m,
        t: a.t,
        s: a.s,
        from: working ? 'done' : 'working',
        to: working ? 'working' : 'done',
        turn: 2 + Math.ceil(step / 2),
      });
    }

    const fullLegacyText = JSON.stringify(basePayload);
    const fullBytes = utf8ByteLength(fullLegacyText);
    expect(fullBytes).toBeGreaterThanOrEqual(HISTORY_MAX_BYTES_PER_DAY - 220);
    expect(fullBytes).toBeLessThanOrEqual(HISTORY_MAX_BYTES_PER_DAY);

    const parsed = parseDayJsonText(fullLegacyText, date);
    expect(parsed).not.toBeNull();
    const record = parsed as HistoryDayRecord;

    // Cut lands at the start of the NEXT span (03:25:50), not 01:18:48 and not 03:20:22.
    expect(record.spans).toEqual([{ startMs: nextSpanStart, endMs: nextSpanEnd }]);

    // Agent 0 (missing from the 5-of-49 partial moment at 03:20:22) has an honest gap across every
    // whole 5-minute step before 03:25:00, partial 250 s coverage on [03:25:00, 03:30:00), and its
    // full blocked duration from 03:25:50 onward.
    const first49 = agents49[0];
    if (!first49) throw new Error('Missing agent 0');
    const agent0: HistoryAgentKey = {
      machine: first49.m,
      terminal: first49.t,
      startMs: first49.s,
    };
    const stepsThroughCut = buildAgentFiveMinuteSteps(
      [record],
      earlySpan1[0],
      localMs(2026, 6, 15, 3, 30, 0),
      agent0,
    );
    const pureBeforeCut = stepsThroughCut.filter((st) => st.endMs <= nextSpanStart);
    expect(pureBeforeCut.length).toBeGreaterThan(0);
    expect(pureBeforeCut.every((st) => st.coveredSec === 0 && st.finishedTurns === null)).toBe(
      true,
    );
    expect(stepsThroughCut.at(-1)?.coveredSec).toBe(250);
    expect(summarizeAgentDay([record], date, agent0).waitingSec).toBe(
      Math.round((nextSpanEnd - nextSpanStart) / 1000),
    );

    // Early boardHours, talks, and readAfterwards remain intact.
    expect(record.boardHours).toHaveLength(1);
    expect(record.talks).toEqual([{ atMs: earlySpan1[0] + 60_000, from: 't2', to: 't1' }]);
    expect(record.readAfterwards?.[0]?.turns).toEqual([
      { atMs: earlySpan1[0] + 90_000, durationMs: 15_000 },
    ]);

    // If a full legacy v1 file has NO next span after the first kept change, agent coverage is empty
    // while boardHours, talks, and readAfterwards remain intact.
    const singleSpanPayload = {
      ...basePayload,
      spans: [[earlySpan1[0], nextSpanEnd]],
    };
    const singleSpanParsed = parseDayJsonText(JSON.stringify(singleSpanPayload), date);
    expect(singleSpanParsed?.spans).toEqual([]);
    expect(singleSpanParsed?.changes).toEqual([]);
    expect(singleSpanParsed?.boardHours).toHaveLength(1);
    expect(singleSpanParsed?.talks).toHaveLength(1);
    expect(singleSpanParsed?.readAfterwards).toHaveLength(1);
  });
});

describe('model/history/aggregate record timelines', () => {
  const date = '2026-06-15';
  const spanA = { startMs: localMs(2026, 6, 15, 9), endMs: localMs(2026, 6, 15, 12) };
  const spanB = { startMs: localMs(2026, 6, 15, 14), endMs: localMs(2026, 6, 15, 16) };
  const changes: HistoryAgentChange[] = [
    { atMs: spanA.startMs, agent: AGENT_A, from: null, to: 'working', turn: 1 },
    { atMs: localMs(2026, 6, 15, 10), agent: AGENT_A, from: 'working', to: 'done', turn: 2 },
    { atMs: localMs(2026, 6, 15, 11), agent: AGENT_A, from: 'done', to: 'working', turn: 2 },
    { atMs: spanB.startMs, agent: AGENT_A, from: null, to: 'blocked', turn: 2 },
    { atMs: localMs(2026, 6, 15, 15), agent: AGENT_A, from: 'blocked', to: 'done', turn: 3 },
    { atMs: spanB.startMs, agent: AGENT_REMOTE, from: null, to: 'idle', turn: null },
  ];
  const record: HistoryDayRecord = {
    version: HISTORY_SCHEMA_VERSION,
    date,
    spans: [spanA, spanB],
    changes,
    boardHours: [],
  };

  test('builds every agent in one pass with the same totals as the day summary', () => {
    const { spans, agents } = buildRecordTimelines([record]);
    expect(spans).toEqual([spanA, spanB]);
    expect(agents).toHaveLength(2);
    const timeline = agents.find((a) => a.agent.terminal === AGENT_A.terminal);
    const summary = summarizeAgentDay([record], date, AGENT_A);
    const seconds = (state: string) => {
      let total = 0;
      for (const s of timeline?.segments ?? []) if (s.state === state) total += s.endMs - s.startMs;
      return total / 1000;
    };
    expect(seconds('working')).toBe(summary.workingSec);
    expect(seconds('blocked')).toBe(summary.waitingSec);
    const turns = (timeline?.turnEvents ?? []).reduce((total, e) => total + e.count, 0);
    expect(turns).toBe(summary.finishedTurns);
    // Nothing is carried across the gap between the two spans.
    const gapStart = spanA.endMs;
    const gapEnd = spanB.startMs;
    const crossesGap = timeline?.segments.some((s) => s.startMs < gapEnd && s.endMs > gapStart);
    expect(crossesGap).toBe(false);
    expect(timeline?.lastSeenMs).toBe(spanB.endMs);
  });

  test('keeps the newest span open only within the recorder continuity gap, and sorts days given out of order', () => {
    const nextDay: HistoryDayRecord = {
      ...record,
      date: '2026-06-16',
      spans: [{ startMs: localMs(2026, 6, 16, 9), endMs: localMs(2026, 6, 16, 9, 30) }],
      changes: [
        { atMs: localMs(2026, 6, 16, 9), agent: AGENT_A, from: null, to: 'working', turn: 3 },
      ],
    };
    const end = localMs(2026, 6, 16, 9, 30);
    const open = buildRecordTimelines([nextDay, record], end + 60_000);
    expect(open.spans.at(-1)?.endMs).toBe(end + 60_000);
    expect(open.agents.find((a) => a.key.includes('t10'))?.segments.at(-1)).toEqual({
      startMs: localMs(2026, 6, 16, 9),
      endMs: end + 60_000,
      state: 'working',
    });
    const closed = buildRecordTimelines([record, nextDay], end + 10 * 60_000);
    expect(closed.spans.at(-1)?.endMs).toBe(end);
  });
});
