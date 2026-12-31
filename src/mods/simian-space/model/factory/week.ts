/**
 * Local-calendar week model for the simian space factory: week buckets, work shifts,
 * usual-week comparison, heartbeat, weekly flow, and done-within cohorts.
 * All calendar arithmetic goes through `new Date(year, month, day + n, ...)`, never fixed
 * millisecond multiples, so 23-hour and 25-hour daylight saving days stay exact.
 */

/** One of the three local work shifts of a day. */
export type Shift = 'night' | 'day' | 'evening';

/** Event count of a week plus the median of the earlier weeks compared with it. */
interface Usual {
  readonly count: number;
  readonly median: number | null;
  readonly weeks: number;
}

/** Usual-week report of the running week, in total and per shift. */
export interface WeekReport {
  readonly weekStartMs: number;
  readonly total: Usual;
  readonly shifts: Readonly<Record<Shift, Usual>>;
}

/** Opened and closed event counts of one local week, null before the factory birth. */
export interface FlowWeek {
  readonly startMs: number;
  readonly opened: number | null;
  readonly closed: number | null;
  readonly partial: boolean;
}

/** Ripe and done item counts of one local cohort week, null before the factory birth. */
export interface CohortWeek {
  readonly startMs: number;
  readonly done: number | null;
  readonly of: number | null;
  readonly ripe: boolean;
}

interface WeekWindow {
  readonly fromMs: number;
  readonly toMs: number;
}

/** Returns local Monday 00:00 of the week containing `ms`, moved by whole local weeks. */
export function weekStart(ms: number, offset = 0): number {
  const d = new Date(ms);
  const weekday = (d.getDay() + 6) % 7;
  const noon = new Date(d.getFullYear(), d.getMonth(), d.getDate() - weekday + offset * 7, 12);
  return new Date(noon.getFullYear(), noon.getMonth(), noon.getDate(), 0, 0, 0, 0).getTime();
}

/** Maps a local hour to its shift: 0 to 7 night, 8 to 15 day, 16 to 23 evening. */
export function shiftOf(ms: number): Shift {
  const hour = new Date(ms).getHours();
  if (hour < 8) return 'night';
  if (hour < 16) return 'day';
  return 'evening';
}

/**
 * Reports whether this week beats a usual week of the same factory, in total and per shift,
 * by comparing the same local part of every earlier week that started at or after `birthMs`.
 */
export function weekReport(
  times: readonly number[],
  birthMs: number,
  nowMs: number,
  maxWeeks = 12,
  minWeeks = 4,
): WeekReport {
  const runningFromMs = weekStart(nowMs);
  const limit = Math.max(0, Math.floor(maxWeeks));
  const min = Math.max(0, Math.floor(minWeeks));
  const windows: WeekWindow[] = [];
  for (let week = 1; week <= limit; week += 1) {
    const fromMs = weekStart(nowMs, -week);
    if (fromMs < birthMs) break;
    windows.push({ fromMs, toMs: samePartOfWeeksBack(nowMs, week) });
  }
  const night = buildUsual(times, windows, runningFromMs, nowMs, 'night', min);
  const day = buildUsual(times, windows, runningFromMs, nowMs, 'day', min);
  const evening = buildUsual(times, windows, runningFromMs, nowMs, 'evening', min);
  return {
    weekStartMs: runningFromMs,
    total: buildUsual(times, windows, runningFromMs, nowMs, null, min),
    shifts: { night, day, evening },
  };
}

/** Lists merged items between local midnight `days - 1` days ago and `nowMs`, ascending. */
export function heartbeat(
  items: readonly {
    readonly number: number;
    readonly mergedMs: number | null;
    readonly repository?: string;
  }[],
  nowMs: number,
  days = 30,
): readonly { readonly number: number; readonly atMs: number; readonly repository?: string }[] {
  const d = new Date(nowMs);
  const span = Math.max(0, Math.floor(days) - 1);
  const fromMs = new Date(d.getFullYear(), d.getMonth(), d.getDate() - span, 0, 0, 0, 0).getTime();
  const out: { number: number; atMs: number; repository?: string }[] = [];
  for (const item of items) {
    const atMs = item.mergedMs;
    if (atMs === null) continue;
    if (atMs < fromMs || atMs > nowMs) continue;
    const { number, repository } = item;
    out.push(repository === undefined ? { number, atMs } : { number, atMs, repository });
  }
  out.sort((a, b) => a.atMs - b.atMs || a.number - b.number);
  return out;
}

