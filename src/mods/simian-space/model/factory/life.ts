/**
 * A factory's life beside the others: one rising line per factory, where the opened one
 * overtook another, and its place. Pure; what a record yields is kept with the record, so a
 * render that has seen it before does no work on its items.
 */

import { type LeadChange, leadChanges, rankAt, type ScoreAxis, scoreLine } from './race.ts';
import type { FactoryRecordState } from './record-progress.ts';
import {
  birthOf,
  cumulative,
  type FactoryRecord,
  type Racer,
  type ScoreMetric,
  scoreEvents,
  totalAt,
} from './score.ts';

/** One factory as the score sees it. */
export interface LifeSubject {
  readonly id: string;
  readonly name: string;
  readonly state: FactoryRecordState;
  readonly repositories: readonly string[];
}

/** A record that can be drawn, with the date it is complete from. */
export interface KeptHistory {
  readonly record: FactoryRecord;
  readonly completeFromMs: number | null;
}

/** One point of a line: days of age or epoch milliseconds, and the total there. */
interface LifePoint {
  readonly x: number;
  readonly y: number;
}

/** One factory's line. */
interface LifeLine {
  readonly id: string;
  /** The same array while the record, the metric, and the axis stay the same. */
  readonly points: readonly LifePoint[];
  /** The exact total at any place on the axis, `null` outside the factory's life. */
  readonly totalAt: (x: number) => number | null;
  readonly total: number;
  readonly birthMs: number;
  readonly readAtMs: number;
  /** Set when older items are missing: the line starts here, not at the factory's birth. */
  readonly sinceMs: number | null;
}

/** Where the opened factory passed another, as last happened. */
interface LifeFlag {
  readonly otherId: string;
  readonly x: number;
  readonly atMs: number;
  /** Whole days since the opened factory's birth. */
  readonly day: number;
  readonly selfTotal: number;
  readonly otherTotal: number;
}

interface LifeRank {
  readonly place: number;
  readonly of: number;
  /** Whole days since the opened factory's birth. */
  readonly day: number;
  /** The moment on the calendar at which the totals are compared. */
  readonly atMs: number;
}

/**
 * Asked before each pass over a record's items: `false` leaves that pass for later. A render
 * has 50 ms in all, so it never passes over a large record itself.
 */
export type Gate = () => boolean;

/** Lets every pass run. */
export const OPEN: Gate = () => true;

/** Everything the score chart needs. */
export interface LifeScore {
  readonly lines: readonly LifeLine[];
  readonly domain: { readonly min: number; readonly max: number };
  readonly flags: readonly LifeFlag[];
  /**
   * The opened factory's place: by age among those that lived as long, on the calendar among
   * those read up to the same time. `null` with nothing to compare.
   */
  readonly rank: LifeRank | null;
  /** For points: the share of closed issues without a size in the opened factory. */
  readonly unsizedShare: number | null;
  /** True when the gate left something out: ask again. */
  readonly pending: boolean;
}

export type LifeScoreReader = (
  subjects: readonly LifeSubject[],
  openedId: string,
  metric: ScoreMetric,
  axis: ScoreAxis,
  may?: Gate,
) => LifeScore;

export const DAY_MS = 86_400_000;

/** The age axis reaches this far past the opened factory, so that its end has room. */
const AGE_ROOM = 1.14;
const MIN_AGE_DAYS = 7;
/** Records are read minutes apart; one that ends earlier than this has nothing to say of now. */
const SAME_READING_MS = DAY_MS;

interface Scored {
  readonly racer: Racer;
  /** The running totals of the racer's events. */
  readonly sums: readonly number[];
  readonly total: number;
  readonly unsized: number;
  readonly sized: number;
  readonly sinceMs: number | null;
  readonly points: Partial<Record<ScoreAxis, readonly LifePoint[]>>;
}

const births = new WeakMap<FactoryRecord, number | null>();

