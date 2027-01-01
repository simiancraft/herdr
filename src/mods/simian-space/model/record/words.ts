/**
 * The words of one agent's record. A value that is not known is said to be unknown.
 * Imports ONLY from `model/`.
 */

import { formatTokens } from '../format/agent.ts';
import { formatCountNoun } from '../format/grammar.ts';
import { formatClock } from '../format/time.ts';
import { HOUR_MS } from '../system/day.ts';
import {
  compareResets,
  medianOf,
  medianResets,
  type Others,
  type RateComparison,
  upperMiddleOf,
} from './comparison.ts';
import type { ContextRecord, ResetRate } from './context-record.ts';
import { hourOf } from './hours.ts';
import {
  type RecordStretch,
  type RecordWindow,
  restedMs,
  WEEKDAY_SPAN_MS,
  WEEKDAYS,
  WINDOW_MS,
} from './record-window.ts';
import { type TokenCount, type TokenKind, type TokenSeries, tokensAt } from './token-record.ts';
import { type WorkPullRequest, type WorkRecord, workAt } from './work-record.ts';

const DAY_MS = 86_400_000;
const MINUTE_MS = 60_000;
/** So many pull requests and issues of one hour are written out. */
const NAMED_ITEMS = 4;

const KIND_WORD: Readonly<Record<TokenKind, string>> = {
  written: 'written',
  new: 'new read',
  cache: 'read from the cache',
};

/** Puts the end of a record that is no longer read before what is said of its last hours. */
export function withEnd({ until }: RecordStretch, text: string): string {
  return until === null ? text : `Known until ${until} · ${text}`;
}

/**
 * What a number of the whole record counts: " in this record" where the session began before it,
 * and " in the whole session" while only a part is shown.
 */
export function describeScope(
  { beganEarlier }: RecordStretch,
  window: RecordWindow | null,
): string {
  if (beganEarlier) return ' in this record';
  return window !== null && window.kind !== 'whole' ? ' in the whole session' : '';
}

/**
 * "Reset about every 65 min, 53 resets", without a rate where there is none. Nothing more is
 * promised of a record that is over.
 */
export function describeResets(resets: ResetRate, scope = '', isOver = false): string {
  const yet = isOver ? '' : ' yet';
  if (resets.count === 0) return `No reset${scope === '' ? yet : scope}`;
  const count = countResets(resets, scope);
  return resets.everyMs === null
    ? `${count}, no rate${yet}`
    : `Reset about every ${formatEvery(resets.everyMs)}, ${count}`;
}

/**
 * How often an agent is reset, and how that compares with the others, in two lines: the finding
 * ("Reset about every 34 min, about 10 times as often as 2 others") and what stands behind it.
 * `tip` has the median that was compared with.
 */
export function describeResetFinding(
  resets: ResetRate,
  others: Others<ResetRate>,
  scope = '',
  isOver = false,
): { readonly finding: string; readonly rest: string; readonly tip: string | null } {
  const comparison = compareResets(resets, others);
  const beside = describeOtherResets(others);
  if (comparison === null || resets.everyMs === null) {
    return { finding: describeResets(resets, scope, isOver), rest: beside, tip: null };
  }
  const than = describeComparison(comparison, countOthers(others));
  return {
    finding: `Reset about every ${formatEvery(resets.everyMs)}, ${than}`,
    rest: countResets(resets, scope),
    tip: beside,
  };
}

/**
 * The resets of the others beside it: "Median of 4 others: about every 3.1 h". Says so
 * when there is nobody, or nothing, to compare with.
 */
export function describeOtherResets(others: Others<ResetRate>): string {
  const median = medianResets(others.values);
  if (median === null) return describeNoOthers(others);
  if (others.values.length === 1) return `${countOthers(others)}, too few to compare with`;
  const name = nameOthers(others);
  switch (median.kind) {
    case 'every':
      return `${name}: about every ${formatEvery(median.everyMs)}`;
    case 'few':
      return `${name}: fewer than 2 resets`;
    case 'none':
      return `${name}: no reset`;
  }
}

/** Why a chart of the context is empty; older values go with the resets that are no longer kept. */
export function describeNoValue({ points, resets }: ContextRecord, { toMs }: RecordWindow): string {
  const isBefore = toMs <= (points[0]?.x ?? Number.NEGATIVE_INFINITY);
  return resets.atLeast && isBefore ? 'Older context is not kept.' : 'No value in these hours.';
}

/** What the agent did in the hour a time lies in. */
export function describeTokenHour(
  stretch: RecordStretch,
  kind: TokenKind,
  series: TokenSeries,
  atMs: number,
): string {
  const own = tokensAt(series, atMs);
  const isRunning = own === null && hourOf(atMs).fromMs === hourOf(stretch.toMs).fromMs;
  const count = isRunning ? series.running : own;
  const end = stretch.until === null ? ' so far' : ` until ${formatClock(stretch.toMs)}`;
  const value =
    count === null
      ? 'no value'
      : `${formatCount(count)} ${KIND_WORD[kind]}${isRunning ? end : ''}${ofHelpers(count)}`;
  return `${formatHour(stretch, atMs)}: ${value}`;
}

