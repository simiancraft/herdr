/**
 * The rows of the Activity screen and their heights: first the page's own rows (tiles, lanes,
 * and so on), then the entries under their days. There can be ten thousand entries, so their
 * rows are never listed: every place among them is calculated from the days.
 */

import type { ActivityEntry, AgentLane, FactoryLane } from '../../../model/activity/types.ts';
import { formatActivityDay } from '../../../model/format/activity.ts';
import { formatLocalDateKey, localDayBounds } from '../../../model/history/time.ts';
import { SPACE } from '../../../ui/tokens.ts';
import type { ActivityMetrics } from './metrics.ts';

export type PageRow =
  | { readonly kind: 'since' }
  | { readonly kind: 'notice'; readonly notice: ActivityNotice }
  | { readonly kind: 'tiles' }
  | { readonly kind: 'axis' }
  | { readonly kind: 'no-lanes' }
  | { readonly kind: 'agent-lane'; readonly lane: AgentLane }
  | { readonly kind: 'more'; readonly hidden: number; readonly hiddenPresent: number }
  | { readonly kind: 'factories-title' }
  | { readonly kind: 'factory-lane'; readonly lane: FactoryLane }
  | { readonly kind: 'legend' }
  | { readonly kind: 'entries-title' }
  | { readonly kind: 'no-entries' };

export type EntryListRow =
  | { readonly kind: 'day'; readonly label: string }
  | { readonly kind: 'entry'; readonly entry: ActivityEntry };

export type ActivityNotice =
  { readonly kind: 'records-off' } | { readonly kind: 'unreadable'; readonly text: string };

/** The entries of one local day; `firstRow` is the row of its heading. */
interface EntryDay {
  readonly label: string;
  readonly firstEntry: number;
  readonly firstRow: number;
  readonly topPx: number;
}

/** Entries, newest first, under a heading for each day. */
export interface EntryList {
  readonly entries: readonly ActivityEntry[];
  readonly days: readonly EntryDay[];
  readonly rowCount: number;
  readonly heightPx: number;
}

/** The rows `[from, to)` of a list that are drawn, and the height that stands for the others. */
export interface RowWindow {
  readonly from: number;
  readonly to: number;
  readonly beforePx: number;
  readonly afterPx: number;
}

/** How many agent lanes stand open at first; there are more when more agents wait. */
export const OPEN_LANES = 6;
const DAY_ROW_H = 28;
const ENTRY_ROW_H = 52;

interface PageRowInput {
  readonly notices: readonly ActivityNotice[];
  readonly agentLanes: readonly AgentLane[];
  /** The lanes there are beyond those in `agentLanes`. */
  readonly hiddenLanes: readonly AgentLane[];
  /** Whether some of `agentLanes` could be folded away again. */
  readonly canFold: boolean;
  readonly factoryLanes: readonly FactoryLane[];
  readonly hasEntries: boolean;
}

export function pageRows(input: PageRowInput): readonly PageRow[] {
  const { agentLanes, hiddenLanes, factoryLanes } = input;
  const rows: PageRow[] = [{ kind: 'since' }];
  for (const notice of input.notices) rows.push({ kind: 'notice', notice });
  rows.push({ kind: 'tiles' }, { kind: 'axis' });
  if (agentLanes.length === 0) rows.push({ kind: 'no-lanes' });
  for (const lane of agentLanes) rows.push({ kind: 'agent-lane', lane });
  if (hiddenLanes.length > 0 || input.canFold) {
    const hiddenPresent = hiddenLanes.filter((lane) => lane.now.present).length;
    rows.push({ kind: 'more', hidden: hiddenLanes.length, hiddenPresent });
  }
  if (factoryLanes.length > 0) rows.push({ kind: 'factories-title' });
  for (const lane of factoryLanes) rows.push({ kind: 'factory-lane', lane });
  rows.push({ kind: 'legend' }, { kind: 'entries-title' });
  if (!input.hasEntries) rows.push({ kind: 'no-entries' });
  return rows;
}