/** Returns the record a state can show, or `null` while there is none. */
export function keptOf(state: FactoryRecordState): KeptHistory | null {
  if (state.kind === 'ready' || state.kind === 'stale') return state;
  if (state.kind === 'paused' && state.record !== null) return state;
  return null;
}

/** The first moment the record speaks for: the birth, or later when older items were cut. */
export function historyStart({ record, completeFromMs }: KeptHistory): number | null {
  let birth = births.get(record);
  if (birth === undefined) {
    birth = birthOf(record);
    births.set(record, birth);
  }
  if (birth === null) return null;
  return completeFromMs === null ? birth : Math.max(birth, completeFromMs);
}

/** Makes a reader that keeps lines, totals, and overtakings between renders. */
export function createLifeScoreReader(): LifeScoreReader {
  const scored = new WeakMap<FactoryRecord, Map<string, Scored | null>>();
  const passed = new WeakMap<Racer, WeakMap<Racer, Map<ScoreAxis, LeadChange | null>>>();
  let ranked: { readonly key: readonly unknown[]; readonly rank: LifeScore['rank'] } | null = null;

  let may = OPEN;
  let pending = false;

  /** Returns what is kept under `key`, making it when the gate allows. */
  const keep = <K, V>(store: Map<K, V>, key: K, make: () => V): V | undefined => {
    const known = store.get(key);
    if (known !== undefined) return known;
    if (!may()) {
      pending = true;
      return undefined;
    }
    const value = make();
    store.set(key, value);
    return value;
  };

  const read = (subject: LifeSubject, metric: ScoreMetric): Scored | null => {
    const kept = keptOf(subject.state);
    if (kept === null) return null;
    let byKey = scored.get(kept.record);
    if (byKey === undefined) {
      byKey = new Map();
      scored.set(kept.record, byKey);
    }
    const key = `${metric}:${kept.completeFromMs}:${subject.id}`;
    return keep(byKey, key, () => scoreOf(subject.id, kept, metric)) ?? null;
  };

  const lastPass = (self: Racer, other: Racer, axis: ScoreAxis): LeadChange | null => {
    let byOther = passed.get(self);
    if (byOther === undefined) {
      byOther = new WeakMap();
      passed.set(self, byOther);
    }
    let byAxis = byOther.get(other);
    if (byAxis === undefined) {
      byAxis = new Map();
      byOther.set(other, byAxis);
    }
    return keep(byAxis, axis, () => leadChanges(self, other, axis).at(-1) ?? null) ?? null;
  };

  const placeOf = (entries: readonly Scored[], self: Scored, axis: ScoreAxis) => {
    const key = [axis, self, ...entries];
    if (ranked?.key.length === key.length && ranked.key.every((part, i) => part === key[i])) {
      return ranked.rank;
    }
    if (!may()) {
      pending = true;
      return null;
    }
    const { racer } = self;
    const racers = entries.filter(isWhole).map((entry) => entry.racer);
    const atMs = axis === 'age' ? racer.readAtMs : readTogetherAt(racers, racer);
    const ranks = rankAt(racers, axis, axis === 'age' ? atMs - racer.birthMs : atMs);
    const mine = ranks.find((rank) => rank.factoryId === racer.factoryId)?.place ?? null;
    const of = ranks.filter((rank) => rank.place !== null).length;
    const day = Math.floor((atMs - racer.birthMs) / DAY_MS);
    const found = mine === null || of < 2 ? null : { place: mine, of, day, atMs };
    ranked = { key, rank: found };
    return found;
  };

  return (subjects, openedId, metric, axis, gate = OPEN) => {
    may = gate;
    pending = false;
    const entries: Scored[] = [];
    for (const subject of subjects) {
      const entry = read(subject, metric);
      if (entry !== null) entries.push(entry);
    }
    const self = entries.find((entry) => entry.racer.factoryId === openedId) ?? null;
    const lines: LifeLine[] = [];
    for (const entry of entries) {
      if (entry.points[axis] === undefined && !may()) pending = true;
      else lines.push(lineOf(entry, axis));
    }
    const domain = axis === 'age' ? ageDomain(entries, self) : dateDomain(entries);
    const flags: LifeFlag[] = [];
    // A total since some date says nothing about who was ahead, on either side.
    if (self !== null && isWhole(self)) {
      for (const other of entries) {
        if (other === self || !isWhole(other)) continue;
        const change = lastPass(self.racer, other.racer, axis);
        if (change === null) continue;
        const age = (change.atMs - self.racer.birthMs) / DAY_MS;
        flags.push({
          otherId: other.racer.factoryId,
          x: axis === 'age' ? age : change.atMs,
          atMs: change.atMs,
          day: Math.floor(age),
          selfTotal: change.selfTotal,
          otherTotal: change.otherTotal,
        });
      }
    }
    const share = self === null || metric !== 'points' ? 0 : self.unsized + self.sized;
    return {
      lines,
      domain,
      flags,
      rank: self === null ? null : placeOf(entries, self, axis),
      unsizedShare: share === 0 || self === null ? null : self.unsized / share,
      pending,
    };
  };
}