/**
 * The same hour of the others: "Median of 4 others: 12k". Null when none of them has a value. A
 * number up to the upper of the two middle ones that may be too low makes the median one that may
 * be too low.
 */
export function describeOtherTokens(others: Others<TokenSeries>, atMs: number): string | null {
  const values = others.values.flatMap((other) => tokensAt(other, atMs) ?? []);
  const median = medianOf(values.map(({ value }) => value));
  if (median === null) return null;
  const upper = upperMiddleOf(values.map(({ value }) => value)) ?? median;
  const atLeast = values.some((other) => other.atLeast && other.value <= upper);
  const middle = formatCount({ value: Math.round(median), atLeast });
  return `${nameOthers({ ...others, values })}: ${middle}`;
}

/** The last hour of a record when it is not over, which the line leaves out; '' without one. */
export function describeRunning(stretch: RecordStretch, { running }: TokenSeries): string {
  const { toMs, until } = stretch;
  if (until === null) {
    return running === null
      ? 'This hour is not over'
      : `This hour so far: ${formatCount(running)}${ofHelpers(running)}`;
  }
  return running === null
    ? ''
    : `${formatCount(running)} since ${formatClock(hourOf(toMs).fromMs)}${ofHelpers(running)}`;
}

/** ", 3k of them by helpers", or nothing where they had no part in it. */
export function ofHelpers({ helpers, atLeast }: TokenCount): string {
  return helpers > 0 ? `, ${formatCount({ value: helpers, atLeast })} of them by helpers` : '';
}

/** "≥" stands before a number that may be too low. */
export function formatCount({ value, atLeast }: Pick<TokenCount, 'value' | 'atLeast'>): string {
  return `${atLeast ? '≥' : ''}${formatTokens(value)}`;
}

/**
 * What came of the hour a time lies in. Where the words for all of it do not fit, fewer are named,
 * and the number of the others stands at the end: no name or outcome is ever cut. A repository is
 * named once, with the first that belongs to it.
 */
export function describeWorkHour(
  stretch: RecordStretch,
  work: WorkRecord,
  atMs: number,
  fits: (text: string) => boolean = () => true,
): string {
  const { pulls, issues } = workAt(work, atMs);
  const named = new Set(pulls.flatMap((pull) => pull.closed));
  const shorten = nameShortener();
  const items = [
    ...pulls.map((pull) => describePull(stretch, pull, atMs, shorten)),
    ...issues.flatMap(({ name }) => (named.has(name) ? [] : [`${shorten(name)} closed`])),
  ];
  const textOf = (count: number): string => {
    const more = items.length > count ? [`${items.length - count} more`] : [];
    return `${formatHour(stretch, atMs)}: ${[...items.slice(0, count), ...more].join(' · ')}`;
  };
  if (items.length === 0) return `${formatHour(stretch, atMs)}: no pull request`;
  let shown = Math.min(items.length, NAMED_ITEMS);
  while (shown > 1 && !fits(textOf(shown))) shown -= 1;
  return textOf(shown);
}

/** How many pull requests were merged: "at least" while some are not known. */
export function describeMerged({ counts, elsewhere, atLeast }: WorkRecord): string {
  const unsure = atLeast || elsewhere > 0 || counts['not-known'] > 0;
  if (unsure && counts.merged === 0) return 'no pull request known as merged';
  return `${unsure ? 'at least ' : ''}${formatCountNoun(counts.merged, 'pull request', 'pull requests')} merged`;
}

/** Those in repositories this window does not know; they have no mark. */
export function describeElsewhere({ pulls, elsewhere }: WorkRecord): string {
  return pulls.length > 0
    ? `${elsewhere} more in other repositories`
    : `${formatCountNoun(elsewhere, 'pull request', 'pull requests')} in other repositories`;
}

/** Why the numbers may be too low, and what has no mark for want of a time. */
export function describeUnmarked({ atLeast, issueCount, issues }: WorkRecord): string {
  const untimed = issueCount - issues.length;
  return [
    ...(untimed > 0
      ? [`${formatCountNoun(untimed, 'closed issue', 'closed issues')} without a time`]
      : []),
    ...(atLeast ? ['Older pull requests may be missing'] : []),
  ].join(' · ');
}

/** One value of the context line, in percent where the size of the context is known. */
export function formatContext(record: Pick<ContextRecord, 'limit'>, value: number): string {
  return record.limit === null ? formatTokens(value) : `${Math.round(value)}%`;
}

