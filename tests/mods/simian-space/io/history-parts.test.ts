/** A day is its file and the parts beside it: nothing of it is ever replaced without a copy. */

import { describe, expect, test } from 'bun:test';
import type { HistoryIoDeps } from '../../../../src/mods/simian-space/io/history.ts';
import { summarizeAgentDay } from '../../../../src/mods/simian-space/model/history/aggregate.ts';
import {
  mergeDayRecords,
  parseDayJsonText,
  serializeDayRecordBounded,
} from '../../../../src/mods/simian-space/model/history/record.ts';
import type {
  DayProblem,
  HistoryAgentKey,
  HistoryDayRecord,
} from '../../../../src/mods/simian-space/model/history/types.ts';
import { importMod, installKitStandin } from '../kit-standin.ts';

await installKitStandin();

const {
  loadHistoryDay,
  mergeAndSaveHistoryDay,
  onHistoryDaySaved,
  pruneOldHistoryFiles,
  readStoredDay,
} =
  await importMod<typeof import('../../../../src/mods/simian-space/io/history.ts')>(
    'io/history.ts',
  );

const DATE = '2026-06-15';
const FOLDER = '/app-home/data/simian-space/history/';
const AGENT: HistoryAgentKey = { machine: 'node-b', terminal: 't4', startMs: 1_760_000_000_000 };
const at = (hour: number, minute = 0): number => new Date(2026, 5, 15, hour, minute).getTime();

/** One finished turn of ten minutes, in a look of a quarter of an hour. */
function turnFrom(hour: number, turn = hour): HistoryDayRecord {
  return {
    version: 2,
    date: DATE,
    spans: [{ startMs: at(hour), endMs: at(hour, 15) }],
    changes: [
      { atMs: at(hour), agent: AGENT, from: null, to: 'working', turn },
      { atMs: at(hour, 10), agent: AGENT, from: 'working', to: 'done', turn },
    ],
    boardHours: [],
  };
}

const textOf = (day: HistoryDayRecord): string => serializeDayRecordBounded(day).text;

/** What the charts say of the day. */
const sums = (day: HistoryDayRecord | null) => {
  const { finishedTurns, workingSec, coveredSec } = summarizeAgentDay(
    day === null ? [] : [day],
    DATE,
    AGENT,
  );
  return { turns: finishedTurns, working: workingSec / 60, covered: coveredSec / 60 };
};
const turns = (count: number) => ({ turns: count, working: 10 * count, covered: 15 * count });

/** One disk; `before` runs ahead of every call, as a second window or a failing disk would. */
function disk(files: Record<string, string> = {}) {
  const stored = new Map(Object.entries(files));
  const hooks = { before: async (_call: string, _name: string): Promise<void> => {} };
  const call = async (kind: string, path: string): Promise<string> => {
    const name = path.slice(FOLDER.length);
    await hooks.before(kind, name);
    return name;
  };
  const deps: HistoryIoDeps = {
    appHome: () => '/app-home',
    checking: () => false,
    mkdir: () => Promise.resolve(undefined),
    readdir: async () => {
      await call('list', FOLDER);
      return [...stored.keys()];
    },
    readTextFile: async (path) => stored.get(await call('read', path)) ?? null,
    writeTextFile: async (path, text, expected) => {
      const name = await call('write', path);
      if ((stored.get(name) ?? null) !== expected) throw new Error('stale snapshot');
      stored.set(name, text);
      return null;
    },
    unlink: async (path) => stored.delete(await call('unlink', path)),
  };
  return {
    deps,
    hooks,
    names: () => [...stored.keys()].sort(),
    text: (name = `${DATE}.json`) => stored.get(name),
    texts: () => [...stored.values()],
    put: (text: string, name = `${DATE}.json`) => stored.set(name, text),
    save: (day: HistoryDayRecord, more: HistoryIoDeps = {}) =>
      mergeAndSaveHistoryDay(day, { ...deps, ...more }),
    read: (more: HistoryIoDeps = {}) => readStoredDay(DATE, { ...deps, ...more }),
  };
}

