/**
 * Pure wording for Activity: how long, since when, what a tile counted and over which time, and
 * why something is not known. A number that may be too low says "at least"; a number that is not
 * known is a reason in words, never a zero. Imports ONLY from `model/`.
 */

import type {
  ActivityEntry,
  ActivityPeriod,
  ActivityRange,
  ActivityTiles,
  ActivityUnobservedReason,
  AgentLane,
  AgentStretch,
  FactoryLane,
  FactoryMoment,
  FinishedTurnsTile,
  NeedsYouTile,
  RepositoryTile,
} from '../activity/types.ts';
import { formatLocalDateKey, localDayBounds } from '../history/time.ts';
import { agentStatusLabel } from '../mode.ts';
import { formatCountNoun } from './grammar.ts';
import { formatClock } from './time.ts';

export type ActivityTileKind = 'needs-you' | 'finished-turns' | 'merged' | 'closed';

export interface ActivityTileText {
  readonly kind: ActivityTileKind;
  readonly title: string;
  /** Set when the number is only a lower bound. */
  readonly atLeast: boolean;
  /** The number, or the reason there is none (then `noun` is empty). */
  readonly headline: string;
  readonly noun: string;
  /** For a narrow tile. */
  readonly shortNoun?: string;
  readonly detail: string;
  /** Which time the tile covers. */
  readonly period: string;
  /** The whole statement in one sentence or two. */
  readonly tooltip: string;
}

export interface ActivityTailText {
  readonly value: string;
  readonly detail: string;
  /** For one short line, where value and detail together would be cut off. */
  readonly short?: string;
}

export interface ActivitySinceText {
  readonly title: string;
  readonly text: string;
}

const MINUTE_MS = 60_000;
const HOUR_MIN = 60;
const DAY_MIN = 24 * HOUR_MIN;
/** After a read of GitHub older than this, more may have merged: the tile says "at least". */
const OLD_READ_MS = 10 * MINUTE_MS;
const MONTHS = 'Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split(' ');

const RANGE_WORDS: Record<ActivityRange, string> = {
  '1h': 'last hour',
  '24h': 'last 24 hours',
  '14d': 'last 14 days',
};

const UNOBSERVED_WORDS: Record<ActivityUnobservedReason, string> = {
  'not-recording': 'Not observed: Simian Space was not open',
  gone: 'Not there',
  'not-seen': 'Not there, or not reported',
  'state-unknown': 'Not observed: Herdr did not report a state',
};

/** `18 min`, `9 h 15 min`, `3 d 4 h`. */
export function formatTimeSpan(ms: number): string {
  const minutes = Math.max(0, Math.floor(ms / MINUTE_MS));
  if (minutes === 0) return 'under 1 min';
  if (minutes < HOUR_MIN) return `${minutes} min`;
  if (minutes < DAY_MIN) return joinUnits(minutes, HOUR_MIN, 'h', 'min');
  return joinUnits(Math.floor(minutes / HOUR_MIN), 24, 'd', 'h');
}

/** `Today`, `Yesterday`, or the date. */
export function formatActivityDay(atMs: number, nowMs: number): string {
  const date = formatLocalDateKey(atMs);
  if (date === formatLocalDateKey(nowMs)) return 'Today';
  const today = localDayBounds(formatLocalDateKey(nowMs));
  if (today !== null && date === formatLocalDateKey(today.startMs - 1)) return 'Yesterday';
  const day = new Date(atMs);
  return `${MONTHS[day.getMonth()] ?? ''} ${day.getDate()}`;
}

/** `Yesterday 22:15`; today's times are the clock alone. */
export function formatActivityTime(atMs: number, nowMs: number): string {
  const day = formatActivityDay(atMs, nowMs);
  return day === 'Today' ? formatClock(atMs) : `${day} ${formatClock(atMs)}`;
}

/** `Yesterday 22:15 to 05:10`: the second day is named only when it is another one. */
export function formatActivityWindow(fromMs: number, toMs: number, nowMs: number): string {
  const from = formatActivityTime(fromMs, nowMs);
  if (fromMs === toMs) return from;
  const sameDay = formatLocalDateKey(fromMs) === formatLocalDateKey(toMs);
  return `${from} to ${sameDay ? formatClock(toMs) : formatActivityTime(toMs, nowMs)}`;
}

