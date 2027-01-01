/** The stored days of the record: read once, then kept current by the days this window writes. */

import type { Context } from 'gpui-kit';
import { loadRecentHistory, onHistoryDaySaved } from '../io/history.ts';
import { formatUnreadableDays } from '../model/format/history-days.ts';
import type { HistoryDayRecord } from '../model/history/types.ts';

export type LoadDays = (
  nowMs: number,
  onReadFailure: (reason: string, dateKey: string) => void,
) => Promise<readonly HistoryDayRecord[]>;

export class StoredDays {
  /** Oldest first, and a new list after every change; null until they are read. */
  days: readonly HistoryDayRecord[] | null = null;
  /** Grows with every new list. */
  revision = 0;
  private unreadableDays: readonly string[] = [];
  private isUnreadable = false;
  private stopListening: (() => void) | null = null;
  private readonly count: number;
  private readonly load: LoadDays;

  /** Keeps the newest `count` days. */
  constructor(
    count: number,
    load: LoadDays = (nowMs, onReadFailure) => loadRecentHistory(nowMs, count, { onReadFailure }),
  ) {
    this.count = count;
    this.load = load;
  }

  /** Reads the days the first time they are needed; later calls do nothing. */
  open(nowMs: number, cx: Pick<Context, 'spawn'>): void {
    if (this.stopListening !== null) return;
    const saved = new Map<string, HistoryDayRecord>();
    this.stopListening = onHistoryDaySaved((record) => {
      saved.set(record.date, record);
      if (this.days !== null) this.keep(this.replaceDay(this.days, record));
    });
    const { stopListening } = this;
    cx.spawn(async (task) => {
      const failed: string[] = [];
      let days: readonly HistoryDayRecord[] = [];
      try {
        days = await this.load(nowMs, (_reason, date) => failed.push(date));
      } catch {
        this.isUnreadable = true;
      }
      if (this.stopListening !== stopListening) return;
      for (const record of saved.values()) days = this.replaceDay(days, record);
      this.keep(days);
      this.unreadableDays = failed.sort();
      task.notify();
    });
  }

  /** What could not be read of the days from `fromMs` to `toMs`, in words. */
  readFailure(fromMs: number, toMs: number): string | undefined {
    if (this.isUnreadable) return 'Local history could not be loaded.';
    return formatUnreadableDays(this.unreadableDays, fromMs, toMs);
  }

  close(): void {
    this.stopListening?.();
    this.stopListening = null;
    this.days = null;
  }

  private keep(days: readonly HistoryDayRecord[]): void {
    this.days = days;
    this.revision += 1;
  }

  private replaceDay(
    days: readonly HistoryDayRecord[],
    record: HistoryDayRecord,
  ): readonly HistoryDayRecord[] {
    const others = days.filter((day) => day.date !== record.date);
    return [...others, record].sort((a, b) => (a.date < b.date ? -1 : 1)).slice(-this.count);
  }
}
