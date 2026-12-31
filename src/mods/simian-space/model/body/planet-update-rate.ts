const MIN_SIZE = 32;
const MAX_SIZE = 256;
const MIN_RATE = 8;
const MAX_RATE = 24;

/** Requested picture frequency, independent of angular velocity. */
export function planetUpdateRate(drawnSize: number): number {
  const size = Number.isFinite(drawnSize)
    ? Math.max(MIN_SIZE, Math.min(MAX_SIZE, drawnSize))
    : MIN_SIZE;
  return MIN_RATE + ((size - MIN_SIZE) * (MAX_RATE - MIN_RATE)) / (MAX_SIZE - MIN_SIZE);
}