/** The first line: since when the numbers count. */
export function formatActivitySince(period: ActivityPeriod, nowMs: number): ActivitySinceText {
  if (period.kind === 'range') {
    return {
      title: 'First visit',
      text: `No earlier visit is stored, so the numbers cover the ${RANGE_WORDS[period.range]}.`,
    };
  }
  const day = formatActivityDay(period.fromMs, nowMs);
  const word = day === 'Today' || day === 'Yesterday' ? day.toLowerCase() : day;
  return {
    title: 'While you were away',
    text: `Since ${word} at ${formatClock(period.fromMs)} · ${formatTimeSpan(nowMs - period.fromMs)}`,
  };
}

export function formatActivityTiles(
  tiles: ActivityTiles,
  labelOf: (laneKey: string) => string,
  nowMs: number,
): readonly ActivityTileText[] {
  return [
    needsYouText(tiles.needsYou, labelOf),
    finishedTurnsText(tiles.finishedTurns, nowMs),
    repositoryText(tiles.merged, nowMs),
    repositoryText(tiles.closed, nowMs),
  ];
}

/** What stands beside an agent's lane: how long it waits, or its finished turns and state. */
export function formatAgentTail(lane: AgentLane): ActivityTailText {
  const { now, finishedTurns } = lane;
  if (now.present && now.waiting !== null) {
    return now.waiting.startKnown
      ? { value: formatTimeSpan(now.waiting.forMs), detail: 'needs you' }
      : { value: 'needs you', detail: 'start not reported', short: 'needs you' };
  }
  const state = now.present ? agentStatusLabel(now.status).toLowerCase() : 'ended';
  if (!finishedTurns.known) {
    return { value: 'not observed', detail: state, short: 'not observed' };
  }
  const { count, atLeast } = finishedTurns;
  if (atLeast && count === 0) {
    return { value: 'no turn seen', detail: state, short: 'no turn seen' };
  }
  const value = formatCountNoun(count, 'turn', 'turns');
  if (!atLeast) return { value, detail: state };
  return { value, detail: `at least · ${state}`, short: `at least ${value}` };
}

/** The button under the open lanes: how many are folded away, and how many of those are there. */
export function formatMoreLanes(
  hidden: number,
  hiddenPresent: number,
): { readonly label: string; readonly tooltip: string } {
  if (hidden === 0) {
    return {
      label: 'Show fewer',
      tooltip: 'Show the first six agents, and any other that needs you or has chosen marks',
    };
  }
  const more = `+ ${hidden} more`;
  if (hiddenPresent === 0) {
    return { label: more, tooltip: 'Show every agent of this time; the hidden ones have ended' };
  }
  return {
    label: `${more} · ${hiddenPresent} still there`,
    tooltip: `Show every agent of this time; ${hiddenPresent} of the ${hidden} hidden ones ${hiddenPresent === 1 ? 'has' : 'have'} not ended`,
  };
}

/** What stands beside a factory's lane: its merges, or why they are not known. */
export function formatFactoryTail(
  lane: FactoryLane,
  shown: { readonly fromMs: number; readonly toMs: number },
): ActivityTailText {
  const { times } = lane;
  const nowMs = shown.toMs;
  if (!times.known) {
    return { value: 'not known', detail: factoryReason(times.reason), short: 'not known' };
  }
  if (times.readAtMs <= shown.fromMs) {
    return { value: 'not known', detail: readAt(times.readAtMs, nowMs), short: 'not known' };
  }
  const merged = times.moments.filter((moment) => moment.kind === 'merged-pull-request');
  const counted = merged.length > 0 ? merged : times.moments;
  const latest = counted.at(-1);
  if (latest === undefined) {
    const none = times.atLeast ? 'none known' : 'no merge';
    return { value: none, detail: readAt(times.readAtMs, nowMs), short: none };
  }
  const value = `${counted.length} ${merged.length > 0 ? 'merged' : 'closed'}`;
  const at = shortTime(latest.atMs, nowMs);
  if (!times.atLeast) return { value, detail: `latest ${at}`, short: `${value} · ${at}` };
  return { value, detail: `at least · ${at}`, short: `at least ${value}` };
}

/** Why a factory's lane has no moments, for the lane's reading. */
export function formatFactoryGap(
  reason: 'not-read' | 'times-not-kept' | 'left-out' | 'after-read',
): string {
  switch (reason) {
    case 'left-out':
      return 'Not known: older merges were left out of the read';
    case 'not-read':
      return 'Not known: GitHub was not read yet';
    case 'times-not-kept':
      return 'Not known: the last read kept no times';
    case 'after-read':
      return 'Not known yet: after the last read of GitHub';
  }
}

