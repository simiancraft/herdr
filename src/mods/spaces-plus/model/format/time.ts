/**
 * Pure time, age, and clock wording formatters for Spaces Plus.
 * Imports zero `herdr` or `gpui-kit` dependencies so every helper runs under `bun test`.
 */

/** ECMA-262 maximum valid `Date` timestamp in milliseconds (`±8.64e15`). */
const MAX_VALID_EPOCH_MS = 8_640_000_000_000_000;

/**
 * Returns true when `value` is a finite non-negative epoch timestamp representable by `Date`.
 * Rejects `NaN`, `Infinity`, negative timestamps (before 1970), and astronomical values like `1e21`
 * that make `new Date(value)` return `Invalid Date` (`NaN:NaN`).
 */
function isValidEpochMs(value: unknown): value is number {
  return (
    typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= MAX_VALID_EPOCH_MS
  );
}

/**
 * Formats an elapsed duration from `sinceMs` to `nowMs`, or returns `null` when
 * `sinceMs` is unavailable or not a valid epoch timestamp so callers can never concatenate
 * `"unknown ago"` or render invalid dates. Negative deltas (clock skew) are clamped to `'0s'`.
 */
export function formatAge(sinceMs: number | null, nowMs: number): string | null {
  if (sinceMs === null || !isValidEpochMs(sinceMs) || !isValidEpochMs(nowMs)) return null;
  const diffSec = Math.max(0, Math.floor((nowMs - sinceMs) / 1000));
  if (diffSec < 60) return `${diffSec}s`;
  const mins = Math.floor(diffSec / 60);
  if (mins < 60) return `${mins}m`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ${mins % 60}m`;
  const days = Math.floor(hours / 24);
  return `${days}d`;
}

/**
 * Formats a human-readable age label using unknown-as-value semantics:
 * returns `'unknown'` when `sinceMs === null`, `'~<age> (est.)'` when backed by
 * the terminal fallback (`source === 'terminal'`), and `<age>` otherwise.
 */
export function formatAgeLabel(
  sinceMs: number | null,
  nowMs: number,
  source?: 'agent' | 'terminal' | null,
): string {
  const age = formatAge(sinceMs, nowMs);
  if (age === null) return 'unknown';
  if (source === 'terminal') return `~${age} (est.)`;
  return age;
}

/**
 * Formats a compact single-unit age suitable for narrow badges (`42s`, `18m`,
 * `9h`, `2d`), prefixing `~` when backed by the terminal fallback (`source === 'terminal'`).
 * Pair with `formatAgeLabel` in a tooltip for the full estimate.
 */
export function formatShortAge(
  sinceMs: number | null,
  nowMs: number,
  source?: 'agent' | 'terminal' | null,
): string | null {
  if (sinceMs === null || !isValidEpochMs(sinceMs) || !isValidEpochMs(nowMs)) return null;
  const diffSec = Math.max(0, Math.floor((nowMs - sinceMs) / 1000));
  let unit: string;
  if (diffSec < 60) {
    unit = `${diffSec}s`;
  } else {
    const mins = Math.floor(diffSec / 60);
    if (mins < 60) {
      unit = `${mins}m`;
    } else {
      const hours = Math.floor(mins / 60);
      if (hours < 24) {
        unit = `${hours}h`;
      } else {
        unit = `${Math.floor(hours / 24)}d`;
      }
    }
  }
  return source === 'terminal' ? `~${unit}` : unit;
}

/**
 * Formats a relative past duration (`'<age> ago'`), or returns `null` when
 * `sinceMs` is null/invalid so callers never render `'unknown ago'`.
 */
export function formatAgeAgo(sinceMs: number | null, nowMs: number): string | null {
  const age = formatAge(sinceMs, nowMs);
  return age === null ? null : `${age} ago`;
}

/**
 * Formats a 24-hour local clock reading (`HH:MM`) without seconds so periodic
 * refreshes never show stale seconds. Returns `'--:--'` for invalid timestamps
 * instead of `'NaN:NaN'`.
 */
export function formatClock(atMs: number): string {
  if (!isValidEpochMs(atMs)) return '--:--';
  const d = new Date(atMs);
  if (Number.isNaN(d.getTime())) return '--:--';
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `${hh}:${mm}`;
}

/** Formats an Events row timestamp, showing "Time not reported" when `atMs` is absent or invalid. */
export function formatEventRowTime(atMs: number | null, nowMs: number, prefix: string): string {
  if (atMs === null || !isValidEpochMs(atMs)) return `${prefix}: not reported`;
  const ago = formatAgeAgo(atMs, nowMs);
  return ago !== null
    ? `${prefix} ${formatClock(atMs)} · ${ago}`
    : `${prefix} ${formatClock(atMs)}`;
}

/** Formats the Event inspector time field and subtitle honestly when `atMs` is null or invalid. */
export function formatEventInspectorTime(
  atMs: number | null,
  nowMs: number,
  subtitleKind: string,
): { value: string; muted: boolean; subtitle: string } {
  if (atMs === null || !isValidEpochMs(atMs)) {
    return {
      value: 'Not reported',
      muted: true,
      subtitle: `${subtitleKind} · Time not reported`,
    };
  }
  const evAgo = formatAgeAgo(atMs, nowMs);
  const clock = formatClock(atMs);
  return {
    value: evAgo !== null ? `${clock} (${evAgo})` : clock,
    muted: false,
    subtitle: `${subtitleKind} · ${clock}`,
  };
}
