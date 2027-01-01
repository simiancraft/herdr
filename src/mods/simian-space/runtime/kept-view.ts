import type { Context, Entity, NativeElement } from 'gpui-kit';
import { View } from 'gpui-kit';
import { sameKey, supportsNestedViews } from './still-parts.ts';

/**
 * Keeps one part in a view of its own while it stays the same, and draws it in place while it
 * changes. Unlike `StillParts` it uses one view for good: a focus handle belongs to the view whose
 * event made it and is released with that view, and the next press on the same element would fail.
 */
export class KeptView {
  private view: Entity | null = null;
  private key: readonly unknown[] | null = null;
  /** Unchanged since an earlier frame, so the view pays off. */
  private settled = false;
  /** The view shows the part as it is now. */
  private current = false;
  private readonly draw: () => NativeElement;

  constructor(draw: () => NativeElement) {
    this.draw = draw;
  }

  /** True while the view stands for the part, so that it can redraw without the screen. */
  get shown(): boolean {
    return this.current;
  }

  /** `key` names everything `draw` reads, except what the part itself redraws for. */
  place(key: readonly unknown[]): NativeElement | Entity {
    if (this.key !== null && sameKey(this.key, key)) {
      this.settled = true;
      return this.current && this.view !== null ? this.view : this.draw();
    }
    this.key = key;
    this.renew();
    return this.draw();
  }

  /** The view no longer shows the part as it is. */
  renew(): void {
    this.settled = false;
    this.current = false;
  }

  /** The part is not shown for now: nothing it was drawn from is kept. */
  forget(): void {
    this.key = null;
    this.renew();
  }

  /** The host makes no view during a render; the watch does it between two. */
  flush(cx: Context): void {
    if (!this.settled || this.current || !supportsNestedViews(cx)) return;
    if (this.view !== null) {
      cx.notify(this.view);
    } else {
      const { draw } = this;
      this.view = cx.new(
        class extends View {
          override render() {
            return draw();
          }
        },
      );
    }
    this.current = true;
  }

  release(): void {
    this.view?.release();
    this.view = null;
    this.forget();
  }
}
