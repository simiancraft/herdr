/**
 * Pure time axis for Activity: the range ending now, ticks on local wall-clock boundaries that
 * stay correct across a clock change, every local midnight, and the last visit.
 * Imports ONLY from `model/`.
 */

import { formatClock } from '../format/time.ts';
import {
  formatLocalDateKey,
  localDayBounds,
  localHourStartMs,
  recentLocalDateKeys,
} from '../history/time.ts';
import { HISTORY_RETENTION_DAYS } from '../history/types.ts';
import { isValidEpochMs } from '../time.ts';
import type {
  ActivityAxis,
  ActivityLastVisit,
  ActivityMidnight,
  ActivityRange,
  ActivityTick,
} from './types.ts';

const MINUTE_MS = 60_000;
const HOUR_MS = 60 * MINUTE_MS;
const MONTHS = 'Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split(' ');

/** A stored visit counts only when it is a valid time no later than now. */
export function validLastVisit(lastVisitMs: number | null, nowMs: number): number | null {
  return lastVisitMs !== null && isValidEpochMs(lastVisitMs) && lastVisitMs <= nowMs
    ? lastVisitMs
    : null;
}

/**
 * Builds the axis of `range` ending at `nowMs`. Ticks fall every 10 local minutes on the hour
 * axis, every 3 local hours on the day axis, and at the start of each day on the 14-day axis.
 */
export function buildActivityAxis(
  range: ActivityRange,
  nowMs: number,
  lastVisitMs: number | null,
): ActivityAxis {
  const toMs = nowMs;
  const fromMs = rangeStartMs(range, nowMs);
  const midnights = localMidnights(fromMs, toMs);
  const ticks =
    range === '14d'
      ? [fromMs, ...midnights.map((m) => m.atMs)].map((atMs) => ({ atMs, label: dayLabel(atMs) }))
      : clockTicks(range, fromMs, toMs);
  return {
    range,
    fromMs,
    toMs,
    ticks,
    midnights,
    lastVisit: placeLastVisit(validLastVisit(lastVisitMs, nowMs), fromMs),
  };
}

/**
 * When a range that ends now starts. An hour and a day are elapsed time, independent of clock
 * changes; 14 days are whole local days with today as the last one, as many as are stored.
 */
function rangeStartMs(range: ActivityRange, nowMs: number): number {
  switch (range) {
    case '1h':
      return nowMs - HOUR_MS;
    case '24h':
      return nowMs - 24 * HOUR_MS;
    case '14d': {
      const oldest = recentLocalDateKeys(nowMs, HISTORY_RETENTION_DAYS).at(-1);
      const bounds = oldest === undefined ? null : localDayBounds(oldest);
      return bounds?.startMs ?? nowMs - HISTORY_RETENTION_DAYS * 24 * HOUR_MS;
    }
  }
}

function placeLastVisit(lastVisitMs: number | null, fromMs: number): ActivityLastVisit {
  if (lastVisitMs === null) return { kind: 'not-stored' };
  return lastVisitMs < fromMs
    ? { kind: 'before-range', atMs: lastVisitMs }
    : { kind: 'in-range', atMs: lastVisitMs };
}

// Walks real hours from local hour starts, so a repeated hour appears twice and a skipped one
// not at all; minutes inside an hour are local minutes.
function clockTicks(range: '1h' | '24h', fromMs: number, toMs: number): ActivityTick[] {
  const ticks: ActivityTick[] = [];
  for (let hour = localHourStartMs(fromMs); hour <= toMs; hour = nextLocalHour(hour)) {
    if (range === '24h') {
      if (hour >= fromMs && new Date(hour).getHours() % 3 === 0) {
        ticks.push({ atMs: hour, label: formatClock(hour) });
      }
      continue;
    }
    for (let minute = 0; minute < 60; minute += 10) {
      const atMs = hour + minute * MINUTE_MS;
      if (atMs >= fromMs && atMs <= toMs) ticks.push({ atMs, label: formatClock(atMs) });
    }
  }
  return ticks;
}

function nextLocalHour(hourMs: number): number {
  const next = localHourStartMs(hourMs + HOUR_MS);
  return next > hourMs ? next : hourMs + HOUR_MS;
}

function localMidnights(fromMs: number, toMs: number): ActivityMidnight[] {
  const out: ActivityMidnight[] = [];
  let bounds = localDayBounds(formatLocalDateKey(fromMs));
  while (bounds !== null && bounds.endMs <= toMs) {
    const atMs = bounds.endMs;
    const date = formatLocalDateKey(atMs);
    out.push({ atMs, date, label: dayLabel(atMs) });
    bounds = localDayBounds(date);
  }
  return out;
}

function dayLabel(atMs: number): string {
  const d = new Date(atMs);
  return `${MONTHS[d.getMonth()] ?? ''} ${d.getDate()}`;
}
