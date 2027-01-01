/** Numbers that must stay inside limits, or must be numbers at all. */

/** `value`, but never below `min` and never above `max`. What is not a number stays so. */
export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/** `candidate` when it is a finite number, otherwise `fallback`. */
export function finiteOr(candidate: number | undefined, fallback: number): number {
  return typeof candidate === 'number' && Number.isFinite(candidate) ? candidate : fallback;
}

/** `value` when it is a finite number above zero, otherwise `fallback`. */
export function resolvePositive(value: number | undefined, fallback: number): number {
  return value !== undefined && Number.isFinite(value) && value > 0 ? value : fallback;
}
