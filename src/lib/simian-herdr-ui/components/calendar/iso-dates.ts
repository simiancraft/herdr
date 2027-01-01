/** Dates as the calendar writes them (2026-12-31): the day a key leads to, and the limits of a month. */

import {
  CALENDAR_MONTH_NAMES,
  stepCalendarIsoDate,
  stepCalendarMonth,
} from '../../behaviors/calendar-month.ts';

export function resolveNavTarget(fromIso: string, key: string, shift: boolean): string | null {
  switch (key) {
    case 'ArrowLeft':
      return stepCalendarIsoDate(fromIso, -1);
    case 'ArrowRight':
      return stepCalendarIsoDate(fromIso, 1);
    case 'ArrowUp':
      return stepCalendarIsoDate(fromIso, -7);
    case 'ArrowDown':
      return stepCalendarIsoDate(fromIso, 7);
    case 'Home':
      return stepCalendarIsoDate(fromIso, -weekdayOf(fromIso));
    case 'End':
      return stepCalendarIsoDate(fromIso, 6 - weekdayOf(fromIso));
    case 'PageUp':
      return shiftIsoMonth(fromIso, shift ? -12 : -1);
    case 'PageDown':
      return shiftIsoMonth(fromIso, shift ? 12 : 1);
    default:
      return null;
  }
}

export function formatHeading(year: number, month: number): string {
  return `${CALENDAR_MONTH_NAMES[month - 1] ?? 'January'} ${year}`;
}

export function normalizeIso(raw: string | undefined): string | null {
  return typeof raw === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(raw) ? raw : null;
}

export function parseIso(iso: string): {
  readonly year: number;
  readonly month: number;
  readonly day: number;
} {
  const p = iso.split('-').map((n) => Number.parseInt(n, 10));
  return {
    year: clampInt(p[0] ?? 2026, 1, 9999),
    month: clampInt(p[1] ?? 1, 1, 12),
    day: clampInt(p[2] ?? 1, 1, 31),
  };
}

export function clampInt(raw: number, min: number, max: number): number {
  return Number.isFinite(raw) ? Math.max(min, Math.min(max, Math.trunc(raw))) : min;
}

export function clampIsoToMonth(iso: string, year: number, month: number): string {
  return formatIso(year, month, Math.min(parseIso(iso).day, daysInMonth(year, month)));
}

export function isMonthOutOfBounds(
  year: number,
  month: number,
  min: string | undefined,
  max: string | undefined,
): boolean {
  if (min !== undefined && formatIso(year, month, daysInMonth(year, month)) < min) return true;
  if (max !== undefined && formatIso(year, month, 1) > max) return true;
  return false;
}

export function initialFocusIso(
  year: number,
  month: number,
  value: string | null,
  today: string | null,
): string {
  for (const candidate of [value, today]) {
    if (candidate !== null) {
      const p = parseIso(candidate);
      if (p.year === year && p.month === month) return candidate;
    }
  }
  return formatIso(year, month, 1);
}

function formatIso(y: number, m: number, d: number): string {
  return `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

function weekdayOf(iso: string): number {
  const { year, month, day } = parseIso(iso);
  return new Date(Date.UTC(year, month - 1, day)).getUTCDay();
}

function shiftIsoMonth(iso: string, deltaMonths: number): string {
  const { year, month, day } = parseIso(iso);
  const next = stepCalendarMonth(year, month, deltaMonths);
  return formatIso(next.year, next.month, Math.min(day, daysInMonth(next.year, next.month)));
}