export function pageRowHeight(row: PageRow, m: ActivityMetrics, axisH: number): number {
  switch (row.kind) {
    case 'since':
      return m.isSinceStacked ? 96 : 64;
    case 'notice':
      return m.isSinceStacked ? 64 : 44;
    case 'tiles': {
      const lines = 4 / m.tileColumns;
      return lines * m.tileHeight + (lines - 1) * m.tileGap + SPACE.s14;
    }
    case 'axis':
      return axisH + SPACE.s6;
    case 'no-lanes':
    case 'no-entries':
      return 52;
    case 'agent-lane':
    case 'factory-lane':
      return m.laneHeight;
    case 'more':
      return 36;
    case 'factories-title':
      return 30;
    case 'legend':
      return m.legendHeight + SPACE.s16;
    case 'entries-title':
      return m.isSinceStacked ? 74 : 56;
  }
}

/** Finds where the days begin, by binary search, for entries sorted newest first. */
export function entryList(entries: readonly ActivityEntry[], nowMs: number): EntryList {
  const days: EntryDay[] = [];
  let first = 0;
  while (first < entries.length) {
    const atMs = entries[first]?.atMs ?? 0;
    days.push({
      label: formatActivityDay(atMs, nowMs),
      firstEntry: first,
      firstRow: first + days.length,
      topPx: first * ENTRY_ROW_H + days.length * DAY_ROW_H,
    });
    const dayStartMs = localDayBounds(formatLocalDateKey(atMs))?.startMs ?? atMs;
    first = firstEntryBefore(entries, dayStartMs, first + 1);
  }
  return {
    entries,
    days,
    rowCount: entries.length + days.length,
    heightPx: entries.length * ENTRY_ROW_H + days.length * DAY_ROW_H,
  };
}

export function entryListRow(list: EntryList, row: number): EntryListRow | null {
  const day = lastDay(list, (item) => item.firstRow <= row);
  if (day === undefined) return null;
  if (day.firstRow === row) return { kind: 'day', label: day.label };
  const entry = list.entries[day.firstEntry + row - day.firstRow - 1];
  return entry === undefined ? null : { kind: 'entry', entry };
}

export function entryListRowHeight(row: EntryListRow): number {
  return row.kind === 'day' ? DAY_ROW_H : ENTRY_ROW_H;
}

/** Which of the rows `[first, last)` touch the strip `[topPx, bottomPx)` of the list. */
export function entryRowsInStrip(
  list: EntryList,
  first: number,
  last: number,
  topPx: number,
  bottomPx: number,
): RowWindow {
  const clamp = (row: number): number => Math.min(last, Math.max(first, row));
  const from = clamp(rowAtPx(list, topPx));
  const to = bottomPx > topPx ? Math.max(from, clamp(rowAtPx(list, bottomPx - 1) + 1)) : from;
  return {
    from,
    to,
    beforePx: rowTopPx(list, from) - rowTopPx(list, first),
    afterPx: rowTopPx(list, last) - rowTopPx(list, to),
  };
}

function firstEntryBefore(entries: readonly ActivityEntry[], atMs: number, from: number): number {
  let lo = from;
  let hi = entries.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if ((entries[mid]?.atMs ?? 0) < atMs) hi = mid;
    else lo = mid + 1;
  }
  return lo;
}

function lastDay(list: EntryList, holds: (day: EntryDay) => boolean): EntryDay | undefined {
  let found: EntryDay | undefined;
  for (const day of list.days) if (holds(day)) found = day;
  return found;
}

/** Where a row starts; the row after the last one starts at the list's end. */
function rowTopPx(list: EntryList, row: number): number {
  if (row >= list.rowCount) return list.heightPx;
  const day = lastDay(list, (item) => item.firstRow <= row);
  if (day === undefined || day.firstRow === row) return day?.topPx ?? 0;
  return day.topPx + DAY_ROW_H + (row - day.firstRow - 1) * ENTRY_ROW_H;
}

function rowAtPx(list: EntryList, px: number): number {
  if (px >= list.heightPx) return list.rowCount;
  const day = lastDay(list, (item) => item.topPx <= px);
  if (day === undefined) return 0;
  const inDayPx = px - day.topPx - DAY_ROW_H;
  return inDayPx < 0 ? day.firstRow : day.firstRow + 1 + Math.floor(inDayPx / ENTRY_ROW_H);
}
