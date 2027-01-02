/**
 * The release after this one will write a list of its own into the files of the history. This build
 * does not know it: here it goes through all that can happen to a day, and comes back.
 */

import { describe, expect, test } from 'bun:test';
import type { Context } from 'gpui-kit';
import type { HistoryIoDeps } from '../../../../src/mods/simian-space/io/history.ts';
import { newestLaterRows } from '../../../../src/mods/simian-space/model/history/later-lists.ts';
import {
  mergeDayRecords,
  readDayText,
  serializeDayRecordBounded,
} from '../../../../src/mods/simian-space/model/history/record.ts';
import type { HistoryDayRecord } from '../../../../src/mods/simian-space/model/history/types.ts';
import type { LiveInput } from '../../../../src/mods/simian-space/model/types.ts';
import { importMod, installKitStandin } from '../kit-standin.ts';

await installKitStandin();

const { mergeAndSaveHistoryDay, readStoredDay } =
  await importMod<typeof import('../../../../src/mods/simian-space/io/history.ts')>(
    'io/history.ts',
  );
const { HistoryRecorder } = await importMod<
  typeof import('../../../../src/mods/simian-space/runtime/history-recorder.ts')
>('runtime/history-recorder.ts');

const MINUTE = 60_000;
const DATE = '2026-06-15';
const NEXT = '2026-06-16';
const midnight = new Date(2026, 5, 16).getTime();
const at = (minute: number): number => midnight + minute * MINUTE;
type Row = readonly unknown[];

/** What the next release does to a text of ours: it works on the JSON, not with our code. */
function withRows(text: string, rows: readonly Row[], key = 'spaces'): string {
  const day = JSON.parse(text);
  return JSON.stringify({ ...day, [key]: [...(day[key] ?? []), ...rows] });
}
const rowsIn = (text: string, key = 'spaces'): string[] =>
  (JSON.parse(text)[key] ?? []).map((row: Row) => JSON.stringify(row));
const withoutRows = (text: string): unknown => ({ ...JSON.parse(text), spaces: undefined });

function disk(maxBytes = 256 * 1024) {
  const files = new Map<string, string>();
  const host = { isFull: false };
  const nameOf = (path: string): string => path.split('/').at(-1) ?? '';
  const deps: HistoryIoDeps = {
    maxBytes,
    appHome: () => '/home',
    checking: () => false,
    mkdir: () => Promise.resolve(undefined),
    readdir: () => Promise.resolve([...files.keys()]),
    readTextFile: (path) => Promise.resolve(files.get(nameOf(path)) ?? null),
    writeTextFile: (path, text, expected) => {
      if (host.isFull) return Promise.reject(new Error('no space left'));
      if ((files.get(nameOf(path)) ?? null) !== expected) {
        return Promise.reject(new Error('stale snapshot'));
      }
      files.set(nameOf(path), text);
      return Promise.resolve(null);
    },
  };
  return { files, host, deps };
}

const EMPTY: HistoryDayRecord = {
  version: 2,
  date: DATE,
  spans: [],
  changes: [],
  boardHours: [],
};
const observed = (minute: number): HistoryDayRecord => ({
  ...EMPTY,
  spans: [{ startMs: at(minute), endMs: at(minute + 5) }],
});
const textOf = (day: HistoryDayRecord): string => serializeDayRecordBounded(day).text;
const FILE = `${DATE}.json`;

