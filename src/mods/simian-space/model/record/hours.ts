/**
 * The hours of one agent's record, as its charts count them: whole UTC hours, which is how the
 * older part of a record is kept, so that no number has to be split between two hours.
 * Imports ONLY from `model/`.
 */

import { HOUR_MS } from '../system/day.ts';

export interface RecordHour {
  readonly fromMs: number;
  readonly toMs: number;
  /** Where the hour stands on the axis: its middle, so that every time in it is nearest to it. */
  readonly x: number;
}

/** The hour a time lies in. */
export function hourOf(atMs: number): RecordHour {
  const fromMs = Math.floor(atMs / HOUR_MS) * HOUR_MS;
  return { fromMs, toMs: fromMs + HOUR_MS, x: fromMs + HOUR_MS / 2 };
}

/** The hours that are over, oldest first; the first may have begun before the record. */
export function finishedHours(fromMs: number, toMs: number): readonly RecordHour[] {
  const first = hourOf(fromMs).fromMs;
  const count = Math.max(0, Math.floor((toMs - first) / HOUR_MS));
  return Array.from({ length: count }, (_unused, at) => hourOf(first + at * HOUR_MS));
}

/** One place to read for each hour of a stretch; that of an hour cut off is inside what is left. */
export function hourPlaces(fromMs: number, toMs: number): readonly number[] {
  const last = hourOf(toMs - 1).toMs;
  return finishedHours(fromMs, last).map((hour) => placeOf(hour, fromMs, toMs));
}

/** The place of the hour a time lies in, or null when none of that hour is in the stretch. */
export function hourPlaceAt(atMs: number, fromMs: number, toMs: number): number | null {
  const hour = hourOf(atMs);
  return hour.toMs <= fromMs || hour.fromMs >= toMs ? null : placeOf(hour, fromMs, toMs);
}

function placeOf(hour: RecordHour, fromMs: number, toMs: number): number {
  return hour.x >= fromMs && hour.x <= toMs
    ? hour.x
    : (Math.max(hour.fromMs, fromMs) + Math.min(hour.toMs, toMs)) / 2;
}
