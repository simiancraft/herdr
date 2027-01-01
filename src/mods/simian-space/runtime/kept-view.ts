import type { Context, Entity, NativeElement } from 'gpui-kit';
import { makesViews, OwnView } from '../../../lib/simian-herdr-ui/adapter/own-view.ts';
import { sameKey } from './still-parts.ts';

/**
 * Keeps one part in a view of its own while it stays the same, and draws it in place while it
 * changes. What may show a moment later never draws it in place again: the view stays, and is
 * redrawn alone between two renders. Unlike `StillParts` it uses one view for good: a focus handle
 * belongs to the view whose event made it and is released with that view, and the next press on the
 * same element would fail.
 */
export class KeptView {
  private view: OwnView | null = null;
  private key: readonly unknown[] | null = null;
  private news: unknown = null;
  /** Unchanged since an earlier frame, so the view pays off. */
  private settled = false;
  /** The view shows the part as it is now. */
  private current = false;
  /** The view stays in place, but something new waits for the watch. */
  private behind = false;
  private inFrame = false;
  private readonly draw: () => NativeElement;

  constructor(draw: () => NativeElement) {
    this.draw = draw;
  }

  /** True while the view stands for the part, so that it can redraw without the screen. */
  get shown(): boolean {
    return this.current;
  }

  /**
   * True while the last frame holds the view. The watch makes it between two renders, and until the
   * next one the screen keeps the part drawn in place, which no redraw of the view reaches.
   */
  get placed(): boolean {
    return this.inFrame;
  }

  /** True while the view has something new to show that the watch has not asked for yet. */
  get waits(): boolean {
    return this.behind;
  }

  /**
   * `key` names everything `draw` reads, except what the part itself redraws for, and `news`: the
   * object that may show a moment later, such as a new reading.
   */
  place(key: readonly unknown[], news: unknown = null): NativeElement | Entity {
    const isNew = this.news !== news;
    this.news = news;
    if (this.key !== null && sameKey(this.key, key)) {
      if (isNew) this.redraw();
      this.settled = true;
      this.inFrame = this.current;
      return this.current && this.view !== null ? this.view.entity : this.draw();
    }
    this.key = key;
    this.renew();
    return this.draw();
  }

  /** Lets the next watch redraw the view alone; false where the part is drawn in place. */
  redraw(): boolean {
    this.behind = this.current;
    return this.behind;
  }

  /** The view no longer shows the part as it is. */
  renew(): void {
    this.settled = false;
    this.current = false;
    this.behind = false;
    this.inFrame = false;
  }

  /** The part is not shown for now: nothing it was drawn from is kept. */
  forget(): void {
    this.key = null;
    this.news = null;
    this.renew();
  }

  /** The host makes no view during a render; the watch does it between two. */
  flush(cx: Context): void {
    this.view?.look(cx);
    if (!this.settled || (this.current && !this.behind) || !makesViews(cx)) return;
    this.behind = false;
    if (this.view !== null) {
      cx.notify(this.view.entity);
    } else {
      this.view = new OwnView(cx, this.draw);
    }
    this.current = true;
  }

  release(): void {
    this.view?.release();
    this.view = null;
    this.forget();
  }
}
