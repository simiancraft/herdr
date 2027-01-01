import { ScrollHandle } from 'gpui-base';

/**
 * The scroll handle of a page that begins at its top on every visit. The host makes none during a
 * render, so the one for the next visit waits here; a visit that finds none draws without.
 */
export class VisitScroll {
  private page: string | null = null;
  private current: ScrollHandle | null = null;
  private next: ScrollHandle | null = null;
  private left: ScrollHandle | null = null;

  /** Call between renders. */
  tend(): void {
    this.next ??= ScrollHandle.new();
    this.left?.release();
    this.left = null;
  }

  frame(page: string): ScrollHandle | null {
    if (this.page !== page) {
      this.page = page;
      this.left ??= this.current;
      this.current = null;
    }
    if (this.current === null) {
      this.current = this.next;
      this.next = null;
    }
    return this.current;
  }

  leave(): void {
    this.page = null;
  }

  release(): void {
    for (const handle of [this.current, this.next, this.left]) handle?.release();
    this.current = null;
    this.next = null;
    this.left = null;
    this.page = null;
  }
}
