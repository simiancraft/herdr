/**
 * The score of a factory: one rising line per repository, read from pull
 * requests and issues. Pure data, no I/O and no clock.
 */

/** One pull request as the score cares about it: when it opened and merged. */
export interface PullRequestTimes {
  readonly number: number;
  readonly openedMs: number;
  readonly mergedMs: number | null;
  /** Which repository it belongs to, once records of several are joined. */
  readonly repository?: string;
}

/** One issue as the score cares about it: opened, closed, and its size. */
export interface IssueTimes {
  readonly openedMs: number;
  readonly closedMs: number | null;
  readonly points: number | null;
}

/** A single read of one factory at one moment, as seen by the score reader. */
export interface FactoryRecord {
  readonly factoryId: string;
  readonly readAtMs: number;
  readonly pullRequests: readonly PullRequestTimes[];
  readonly issues: readonly IssueTimes[];
}

/** The line a factory draws: merges, closed issues, opened work, or points. */
export type ScoreMetric = 'merged' | 'closed' | 'opened' | 'points';

/** One step of the score line: a value gained at a moment. */
export interface ScoreEvent {
  readonly atMs: number;
  readonly value: number;
}

/** A scored factory: its events plus how many closed issues had no size. */
export interface ScoreEvents {
  readonly events: readonly ScoreEvent[];
  readonly unsized: number;
}

/** A factory that lives on the score graph between birth and the last read. */
export interface Racer {
  readonly factoryId: string;
  readonly birthMs: number;
  readonly readAtMs: number;
  readonly events: readonly ScoreEvent[];
}

/** Builds the rising score line of one record for one metric, sorted by time. */
export function scoreEvents(record: FactoryRecord, metric: ScoreMetric): ScoreEvents {
  const events: ScoreEvent[] = [];
  if (metric === 'merged' || metric === 'opened') {
    for (const pull of record.pullRequests) {
      const atMs = metric === 'opened' ? pull.openedMs : pull.mergedMs;
      if (atMs !== null && atMs <= record.readAtMs) {
        events.push({ atMs, value: 1 });
      }
    }
    return { events: events.sort(compareAt), unsized: 0 };
  }
  let unsized = 0;
  for (const issue of record.issues) {
    const closedMs = issue.closedMs;
    if (closedMs === null || closedMs > record.readAtMs) continue;
    if (metric === 'closed') {
      events.push({ atMs: closedMs, value: 1 });
      continue;
    }
    const points = issue.points;
    if (points === null) {
      unsized += 1;
      continue;
    }
    events.push({ atMs: closedMs, value: points });
  }
  return { events: events.sort(compareAt), unsized };
}

/** Returns the earliest opening of any pull request or issue, or `null`. */
export function birthOf(record: FactoryRecord): number | null {
  let birth: number | null = null;
  for (const pull of record.pullRequests) {
    if (birth === null || pull.openedMs < birth) birth = pull.openedMs;
  }
  for (const issue of record.issues) {
    if (birth === null || issue.openedMs < birth) birth = issue.openedMs;
  }
  return birth;
}

/** Turns a record into a racer on the graph, or `null` when it never opened. */
export function racerOf(record: FactoryRecord, metric: ScoreMetric): Racer | null {
  const birthMs = birthOf(record);
  if (birthMs === null) return null;
  return {
    factoryId: record.factoryId,
    birthMs,
    readAtMs: record.readAtMs,
    events: scoreEvents(record, metric).events,
  };
}

/** Returns the running sums of a sorted event list, one entry per event. */
export function cumulative(events: readonly ScoreEvent[]): readonly number[] {
  const sums: number[] = [];
  let total = 0;
  for (const event of events) {
    total += event.value;
    sums.push(total);
  }
  return sums;
}

/** Returns the score of a racer at `atMs`, or `null` outside its whole life. */
export function totalAt(racer: Racer, atMs: number, sums?: readonly number[]): number | null {
  if (atMs < racer.birthMs || atMs > racer.readAtMs) return null;
  const table = sums ?? cumulative(racer.events);
  let low = 0;
  let high = table.length;
  while (low < high) {
    const mid = Math.floor((low + high) / 2);
    const at = racer.events[mid]?.atMs ?? Number.POSITIVE_INFINITY;
    if (at <= atMs) low = mid + 1;
    else high = mid;
  }
  if (low === 0) return 0;
  return table[low - 1] ?? 0;
}

function compareAt(a: ScoreEvent, b: ScoreEvent): number {
  return a.atMs - b.atMs;
}