/** Two hours before midnight to two after it, with two windows, a full disk, and two reloads. */
async function runOverMidnight(maxBytes: number, isLaterThere: boolean) {
  const { files, host, deps } = disk(maxBytes);
  const written: Record<string, string[]> = { [DATE]: [], [NEXT]: [] };
  const rowsFor = (minute: number, by: string): Row[] => {
    const rows = [
      [at(minute), by, 't1', 'b-1'],
      [at(minute), by, 't2', null, minute % 2 === 0, 0.5],
    ];
    written[minute < 0 ? DATE : NEXT]?.push(...rows.map((row) => JSON.stringify(row)));
    return rows;
  };
  const tasks: Promise<unknown>[] = [];
  const cx = {
    notify: () => {},
    spawn: (run: () => Promise<void>) => tasks.push(run()),
  } as unknown as Context;
  const engines: Record<string, unknown>[] = [{}, {}];
  const open = (window: number) =>
    new HistoryRecorder({ ioDeps: deps, isChecking: () => false, engine: engines[window] ?? {} });
  const windows = [open(0), open(1)];

  for (let minute = -120; minute <= 120; minute += 0.25) {
    for (const [window, recorder] of windows.entries()) {
      recorder.tick(look(minute + window / 10), [], at(minute + window / 10), cx);
    }
    while (tasks.length > 0) await tasks.shift();
    // While nothing can be saved, the later build leaves its rows in the handover.
    host.isFull = Math.abs(minute) > 30 && Math.abs(minute) < 45;
    if (Math.abs(minute) === 40) {
      const engine = engines[0] ?? {};
      for (const [key, left] of Object.entries(engine)) {
        if (!(isLaterThere && Array.isArray(left)) || left.length === 0) continue;
        engine[key] = left.map((piece: string, i) =>
          i === 0 ? withRows(piece, rowsFor(minute, 'handover')) : piece,
        );
      }
      windows[0] = open(0);
    }
    const name = minute < 0 ? FILE : `${NEXT}.json`;
    const text = files.get(name);
    if (isLaterThere && !host.isFull && minute % 5 === 0 && text !== undefined) {
      files.set(name, withRows(text, rowsFor(minute, 'file')));
    }
  }
  const whole = async (date: string) => {
    const { record, problem } = await readStoredDay(date, deps);
    // Every new file lists all agents again, and with more in it a file is full sooner.
    const changes = record?.changes.filter(({ from }) => from !== null || maxBytes > 100_000);
    return { problem, record: { ...record, changes, laterLists: undefined } };
  };
  return { files, written, days: [await whole(DATE), await whole(NEXT)] };
}

function look(minute: number): LiveInput {
  const row = (address: string, every: number) => ({
    address,
    state: 'live',
    status: Math.floor(minute / every) % 2 === 0 ? 'working' : 'done',
    createdMs: at(-500),
    turn: 200 + Math.floor(minute / every / 2),
  });
  return {
    machines: [{ name: null, layout: 'ready' }],
    spaces: [],
    panes: [],
    agents: [],
    terminals: [row('t1', 1), row('t2', 3)],
  } as unknown as LiveInput;
}

