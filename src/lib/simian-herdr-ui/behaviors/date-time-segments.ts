/**
 * Pure segmented date (`YYYY-MM-DD`) and time (`HH:MM` / `HH:MM:SS` with optional
 * 12-hour `AM` / `PM`) parsing, per-segment validation, stepping, and digit-buffer
 * editing helpers for `date-input` and `time-input`.
 *
 * Zero host imports. Identifies individual invalid segments (`year`, `month`, `day`,
 * `hour`, `minute`, `second`) without discarding user-typed drafts.
 */

export type DateSegmentKey = 'year' | 'month' | 'day';
export type TimeSegmentKey = 'hour' | 'minute' | 'second' | 'period';

export interface DateSegmentDraft {
  readonly year: string;
  readonly month: string;
  readonly day: string;
}

export interface DateSegmentValidation {
  readonly valid: boolean;
  readonly complete: boolean;
  readonly isoValue: string | null;
  readonly invalidSegments: readonly DateSegmentKey[];
  readonly message: string | null;
}

export interface TimeSegmentDraft {
  readonly hour: string;
  readonly minute: string;
  readonly second: string;
  readonly period: 'AM' | 'PM';
}

export interface TimeSegmentConfig {
  readonly hourCycle?: 12 | 24 | undefined;
  readonly includeSeconds?: boolean | undefined;
}

export interface TimeSegmentValidation {
  readonly valid: boolean;
  readonly complete: boolean;
  readonly isoValue: string | null;
  readonly invalidSegments: readonly TimeSegmentKey[];
  readonly message: string | null;
}

export const DATE_SEGMENT_ORDER: readonly DateSegmentKey[] = ['year', 'month', 'day'];

/**
 * Returns the maximum valid day count (`28..31`) for 1-indexed `month` in `year`.
 */
