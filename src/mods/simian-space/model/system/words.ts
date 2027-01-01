/**
 * The words of one system's day: durations, counts, and what stands on a planet's card. A value
 * that is not known is said to be unknown; a lower bound carries "≥". Imports ONLY from
 * `model/`.
 */

import { formatTokens } from '../format/agent.ts';
import { formatCountNoun } from '../format/grammar.ts';
import { formatClock } from '../format/time.ts';
import { DAY_MS, isWhole, type PlanetDay } from './day.ts';

export type Measure = 'working' | 'turns' | 'waiting' | 'context' | 'tokens';

export function formatDuration(ms: number): string {
  const minutes = Math.round(ms / 60_000);
  return minutes < 60 ? `${minutes}m` : `${Math.floor(minutes / 60)}h ${minutes % 60}m`;
}

/** One value as the chart writes it. */
export function formatMeasure(measure: Measure, value: number): string {
  switch (measure) {
    case 'working':
    case 'waiting':
      return `${Math.round(value)}m`;
    case 'context':
      return `${Math.round(value)}%`;
    case 'tokens':
      return value === 0 ? '0' : formatTokens(value);
    case 'turns':
      return String(Math.round(value));
  }
}

export interface PlanetFacts {
  /** Its day, from the longest form to the shortest. */
  readonly day: readonly [string, ...string[]];
  readonly place: string;
}

/** What the planets of a system did in the last day, and how much of that day was recorded. */
export interface DayFigures {
  readonly recordedMs: number;
  readonly turns: number;
  readonly workedMs: number;
  /** Some planet was observed for less time than was recorded, so the sums are lower bounds. */
  readonly missed: boolean;
}

/**
 * The period and its figures within `chars` characters. A day recorded in part says how much of it
 * was, and then the numbers are those of the record; where that has no room, they are lower bounds
 * of the day, zero included. `null` when nothing fits.
 */
export function dayFigures(day: DayFigures, chars: number): readonly [string, string] | null {
  const write = (bound: string): string =>
    `${bound}${formatCountNoun(day.turns, 'turn', 'turns')} · ${bound}${formatDuration(day.workedMs)} worked`;
  const ofRecord = write(day.missed ? '≥' : '');
  const recorded = `Recorded ${formatDuration(day.recordedMs)}`;
  const forms: readonly (readonly [string, string])[] = isWhole(day.recordedMs, DAY_MS)
    ? [['Last 24h:', ofRecord]]
    : [
        [`${recorded} of 24h:`, ofRecord],
        [`${recorded}:`, ofRecord],
        ['Last 24h:', write('≥')],
      ];
  return forms.find(([period, text]) => period.length + 1 + text.length <= chars) ?? null;
}

/** The quiet lines of a planet's card: its day, when it began, and where it works. */
export function planetFacts(input: {
  readonly day: PlanetDay | undefined;
  /** Some of the record could not be read, so a day without one may have had one. */
  readonly isUnreadable: boolean;
  readonly sinceMs: number | null;
  readonly nowMs: number;
  readonly repository: string | null;
  readonly branch: string | null;
}): PlanetFacts {
  const { day, isUnreadable, sinceMs, nowMs, repository, branch } = input;
  // A day seen only in part says what was recorded; a zero in it is a zero of the record.
  const write = (worked: string): string =>
    day?.known === true
      ? `${day.atLeast ? 'Recorded' : '24h'}: ${formatDuration(day.workedMs)}${worked} · ${formatCountNoun(day.turnCount, 'turn', 'turns')}`
      : isUnreadable
        ? 'Record not readable'
        : 'No record yet';
  const since = sinceMs === null ? 'start unknown' : `since ${formatSince(sinceMs, nowMs)}`;
  const place = [repository, branch].filter((part) => part !== null);
  return {
    day: [`${write(' worked')} · ${since}`, write(' worked'), write('')],
    place: place.length > 0 ? place.join(' · ') : 'Repository not known',
  };
}

function formatSince(sinceMs: number, nowMs: number): string {
  const day = new Date(sinceMs);
  return day.toDateString() === new Date(nowMs).toDateString()
    ? formatClock(sinceMs)
    : `${day.getMonth() + 1}/${day.getDate()}`;
}