const HALF_A_TEXT = textOf(turnFrom(3)).slice(0, 90);
const NEWER = JSON.stringify({ version: 3, date: DATE, minutes: [[1, 2, 3]] });
/** The same version number, with something this build does not know. */
const MORE_IN_IT: [string, unknown][] = [
  ['a part of a day', { ...JSON.parse(textOf(turnFrom(3))), costs: [1, 2] }],
  [
    'a value of an entry',
    { ...JSON.parse(textOf(turnFrom(3))), talks: [{ at: at(3), from: null, to: 't1', size: 7 }] },
  ],
  [
    'a longer entry',
    { ...JSON.parse(textOf(turnFrom(3))), changes: [[at(3, 10), 0, 'w', 'd', 3, 'by hand']] },
  ],
  ['a state', { ...JSON.parse(textOf(turnFrom(3))), changes: [[at(3, 10), 0, 'w', 'z', 3]] }],
];

describe('reading a day', () => {
  test('joins what an older build set aside, and the charts keep it after the next save', async () => {
    const aside = textOf(turnFrom(3));
    const home = disk({
      [`${DATE}.unreadable.json`]: aside,
      [`${DATE}.json`]: textOf(turnFrom(13)),
    });
    expect(sums((await home.read()).record)).toEqual(turns(2));
    const told: [ReturnType<typeof sums>, DayProblem | null][] = [];
    const stop = onHistoryDaySaved((day, problem) => told.push([sums(day), problem]));
    await home.save(turnFrom(14));
    stop();
    expect(told).toEqual([[turns(3), null]]);
    expect(home.text(`${DATE}.unreadable.json`)).toBe(aside);
    expect(home.names()).toHaveLength(2);
  });

  test('counts time, turns, and first sightings once when parts overlap', async () => {
    const whole = [3, 4, 5].map((hour) => turnFrom(hour)).reduce(mergeDayRecords);
    const home = disk({
      [`${DATE}.json`]: textOf(mergeDayRecords(turnFrom(3), turnFrom(4))),
      [`${DATE}.v2.json`]: textOf(mergeDayRecords(turnFrom(4), turnFrom(5))),
      [`${DATE}.part-0123456789abcdef.json`]: textOf(turnFrom(3)),
    });
    const { record, problem } = await home.read();
    expect(problem).toBeNull();
    expect(record).toEqual(whole);
    expect(sums(record)).toEqual(turns(3));
  });

  test('says so when a part cannot be read, and what the rest holds', async () => {
    const good = textOf(turnFrom(13));
    const withPart = (part: string) =>
      disk({ [`${DATE}.json`]: good, [`${DATE}.unreadable.json`]: part }).read();
    expect(await withPart(HALF_A_TEXT)).toMatchObject({ problem: 'partly' });
    expect(sums((await withPart(NEWER)).record)).toEqual(turns(1));
    expect(await disk({ [`${DATE}.json`]: HALF_A_TEXT }).read()).toEqual({
      record: null,
      problem: 'unreadable',
    });
    expect(await disk({ [`${DATE}.json`]: '' }).read()).toEqual({ record: null, problem: 'empty' });
    expect(await disk().read()).toEqual({ record: null, problem: null });
    const unlisted = disk({ [`${DATE}.json`]: good });
    expect(
      (await unlisted.read({ readdir: () => Promise.reject(new Error('no right')) })).problem,
    ).toBe('partly');
    const problems: string[] = [];
    const onReadFailure = (problem: DayProblem, date: string) => problems.push(problem, date);
    await loadHistoryDay(DATE, { ...disk({ [`${DATE}.json`]: '' }).deps, onReadFailure });
    expect(problems).toEqual(['empty', DATE]);
  });
});

test('a value that could not be read back is left out, and the day stays ours to write', async () => {
  const home = disk();
  const day = turnFrom(3);
  const [from, to] = day.changes;
  if (from === undefined || to === undefined) throw new Error('two changes');
  const sample = { boardKey: 'b-0123456789abcdef', hourMs: at(3), recordedAtMs: at(3) };
  const odd = {
    ...day,
    changes: [from, { ...to, atMs: at(3, 5), turn: 2.5 }, to],
    boardHours: [
      {
        ...sample,
        phases: new Map([
          ['phase-1', 4],
          ['no phase', 1],
        ]),
      },
    ],
  };
  expect(await home.save(odd)).toMatchObject({ saved: true });
  expect(await home.save(turnFrom(4))).toMatchObject({ saved: true });
  expect(home.names()).toEqual([`${DATE}.json`]);
  const { record, problem } = await home.read();
  expect(problem).toBeNull();
  expect(sums(record)).toEqual(turns(2));
  expect(record?.boardHours).toEqual([{ ...sample, phases: new Map([['phase-1', 4]]) }]);
});