export function daysInCalendarMonth(year: number, month: number): number {
  if (month === 2) {
    const leap = (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
    return leap ? 29 : 28;
  }
  if (month === 4 || month === 6 || month === 9 || month === 11) {
    return 30;
  }
  return 31;
}

/**
 * Parses an ISO-like `YYYY-MM-DD` string into a three-segment draft, preserving
 * raw out-of-range digits so invalid segments remain inspectable.
 */
export function parseDateToSegments(raw: string | undefined): DateSegmentDraft {
  const trimmed = (raw ?? '').trim();
  if (trimmed.length === 0) {
    return { year: '', month: '', day: '' };
  }
  const parts = trimmed.split('-');
  return {
    year: (parts[0] ?? '').replace(/\D/g, '').slice(0, 4),
    month: (parts[1] ?? '').replace(/\D/g, '').slice(0, 2),
    day: (parts[2] ?? '').replace(/\D/g, '').slice(0, 2),
  };
}

/**
 * Formats a `DateSegmentDraft` as `YYYY-MM-DD` when all segments are present, or
 * a hyphen-joined partial draft string.
 */
export function formatDateSegments(draft: DateSegmentDraft): string {
  if (draft.year.length === 0 && draft.month.length === 0 && draft.day.length === 0) {
    return '';
  }
  const y = draft.year.length > 0 ? draft.year.padStart(4, '0') : 'YYYY';
  const m = draft.month.length > 0 ? draft.month.padStart(2, '0') : 'MM';
  const d = draft.day.length > 0 ? draft.day.padStart(2, '0') : 'DD';
  return `${y}-${m}-${d}`;
}

/**
 * Validates each segment of a `DateSegmentDraft`, naming every invalid segment
 * (for example, `2026-02-30` flags `['day']` and `2026-13-10` flags `['month']`).
 */
export function validateDateSegments(
  draft: DateSegmentDraft,
  bounds?: { readonly min?: string | undefined; readonly max?: string | undefined },
): DateSegmentValidation {
  const allEmpty = draft.year.length === 0 && draft.month.length === 0 && draft.day.length === 0;
  if (allEmpty) {
    return { valid: true, complete: false, isoValue: null, invalidSegments: [], message: null };
  }

  const invalid: DateSegmentKey[] = [];
  const reasons: string[] = [];

  const yNum = draft.year.length === 4 ? Number.parseInt(draft.year, 10) : Number.NaN;
  if (Number.isNaN(yNum) || yNum < 1 || yNum > 9999) {
    invalid.push('year');
    reasons.push('Year must be 4 digits (0001 to 9999)');
  }

  const mNum = draft.month.length > 0 ? Number.parseInt(draft.month, 10) : Number.NaN;
  if (Number.isNaN(mNum) || mNum < 1 || mNum > 12) {
    invalid.push('month');
    reasons.push('Month must be between 01 and 12');
  }

  const maxDay =
    !(Number.isNaN(yNum) || Number.isNaN(mNum)) && mNum >= 1 && mNum <= 12
      ? daysInCalendarMonth(yNum, mNum)
      : 31;
  const dNum = draft.day.length > 0 ? Number.parseInt(draft.day, 10) : Number.NaN;
  if (Number.isNaN(dNum) || dNum < 1 || dNum > maxDay) {
    invalid.push('day');
    reasons.push(`Day must be between 01 and ${String(maxDay).padStart(2, '0')}`);
  }

  if (invalid.length > 0) {
    return {
      valid: false,
      complete: draft.year.length > 0 && draft.month.length > 0 && draft.day.length > 0,
      isoValue: null,
      invalidSegments: invalid,
      message: reasons.join('. '),
    };
  }

  const iso = `${String(yNum).padStart(4, '0')}-${String(mNum).padStart(2, '0')}-${String(dNum).padStart(2, '0')}`;
  if (bounds?.min !== undefined && iso < bounds.min) {
    return {
      valid: false,
      complete: true,
      isoValue: iso,
      invalidSegments: ['year', 'month', 'day'],
      message: `Date must be on or after ${bounds.min}`,
    };
  }
  if (bounds?.max !== undefined && iso > bounds.max) {
    return {
      valid: false,
      complete: true,
      isoValue: iso,
      invalidSegments: ['year', 'month', 'day'],
      message: `Date must be on or before ${bounds.max}`,
    };
  }

  return { valid: true, complete: true, isoValue: iso, invalidSegments: [], message: null };
}

/**
 * Steps one date segment up or down by `delta` (`+1` or `-1`) with wrapping/clamping.
 */
export function stepDateSegment(
  draft: DateSegmentDraft,
  segment: DateSegmentKey,
  delta: 1 | -1,
): DateSegmentDraft {
  if (segment === 'year') {
    const base = draft.year.length > 0 ? Number.parseInt(draft.year, 10) : 2026;
    const next = Math.max(1, Math.min(9999, (Number.isNaN(base) ? 2026 : base) + delta));
    return { ...draft, year: String(next).padStart(4, '0') };
  }
  if (segment === 'month') {
    const base = draft.month.length > 0 ? Number.parseInt(draft.month, 10) : delta > 0 ? 0 : 13;
    const clean = Number.isNaN(base) ? 1 : base;
    const wrapped = clean + delta < 1 ? 12 : clean + delta > 12 ? 1 : clean + delta;
    return { ...draft, month: String(wrapped).padStart(2, '0') };
  }
  const yNum = draft.year.length === 4 ? Number.parseInt(draft.year, 10) : 2026;
  const mNum = draft.month.length > 0 ? Number.parseInt(draft.month, 10) : 1;
  const maxDay =
    mNum >= 1 && mNum <= 12 ? daysInCalendarMonth(Number.isNaN(yNum) ? 2026 : yNum, mNum) : 31;
  const base = draft.day.length > 0 ? Number.parseInt(draft.day, 10) : delta > 0 ? 0 : maxDay + 1;
  const clean = Number.isNaN(base) ? 1 : base;
  const wrapped = clean + delta < 1 ? maxDay : clean + delta > maxDay ? 1 : clean + delta;
  return { ...draft, day: String(wrapped).padStart(2, '0') };
}

/**
 * Appends a typed digit (`'0'..'9'`) to `segment` in `draft`, returning the updated
 * draft and whether focus should auto-advance to the next segment.
 */
export function appendDateSegmentDigit(
  draft: DateSegmentDraft,
  segment: DateSegmentKey,
  digit: string,
  freshEntry: boolean,
): { readonly draft: DateSegmentDraft; readonly advance: boolean } {
  if (!/^\d$/.test(digit)) {
    return { draft, advance: false };
  }
  const maxDigits = segment === 'year' ? 4 : 2;
  const prev = freshEntry || draft[segment].length >= maxDigits ? '' : draft[segment];
  const nextText = `${prev}${digit}`.slice(0, maxDigits);
  const advance =
    nextText.length >= maxDigits ||
    (segment === 'month' && nextText.length === 1 && Number(digit) >= 2) ||
    (segment === 'day' && nextText.length === 1 && Number(digit) >= 4);
  const padded =
    advance && segment !== 'year' && nextText.length === 1 ? nextText.padStart(2, '0') : nextText;
  return {
    draft: { ...draft, [segment]: padded },
    advance,
  };
}

/**
 * Returns the ordered interactive time segment keys for `config`.
 */
export function resolveTimeSegmentOrder(config?: TimeSegmentConfig): TimeSegmentKey[] {
  const keys: TimeSegmentKey[] = ['hour', 'minute'];
  if (config?.includeSeconds === true) {
    keys.push('second');
  }
  if (config?.hourCycle === 12) {
    keys.push('period');
  }
  return keys;
}

/**
 * Parses `HH:MM`, `HH:MM:SS`, or `HH:MM AM/PM` into a `TimeSegmentDraft`, preserving
 * out-of-range raw digits so per-segment validation can flag them.
 */
export function parseTimeToSegments(
  raw: string | undefined,
  config?: TimeSegmentConfig,
): TimeSegmentDraft {
  const trimmed = (raw ?? '').trim();
  if (trimmed.length === 0) {
    return {
      hour: '',
      minute: '',
      second: config?.includeSeconds === true ? '' : '00',
      period: 'AM',
    };
  }
  const periodMatch = /\b(am|pm)\s*$/i.exec(trimmed);
  const explicitPeriod: 'AM' | 'PM' | null =
    periodMatch?.[1] !== undefined ? (periodMatch[1].toUpperCase() as 'AM' | 'PM') : null;
  const core = periodMatch !== null ? trimmed.slice(0, periodMatch.index).trim() : trimmed;
  const parts = core.split(':');
  let rawHour = (parts[0] ?? '').replace(/\D/g, '').slice(0, 2);
  let period: 'AM' | 'PM' = explicitPeriod ?? 'AM';

  if (config?.hourCycle === 12 && explicitPeriod === null && rawHour.length > 0) {
    const h24 = Number.parseInt(rawHour, 10);
    if (!Number.isNaN(h24) && h24 >= 0 && h24 <= 23) {
      period = h24 >= 12 ? 'PM' : 'AM';
      const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
      rawHour = String(h12).padStart(2, '0');
    }
  }

  return {
    hour: rawHour,
    minute: (parts[1] ?? '').replace(/\D/g, '').slice(0, 2),
    second:
      config?.includeSeconds === true
        ? (parts[2] ?? '').replace(/\D/g, '').slice(0, 2)
        : (parts[2] ?? '00').replace(/\D/g, '').slice(0, 2) || '00',
    period,
  };
}

/**
 * Formats a `TimeSegmentDraft` for display with explicit placeholders (`HH:MM` / `HH:MM:SS`).
 */
export function formatTimeSegments(draft: TimeSegmentDraft, config?: TimeSegmentConfig): string {
  const includeSeconds = config?.includeSeconds === true;
  const empty =
    draft.hour.length === 0 &&
    draft.minute.length === 0 &&
    (!includeSeconds || draft.second.length === 0);
  if (empty) return '';
  const hh = draft.hour.length > 0 ? draft.hour.padStart(2, '0') : 'HH';
  const mm = draft.minute.length > 0 ? draft.minute.padStart(2, '0') : 'MM';
  const ss = draft.second.length > 0 ? draft.second.padStart(2, '0') : 'SS';
  const core = includeSeconds ? `${hh}:${mm}:${ss}` : `${hh}:${mm}`;
  return config?.hourCycle === 12 ? `${core} ${draft.period}` : core;
}

/**
 * Validates each segment of a `TimeSegmentDraft`, flagging exact out-of-range or missing
 * segments (`hour`, `minute`, `second`) and producing canonical 24-hour `HH:MM` or `HH:MM:SS`.
 */
export function validateTimeSegments(
  draft: TimeSegmentDraft,
  config?: TimeSegmentConfig,
): TimeSegmentValidation {
  const hourCycle = config?.hourCycle ?? 24;
  const includeSeconds = config?.includeSeconds === true;
  const allEmpty =
    draft.hour.length === 0 &&
    draft.minute.length === 0 &&
    (!includeSeconds || draft.second.length === 0);
  if (allEmpty) {
    return { valid: true, complete: false, isoValue: null, invalidSegments: [], message: null };
  }

  const invalid: TimeSegmentKey[] = [];
  const reasons: string[] = [];

  const hNum = draft.hour.length > 0 ? Number.parseInt(draft.hour, 10) : Number.NaN;
  const minHour = hourCycle === 12 ? 1 : 0;
  const maxHour = hourCycle === 12 ? 12 : 23;
  if (Number.isNaN(hNum) || hNum < minHour || hNum > maxHour) {
    invalid.push('hour');
    reasons.push(
      `Hour must be between ${String(minHour).padStart(2, '0')} and ${String(maxHour).padStart(2, '0')}`,
    );
  }

  const mNum = draft.minute.length > 0 ? Number.parseInt(draft.minute, 10) : Number.NaN;
  if (Number.isNaN(mNum) || mNum < 0 || mNum > 59) {
    invalid.push('minute');
    reasons.push('Minutes must be between 00 and 59');
  }

  const sNum = includeSeconds
    ? draft.second.length > 0
      ? Number.parseInt(draft.second, 10)
      : Number.NaN
    : 0;
  if (includeSeconds && (Number.isNaN(sNum) || sNum < 0 || sNum > 59)) {
    invalid.push('second');
    reasons.push('Seconds must be between 00 and 59');
  }

  if (invalid.length > 0) {
    return {
      valid: false,
      complete:
        draft.hour.length > 0 &&
        draft.minute.length > 0 &&
        (!includeSeconds || draft.second.length > 0),
      isoValue: null,
      invalidSegments: invalid,
      message: reasons.join('. '),
    };
  }

  const hour24 =
    hourCycle === 12
      ? draft.period === 'AM'
        ? hNum === 12
          ? 0
          : hNum
        : hNum === 12
          ? 12
          : hNum + 12
      : hNum;
  const hh = String(hour24).padStart(2, '0');
  const mm = String(mNum).padStart(2, '0');
  const iso = includeSeconds ? `${hh}:${mm}:${String(sNum).padStart(2, '0')}` : `${hh}:${mm}`;
  return { valid: true, complete: true, isoValue: iso, invalidSegments: [], message: null };
}

/**
 * Steps one time segment (`hour`, `minute`, `second`, or `period`) by `delta`.
 */
export function stepTimeSegment(
  draft: TimeSegmentDraft,
  segment: TimeSegmentKey,
  delta: 1 | -1,
  config?: TimeSegmentConfig,
): TimeSegmentDraft {
  const hourCycle = config?.hourCycle ?? 24;
  if (segment === 'period') {
    return { ...draft, period: draft.period === 'AM' ? 'PM' : 'AM' };
  }
  if (segment === 'hour') {
    const minH = hourCycle === 12 ? 1 : 0;
    const maxH = hourCycle === 12 ? 12 : 23;
    const fallback = delta > 0 ? minH - 1 : maxH + 1;
    const base = draft.hour.length > 0 ? Number.parseInt(draft.hour, 10) : fallback;
    const clean = Number.isNaN(base) ? minH : base;
    const next = clean + delta < minH ? maxH : clean + delta > maxH ? minH : clean + delta;
    return { ...draft, hour: String(next).padStart(2, '0') };
  }
  const curText = segment === 'minute' ? draft.minute : draft.second;
  const fallback = delta > 0 ? -1 : 60;
  const base = curText.length > 0 ? Number.parseInt(curText, 10) : fallback;
  const clean = Number.isNaN(base) ? 0 : base;
  const next = clean + delta < 0 ? 59 : clean + delta > 59 ? 0 : clean + delta;
  return { ...draft, [segment]: String(next).padStart(2, '0') };
}

/**
 * Appends a digit (`'0'..'9'`) to a numeric time segment (`hour`, `minute`, `second`),
 * returning the updated draft and whether focus should auto-advance.
 */
export function appendTimeSegmentDigit(
  draft: TimeSegmentDraft,
  segment: 'hour' | 'minute' | 'second',
  digit: string,
  freshEntry: boolean,
  config?: TimeSegmentConfig,
): { readonly draft: TimeSegmentDraft; readonly advance: boolean } {
  if (!/^\d$/.test(digit)) {
    return { draft, advance: false };
  }
  const hourCycle = config?.hourCycle ?? 24;
  const prev = freshEntry || draft[segment].length >= 2 ? '' : draft[segment];
  const nextText = `${prev}${digit}`.slice(0, 2);
  const autoCap = segment === 'hour' ? (hourCycle === 12 ? 2 : 3) : 6;
  const advance = nextText.length >= 2 || (nextText.length === 1 && Number(digit) >= autoCap);
  const padded = advance && nextText.length === 1 ? nextText.padStart(2, '0') : nextText;
  return {
    draft: { ...draft, [segment]: padded },
    advance,
  };
}
