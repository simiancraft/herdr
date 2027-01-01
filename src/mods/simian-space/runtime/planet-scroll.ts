/** Where a planet's page stands, and the way there for what the keyboard reaches. */

import { ScrollHandle } from 'gpui-base';
import type { Context } from 'gpui-kit';
import { isOnPage } from '../views/universe/planet/focus-band.ts';
import { FOCUS_BAND_AT } from '../views/universe/planet/screen.ts';

interface Handles {
  readonly page: ScrollHandle;
  readonly moons: ScrollHandle;
}

const MOON = 'orbit-moon-';

/**
 * Each visit has handles of its own, so that it begins at the top. The host makes none during a
 * render, so those of the next visit wait here.
 */
export class PlanetScroll {
  private planetId: string | null = null;
  private current: Handles | null = null;
  private next: Handles | null = null;
  private left: Handles | null = null;
  private reached: string | null = null;
  /** The host scrolls after it painted once, and shows it with the next frame. */
  private isMoving = false;

  /** Call between renders: makes the handles of the next visit and ends those of the last one. */
  tend(cx: Pick<Context, 'notify'> | null = null): void {
    this.next ??= makeHandles();
    releaseHandles(this.left);
    this.left = null;
    if (!this.isMoving) return;
    this.isMoving = false;
    cx?.notify();
  }

  /** The handles to draw with. Asks the host to scroll once for each control the keys reach. */
  frame(
    planetId: string,
    focusedId: string | null,
    moonIds: () => readonly string[],
  ): Handles | null {
    if (this.planetId !== planetId) this.visit(planetId);
    const { current } = this;
    if (focusedId === this.reached) return current;
    this.reached = focusedId;
    if (current === null || focusedId === null || !isOnPage(focusedId)) return current;
    current.page.scroll_to_item(FOCUS_BAND_AT);
    if (focusedId.startsWith(MOON)) {
      const at = moonIds().indexOf(focusedId.slice(MOON.length));
      if (at >= 0) current.moons.scroll_to_item(at);
    }
    this.isMoving = true;
    return current;
  }

  leave(): void {
    this.planetId = null;
  }

  release(): void {
    for (const handles of [this.current, this.next, this.left]) releaseHandles(handles);
    this.current = null;
    this.next = null;
    this.left = null;
    this.planetId = null;
  }

  // Two visits between two looks of the watch share the handles; the page is brought to its top.
  private visit(planetId: string): void {
    this.planetId = planetId;
    this.reached = null;
    if (this.next !== null) {
      this.left = this.current;
      this.current = this.next;
      this.next = null;
      return;
    }
    this.current?.page.scroll_to_item(0);
    this.current?.moons.scroll_to_item(0);
    this.isMoving = true;
  }
}

function makeHandles(): Handles {
  return { page: ScrollHandle.new(), moons: ScrollHandle.new() };
}

function releaseHandles(handles: Handles | null): void {
  handles?.page.release();
  handles?.moons.release();
}