describe('a file that cannot be read', () => {
  test('stays as it is while its copy cannot be written, and so does a day that is full', async () => {
    const full = textOf(turnFrom(3));
    for (const [text, more] of [
      [HALF_A_TEXT, {}],
      [full, { maxBytes: full.length + 10 }],
    ] as const) {
      const home = disk({ [`${DATE}.json`]: text });
      let refusals = 0;
      home.hooks.before = (call, name) => {
        if (call !== 'write' || name === `${DATE}.json`) return Promise.resolve();
        refusals += 1;
        return Promise.reject(new Error('no space left'));
      };
      expect(await home.save(turnFrom(5), more)).toMatchObject({ saved: false });
      expect(refusals).toBeGreaterThan(0);
      expect(home.names()).toEqual([`${DATE}.json`]);
      expect(home.text()).toBe(text);

      // With space again, the copy comes first, and both are there.
      home.hooks.before = async () => {};
      expect(await home.save(turnFrom(5), more)).toMatchObject({ saved: true });
      expect(home.texts()).toContain(text);
    }
  });

  test('is kept before the day starts anew, also the second one of a day', async () => {
    const home = disk({ [`${DATE}.json`]: HALF_A_TEXT });
    expect((await home.save(turnFrom(4))).saved).toBe(true);
    home.put('{second');
    expect((await home.save(turnFrom(5))).saved).toBe(true);
    home.put(HALF_A_TEXT);
    expect((await home.save(turnFrom(6))).saved).toBe(true);
    expect(home.texts()).toContain(HALF_A_TEXT);
    expect(home.texts()).toContain('{second');
    // The same damage again needs no second copy.
    expect(home.names()).toHaveLength(3);
    expect(await home.read()).toMatchObject({ problem: 'partly' });
  });

  test('that is damaged every minute stops being copied; recording goes on beside it', async () => {
    const home = disk();
    for (let minute = 0; minute < 40; minute += 1) {
      home.put(`{damaged ${minute}`);
      const day = { ...turnFrom(4), spans: [{ startMs: at(4), endMs: at(4, minute + 1) }] };
      expect((await home.save(day)).saved).toBe(true);
    }
    expect(home.names().length).toBe(18);
    expect(home.text()).toBe('{damaged 39');
    const { record, problem } = await home.read();
    expect(problem).toBe('partly');
    expect(record?.spans).toEqual([{ startMs: at(4), endMs: at(4, 40) }]);

    // Both damaged and no more room for copies: nothing is replaced, and the save says it failed.
    home.put('{damaged too', `${DATE}.v2.json`);
    const before = home.texts();
    expect(await home.save(turnFrom(5))).toEqual({ saved: false, reason: 'io-error' });
    expect(home.texts()).toEqual(before);
  });

  test('because the disk refuses it is left alone; recording goes on beside it', async () => {
    const home = disk({ [`${DATE}.json`]: textOf(turnFrom(3)) });
    home.hooks.before = (call, name) =>
      call === 'read' && name === `${DATE}.json`
        ? Promise.reject(new Error('not UTF-8'))
        : Promise.resolve();
    expect((await home.save(turnFrom(4))).saved).toBe(true);
    expect((await home.save(turnFrom(5))).saved).toBe(true);
    expect(await home.read()).toMatchObject({ problem: 'partly' });
    expect(sums((await home.read()).record)).toEqual(turns(2));
    home.hooks.before = async () => {};
    expect(home.text()).toBe(textOf(turnFrom(3)));
    expect(await home.read()).toMatchObject({ problem: null });
    expect(sums((await home.read()).record)).toEqual(turns(3));
  });
});

