/**
 * The month of a calendar: its weeks, the steps from day to day and from month to month, and
 * which days cannot be chosen. All dates are UTC.
 *
 * Zero host imports.
 */

export interface CalendarGridCell {
  readonly iso: string;
  readonly year: number;
  readonly month: number;
  readonly day: number;
  readonly inCurrentMonth: boolean;
}

export interface CalendarDisableRules {
  readonly min?: string | undefined;
  readonly max?: string | undefined;
  readonly disabledDates?: ReadonlySet<string> | readonly string[] | undefined;
  readonly disableWeekends?: boolean | undefined;
}

export const CALENDAR_MONTH_NAMES: readonly string[] = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

export const CALENDAR_WEEKDAY_SHORT: readonly string[] = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];

const CALENDAR_GRID_CACHE = new Map<string, readonly (readonly CalendarGridCell[])[]>();
const MAX_CALENDAR_GRID_CACHE = 64;

/**
 * Builds a deterministic 6-week × 7-day UTC calendar grid (Sunday-first) for `year` and 1-based `month`.
 */
export function buildCalendarMonthGrid(
  year: number,
  month: number,
): readonly (readonly CalendarGridCell[])[] {
  const cacheKey = `${year}-${month}`;
  const cached = CALENDAR_GRID_CACHE.get(cacheKey);
  if (cached !== undefined) {
    return cached;
  }
  const firstUtc = Date.UTC(year, month - 1, 1);
  const startDow = new Date(firstUtc).getUTCDay();
  const gridStartMs = firstUtc - startDow * 86_400_000;
  const weeks: CalendarGridCell[][] = [];

  for (let w = 0; w < 6; w += 1) {
    const row: CalendarGridCell[] = [];
    for (let d = 0; d < 7; d += 1) {
      const cellDate = new Date(gridStartMs + (w * 7 + d) * 86_400_000);
      const cy = cellDate.getUTCFullYear();
      const cm = cellDate.getUTCMonth() + 1;
      const cd = cellDate.getUTCDate();
      row.push({
        iso: formatUtcIso(cy, cm, cd),
        year: cy,
        month: cm,
        day: cd,
        inCurrentMonth: cy === year && cm === month,
      });
    }
    weeks.push(row);
  }
  if (CALENDAR_GRID_CACHE.size >= MAX_CALENDAR_GRID_CACHE) {
    CALENDAR_GRID_CACHE.clear();
  }
  CALENDAR_GRID_CACHE.set(cacheKey, weeks);
  return weeks;
}

/**
 * Steps `{ year, month }` forward or backward by `deltaMonths` (1-based `month`).
 */
export function stepCalendarMonth(
  year: number,
  month: number,
  deltaMonths: number,
): { readonly year: number; readonly month: number } {
  const total = year * 12 + (month - 1) + deltaMonths;
  const nextYear = Math.max(1, Math.min(9999, Math.floor(total / 12)));
  const nextMonth = (((total % 12) + 12) % 12) + 1;
  return { year: nextYear, month: nextMonth };
}

/**
 * Steps an ISO `YYYY-MM-DD` date string by `deltaDays` in UTC.
 */
export function stepCalendarIsoDate(iso: string, deltaDays: number): string {
  const parts = iso.split('-').map((p) => Number.parseInt(p, 10));
  const y = parts[0] ?? 2026;
  const m = parts[1] ?? 1;
  const d = parts[2] ?? 1;
  const next = new Date(Date.UTC(y, m - 1, d) + deltaDays * 86_400_000);
  return formatUtcIso(next.getUTCFullYear(), next.getUTCMonth() + 1, next.getUTCDate());
}

/**
 * Returns `true` when `iso` (`YYYY-MM-DD`) falls outside `min`/`max`, matches
 * `disabledDates`, or falls on a weekend when `disableWeekends` is enabled.
 */
export function isCalendarDateDisabled(iso: string, rules?: CalendarDisableRules): boolean {
  if (rules === undefined) return false;
  if (rules.min !== undefined && iso < rules.min) return true;
  if (rules.max !== undefined && iso > rules.max) return true;
  if (rules.disabledDates !== undefined) {
    const blocked = Array.isArray(rules.disabledDates)
      ? rules.disabledDates.includes(iso)
      : (rules.disabledDates as ReadonlySet<string>).has(iso);
    if (blocked) return true;
  }
  if (rules.disableWeekends === true) {
    const parts = iso.split('-').map((p) => Number.parseInt(p, 10));
    const dow = new Date(
      Date.UTC(parts[0] ?? 2026, (parts[1] ?? 1) - 1, parts[2] ?? 1),
    ).getUTCDay();
    if (dow === 0 || dow === 6) return true;
  }
  return false;
}

function formatUtcIso(year: number, month: number, day: number): string {
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}
