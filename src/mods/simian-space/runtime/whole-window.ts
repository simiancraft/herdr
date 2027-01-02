import type { Context } from 'gpui-kit';

/**
 * Asks the whole window to draw. Some parts have a view of their own, and a press in one redraws
 * that part alone, with its own context as with the one of `init`: that one speaks for whichever
 * view is running. Only a task that the window started speaks for the window at any time, so what
 * answers a press asks here; give it the context of the watch. (`ActivityBuilder` keeps the one of
 * `init` too, but starts its tasks only while the window itself draws.)
 */
export class WholeWindow {
  private kept: Context | null = null;

  /** From `init`, where the window itself runs, and then from each look of its watch. */
  keep(cx: Context): void {
    this.kept = cx;
  }

  /** The window's context; null until `init`. */
  get cx(): Context | null {
    return this.kept;
  }

  /** The context for what a press asks of the window; `cx` is the one that the press got. */
  insteadOf(cx: Context): Context {
    return this.kept ?? cx;
  }

  forget(): void {
    this.kept = null;
  }
}