describe('a day of a later build', () => {
  test.each([
    ['a version above ours', NEWER, 1],
    ...MORE_IN_IT.map(([name, day]): [string, string, number] => [
      `the same version with ${name} we do not know`,
      JSON.stringify(day),
      2,
    ]),
  ])('%s is not replaced; what is recorded goes beside it', async (_, theirs, shown) => {
    const home = disk({ [`${DATE}.json`]: theirs });
    expect((await home.save(turnFrom(4))).saved).toBe(true);
    expect((await home.save(turnFrom(4))).saved).toBe(true);
    expect(home.text()).toBe(theirs);
    expect(home.names()).toEqual([`${DATE}.json`, `${DATE}.v2.json`]);
    const { record, problem } = await home.read();
    expect(problem).toBe('partly');
    expect(sums(record).covered).toBe(15 * shown);

    // A build that knows both: once the day is one this build reads, its own part joins it.
    home.put(textOf(turnFrom(3)));
    expect(await home.read()).toMatchObject({ problem: null });
    expect(sums((await home.read()).record)).toEqual(turns(2));
    // And from then on the day's file is written again.
    await home.save(turnFrom(5));
    expect(sums(parseDayJsonText(home.text() ?? '', DATE))).toEqual(turns(2));
    expect(sums((await home.read()).record)).toEqual(turns(3));
  });

  test('an older build that saves in turns with this one loses nothing of it', async () => {
    const home = disk();
    /** What the builds before the parts do with a day they can read. */
    const olderSave = (delta: HistoryDayRecord) => {
      const prior = parseDayJsonText(home.text() ?? '', DATE);
      home.put(textOf(prior === null ? delta : mergeDayRecords(prior, delta)));
    };
    const limit = { maxBytes: 1_000 };
    for (let hour = 1; hour <= 20; hour += 2) {
      await home.save(turnFrom(hour), limit);
      olderSave(turnFrom(hour + 1));
    }
    expect(home.names().length).toBeGreaterThan(1);
    expect(sums((await home.read()).record)).toEqual(turns(20));
  });
});

