import type { Context, MouseButtonEvent } from 'gpui-kit';
import type { MapRail, RailPart } from '../views/shell/types.ts';

/** What the map knows of the rail that lies on it: how far its cards reach, and the pointer on them. */
export class RailOnMap implements MapRail {
  bottom = 0;
  private readonly under = new Set<RailPart>();
  private room = Infinity;
  readonly onPress: (event: MouseButtonEvent, cx: Context) => void;
  constructor(onPress: (event: MouseButtonEvent, cx: Context) => void) {
    this.onPress = onPress;
  }
  get over(): boolean {
    return this.under.size > 0;
  }
  get scrolls(): boolean {
    return this.bottom >= this.room;
  }
  readonly isOver = (part: RailPart): boolean => this.under.has(part);
  readonly onHover = (part: RailPart, over: boolean, cx: Context): void => {
    if (over) this.under.add(part);
    else this.under.delete(part);
    cx.notify();
  };
  /** What the pointer was on is gone, which says no more: one part, or the whole rail. */
  leave(part?: RailPart): void {
    if (part) this.under.delete(part);
    else this.under.clear();
  }
  readonly onRoom = (bottom: number, cx: Context): void => {
    if (this.room === bottom) return;
    this.room = bottom;
    cx.notify();
  };
  readonly onCards = (bottom: number, cx: Context): void => {
    if (this.bottom === bottom) return;
    this.bottom = bottom;
    cx.notify();
  };
}
