/**
 * Keeps the last visit while the window lives: when it was last visible in Live, and when the
 * visit before this one ended. Reads the stored visit each time the window becomes visible, and
 * writes at most once a minute, when the window is hidden, and on close.
 */

import type { AsyncContext, Context } from 'gpui-kit';
import { isChecking } from '../io/herdr.ts';
import { loadVisit, saveVisit } from '../io/last-visit.ts';
import { joinVisits, seeVisit, type VisitRecord } from '../model/activity/last-visit.ts';

const SAVE_INTERVAL_MS = 60_000;
/** A visible window is noted this often; more would only repeat the same answer. */
const LOOK_INTERVAL_MS = 5_000;

export interface LastVisitIo {
  readonly load: () => Promise<VisitRecord | null>;
  readonly save: (record: VisitRecord) => Promise<unknown>;
  readonly checking: () => boolean;
}

type Spawner = Pick<Context | AsyncContext, 'spawn' | 'notify'>;

export class LastVisit {
  private record: VisitRecord | null = null;
  private visible = false;
  private savedMs = -Infinity;
  private writing: Promise<unknown> = Promise.resolve();
  private readonly io: LastVisitIo;

  constructor(io: LastVisitIo = { load: loadVisit, save: saveVisit, checking: isChecking }) {
    this.io = io;
  }

  /** False until the stored visit was read once; until then nothing is known about it. */
  get known(): boolean {
    return this.record !== null;
  }

  /** When the visit before this one ended, or null on the first visit. */
  get beforeMs(): number | null {
    return this.record?.beforeMs ?? null;
  }

  /** Notes that the window is visible in Live now, or that it is not. */
  observe(visible: boolean, nowMs: number, cx: Spawner): void {
    if (this.io.checking()) return;
    if (!visible) {
      if (this.visible) this.save(cx);
      this.visible = false;
      return;
    }
    if (!this.visible) {
      this.visible = true;
      this.enter(nowMs, cx);
      return;
    }
    if (this.record === null || Math.abs(nowMs - this.record.seenAtMs) < LOOK_INTERVAL_MS) return;
    this.record = seeVisit(this.record, nowMs);
    if (Math.abs(nowMs - this.savedMs) >= SAVE_INTERVAL_MS) this.save(cx);
  }

  close(cx: Spawner): void {
    if (this.visible) this.save(cx);
    this.visible = false;
  }

  private enter(nowMs: number, cx: Spawner): void {
    cx.spawn(async (task) => {
      const stored = await this.io.load();
      this.record = seeVisit(joinVisits(this.record, stored), nowMs);
      this.save(task);
      task.notify();
    });
  }

  // One write after the other, so an older look never lands after a newer one.
  private save(cx: Spawner): void {
    const { record } = this;
    if (record === null) return;
    this.savedMs = record.seenAtMs;
    this.writing = this.writing.then(() => this.io.save(record));
    const { writing } = this;
    cx.spawn(async () => {
      await writing;
    });
  }
}