export function formatStretchState(stretch: AgentStretch): string {
  if (stretch.state === 'unobserved') return UNOBSERVED_WORDS[stretch.reason];
  switch (stretch.state) {
    case 'working':
      return 'Working';
    case 'waiting':
      return 'Needs you';
    case 'idle':
      return stretch.status === 'error' ? 'Failed' : 'Idle';
  }
}

export function formatRepositoryMoment(
  moment: Pick<FactoryMoment, 'kind' | 'number' | 'title'>,
): string {
  const word = moment.kind === 'merged-pull-request' ? 'Merged' : 'Closed';
  return `${word} #${moment.number} · ${moment.title}`;
}

/** What one or more marks under the pointer stand for, and when. */
export function formatMarks(
  marks: readonly { readonly label: string; readonly atMs: number }[],
  noun: 'turns finished' | 'merged or closed',
  nowMs: number,
): string {
  const first = marks[0];
  const last = marks.at(-1);
  if (first === undefined || last === undefined) return '';
  if (marks.length === 1) return `${first.label} · ${formatActivityTime(first.atMs, nowMs)}`;
  return `${marks.length} ${noun} · ${formatActivityWindow(first.atMs, last.atMs, nowMs)}`;
}

export function formatTurnMoment(source: 'observed' | 'read-afterwards'): string {
  return source === 'observed' ? 'Turn finished' : 'Turn finished, read afterwards';
}

/** The state, from when to when, and how long. */
export function formatStretchReading(
  stretch: { readonly label: string; readonly fromMs: number; readonly toMs: number },
  nowMs: number,
): string {
  const { label, fromMs, toMs } = stretch;
  const until = toMs >= nowMs ? 'now' : null;
  const from = formatActivityTime(fromMs, nowMs);
  const window = until === null ? formatActivityWindow(fromMs, toMs, nowMs) : `${from} to now`;
  return `${label} · ${window} · ${formatTimeSpan(toMs - fromMs)}`;
}

/** The statement of one entry; `count` is how many of its turns are shown. */
export function formatEntryText(entry: ActivityEntry, count: number, nowMs: number): string {
  switch (entry.kind) {
    case 'request': {
      const since = entry.waitingSinceMs;
      const wait = since === null ? 'start not reported' : formatTimeSpan(nowMs - since);
      return `${entry.text ?? 'Needs you'} · ${wait}`;
    }
    case 'turns': {
      const between = `between ${formatClock(entry.hourStartMs)} and ${formatClock(entry.atMs)}`;
      const turns = `${formatCountNoun(count, 'turn', 'turns')} finished${count > 1 ? ` ${between}` : ''}`;
      return entry.readAfterwards ? `${turns} · read afterwards` : turns;
    }
    case 'merged-pull-request':
    case 'closed-issue':
      return formatRepositoryMoment(entry);
  }
}

function joinUnits(amount: number, per: number, large: string, small: string): string {
  const rest = amount % per;
  const head = `${Math.floor(amount / per)} ${large}`;
  return rest === 0 ? head : `${head} ${rest} ${small}`;
}

function periodWords(period: ActivityPeriod, nowMs: number): string {
  if (period.kind === 'since') return `since ${timeInSentence(period.fromMs, nowMs)}`;
  return RANGE_WORDS[period.range];
}

function timeInSentence(atMs: number, nowMs: number): string {
  return formatActivityTime(atMs, nowMs).replace('Yesterday', 'yesterday');
}

