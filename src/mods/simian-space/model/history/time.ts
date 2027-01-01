/**
 * Pure local-calendar date, hour, midnight, and DST-safe boundary helpers for history records.
 * Never assumes every day has 86,400,000 ms (handles 23-hour spring-forward and 25-hour
 * fall-back daylight saving days cleanly).
 *
 * Imports ONLY from `model/` (zero `io/`, `ui/`, `herdr`, or `gpui-kit` imports).
 */

import { HISTORY_RETENTION_DAYS } from './types.ts';

const DATE_KEY_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;
/** The day itself, what older builds set aside, a build's own part beside a later one's, kept parts. */
const OWNED_FILE_PATTERN =
  /^(\d{4}-\d{2}-\d{2})(?:\.unreadable|\.v\d{1,4}|\.part-[0-9a-f]{16})?\.json$/;

export interface LocalDateParts {
  readonly year: number;
  readonly month: number;
  readonly day: number;
}

/** Formats an epoch timestamp as its local calendar date `'YYYY-MM-DD'`. */
export function formatLocalDateKey(ms: number): string {
  const d = new Date(ms);
  const year = String(d.getFullYear()).padStart(4, '0');
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/** Validates and parses a `'YYYY-MM-DD'` local date key, rejecting invalid calendar dates. */
export function parseLocalDateKey(key: string): LocalDateParts | null {
  const match = DATE_KEY_PATTERN.exec(key);
  if (match === null) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  const check = new Date(year, month - 1, day, 12, 0, 0, 0);
  if (check.getFullYear() !== year || check.getMonth() !== month - 1 || check.getDate() !== day) {
    return null;
  }
  return { year, month, day };
}

/**
 * Returns the exact local `[startMs, endMs)` bounds of `dateKey`.
 * On a spring-forward DST day `endMs - startMs` is 23 hours; on a fall-back DST day it is 25 hours.
 */
export function localDayBounds(
  dateKey: string,
): { readonly startMs: number; readonly endMs: number } | null {
  const parts = parseLocalDateKey(dateKey);
  if (parts === null) return null;
  const startMs = new Date(parts.year, parts.month - 1, parts.day, 0, 0, 0, 0).getTime();
  const endMs = new Date(parts.year, parts.month - 1, parts.day + 1, 0, 0, 0, 0).getTime();
  if (!(Number.isFinite(startMs) && Number.isFinite(endMs) && endMs > startMs)) {
    return null;
  }
  return { startMs, endMs };
}

/**
 * Floors `ms` to the start of its local hour while remaining strictly monotonic across
 * daylight saving fall-back transitions (two distinct 01:00 hours keep distinct timestamps).
 */
export function localHourStartMs(ms: number): number {
  const d = new Date(ms);
  const offsetWithinHour = d.getMinutes() * 60_000 + d.getSeconds() * 1000 + d.getMilliseconds();
  return ms - offsetWithinHour;
}

/** Splits an interval `[startMs, endMs]` along exact local midnight boundaries. */
export function splitSpanByLocalDay(
  startMs: number,
  endMs: number,
): readonly { readonly date: string; readonly startMs: number; readonly endMs: number }[] {
  if (!(Number.isFinite(startMs) && Number.isFinite(endMs) && endMs >= startMs)) {
    return [];
  }
  const out: { date: string; startMs: number; endMs: number }[] = [];
  let cursor = startMs;
  while (cursor <= endMs) {
    const date = formatLocalDateKey(cursor);
    const bounds = localDayBounds(date);
    if (bounds === null) break;
    const sliceEnd = Math.min(endMs, bounds.endMs);
    out.push({ date, startMs: cursor, endMs: sliceEnd });
    if (sliceEnd >= endMs) break;
    cursor = bounds.endMs;
  }
  return out;
}

/**
 * Returns true strictly for `<YYYY-MM-DD>.json` and the names of its parts (`.unreadable`, `.v2`,
 * `.part-<16 hex>`) with valid calendar dates, owned by `io/history.ts`.
 */
export function isOwnedHistoryFileName(name: string): boolean {
  const match = OWNED_FILE_PATTERN.exec(name);
  if (match?.[1] === undefined) return false;
  return parseLocalDateKey(match[1]) !== null;
}

/** Returns the exact `YYYY-MM-DD` date key of an owned file name, a day's or a part's, or null. */
export function dateKeyFromHistoryFileName(name: string): string | null {
  const match = OWNED_FILE_PATTERN.exec(name);
  if (match?.[1] === undefined) return null;
  return parseLocalDateKey(match[1]) !== null ? match[1] : null;
}

/** Returns the last `days` local date keys ending at `nowMs` (newest first, DST-safe). */
export function recentLocalDateKeys(
  nowMs: number,
  days = HISTORY_RETENTION_DAYS,
): readonly string[] {
  const count = Math.max(1, Math.floor(days));
  const anchor = new Date(nowMs);
  const year = anchor.getFullYear();
  const month = anchor.getMonth();
  const day = anchor.getDate();
  const keys: string[] = [];
  for (let i = 0; i < count; i += 1) {
    const d = new Date(year, month, day - i, 12, 0, 0, 0);
    keys.push(formatLocalDateKey(d.getTime()));
  }
  return keys;
}
