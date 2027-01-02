import type { Context, MouseButtonEvent } from 'gpui-kit';
import type { MapRail } from '../views/shell/types.ts';

/** What the map knows of the rail that lies on it: how far its cards reach, and the pointer on them. */
export class RailOnMap implements MapRail {
  bottom = 0;
  over = false;
  private room = Infinity;
  readonly onPress: (event: MouseButtonEvent, cx: Context) => void;
  constructor(onPress: (event: MouseButtonEvent, cx: Context) => void) {
    this.onPress = onPress;
  }
  get scrolls(): boolean {
    return this.bottom >= this.room;
  }
  readonly onHover = (over: boolean, cx: Context): void => {
    this.over = over;
    cx.notify();
  };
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