describe('a list of a later build', () => {
  test.each([
    ['in one file a day', 256 * 1024, 2],
    ['in days of several files', 5_000, 5],
  ])(
    'goes through recording, two windows, a full disk, a handover, and midnight, %s',
    async (_, maxBytes, atLeast) => {
      const withList = await runOverMidnight(maxBytes, true);
      expect(withList.files.size).toBeGreaterThanOrEqual(atLeast);
      for (const date of [DATE, NEXT]) {
        const texts = [...withList.files].filter(([name]) => name.startsWith(date));
        const kept = texts.flatMap(([, text]) => rowsIn(text));
        expect(kept.sort()).toEqual(withList.written[date]?.sort() ?? []);
        expect(kept.length).toBeGreaterThan(40);
        expect(kept.filter((row) => row.includes('handover'))).toHaveLength(2);
      }
      // And it changes nothing of what this build records and shows.
      const without = await runOverMidnight(maxBytes, false);
      expect(withList.days).toEqual(without.days);
      expect(withList.days.map(({ problem }) => problem)).toEqual([null, null]);
    },
    30_000,
  );

  test('leaves the rest of the file as it would be without it', async () => {
    const [plain, added] = [disk(), disk()];
    for (const { files } of [plain, added]) files.set(FILE, textOf(observed(-60)));
    added.files.set(FILE, withRows(textOf(observed(-60)), [[at(-59), 'x']]));
    for (const { deps } of [plain, added]) await mergeAndSaveHistoryDay(observed(-30), deps);
    expect(withoutRows(added.files.get(FILE) ?? '')).toEqual(
      withoutRows(plain.files.get(FILE) ?? ''),
    );
  });

  test('comes back byte for byte, within one millisecond in the order of the file', async () => {
    const rows: Row[] = [
      [at(-50), 'é "\\ \u2028 \ud83d\ude80 \ud800', null, true, -1.5, 9_007_199_254_740_991],
      [at(-50), 'b'],
      [at(-50), 'a'],
      [at(-50) + 0.5, 1e-7],
      [at(-40)],
    ];
    const { files, deps } = disk();
    files.set(FILE, withRows(withRows(textOf(observed(-60)), rows), [], 'empty'));
    await mergeAndSaveHistoryDay(observed(-30), deps);
    await mergeAndSaveHistoryDay(observed(-20), deps);
    const text = files.get(FILE) ?? '';
    expect(text).toContain(`"spaces":${JSON.stringify(rows)}`);
    expect(text).toContain('"empty":[]');
  });

  test('is in order of time; the same row twice is one; joined files keep their order', () => {
    const day = (rows: readonly Row[]): HistoryDayRecord => {
      const reading = readDayText(withRows(textOf(EMPTY), rows), DATE);
      if (reading.kind !== 'whole') throw new Error(reading.kind);
      return reading.record;
    };
    const [early, b, a, c] = [[at(-9)], [at(-5), 'b'], [at(-5), 'a'], [at(-5), 'c']] as const;
    const joined = mergeDayRecords(day([b, a, early, b]), day([c, a]));
    expect(rowsIn(textOf(joined))).toEqual([early, b, a, c].map((row) => JSON.stringify(row)));
  });

  test('left in a handover, it reaches a file that has none yet', async () => {
    const { files, deps } = disk();
    files.set(FILE, textOf(observed(-60)));
    const left = readDayText(withRows(textOf(observed(-30)), [[at(-29), 'x']]), DATE);
    if (left.kind !== 'whole') throw new Error(left.kind);
    await mergeAndSaveHistoryDay(left.record, deps);
    expect(rowsIn(files.get(FILE) ?? '')).toEqual([JSON.stringify([at(-29), 'x'])]);
  });

  test('keeps the newest rows, and all when there are fewer', () => {
    const lists = new Map([
      ['a', [[at(-3)], [at(-1)]] as const],
      ['b', [[at(-2)]] as const],
    ]);
    expect(newestLaterRows(lists, 2)).toEqual(
      new Map([
        ['b', [[at(-2)]]],
        ['a', [[at(-1)]]],
      ]),
    );
    expect(newestLaterRows(lists, 5)).toEqual(lists);
    expect(newestLaterRows(lists, 0).size).toBe(0);
  });

  test('of a file too small for all is cut last, the oldest first', () => {
    const rows = Array.from({ length: 100 }, (_, i) => [at(i - 200), i]);
    const reading = readDayText(withRows(textOf(observed(-200)), rows), DATE);
    if (reading.kind !== 'whole') throw new Error(reading.kind);
    const { text, trimmed } = serializeDayRecordBounded(reading.record, 1_000);
    expect(trimmed).toBe(true);
    expect(text.length).toBeLessThanOrEqual(1_000);
    expect(JSON.parse(text).spans).toEqual([]);
    const kept = rowsIn(text);
    expect(kept.length).toBeGreaterThan(20);
    expect(kept).toEqual(rows.slice(-kept.length).map((row) => JSON.stringify(row)));
  });
});

