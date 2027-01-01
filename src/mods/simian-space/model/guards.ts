/**
 * Shared unknown-input type guards for Simian Space `model/` and `io/` parsers.
 * Imports nothing (zero `herdr` or `gpui-kit` dependencies).
 */

/** Returns true when `value` is a non-null, non-array plain object record. */
export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** How many keys of `value` are none of `known`. */
export function countOtherKeys(value: Record<string, unknown>, known: ReadonlySet<string>): number {
  return Object.keys(value).filter((key) => !known.has(key)).length;
}

/** Returns the trimmed string when `value` is a non-empty string, otherwise `null`. */
export function readTrimmedNonEmpty(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

/** Returns true when `value` is a safe integer greater than or equal to zero. */
export function isNonNegativeSafeInt(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
}

/** Returns true when `value` is a safe integer strictly greater than zero. */
export function isPositiveSafeInt(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0;
}
