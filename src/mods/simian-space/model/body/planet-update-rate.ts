/** One turn of every planet, whatever its size. */
export const TURN_SEC = 60;
/** How far the surface moves from one picture to the next, at the middle of the disk. */
const STEP_PX = 0.5;
/** A disk of a few pixels still turns. */
const MIN_RATE = 1;
/** As many pictures a second as the turning may redraw the page. */
export const MAX_RATE = 12;

/** Pictures a second for a disk of this diameter. The speed of the turn is the clock's alone. */
export function planetUpdateRate(diameter: number): number {
  const rate = (Math.PI * diameter) / TURN_SEC / STEP_PX;
  return Number.isFinite(rate) ? Math.max(MIN_RATE, Math.min(MAX_RATE, rate)) : MIN_RATE;
}
