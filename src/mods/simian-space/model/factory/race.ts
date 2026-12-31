import type { Racer } from './score.ts';
import { cumulative, totalAt } from './score.ts';

/** A sampled point on a factory's rising score line. */
export interface ScorePoint {
  readonly atMs: number;
  readonly total: number;
}

/** Axis for comparing racers: `'date'` epoch time or `'age'` since birth. */
export type ScoreAxis = 'age' | 'date';

/** A racer's total and shared competition place at one compared moment. */
export interface Rank {
  readonly factoryId: string;
  readonly total: number | null;
  readonly place: number | null;
}

/** One moment where `self` passes `other`, with both totals at that moment. */
export interface LeadChange {
  readonly atMs: number;
  readonly selfTotal: number;
  readonly otherTotal: number;
}

/** Samples a racer's score line from birth to read, totals never falling. */
export function scoreLine(racer: Racer, maxPoints = 160): readonly ScorePoint[] {
  const cap = Math.max(2, maxPoints);
  const sums = cumulative(racer.events);
  const birthTotal = totalAt(racer, racer.birthMs, sums) ?? 0;
  if (racer.readAtMs === racer.birthMs) {
    return [{ atMs: racer.birthMs, total: birthTotal }];
  }
  const interior: ScorePoint[] = [];
  for (let i = 0; i < racer.events.length; i += 1) {
    const event = racer.events[i];
    const total = sums[i];
    if (event === undefined || total === undefined) continue;
    if (event.atMs <= racer.birthMs || event.atMs >= racer.readAtMs) continue;
    const last = interior[interior.length - 1];
    if (last !== undefined && last.atMs === event.atMs) {
      // Several events share this moment: keep the last running sum so the
      // single point shows the total after every one of them.
      interior[interior.length - 1] = { atMs: event.atMs, total };
    } else {
      interior.push({ atMs: event.atMs, total });
    }
  }
  const line: ScorePoint[] = [{ atMs: racer.birthMs, total: birthTotal }];
  if (interior.length <= cap - 2) {
    line.push(...interior);
  } else {
    const span = racer.readAtMs - racer.birthMs;
    for (let k = 1; k <= cap - 2; k += 1) {
      const atMs = racer.birthMs + (span * k) / (cap - 1);
      line.push({ atMs, total: totalAt(racer, atMs, sums) ?? 0 });
    }
  }
  line.push({ atMs: racer.readAtMs, total: totalAt(racer, racer.readAtMs, sums) ?? 0 });
  return line;
}

/** Ranks racers by total at `position`, ties sharing a place in input order. */
export function rankAt(
  racers: readonly Racer[],
  axis: ScoreAxis,
  position: number,
): readonly Rank[] {
  const scored: { readonly racer: Racer; readonly total: number }[] = [];
  const missing: Racer[] = [];
  for (const racer of racers) {
    const at = axis === 'date' ? position : racer.birthMs + position;
    const total = totalAt(racer, at);
    if (total === null) {
      missing.push(racer);
    } else {
      scored.push({ racer, total });
    }
  }
  const ordered = [...scored].sort((a, b) => b.total - a.total);
  const ranks: Rank[] = [];
  let previousTotal: number | null = null;
  let place = 0;
  for (let i = 0; i < ordered.length; i += 1) {
    const entry = ordered[i];
    if (entry === undefined) continue;
    if (previousTotal === null || entry.total !== previousTotal) {
      place = i + 1;
      previousTotal = entry.total;
    }
    ranks.push({ factoryId: entry.racer.factoryId, total: entry.total, place });
  }
  for (const racer of missing) {
    ranks.push({ factoryId: racer.factoryId, total: null, place: null });
  }
  return ranks;
}

/**
 * Lists every moment `self` passes `other`, walking both sorted event lists
 * once. Moments are the event times of either racer that fall inside the
 * overlap of the two lives, from the later birth to the earlier read, on the
 * chosen axis. A racer with no event at a moment carries its last total
 * forward, and one before its first event counts as 0. Every event of a
 * moment is applied for both racers before comparing.
 */
export function leadChanges(self: Racer, other: Racer, axis: ScoreAxis): readonly LeadChange[] {
  const selfLife = lifeOn(self, axis);
  const otherLife = lifeOn(other, axis);
  const start = Math.max(selfLife.start, otherLife.start);
  const end = Math.min(selfLife.end, otherLife.end);
  const changes: LeadChange[] = [];
  if (start > end) return changes;
  let selfTotal = 0;
  let otherTotal = 0;
  let behind = false;
  let i = 0;
  let j = 0;
  for (;;) {
    const selfTime =
      i < self.events.length
        ? momentOf(self, self.events[i]?.atMs ?? Number.POSITIVE_INFINITY, axis)
        : null;
    const otherTime =
      j < other.events.length
        ? momentOf(other, other.events[j]?.atMs ?? Number.POSITIVE_INFINITY, axis)
        : null;
    if (selfTime === null && otherTime === null) break;
    let moment: number;
    if (selfTime === null) moment = otherTime ?? Number.POSITIVE_INFINITY;
    else if (otherTime === null) moment = selfTime;
    else moment = Math.min(selfTime, otherTime);
    // Earlier events of the older one count from the first moment both live.
    moment = Math.max(start, moment);
    if (moment > end) break;
    while (i < self.events.length) {
      const event = self.events[i];
      if (event === undefined || momentOf(self, event.atMs, axis) > moment) break;
      selfTotal += event.value;
      i += 1;
    }
    while (j < other.events.length) {
      const event = other.events[j];
      if (event === undefined || momentOf(other, event.atMs, axis) > moment) break;
      otherTotal += event.value;
      j += 1;
    }
    if (selfTotal < otherTotal) {
      behind = true;
    } else if (selfTotal > otherTotal && behind) {
      changes.push({
        atMs: axis === 'date' ? moment : self.birthMs + moment,
        selfTotal,
        otherTotal,
      });
      behind = false;
    }
  }
  return changes;
}

/** The first and last moment of one racer, measured on the chosen axis. */
function lifeOn(racer: Racer, axis: ScoreAxis): { start: number; end: number } {
  return axis === 'date'
    ? { start: racer.birthMs, end: racer.readAtMs }
    : { start: 0, end: racer.readAtMs - racer.birthMs };
}

/** One event's moment on the chosen axis. */
function momentOf(racer: Racer, atMs: number, axis: ScoreAxis): number {
  return axis === 'date' ? atMs : atMs - racer.birthMs;
}
