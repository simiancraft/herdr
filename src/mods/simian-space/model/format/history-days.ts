/** Pure wording for days of the record that are not whole. Imports ONLY from `model/`. */

import { formatLocalDateKey } from '../history/time.ts';
import type { DayProblem } from '../history/types.ts';
import { formatClock } from './time.ts';

const MONTHS = 'Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split(' ');

/** The days that are not whole, by their date key. */
export type DayProblems = ReadonlyMap<string, DayProblem>;

/**
 * Says which days are not whole inside `[startMs, endMs)`, or undefined when none of them
 * matters. Files follow local midnight, so a range that ends at midnight excludes the new day.
 */
export function formatDayProblems(
  problems: DayProblems,
  startMs: number,
  endMs: number,
): string | undefined {
  const first = formatLocalDateKey(startMs);
  const last = formatLocalDateKey(endMs - 1);
  const affected = [...problems].filter(([day]) => day >= first && day <= last).sort();
  const latest = affected.at(-1);
  if (!latest) return undefined;
  const [date, problem] = latest;
  const label = formatDay(date);
  if (affected.length > 1) {
    const isAll = affected.every(([, each]) => each === 'unreadable');
    return `${affected.length} daily records ${isAll ? 'cannot be read' : 'are not whole'}. The latest is ${label}.`;
  }
  switch (problem) {
    case 'unreadable':
      return `The record for ${label} cannot be read.`;
    case 'partly':
      return `Part of the record for ${label} cannot be read.`;
    case 'empty':
      return `The record for ${label} was found empty.`;
  }
}

/** Says since when nothing could be saved. */
export function formatUnsavedSince(sinceMs: number, nowMs: number): string {
  return `What is recorded since ${formatMoment(sinceMs, nowMs)} cannot be saved.`;
}

/** Says that more was waiting to be saved than one file holds. */
export function formatTooMuchSince(sinceMs: number, nowMs: number): string {
  return `What was recorded from ${formatMoment(sinceMs, nowMs)} on was too much for one file. The oldest of it is lost.`;
}

/** A time of day, with its day when that is not the day of `nowMs`. */
function formatMoment(atMs: number, nowMs: number): string {
  const day = formatLocalDateKey(atMs);
  const label = day === formatLocalDateKey(nowMs) ? '' : `${formatDay(day)}, `;
  return `${label}${formatClock(atMs)}`;
}

function formatDay(dateKey: string): string {
  return `${MONTHS[Number(dateKey.slice(5, 7)) - 1]} ${Number(dateKey.slice(8))}`;
}
