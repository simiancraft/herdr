/**
 * The words of one system's day: durations, counts, and what stands on a planet's card. A value
 * that is not known is said to be unknown; a lower bound carries "≥". Imports ONLY from
 * `model/`.
 */

import { formatTokens } from '../format/agent.ts';
import { formatCountNoun } from '../format/grammar.ts';
import { formatClock } from '../format/time.ts';
import type { PlanetDay } from './day.ts';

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

/** The two quiet lines of a planet's card: its day, then where it works. */
export function planetFacts(input: {
  readonly day: PlanetDay | undefined;
  readonly sinceMs: number | null;
  readonly nowMs: number;
  readonly repository: string | null;
  readonly branch: string | null;
}): readonly [string, string] {
  const { day, sinceMs, nowMs, repository, branch } = input;
  const bound = day?.atLeast === true ? '≥' : '';
  const worked =
    day?.known === true
      ? `24h: ${bound}${formatDuration(day.workedMs)} · ${bound}${formatCountNoun(day.turnCount, 'turn', 'turns')}`
      : 'Day not recorded';
  const since = sinceMs === null ? 'start unknown' : `since ${formatSince(sinceMs, nowMs)}`;
  const place = [repository, branch].filter((part) => part !== null);
  return [`${worked} · ${since}`, place.length > 0 ? place.join(' · ') : 'Repository not known'];
}

function formatSince(sinceMs: number, nowMs: number): string {
  const day = new Date(sinceMs);
  return day.toDateString() === new Date(nowMs).toDateString()
    ? formatClock(sinceMs)
    : `${day.getMonth() + 1}/${day.getDate()}`;
}
