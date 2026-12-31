/** Pure wording for daily records that cannot be read. Imports ONLY from `model/`. */

import { formatLocalDateKey } from '../history/time.ts';

const MONTHS = 'Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split(' ');

/**
 * Says which of `days` cannot be read inside `[startMs, endMs)`, or undefined when none of them
 * matters. Files follow local midnight, so a range that ends at midnight excludes the new day.
 */
export function formatUnreadableDays(
  days: readonly string[],
  startMs: number,
  endMs: number,
): string | undefined {
  const first = formatLocalDateKey(startMs);
  const last = formatLocalDateKey(endMs - 1);
  const affected = days.filter((day) => day >= first && day <= last);
  const latest = affected.at(-1);
  if (!latest) return undefined;
  const label = `${MONTHS[Number(latest.slice(5, 7)) - 1]} ${Number(latest.slice(8))}`;
  return affected.length === 1
    ? `The record for ${label} cannot be read.`
    : `${affected.length} daily records cannot be read. The latest is ${label}.`;
}
