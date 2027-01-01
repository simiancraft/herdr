/**
 * Pure epoch-timestamp validation shared across parsers, cache loaders, and time formatters.
 * Imports nothing (zero `herdr`, `gpui-kit`, or `model/format/` dependencies).
 */

/** ECMA-262 maximum valid `Date` timestamp in milliseconds (`±8.64e15`). */
const MAX_VALID_EPOCH_MS = 8_640_000_000_000_000;

/**
 * Returns true when `value` is a finite non-negative epoch timestamp representable by `Date`.
 * Rejects `NaN`, `Infinity`, negative timestamps (before 1970), and astronomical values like
 * `1e21` that make `new Date(value)` return `Invalid Date` (`NaN:NaN`).
 */
export function isValidEpochMs(value: unknown): value is number {
  return (
    typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= MAX_VALID_EPOCH_MS
  );
}

/** Returns true when `value` is `null` or an epoch timestamp that `isValidEpochMs` takes. */
export function isNullableEpochMs(value: unknown): value is number | null {
  return value === null || isValidEpochMs(value);
}