/** A time in a record: the clock alone within one day, else with the weekday or the date. */
export function formatMoment(atMs: number, fromMs: number, toMs: number): string {
  const clock = formatClock(atMs);
  const day = new Date(atMs);
  if (toMs - fromMs <= DAY_MS) return clock;
  return toMs - fromMs <= WEEKDAY_SPAN_MS
    ? `${WEEKDAYS[day.getDay()] ?? ''} ${clock}`
    : `${day.getMonth() + 1}/${day.getDate()} ${clock}`;
}

/** Which hours of a record are shown, and that the agent has rested ever since, when it has. */
export function describeWindow(stretch: RecordStretch, window: RecordWindow): string {
  const hours = `${WINDOW_MS / HOUR_MS} of ${Math.round((stretch.toMs - stretch.fromMs) / HOUR_MS)} h`;
  const rested = restedMs(stretch);
  // Whether it still rests is not known where the record has ended.
  const rests =
    stretch.until === null && rested >= WINDOW_MS && window.toMs >= stretch.activeUntilMs;
  const why = rests ? `No activity for ${formatEvery(rested)} · ` : '';
  if (window.kind === 'latest') return `${why}Last ${hours}`;
  const range = formatRange(stretch, window.fromMs, window.toMs);
  return rests ? `${why}${range}` : `${range} · ${hours}`;
}

/** "Tue 05:40 to 17:40", with the second day where it is another one. */
export function formatRange(stretch: RecordStretch, fromMs: number, toMs: number): string {
  const end =
    new Date(fromMs).getDate() === new Date(toMs).getDate()
      ? formatClock(toMs)
      : formatMoment(toMs, stretch.fromMs, stretch.toMs);
  return `${formatMoment(fromMs, stretch.fromMs, stretch.toMs)} to ${end}`;
}

/** "Tue 14:00 to 15:00", the hour a time lies in. */
function formatHour(stretch: RecordStretch, atMs: number): string {
  const { fromMs, toMs } = hourOf(atMs);
  return formatRange(stretch, fromMs, toMs);
}

// "app#12", then "#13" for the next one of the same repository.
function nameShortener(): (name: string) => string {
  let last = '';
  return (name) => {
    const at = name.indexOf('#');
    const repository = name.slice(0, Math.max(0, at));
    const short = at > 0 && repository === last ? name.slice(at) : name;
    last = repository;
    return short;
  };
}

function describePull(
  stretch: RecordStretch,
  { name: fullName, outcome, closed }: WorkPullRequest,
  hourMs: number,
  shorten: (name: string) => string,
): string {
  const name = shorten(fullName);
  // The day stands before the hour already.
  const moment = (atMs: number): string =>
    hourOf(atMs).fromMs === hourOf(hourMs).fromMs
      ? formatClock(atMs)
      : formatMoment(atMs, stretch.fromMs, stretch.toMs);
  switch (outcome.kind) {
    case 'merged': {
      const issues = closed.length > 0 ? `, closed ${closed.map(shorten).join(', ')}` : '';
      return `${name} merged ${moment(outcome.atMs)}${issues}`;
    }
    case 'not-merged':
      return `${name} not merged at ${moment(outcome.asOfMs)}`;
    case 'not-known':
      return `${name}, outcome not known`;
  }
}

function describeNoOthers({ count, reading }: Others<unknown>): string {
  if (count === 0) return 'No others to compare with';
  return reading > 0
    ? `Reading the records of ${formatCountNoun(reading, 'other', 'others')}`
    : `${formatCountNoun(count, 'other', 'others')}, no record to compare with`;
}

// Always with the number of others the value is taken from, and of those left out.
function nameOthers({ count, values }: Others<unknown>): string {
  const others = countOthers({ count, values });
  return values.length > 1 ? `Median of ${others}` : others;
}

function countOthers({ count, values }: Pick<Others<unknown>, 'count' | 'values'>): string {
  const of = values.length < count ? `${values.length} of ` : '';
  return `${of}${formatCountNoun(count, 'other', 'others')}`;
}

function countResets({ count, atLeast }: ResetRate, scope: string): string {
  return `${atLeast ? 'at least ' : ''}${formatCountNoun(count, 'reset', 'resets')}${scope}`;
}

// Whoever is reset more often stands first, so that no sentence needs "times less often".
function describeComparison({ kind, times }: RateComparison, others: string): string {
  const rounded = times < 3 ? times.toFixed(1).replace(/\.0$/, '') : `${Math.round(times)}`;
  const often = rounded === '2' ? 'twice as often' : `${rounded} times as often`;
  switch (kind) {
    case 'more-often':
      return `about ${often} as ${others}`;
    case 'about-as-often':
      return `about as often as ${others}`;
    case 'less-often':
      return `${others} about ${often}`;
  }
}

function formatEvery(ms: number): string {
  const minutes = Math.max(1, Math.round(ms / MINUTE_MS));
  if (minutes < 120) return `${minutes} min`;
  const hours = ms / (60 * MINUTE_MS);
  return `${hours < 10 ? hours.toFixed(1).replace(/\.0$/, '') : Math.round(hours)} h`;
}
