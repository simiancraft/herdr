/**
 * Labelled ticks for a horizontal axis that counts days or runs over the calendar, and the
 * short dates they are written with. Local time; days are stepped by the calendar, so that a
 * day of 23 or 25 hours moves no tick. Pure.
 */

export interface TimeTick {
  readonly value: number;
  readonly label: string;
}

const DAY_MS = 86_400_000;
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const DAY_STEPS = [1, 2, 7, 14, 30, 60, 90, 180, 365, 730, 1825];
const MOST = 6;
/** A shorter range is marked by days, a longer one by months. */
const MONTHS_FROM_DAYS = 60;

/** Writes `Mar 4`. */
export function formatDay(ms: number): string {
  const at = new Date(ms);
  return `${MONTHS[at.getMonth()]} ${at.getDate()}`;
}

/** Writes `Mar 2025`. */
export function formatMonth(ms: number): string {
  const at = new Date(ms);
  return `${MONTHS[at.getMonth()]} ${at.getFullYear()}`;
}

/** Marks an axis that counts days from zero: `0d`, `60d`, `120d`. */
export function dayCountTicks(max: number): readonly TimeTick[] {
  const step = DAY_STEPS.find((size) => max / size < MOST) ?? Math.ceil(max / MOST);
  const ticks: TimeTick[] = [];
  for (let value = 0; value <= max; value += step) ticks.push({ value, label: `${value}d` });
  return ticks;
}

/** Marks midnights of a short range, and first days of months of a long one. */
export function calendarTicks(min: number, max: number): readonly TimeTick[] {
  if (!(max > min)) return [];
  const from = new Date(min);
  const ticks: TimeTick[] = [];
  if (max - min < MONTHS_FROM_DAYS * DAY_MS) {
    const step = Math.max(1, Math.ceil((max - min) / DAY_MS / (MOST - 1)));
    for (let day = 1; ; day += step) {
      const value = new Date(from.getFullYear(), from.getMonth(), from.getDate() + day).getTime();
      if (value > max) return ticks;
      ticks.push({ value, label: formatDay(value) });
    }
  }
  const to = new Date(max);
  const months = (to.getFullYear() - from.getFullYear()) * 12 + to.getMonth() - from.getMonth();
  const step = Math.max(1, Math.ceil(months / MOST));
  for (let month = 1; month <= months; month += step) {
    const value = new Date(from.getFullYear(), from.getMonth() + month, 1).getTime();
    const label = formatMonth(value);
    ticks.push({ value, label: months >= 12 ? label : label.slice(0, 3) });
  }
  return ticks;
}
