/**
 * The opened factory's recent time: this week beside its usual one, the merges of the last
 * days, and the weekly flow. Kept with the record until the hour passes.
 */

import { type Gate, historyStart, OPEN } from './life.ts';
import type { KeptRecord } from './record-progress.ts';
import type { FactoryRecord } from './score.ts';
import {
  type CohortWeek,
  doneWithin,
  type FlowWeek,
  heartbeat,
  type WeekReport,
  weeklyFlow,
  weekReport,
  weekStart,
} from './week.ts';

/** One merged pull request of the last days. */
interface LifeMerge {
  readonly id: string;
  readonly number: number;
  readonly atMs: number;
  readonly repository: string | null;
}

export interface LifeWeek {
  /** Counts run up to this moment: now, or as far as the record was read. */
  readonly atMs: number;
  /** False when the record ends before the running week. */
  readonly current: boolean;
  readonly report: WeekReport;
  readonly merges: readonly LifeMerge[];
  readonly mergeDomain: { readonly min: number; readonly max: number };
  /**
   * The parts of the days shown about which the record says nothing: before it was cut, and
   * after it was last read. The days before a factory's first item are known to be empty.
   */
  readonly unread: readonly { readonly from: number; readonly to: number }[];
}

export interface LifeFlow {
  readonly issues: readonly FlowWeek[];
  readonly merged: readonly CohortWeek[];
}

export interface LifeWeekReader {
  /** `undefined` while the gate has not let the first count run. */
  readonly week: (kept: KeptRecord, nowMs: number, may?: Gate) => LifeWeek | null | undefined;
  readonly flow: (kept: KeptRecord, nowMs: number, may?: Gate) => LifeFlow | null | undefined;
}

const HOUR_MS = 3_600_000;
export const MERGE_DAYS = 30;

/** Makes a reader that recounts only when the record changes or an hour passes. */
export function createLifeWeekReader(): LifeWeekReader {
  const weeks = new WeakMap<FactoryRecord, { hour: number; value: LifeWeek | null }>();
  const flows = new WeakMap<FactoryRecord, { hour: number; value: LifeFlow | null }>();
  const keep = <T>(
    store: WeakMap<FactoryRecord, { hour: number; value: T }>,
    record: FactoryRecord,
    nowMs: number,
    may: Gate,
    make: (now: number) => T,
  ): T | undefined => {
    const hour = Math.floor(nowMs / HOUR_MS);
    const known = store.get(record);
    if (known?.hour === hour) return known.value;
    // What was counted before stands until there is time to count again.
    if (!may()) return known?.value;
    // The end of the hour, so that everything read within it is counted.
    const value = make((hour + 1) * HOUR_MS - 1);
    store.set(record, { hour, value });
    return value;
  };
  return {
    week: (kept, nowMs, may = OPEN) =>
      keep(weeks, kept.record, nowMs, may, (now) => readWeek(kept, now)),
    flow: (kept, nowMs, may = OPEN) =>
      keep(flows, kept.record, nowMs, may, (now) => readFlow(kept, now)),
  };
}

function readWeek(kept: KeptRecord, nowMs: number): LifeWeek | null {
  const birthMs = historyStart(kept);
  if (birthMs === null) return null;
  const { record } = kept;
  const atMs = Math.min(nowMs, record.readAtMs);
  const merged: number[] = [];
  for (const pull of record.pullRequests) {
    if (pull.mergedMs !== null) merged.push(pull.mergedMs);
  }
  const now = new Date(nowMs);
  const min = new Date(now.getFullYear(), now.getMonth(), now.getDate() - MERGE_DAYS + 1).getTime();
  const merges = heartbeat(record.pullRequests, nowMs, MERGE_DAYS)
    .filter((merge) => merge.atMs <= atMs)
    .map((merge) => ({
      id: `${merge.repository ?? ''}#${merge.number}`,
      number: merge.number,
      atMs: merge.atMs,
      repository: merge.repository ?? null,
    }));
  const unread: { from: number; to: number }[] = [];
  if (kept.completeFromMs === birthMs && birthMs > min) {
    unread.push({ from: min, to: Math.min(birthMs, nowMs) });
  }
  if (nowMs - atMs > HOUR_MS) unread.push({ from: Math.max(min, atMs), to: nowMs });
  return {
    atMs,
    current: atMs >= weekStart(nowMs),
    report: weekReport(merged, birthMs, atMs),
    merges,
    mergeDomain: { min, max: nowMs },
    unread,
  };
}

function readFlow(kept: KeptRecord, nowMs: number): LifeFlow | null {
  const birthMs = historyStart(kept);
  if (birthMs === null) return null;
  const { record } = kept;
  const atMs = Math.min(nowMs, record.readAtMs);
  // In the week a record was cut, items already done are missing: it starts with the next one.
  const cutInside = kept.completeFromMs === birthMs && weekStart(birthMs) !== birthMs;
  const fromMs = cutInside ? weekStart(birthMs, 1) : birthMs;
  return {
    issues: weeklyFlow(record.issues, fromMs, atMs),
    merged: doneWithin(record.pullRequests, fromMs, atMs),
  };
}
