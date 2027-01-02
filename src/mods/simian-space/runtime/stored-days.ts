/**
 * The stored days of the record: read once, then kept current by the days this window writes. A day
 * that was not whole is read again, since what stood in the way may be over.
 */

import type { Context } from 'gpui-kit';
import {
  loadRecentHistory,
  onHistoryDaySaved,
  readStoredDay,
  type StoredDay,
} from '../io/history.ts';
import { formatDayProblems } from '../model/format/history-days.ts';
import type { DayProblem, HistoryDayRecord } from '../model/history/types.ts';

export type LoadDays = (
  nowMs: number,
  onReadFailure: (problem: DayProblem, dateKey: string) => void,
) => Promise<readonly HistoryDayRecord[]>;

const READ_AGAIN_AFTER_MS = 60_000;

export class StoredDays {
  /** Oldest first, and a new list after every change; null until they are read. */
  days: readonly HistoryDayRecord[] | null = null;
  /** Grows with every new list. */
  revision = 0;
  private readonly problems = new Map<string, DayProblem>();
  private isUnreadable = false;
  private readAtMs = 0;
  private stopListening: (() => void) | null = null;
  private readonly count: number;
  private readonly load: LoadDays;
  private readonly loadAgain: (dateKey: string) => Promise<StoredDay>;

  /** Keeps the newest `count` days. */
  constructor(
    count: number,
    load: LoadDays = (nowMs, onReadFailure) => loadRecentHistory(nowMs, count, { onReadFailure }),
    loadAgain: (dateKey: string) => Promise<StoredDay> = (dateKey) => readStoredDay(dateKey),
  ) {
    this.count = count;
    this.load = load;
    this.loadAgain = loadAgain;
  }

  /** Reads the days the first time they are needed; later calls only see to what failed. */
  open(nowMs: number, cx: Pick<Context, 'spawn'>): void {
    if (this.stopListening !== null) {
      this.readAgain(nowMs, cx);
      return;
    }
    const saved = new Map<string, StoredDay>();
    this.stopListening = onHistoryDaySaved((record, problem) => {
      saved.set(record.date, { record, problem });
      if (this.days !== null) this.take(record.date, { record, problem });
    });
    this.readAll(nowMs, cx, saved);
  }

  /** What is missing of the days from `fromMs` to `toMs`, in words. */
  readFailure(fromMs: number, toMs: number): string | undefined {
    if (this.isUnreadable) return 'Local history could not be loaded.';
    return formatDayProblems(this.problems, fromMs, toMs);
  }

  close(): void {
    this.stopListening?.();
    this.stopListening = null;
    this.days = null;
    this.problems.clear();
  }

  private readAll(
    nowMs: number,
    cx: Pick<Context, 'spawn'>,
    saved: ReadonlyMap<string, StoredDay>,
  ): void {
    const { stopListening } = this;
    this.readAtMs = nowMs;
    cx.spawn(async (task) => {
      const failed: [string, DayProblem][] = [];
      let days: readonly HistoryDayRecord[] = [];
      let isUnreadable = false;
      try {
        days = await this.load(nowMs, (problem, date) => failed.push([date, problem]));
      } catch {
        isUnreadable = true;
      }
      if (this.stopListening !== stopListening) return;
      this.isUnreadable = isUnreadable;
      for (const [date, problem] of failed) this.problems.set(date, problem);
      this.keep(days);
      for (const [date, day] of saved) this.take(date, day);
      task.notify();
    });
  }

  private readAgain(nowMs: number, cx: Pick<Context, 'spawn'>): void {
    if (this.days === null || Math.abs(nowMs - this.readAtMs) < READ_AGAIN_AFTER_MS) return;
    if (this.isUnreadable) {
      this.readAll(nowMs, cx, new Map());
      return;
    }
    if (this.problems.size === 0) return;
    const dates = [...this.problems.keys()];
    this.readAtMs = nowMs;
    const { stopListening } = this;
    cx.spawn(async (task) => {
      for (const date of dates) {
        const { revision } = this;
        const day = await this.loadAgain(date);
        if (this.stopListening !== stopListening) return;
        // A save in between has told more than this reading knows.
        if (this.revision !== revision) continue;
        // Another window creates a file empty and then fills it.
        this.problems.delete(date);
        this.take(date, day);
      }
      task.notify();
    });
  }

  private take(date: string, { record, problem }: StoredDay): void {
    if (problem !== null) this.problems.set(date, problem);
    // The first save fills an empty file; that its content is lost stays true.
    else if (this.problems.get(date) !== 'empty') this.problems.delete(date);
    if (record === null || this.days === null) return;
    const others = this.days.filter((day) => day.date !== date);
    this.keep([...others, record].sort((a, b) => (a.date < b.date ? -1 : 1)).slice(-this.count));
  }

  private keep(days: readonly HistoryDayRecord[]): void {
    this.days = days;
    this.revision += 1;
  }
}