function sentence(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

function needsYouText(tile: NeedsYouTile, labelOf: (laneKey: string) => string): ActivityTileText {
  const { count } = tile.agents;
  const { longestWait } = tile;
  let detail: string;
  if (longestWait.known) {
    detail = `${labelOf(longestWait.laneKey)} · ${formatTimeSpan(longestWait.forMs)}`;
  } else {
    detail = longestWait.reason === 'nobody-waiting' ? 'Nobody needs you' : 'Start not reported';
  }
  return {
    kind: 'needs-you',
    title: 'Needs you',
    atLeast: false,
    headline: String(count),
    noun: count === 1 ? 'agent' : 'agents',
    detail,
    period: 'Now',
    tooltip:
      count === 0 ? 'No agent needs you now.' : `Open the request that waits longest: ${detail}.`,
  };
}

function finishedTurnsText(tile: FinishedTurnsTile, nowMs: number): ActivityTileText {
  const covers = periodWords(tile.period, nowMs);
  const shared = {
    kind: 'finished-turns',
    title: 'Turns finished',
    period: sentence(covers),
  } as const;
  const { data } = tile;
  if (!data.known) {
    return {
      ...shared,
      atLeast: false,
      headline: 'Not observed',
      noun: '',
      detail: 'Simian Space was not open',
      tooltip: `Nothing was recorded or read afterwards for this time (${covers}).`,
    };
  }
  const { count } = data.turns;
  const observed = observedWords(data.coverage, data.atLeast);
  const agents = formatCountNoun(data.agents.count, 'agent', 'agents');
  const ended = data.ended.count > 0 ? ` · ${data.ended.count} ended` : '';
  const read = data.readAfterwards.count;
  const readWords =
    read > 0 ? ` ${formatCountNoun(read, 'turn was', 'turns were')} read afterwards.` : '';
  if (data.atLeast && count === 0) {
    return {
      ...shared,
      atLeast: false,
      headline: 'None seen',
      noun: '',
      detail: observed,
      tooltip: `No finished turn was seen (${covers}). ${observed}.`,
    };
  }
  return {
    ...shared,
    atLeast: data.atLeast,
    headline: String(count),
    noun: count === 1 ? 'turn' : 'turns',
    detail: count === 0 ? 'No agent finished one' : `${agents}${ended}`,
    tooltip: `Show the finished turns (${covers}). ${observed}.${readWords}`,
  };
}

function observedWords(coverage: AgentLane['coverage'], isAnyAgentMissed: boolean): string {
  switch (coverage.coverage) {
    case 'none':
      return 'None of this time was observed';
    case 'part':
      return `${observedPercent(coverage.observedShare)} of this time was observed`;
    case 'full':
      return isAnyAgentMissed ? 'Not everything was observed' : 'All of this time was observed';
  }
}

// Part of a time is never all of it and never none of it, however it rounds.
function observedPercent(share: number): string {
  const percent = Math.round(share * 100);
  if (percent < 1) return 'Under 1%';
  return `${Math.min(99, percent)}%`;
}

function repositoryText(tile: RepositoryTile, nowMs: number): ActivityTileText {
  const merged = tile.kind === 'merged';
  const covers = periodWords(tile.period, nowMs);
  const shared = {
    kind: tile.kind,
    title: merged ? 'Merged' : 'Closed',
    period: sentence(covers),
  } as const;
  const { data } = tile;
  if (!data.known) {
    const none = data.reason === 'no-factories';
    return {
      ...shared,
      atLeast: false,
      headline: none ? 'No factories' : 'Not known yet',
      noun: '',
      detail: none ? 'Add one in Settings' : 'GitHub was not read yet',
      tooltip: none
        ? 'Add a factory in Settings to see what merged and closed.'
        : 'Open Factories to read GitHub; the times come with that read.',
    };
  }
  const { count } = data.items;
  const unread = data.factoriesWithoutTimes.count;
  const oldRead = nowMs - data.knownUntilMs > OLD_READ_MS;
  const readWords = `GitHub read up to ${timeInSentence(data.knownUntilMs, nowMs)}.`;
  const unreadWords =
    unread > 0 ? ` ${formatCountNoun(unread, 'factory has', 'factories have')} no times yet.` : '';
  const things = merged ? 'merged pull requests' : 'closed issues';
  const details = [
    count > 0 ? formatCountNoun(data.factories.count, 'factory', 'factories') : null,
    unread > 0 ? `${unread} not read` : null,
    oldRead ? readAt(data.knownUntilMs, nowMs) : null,
  ].filter((word): word is string => word !== null);
  const atLeast = data.atLeast || oldRead;
  const noneKnown = count === 0 && atLeast;
  const nouns = merged ? ['pull request', 'pull requests'] : ['issue', 'issues'];
  return {
    ...shared,
    atLeast: atLeast && count > 0,
    headline: noneKnown ? 'None known' : String(count),
    noun: noneKnown ? '' : (nouns[count === 1 ? 0 : 1] ?? ''),
    ...(merged && !noneKnown ? { shortNoun: count === 1 ? 'PR' : 'PRs' } : {}),
    detail: details.slice(0, 2).join(' · ') || 'All factories read',
    tooltip: `Show the ${things} (${covers}). ${readWords}${unreadWords}`,
  };
}

function readAt(atMs: number, nowMs: number): string {
  return `read ${timeInSentence(atMs, nowMs)}`;
}

function factoryReason(reason: 'not-read' | 'times-not-kept'): string {
  return reason === 'not-read' ? 'not read yet' : 'no times kept';
}

/** `10:42` for today, else only the day: it stands where little space is left. */
function shortTime(atMs: number, nowMs: number): string {
  const day = formatActivityDay(atMs, nowMs);
  if (day === 'Today') return formatClock(atMs);
  return day === 'Yesterday' ? 'yesterday' : day;
}