/** Buckets opened and closed events into the last `weeks` local weeks, oldest first. */
export function weeklyFlow(
  items: readonly { readonly openedMs: number; readonly closedMs: number | null }[],
  birthMs: number,
  nowMs: number,
  weeks = 12,
): readonly FlowWeek[] {
  const count = Math.max(0, Math.floor(weeks));
  const out: FlowWeek[] = [];
  for (let i = 0; i < count; i += 1) {
    const startMs = weekStart(nowMs, -(count - 1 - i));
    const endMs = weekStart(startMs, 1);
    const beforeBirth = endMs <= birthMs;
    let opened = 0;
    let closed = 0;
    if (!beforeBirth) {
      for (const item of items) {
        if (item.openedMs >= startMs && item.openedMs < endMs && item.openedMs <= nowMs) {
          opened += 1;
        }
        const closedMs = item.closedMs;
        if (closedMs !== null && closedMs >= startMs && closedMs < endMs && closedMs <= nowMs) {
          closed += 1;
        }
      }
    }
    out.push({
      startMs,
      opened: beforeBirth ? null : opened,
      closed: beforeBirth ? null : closed,
      partial: i === count - 1 || (birthMs > startMs && birthMs < endMs),
    });
  }
  return out;
}

/** Groups items by the week of `openedMs` and reports ripe counts and merged counts. */
export function doneWithin(
  items: readonly { readonly openedMs: number; readonly mergedMs: number | null }[],
  birthMs: number,
  nowMs: number,
  days = 7,
  weeks = 12,
): readonly CohortWeek[] {
  const count = Math.max(0, Math.floor(weeks));
  const limit = Math.max(0, Math.floor(days));
  const out: CohortWeek[] = [];
  for (let i = 0; i < count; i += 1) {
    const startMs = weekStart(nowMs, -(count - 1 - i));
    const endMs = weekStart(startMs, 1);
    const beforeBirth = endMs <= birthMs;
    let done = 0;
    let of = 0;
    if (!beforeBirth) {
      for (const item of items) {
        if (item.openedMs < startMs || item.openedMs >= endMs) continue;
        const dueMs = addLocalDays(item.openedMs, limit);
        if (dueMs > nowMs) continue;
        of += 1;
        const mergedMs = item.mergedMs;
        if (mergedMs !== null && mergedMs <= dueMs) done += 1;
      }
    }
    out.push({
      startMs,
      done: beforeBirth ? null : done,
      of: beforeBirth ? null : of,
      ripe: addLocalDays(endMs, limit) - 1 <= nowMs,
    });
  }
  return out;
}

/** Adds whole local calendar days, keeping the local hour and minute of `ms`. */
function addLocalDays(ms: number, days: number): number {
  const d = new Date(ms);
  return new Date(
    d.getFullYear(),
    d.getMonth(),
    d.getDate() + days,
    d.getHours(),
    d.getMinutes(),
    d.getSeconds(),
    d.getMilliseconds(),
  ).getTime();
}

/** Returns the local weekday and clock time of `ms` in the week `weeks` earlier. */
function samePartOfWeeksBack(ms: number, weeks: number): number {
  const d = new Date(ms);
  return new Date(
    d.getFullYear(),
    d.getMonth(),
    d.getDate() - weeks * 7,
    d.getHours(),
    d.getMinutes(),
    d.getSeconds(),
    d.getMilliseconds(),
  ).getTime();
}

/** Counts `times` inside a closed local interval, optionally filtered by shift. */
function countWindow(
  times: readonly number[],
  fromMs: number,
  toMs: number,
  shift: Shift | null,
): number {
  let count = 0;
  for (const ms of times) {
    if (ms < fromMs || ms > toMs) continue;
    if (shift !== null && shiftOf(ms) !== shift) continue;
    count += 1;
  }
  return count;
}

/** Median of `values`, the mean of the middle two for an even count, null when empty. */
function medianOf(values: readonly number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  const upper = sorted[middle];
  if (upper === undefined) return null;
  if (sorted.length % 2 === 1) return upper;
  const lower = sorted[middle - 1];
  if (lower === undefined) return null;
  return (lower + upper) / 2;
}

/** Builds one `Usual` from the running week and the earlier comparison windows. */
function buildUsual(
  times: readonly number[],
  windows: readonly WeekWindow[],
  runningFromMs: number,
  runningToMs: number,
  shift: Shift | null,
  minWeeks: number,
): Usual {
  const counts = windows.map((w) => countWindow(times, w.fromMs, w.toMs, shift));
  return {
    count: countWindow(times, runningFromMs, runningToMs, shift),
    median: windows.length >= minWeeks ? medianOf(counts) : null,
    weeks: windows.length,
  };
}
