/** The longest pause between two tries, counted in looks of the watch. */
const LONGEST_PAUSE = 32;

export interface Drawing {
  /** Stays false when the host cut the render short, or when it failed: nobody has seen it then. */
  readonly isFinished: boolean;
  readonly finishedAtMs?: number;
}

let current: Drawing | null = null;

/** The render that runs now; null where nobody watches for cut ones. */
export function currentDrawing(): Drawing | null {
  return current;
}

/**
 * Notices a render that the host cut short, and says when to ask for one more.
 *
 * The host ends a render that takes too long without running its `catch` or `finally`, and shows an
 * error until the next finished render, which on a page at rest can be many seconds away.
 */
export class CutRender {
  /** A render began and has not come to its end. */
  private open = false;
  private noticed = false;
  /** Looks until the next try; none is left once the host was asked. */
  private left = 0;
  private pause = 1;
  private readonly onCut: (() => void) | undefined;

  constructor(onCut?: () => void) {
    this.onCut = onCut;
  }

  draw<T>(render: () => T): T {
    this.notice();
    this.open = true;
    this.noticed = false;
    const around = current;
    const drawing = { isFinished: false, finishedAtMs: 0 };
    current = drawing;
    try {
      const drawn = render();
      this.pause = 1;
      drawing.isFinished = true;
      drawing.finishedAtMs = Date.now();
      return drawn;
    } finally {
      // A thrown error comes by here and a cut does not, so a fault is not drawn over and over.
      this.open = false;
      current = around;
    }
  }

  /**
   * The watch looks; true asks for one render. Scripts share one thread and a render has no await, so
   * a look never falls inside one.
   */
  look(): boolean {
    this.notice();
    if (!this.open || this.left === 0) return false;
    this.left -= 1;
    return this.left === 0;
  }

  /** Calls `onCut` when the last render was cut and nobody has noticed it yet. Never in a render. */
  notice(): void {
    if (!this.open || this.noticed) return;
    this.noticed = true;
    this.left = this.pause;
    this.pause = Math.min(this.pause * 2, LONGEST_PAUSE);
    this.onCut?.();
  }
}