describe('another build’s file, as before', () => {
  const row = [at(-50), 'x'];
  const many = (count: number): Row[] => Array.from({ length: count }, (_, i) => [at(-50) + i]);
  const added = (key: string, value: unknown): string =>
    textOf(observed(-60)).replace(/\}$/, `,${JSON.stringify(key)}:${JSON.stringify(value)}}`);
  const manyKeys = (count: number): string =>
    Array.from({ length: count }, (_, i) => `list${i}`).reduce(
      (text, key) => withRows(text, [row], key),
      textOf(observed(-60)),
    );

  const damagedChange = JSON.stringify({
    ...JSON.parse(textOf(observed(-60))),
    changes: [[at(-59), 0]],
  });

  test.each([
    ['a value that is no list', added('spaces', { row })],
    ['a row without its time', added('spaces', [row, ['x', at(-50)]])],
    ['a row that is no row', added('spaces', [row, { at: at(-50) }])],
    ['an empty row', added('spaces', [[]])],
    ['a row in a row', added('spaces', [[at(-50), [1]]])],
    ['a long text', added('spaces', [[at(-50), 'x'.repeat(65)]])],
    ['a long row', added('spaces', [[at(-50), 1, 2, 3, 4, 5, 6, 7, 8]])],
    ['a number that JSON changes', added('spaces', [[at(-50), 2 ** 53]])],
    ['too many rows', added('spaces', many(4_001))],
    ['too many lists', manyKeys(9)],
    ['a key with other signs', added('my spaces', [row])],
    ['a key of JavaScript', added('constructor', [row])],
    ['another key of JavaScript', added('__proto__', [row])],
    ['one list that passes and one that does not', withRows(added('costs', [1]), [row])],
    // The damage wins: the file is left alone, and with it the list.
    ['a list that passes beside a damaged change', withRows(damagedChange, [row])],
    [
      'a list that passes beside a damaged one of ours',
      withRows(added('talks', [{ at: 'noon' }]), [row]),
    ],
  ])('%s: it is left alone, and this build writes beside it', async (_, theirs) => {
    const { files, deps } = disk();
    files.set(FILE, theirs);
    expect(readDayText(theirs, DATE).kind).toBe('foreign');
    expect((await mergeAndSaveHistoryDay(observed(-30), deps)).saved).toBe(true);
    expect(files.get(FILE)).toBe(theirs);
    const ours = files.get(`${DATE}.v2.json`) ?? '';
    expect(ours).toBe(textOf(observed(-30)));
    const { record, problem } = await readStoredDay(DATE, deps);
    expect(problem).toBe('partly');
    expect(record?.spans).toHaveLength(2);
    expect(Object.getPrototypeOf(record)).toBe(Object.prototype);
  });

  test('a file of the first version has no such lists', () => {
    const legacy = { ...JSON.parse(textOf(observed(-60))), version: 1, spaces: [row] };
    const reading = readDayText(JSON.stringify(legacy), DATE);
    if (reading.kind !== 'foreign') throw new Error(reading.kind);
    // What can be read of it is shown, and that does not bring the list into a file of ours.
    expect(reading.record?.spans).toHaveLength(1);
    expect(reading.record?.laterLists).toBeUndefined();
  });

  test('a ninth list begins a file of its own, and each of them is still ours', async () => {
    const { files, deps } = disk();
    files.set(FILE, manyKeys(8));
    const ninth = readDayText(withRows(textOf(observed(-30)), [row], 'list8'), DATE);
    if (ninth.kind !== 'whole') throw new Error(ninth.kind);
    expect((await mergeAndSaveHistoryDay(ninth.record, deps)).saved).toBe(true);
    for (const text of files.values()) expect(readDayText(text, DATE).kind).toBe('whole');
    const keys = [...files.values()].flatMap((text) =>
      Object.keys(JSON.parse(text)).filter((key) => key.startsWith('list')),
    );
    expect(keys.sort()).toEqual(Array.from({ length: 9 }, (_, i) => `list${i}`));
    const { record, problem } = await readStoredDay(DATE, deps);
    expect(problem).toBeNull();
    expect(record?.spans).toHaveLength(2);
  });

  test('at the limits it still passes, and a save never writes a file beyond them', async () => {
    expect(readDayText(manyKeys(8), DATE).kind).toBe('whole');
    const full = added('spaces', many(4_000));
    expect(readDayText(full, DATE).kind).toBe('whole');
    const { files, deps } = disk();
    files.set(FILE, full);
    const more = readDayText(withRows(textOf(observed(-30)), [[at(-10), 'more']]), DATE);
    if (more.kind !== 'whole') throw new Error(more.kind);
    expect(await mergeAndSaveHistoryDay(more.record, deps)).toMatchObject({ isNewFile: true });
    expect([...files.values()]).toContain(full);
    for (const text of files.values()) expect(readDayText(text, DATE).kind).toBe('whole');
    expect([...files.values()].flatMap((text) => rowsIn(text))).toHaveLength(4_001);
  });
});
