import type { Context } from 'gpui-kit';
import { syncBackgrounds } from '../io/backgrounds.ts';
import { type Backgrounds, readBackgrounds } from '../model/backgrounds.ts';

/** Serialize edits and keep clicks made during the initial read or an earlier write. */
export class BackgroundSettings {
  value = readBackgrounds(null);
  failed = false;
  private busy = false;
  private closed = false;
  private pending: Partial<Backgrounds> = {};
  private readonly applyMotion: (reduced: boolean) => void;
  private readonly sync: typeof syncBackgrounds;
  constructor(applyMotion: (reduced: boolean) => void, sync = syncBackgrounds) {
    this.applyMotion = applyMotion;
    this.sync = sync;
  }
  close() {
    this.closed = true;
  }
  update(change: Partial<Backgrounds>, cx: Context) {
    if (this.closed) return;
    this.value = { ...this.value, ...change };
    Object.assign(this.pending, change);
    this.failed = false;
    if (!this.busy) {
      this.busy = true;
      cx.spawn(async (task) => {
        do {
          const batch = this.pending;
          this.pending = {};
          try {
            const loaded = await this.sync(batch);
            if (this.closed) return;
            this.value = { ...loaded, ...this.pending };
            this.applyMotion(this.value.reducedMotion);
          } catch {
            if (this.closed) return;
            this.pending = { ...batch, ...this.pending };
            this.failed = true;
            break;
          }
        } while (Object.keys(this.pending).length);
        this.busy = false;
        task.notify();
      });
    }
    if (Object.keys(change).length) cx.notify();
  }
}
