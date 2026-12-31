/**
 * Pure virtualized windowing and pure UTC calendar month-grid math
 * (`computeVirtualWindow`, `scrollOffsetForIndex`, `buildCalendarMonthGrid`,
 * `stepCalendarMonth`, `stepCalendarIsoDate`, `isCalendarDateDisabled`).
 *
 * Zero host imports.
 */

export interface VirtualWindowInput {
  readonly count: number;
  readonly itemSizes: number | readonly number[];
  readonly scrollTop: number;
  readonly viewportHeight: number;
  readonly overscan?: number | undefined;
}

export interface VirtualWindowMetrics {
  readonly start: number;
  readonly end: number;
  readonly totalSize: number;
  readonly offsetStart: number;
  readonly itemOffsets: readonly number[];
  readonly resolvedSizes: readonly number[];
}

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

/**
 * Computes the half-open `[start, end)` visible window and cumulative item offsets
 * for fixed-size or variable-size virtualized lists.
 */
export function computeVirtualWindow(input: VirtualWindowInput): VirtualWindowMetrics {
  const count = Math.max(0, Math.trunc(input.count));
  const overscan = Math.max(0, Math.trunc(input.overscan ?? 2));
  const scrollTop = Math.max(0, input.scrollTop);
  const viewportH = Math.max(1, input.viewportHeight);

  const resolvedSizes: number[] = [];
  const itemOffsets: number[] = [];
  let running = 0;

  for (let i = 0; i < count; i += 1) {
    itemOffsets.push(running);
    const raw = typeof input.itemSizes === 'number' ? input.itemSizes : (input.itemSizes[i] ?? 32);
    const size = Math.max(1, raw);
    resolvedSizes.push(size);
    running += size;
  }

  if (count === 0) {
    return {
      start: 0,
      end: 0,
      totalSize: 0,
      offsetStart: 0,
      itemOffsets,
      resolvedSizes,
    };
  }

  let firstVisible = 0;
  while (
    firstVisible < count - 1 &&
    (itemOffsets[firstVisible] ?? 0) + (resolvedSizes[firstVisible] ?? 0) <= scrollTop
  ) {
    firstVisible += 1;
  }

  const maxBottom = scrollTop + viewportH;
  let lastVisible = firstVisible;
  while (lastVisible < count && (itemOffsets[lastVisible] ?? 0) < maxBottom) {
    lastVisible += 1;
  }

  const start = Math.max(0, firstVisible - overscan);
  const end = Math.min(count, Math.max(start + 1, lastVisible + overscan));
  return {
    start,
    end,
    totalSize: running,
    offsetStart: itemOffsets[start] ?? 0,
    itemOffsets,
    resolvedSizes,
  };
}

/**
 * Computes the minimum scroll offset needed to keep item `index` fully inside `viewportHeight`.
 */
export function scrollOffsetForIndex(
  metrics: Pick<VirtualWindowMetrics, 'itemOffsets' | 'resolvedSizes' | 'totalSize'>,
  index: number,
  currentScrollTop: number,
  viewportHeight: number,
): number {
  const count = metrics.itemOffsets.length;
  if (count === 0) return 0;
  const clamped = Math.max(0, Math.min(count - 1, Math.trunc(index)));
  const top = metrics.itemOffsets[clamped] ?? 0;
  const bottom = top + (metrics.resolvedSizes[clamped] ?? 0);
  const maxScroll = Math.max(0, metrics.totalSize - Math.max(1, viewportHeight));
  if (top < currentScrollTop) {
    return Math.min(maxScroll, top);
  }
  if (bottom > currentScrollTop + viewportHeight) {
    return Math.min(maxScroll, Math.max(0, bottom - viewportHeight));
  }
  return Math.min(maxScroll, Math.max(0, currentScrollTop));
}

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
