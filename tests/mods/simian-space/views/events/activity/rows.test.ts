import { describe, expect, test } from 'bun:test';
import { buildActivity } from '../../../../../../src/mods/simian-space/model/activity/build.ts';
import type { EntryList } from '../../../../../../src/mods/simian-space/views/events/activity/rows.ts';
import { importMod, installKitStandin } from '../../../kit-standin.ts';
import { crowdInput } from '../../../model/activity/crowd.ts';
import { HOUR, localMs } from '../../../model/activity/fixtures.ts';

await installKitStandin();
const { activityMetrics } = await importMod<
  typeof import('../../../../../../src/mods/simian-space/views/events/activity/metrics.ts')
>('views/events/activity/metrics.ts');
const { entryList, entryListRow, entryListRowHeight, entryRowsInStrip, pageRowHeight, pageRows } =
  await importMod<
    typeof import('../../../../../../src/mods/simian-space/views/events/activity/rows.ts')
  >('views/events/activity/rows.ts');

const now = localMs(2026, 6, 16, 19);
const view = buildActivity({
  ...crowdInput(now, 6),
  nowMs: now,
  range: '14d',
  lastVisitMs: now - 9 * HOUR,
});
const list = entryList(view.entries, now);

/** The rows and heights of a list, found by asking for every row. */
function allRows(of: EntryList) {
  return Array.from({ length: of.rowCount }, (_, index) => {
    const row = entryListRow(of, index);
    if (row === null) throw new Error(`row ${index} is missing`);
    return { row, height: entryListRowHeight(row) };
  });
}

describe('views/events/activity/rows: entries', () => {
  test('every entry appears once, in order, under the heading of its day', () => {
    const rows = allRows(list);
    const entries = rows.flatMap(({ row }) => (row.kind === 'entry' ? [row.entry] : []));
    expect(entries).toEqual([...view.entries]);
    const headings = rows.flatMap(({ row }) => (row.kind === 'day' ? [row.label] : []));
    expect(headings.slice(0, 3)).toEqual(['Today', 'Yesterday', 'Jun 14']);
    expect(new Set(headings).size).toBe(headings.length);
    expect(rows[0]?.row.kind).toBe('day');
    expect(rows.reduce((sum, { height }) => sum + height, 0)).toBe(list.heightPx);
    expect(entryListRow(list, list.rowCount)).toBeNull();
  });

  test('any strip of the list draws exactly the rows it touches and keeps the height', () => {
    const rows = allRows(list);
    const tops: number[] = [];
    let y = 0;
    for (const { height } of rows) {
      tops.push(y);
      y += height;
    }
    for (const [first, last] of [
      [0, 4],
      [4, list.rowCount],
      [0, list.rowCount],
    ] as const) {
      const blockTop = tops[first] ?? 0;
      const blockEnd = last === rows.length ? list.heightPx : (tops[last] ?? 0);
      for (let top = -500; top < list.heightPx + 500; top += 137) {
        const strip = entryRowsInStrip(list, first, last, top, top + 900);
        const touched = rows.flatMap(({ height }, index) => {
          const at = tops[index] ?? 0;
          const isInside = index >= first && index < last;
          return isInside && at < top + 900 && at + height > top ? [index] : [];
        });
        expect(strip.to - strip.from).toBe(touched.length);
        if (touched.length > 0) expect(strip.from).toBe(touched[0] ?? -1);
        const drawn = touched.reduce((sum, index) => sum + (rows[index]?.height ?? 0), 0);
        expect(strip.beforePx + drawn + strip.afterPx).toBe(blockEnd - blockTop);
      }
    }
  });

  test('no entries make no rows', () => {
    const empty = entryList([], now);
    expect([empty.rowCount, empty.heightPx]).toEqual([0, 0]);
    expect(entryListRow(empty, 0)).toBeNull();
    expect(entryRowsInStrip(empty, 0, 0, 0, 500)).toEqual({
      from: 0,
      to: 0,
      beforePx: 0,
      afterPx: 0,
    });
  });
});

describe('views/events/activity/rows: the page', () => {
  const kinds = (input: Partial<Parameters<typeof pageRows>[0]>) =>
    pageRows({
      notices: [],
      agentLanes: view.agentLanes.slice(0, 2),
      hiddenLanes: [],
      canFold: false,
      factoryLanes: [],
      hasEntries: true,
      ...input,
    }).map((row) => (row.kind === 'more' ? `more ${row.hidden} ${row.hiddenPresent}` : row.kind));

  test('rows stand in the order of the order: since, tiles, lanes, legend, entries', () => {
    expect(kinds({})).toEqual([
      'since',
      'tiles',
      'axis',
      'agent-lane',
      'agent-lane',
      'legend',
      'entries-title',
    ]);
    const [there, alsoThere] = view.agentLanes;
    if (there === undefined || alsoThere === undefined) throw new Error('six agents have lanes');
    const ended = { ...there, now: { present: false } as const };
    expect(kinds({ hiddenLanes: [ended, there, alsoThere] })).toContain('more 3 2');
    expect(kinds({ hiddenLanes: [ended] })).toContain('more 1 0');
    expect(kinds({ canFold: true })).toContain('more 0 0');
    expect(kinds({ agentLanes: [], hasEntries: false })).toEqual([
      'since',
      'tiles',
      'axis',
      'no-lanes',
      'legend',
      'entries-title',
      'no-entries',
    ]);
    expect(kinds({ notices: [{ kind: 'records-off' }], factoryLanes: view.factoryLanes })).toEqual([
      'since',
      'notice',
      'tiles',
      'axis',
      'agent-lane',
      'agent-lane',
      'factories-title',
      'factory-lane',
      'factory-lane',
      'legend',
      'entries-title',
    ]);
  });

  test('tiles in two lines take two heights', () => {
    const between = (m: ReturnType<typeof activityMetrics>) =>
      pageRowHeight({ kind: 'tiles' }, m, 20) - m.tileHeight;
    const narrow = activityMetrics(700, 10);
    expect(between(narrow) - between(activityMetrics(1100, 10))).toBe(
      narrow.tileHeight + narrow.tileGap,
    );
  });
});
