/**
 * The one way in which a later build may add to a day without a new version: a list of its own, at
 * the top of the file, whose rows begin with their time and name what they are about themselves.
 * This build does not know what such a list says. It keeps it, and shows none of it.
 *
 * Two equal rows become one, since windows and files overlap. A row that may rightly occur twice
 * needs a value that tells the two apart. Numbers come back as JSON writes them: `-0` as `0`.
 *
 * Everything else that is unknown makes the file another build's, which is left alone.
 */

import { isValidEpochMs } from '../time.ts';

/** Its time first, then up to seven short values. */
type LaterRow = readonly [atMs: number, ...values: LaterValue[]];
type LaterValue = string | number | boolean | null;

/**
 * By their key in the file. Rows are in order of time; those of one millisecond stay in the order of
 * their file. The same row twice is one.
 */
export type LaterLists = ReadonlyMap<string, readonly LaterRow[]>;

/** For one file. A later build has to keep to them as well. */
const MAX_LISTS = 8;
const MAX_ROWS = 4_000;
const MAX_ROW_LENGTH = 8;
const MAX_TEXT_LENGTH = 64;
const KEY_PATTERN = /^[a-z][A-Za-z0-9]{0,31}$/;

/** The lists under the keys of `raw` that are not `known`; `refused` counts the other such keys. */
export function parseLaterLists(
  raw: Record<string, unknown>,
  known: ReadonlySet<string>,
): { readonly lists: LaterLists; readonly refused: number } {
  const keys = Object.keys(raw).filter((key) => !known.has(key));
  const sizes = keys.map((key) => (Array.isArray(raw[key]) ? raw[key].length : 0));
  if (keys.length > MAX_LISTS || sizes.reduce((sum, size) => sum + size, 0) > MAX_ROWS) {
    return { lists: new Map(), refused: keys.length };
  }
  const lists = new Map<string, readonly LaterRow[]>();
  for (const key of keys) {
    const rows = raw[key];
    if (isLaterKey(key) && Array.isArray(rows) && rows.every(isLaterRow)) {
      lists.set(key, inOrder(rows));
    }
  }
  return { lists, refused: keys.length - lists.size };
}

/** Both, with the rows of `a` first where the time is the same. */
export function mergeLaterLists(a: LaterLists, b: LaterLists): LaterLists {
  if (a.size === 0 || b.size === 0) return a.size === 0 ? b : a;
  const out = new Map(a);
  for (const [key, rows] of b) out.set(key, inOrder([...(a.get(key) ?? []), ...rows]));
  return out;
}

export function countLaterRows(lists: LaterLists): number {
  let count = 0;
  for (const rows of lists.values()) count += rows.length;
  return count;
}

/** Whether a file with these lists is still one that `parseLaterLists` takes. */
export function fitLaterLists(lists: LaterLists = new Map()): boolean {
  return lists.size <= MAX_LISTS && countLaterRows(lists) <= MAX_ROWS;
}

/** The newest `keep` rows of all lists together. */
export function newestLaterRows(lists: LaterLists, keep: number): LaterLists {
  const all = [...lists].flatMap(([key, rows]) => rows.map((row) => ({ key, row })));
  all.sort((x, y) => x.row[0] - y.row[0]);
  const out = new Map<string, LaterRow[]>();
  for (const { key, row } of all.slice(Math.max(0, all.length - keep))) {
    const rows = out.get(key);
    if (rows === undefined) out.set(key, [row]);
    else rows.push(row);
  }
  return out;
}

/** Never a name that every object of JavaScript has, such as `constructor`. */
function isLaterKey(key: string): boolean {
  return KEY_PATTERN.test(key) && !(key in Object.prototype);
}

function isLaterRow(raw: unknown): raw is LaterRow {
  if (!Array.isArray(raw) || raw.length > MAX_ROW_LENGTH) return false;
  return isValidEpochMs(raw[0]) && raw.every(isLaterValue);
}

/** Only what JSON gives back as it was: a whole number above 2^53 would come back as another. */
function isLaterValue(value: unknown): value is LaterValue {
  if (typeof value === 'string') return value.length <= MAX_TEXT_LENGTH;
  if (typeof value === 'number') return !Number.isInteger(value) || Number.isSafeInteger(value);
  return value === null || typeof value === 'boolean';
}

function inOrder(rows: readonly LaterRow[]): readonly LaterRow[] {
  const byText = new Map<string, LaterRow>();
  for (const row of rows) {
    const text = JSON.stringify(row);
    if (!byText.has(text)) byText.set(text, row);
  }
  return [...byText.values()].sort((x, y) => x[0] - y[0]);
}