/** False when older items are missing, so that its total cannot be compared. */
function isWhole(entry: Scored): boolean {
  return entry.sinceMs === null;
}

/** The latest moment that `self` and all records read about when it was have in common. */
function readTogetherAt(racers: readonly Racer[], self: Racer): number {
  let atMs = self.readAtMs;
  for (const { readAtMs } of racers) {
    if (self.readAtMs - readAtMs <= SAME_READING_MS) atMs = Math.min(atMs, readAtMs);
  }
  return atMs;
}

function scoreOf(id: string, kept: KeptHistory, metric: ScoreMetric): Scored | null {
  const birthMs = historyStart(kept);
  const { readAtMs } = kept.record;
  if (birthMs === null || birthMs > readAtMs) return null;
  const all = scoreEvents(kept.record, metric);
  const events =
    kept.completeFromMs === null ? all.events : all.events.filter((e) => e.atMs >= birthMs);
  const sums = cumulative(events);
  return {
    racer: { factoryId: id, birthMs, readAtMs, events },
    sums,
    total: sums.at(-1) ?? 0,
    unsized: all.unsized,
    sized: all.events.length,
    sinceMs: kept.completeFromMs === null ? null : birthMs,
    points: {},
  };
}

function lineOf(entry: Scored, axis: ScoreAxis): LifeLine {
  const { racer } = entry;
  let points = entry.points[axis];
  if (points === undefined) {
    points = scoreLine(racer).map((point) => ({
      x: axis === 'age' ? (point.atMs - racer.birthMs) / DAY_MS : point.atMs,
      y: point.total,
    }));
    entry.points[axis] = points;
  }
  return {
    id: racer.factoryId,
    points,
    // Whole milliseconds, so that a place taken from an event finds that event.
    totalAt: (x) =>
      totalAt(racer, Math.round(axis === 'age' ? racer.birthMs + x * DAY_MS : x), entry.sums),
    total: entry.total,
    birthMs: racer.birthMs,
    readAtMs: racer.readAtMs,
    sinceMs: entry.sinceMs,
  };
}

function ageDomain(entries: readonly Scored[], self: Scored | null) {
  const days = (entry: Scored) => (entry.racer.readAtMs - entry.racer.birthMs) / DAY_MS;
  const age = self !== null ? days(self) : Math.max(0, ...entries.map(days));
  return { min: 0, max: Math.ceil(Math.max(MIN_AGE_DAYS, age * AGE_ROOM)) };
}

function dateDomain(entries: readonly Scored[]) {
  if (entries.length === 0) return { min: 0, max: DAY_MS };
  const min = Math.min(...entries.map((entry) => entry.racer.birthMs));
  const max = Math.max(...entries.map((entry) => entry.racer.readAtMs));
  return { min, max: Math.max(max, min + DAY_MS) };
}