describe('a day that outgrows one file', () => {
  const maxBytes = 700;

  test('goes on in a new one; no entry is dropped and no file is over the limit', async () => {
    const home = disk();
    for (let hour = 0; hour < 24; hour += 1) {
      const saved = await home.save(turnFrom(hour), { maxBytes });
      expect(saved).toMatchObject({ saved: true, trimmed: false });
    }
    expect(home.names().length).toBeGreaterThan(2);
    for (const text of home.texts()) expect(text.length).toBeLessThanOrEqual(maxBytes);
    expect(await home.read()).toMatchObject({ problem: null });
    expect(sums((await home.read()).record)).toEqual(turns(24));
  });

  test('a full file of the first format is not cut down to what is certain in it', async () => {
    const change = (hour: number) => ({
      at: at(hour),
      m: 'node-b',
      t: 't4',
      s: AGENT.startMs,
      from: null,
      to: 'working',
      turn: hour,
    });
    const legacy = JSON.stringify({
      version: 1,
      date: DATE,
      spans: [[at(1), at(1, 15)]],
      changes: [change(1)],
      boardHours: [],
    });
    const home = disk({ [`${DATE}.json`]: legacy });
    await home.save(turnFrom(4), { maxBytes: legacy.length });
    expect(home.text()).toBe(legacy);
    expect(sums((await home.read({ maxBytes: legacy.length })).record)).toEqual(turns(1));
  });

  // A full file and a damaged one take the same steps: a copy, then a new file.
  const full = [1, 2, 3, 4].map((hour) => turnFrom(hour)).reduce(mergeDayRecords);
  const fullText = textOf(full);
  const limit = { maxBytes: fullText.length };

  test('two windows that meet at the limit, at every step, lose and double nothing', async () => {
    let meetings = 0;
    for (let meetAt = 1; meetings === meetAt - 1; meetAt += 1) {
      const home = disk({ [`${DATE}.json`]: fullText });
      let calls = 0;
      let isMeeting = false;
      home.hooks.before = async () => {
        if (isMeeting) return;
        calls += 1;
        if (calls !== meetAt) return;
        meetings += 1;
        isMeeting = true;
        expect((await home.save(turnFrom(6), limit)).saved).toBe(true);
        isMeeting = false;
      };
      expect((await home.save(turnFrom(5), limit)).saved).toBe(true);
      if (meetings < meetAt) break;
      home.hooks.before = async () => {};
      expect(sums((await home.read()).record)).toEqual(turns(6));
      expect(home.names()).toHaveLength(2);
    }
    expect(meetings).toBeGreaterThanOrEqual(6);
  });

  test.each([
    ['full', fullText, 4, null],
    ['damaged', HALF_A_TEXT, 0, 'partly'],
    ['newer', NEWER, 0, 'partly'],
  ] as const)(
    'a save beside a %s file, cut off at every write, loses nothing',
    async (_, prior, held, problem) => {
      let cuts = 0;
      for (let cutAt = 1; cuts === cutAt - 1; cutAt += 1) {
        const home = disk({ [`${DATE}.json`]: prior });
        const cutOff = Promise.withResolvers<'cut'>();
        let writes = 0;
        home.hooks.before = (call) => {
          if (call === 'write') writes += 1;
          if (writes < cutAt) return Promise.resolve();
          cuts = cutAt;
          cutOff.resolve('cut');
          return new Promise(() => {});
        };
        const ended = await Promise.race([home.save(turnFrom(5), limit), cutOff.promise]);
        if (ended !== 'cut') break;
        home.hooks.before = async () => {};
        // Whatever was cut off: what was there is there, in its file or in its copy.
        expect(home.texts()).toContain(prior);
        expect(sums((await home.read()).record)).toEqual(turns(held));
        // The next one brings its own and the lost one, and the day is as without the cut.
        expect((await home.save(turnFrom(5), limit)).saved).toBe(true);
        expect(home.texts()).toContain(prior);
        expect(await home.read()).toMatchObject({ problem });
        expect(sums((await home.read()).record)).toEqual(turns(held + 1));
      }
      expect(cuts).toBeGreaterThanOrEqual(2);
    },
  );

  test.each([
    ['a file with room', textOf(turnFrom(1)), 1],
    ['a full file', fullText, 4],
  ])(
    'a disk that takes no more bytes fails the save of %s and leaves it',
    async (_, prior, held) => {
      const home = disk({ [`${DATE}.json`]: prior });
      home.hooks.before = (call) =>
        call === 'write' ? Promise.reject(new Error('no space left')) : Promise.resolve();
      expect(await home.save(turnFrom(5), limit)).toEqual({ saved: false, reason: 'io-error' });
      expect(home.text()).toBe(prior);
      home.hooks.before = async () => {};
      await home.save(turnFrom(5), limit);
      expect(sums((await home.read()).record)).toEqual(turns(held + 1));
    },
  );
});

test('a reader that fails does not make a saved day look unsaved', async () => {
  const stops = [
    onHistoryDaySaved(() => {
      throw new Error('a broken chart');
    }),
  ];
  let told = 0;
  stops.push(
    onHistoryDaySaved(() => {
      told += 1;
    }),
  );
  expect((await disk().save(turnFrom(4))).saved).toBe(true);
  for (const stop of stops) stop();
  expect(told).toBe(1);
});

test('a clock that is wrong for a day clears nothing', async () => {
  const day = (i: number) => `2026-06-${String(i).padStart(2, '0')}`;
  const home = disk();
  for (let i = 1; i <= 14; i += 1) home.put('{}', `${day(i)}.json`);
  const before = home.names();
  const inAYear = new Date(2027, 5, 14, 12);
  home.put('{}', '2027-06-14.json');
  expect(await pruneOldHistoryFiles(inAYear.getTime(), 14, home.deps)).toEqual([]);
  expect(home.names()).toEqual([...before, '2027-06-14.json']);
  // Back in time, the days go one by one as new ones are recorded.
  for (const [today, gone] of [
    [15, []],
    [16, [`${day(1)}.json`]],
  ] as const) {
    home.put('{}', `${day(today)}.json`);
    const now = new Date(2026, 5, today, 12).getTime();
    expect(await pruneOldHistoryFiles(now, 14, home.deps)).toEqual([...gone]);
  }
});
