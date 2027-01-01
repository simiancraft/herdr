/**
 * One solar system's last 24 hours, one series per planet: minutes working, turns finished, and
 * minutes waiting in each hour, with what was not observed kept apart from zero.
 * Imports ONLY from `model/` (and pure chart types).
 */

import { collectAgentSources } from '../activity/agent-sources.ts';
import { coveredMs } from '../activity/coverage.ts';
import { momentsInWindow } from '../activity/moments.ts';
import { buildStretches } from '../activity/stretches.ts';
import type { ActivityAgentNow } from '../activity/types.ts';
import { buildRecordTimelines } from '../history/aggregate.ts';
import type { HistoryDayRecord } from '../history/types.ts';
import type { SeriesGap, SeriesPoint } from './series.ts';

export const HOUR_MS = 3_600_000;
const DAY_HOURS = 24;
export const DAY_MS = DAY_HOURS * HOUR_MS;
const MINUTE_MS = 60_000;
/** Less than this seen of an hour says nothing about it. */
const LEAST_SEEN_MS = 5 * MINUTE_MS;

export interface SystemHour {
  /** The end of the hour; where its point stands. */
  readonly x: number;
  readonly fromMs: number;
  readonly toMs: number;
  readonly observedMs: number;
}

export interface PlanetDay {
  readonly working: readonly SeriesPoint[];
  readonly turns: readonly SeriesPoint[];
  readonly waiting: readonly SeriesPoint[];
  /** Hours (by `x`) observed for less time than the planet was there: values are lower bounds. */
  readonly partial: ReadonlySet<number>;
  /** Hours observed for less time than was recorded in them: a lower bound of the record itself. */
  readonly missed: ReadonlySet<number>;
  /** False when nothing of the day is known. */
  readonly known: boolean;
  readonly atLeast: boolean;
  readonly workedMs: number;
  readonly turnCount: number;
}

export interface SystemDay {
  readonly fromMs: number;
  readonly toMs: number;
  readonly hours: readonly SystemHour[];
  readonly gaps: readonly SeriesGap[];
  /** How much of the day was recorded at all. */
  readonly recordedMs: number;
  readonly planets: ReadonlyMap<string, PlanetDay>;
}

/** Builds the 24 hours ending at the current minute for `planets`. */
export function buildSystemDay(input: {
  readonly days: readonly HistoryDayRecord[];
  readonly planets: readonly ActivityAgentNow[];
  readonly nowMs: number;
}): SystemDay {
  const toMs = Math.floor(input.nowMs / MINUTE_MS) * MINUTE_MS;
  const fromMs = toMs - DAY_MS;
  const timelines = buildRecordTimelines(input.days, input.nowMs);
  const hours: SystemHour[] = Array.from({ length: DAY_HOURS }, (_unused, index) => {
    const start = fromMs + index * HOUR_MS;
    const end = start + HOUR_MS;
    return { x: end, fromMs: start, toMs: end, observedMs: coveredMs(timelines.spans, start, end) };
  });
  const sources = collectAgentSources(timelines, input.days, input.planets, input.nowMs);
  const planets = new Map<string, PlanetDay>();
  for (const source of sources) {
    const id = source.body?.id;
    if (id === undefined) continue;
    const working: SeriesPoint[] = [];
    const turns: SeriesPoint[] = [];
    const waiting: SeriesPoint[] = [];
    const partial = new Set<number>();
    const missed = new Set<number>();
    let workedMs = 0;
    let turnCount = 0;
    let known = false;
    let atLeast = false;
    // What the record saw counts, even where it is older than the reported terminal start.
    const start = Math.min(source.lifeFromMs ?? fromMs, source.segments[0]?.startMs ?? Infinity);
    for (const hour of hours) {
      const lifeFrom = Math.max(hour.fromMs, start);
      const lifeMs = hour.toMs - lifeFrom;
      const moments = momentsInWindow(source.turns, hour.fromMs, hour.toMs).length;
      turnCount += moments;
      const read = buildStretches(source.segments, timelines.spans, hour.fromMs, hour.toMs);
      if (lifeMs > 0 && read.observedMs < lifeMs - MINUTE_MS) atLeast = true;
      const recordedMs =
        lifeFrom > hour.fromMs ? coveredMs(timelines.spans, lifeFrom, hour.toMs) : hour.observedMs;
      if (lifeMs > 0 && read.observedMs < recordedMs - MINUTE_MS) missed.add(hour.x);
      const seen = lifeMs > 0 && read.observedMs > 0;
      if (seen) {
        known = true;
        workedMs += read.workingMs;
      }
      if (!seen || read.observedMs < Math.min(LEAST_SEEN_MS, lifeMs)) {
        working.push({ x: hour.x, y: null });
        turns.push({ x: hour.x, y: null });
        waiting.push({ x: hour.x, y: null });
        continue;
      }
      let waitingMs = 0;
      for (const stretch of read.stretches) {
        if (stretch.state === 'waiting') waitingMs += stretch.toMs - stretch.fromMs;
      }
      if (read.observedMs < lifeMs - MINUTE_MS) partial.add(hour.x);
      working.push({ x: hour.x, y: Math.round(read.workingMs / MINUTE_MS) });
      turns.push({ x: hour.x, y: moments });
      waiting.push({ x: hour.x, y: Math.round(waitingMs / MINUTE_MS) });
    }
    planets.set(id, {
      working,
      turns,
      waiting,
      partial,
      missed,
      known: known || turnCount > 0,
      atLeast,
      workedMs,
      turnCount,
    });
  }
  const recordedMs = hours.reduce((sum, hour) => sum + hour.observedMs, 0);
  return { fromMs, toMs, hours, gaps: unobservedGaps(hours), recordedMs, planets };
}

/** True when at most a minute of `wholeMs` is missing from the record. */
export function isWhole(recordedMs: number, wholeMs: number): boolean {
  return recordedMs >= wholeMs - MINUTE_MS;
}

// Whole hours in which nothing was recorded at all.
function unobservedGaps(hours: readonly SystemHour[]): SeriesGap[] {
  const gaps: SeriesGap[] = [];
  let start: SystemHour | null = null;
  let last: SystemHour | null = null;
  const close = (): void => {
    if (start === null || last === null) return;
    const count = Math.round((last.toMs - start.fromMs) / HOUR_MS);
    // The point at the gap's own start belongs to the hour before it.
    gaps.push({
      from: start.fromMs + MINUTE_MS,
      to: last.x,
      label: count > 1 ? `${count}h gap` : 'gap',
    });
    start = null;
  };
  for (const hour of hours) {
    if (hour.observedMs === 0) {
      start ??= hour;
      last = hour;
    } else close();
  }
  close();
  return gaps;
}
