/**
 * Pure factory lanes for Activity: each merged pull request and closed issue at the time GitHub
 * reported, also inside a time in which agents were not observed. When the times are not known
 * the lane says so and carries the daily counts; nothing is drawn without a time.
 * Imports ONLY from `model/`.
 */

import { formatLocalDateKey } from '../history/time.ts';
import type { RepositoryActivity } from '../types.ts';
import { momentsInWindow } from './moments.ts';
import type {
  ActivityFactoryInput,
  FactoryDayCount,
  FactoryLane,
  FactoryMoment,
  FactoryTimes,
} from './types.ts';

const ACTIVITY_DAYS = 14;

type FactoryKnowledge =
  | { readonly kind: 'not-read' }
  | { readonly kind: 'times-not-kept'; readonly activity: RepositoryActivity }
  | {
      readonly kind: 'times';
      readonly readAtMs: number;
      /** Every kept moment, oldest first. */
      readonly moments: readonly FactoryMoment[];
      readonly olderLeftOut: boolean;
      /** Start of the searched days (local midnight 13 days before the read). */
      readonly searchFromMs: number;
    };

export interface FactorySource {
  readonly key: string;
  readonly factoryId: string;
  readonly name: string;
  readonly knowledge: FactoryKnowledge;
}

/** Reads what each factory's last repository read knows, keyed for evidence. */
export function collectFactorySources(
  factories: readonly ActivityFactoryInput[],
): readonly FactorySource[] {
  return factories.map((factory) => {
    const key = `factory:${factory.id}`;
    return {
      key,
      factoryId: factory.id,
      name: factory.name,
      knowledge: readKnowledge(key, factory.repositoryActivity ?? null),
    };
  });
}

/** The lane of `[fromMs, toMs]` for one factory. */
export function buildFactoryLane(source: FactorySource, fromMs: number, toMs: number): FactoryLane {
  return {
    key: source.key,
    factoryId: source.factoryId,
    name: source.name,
    times: laneTimes(source.knowledge, fromMs, toMs),
  };
}

/**
 * True when moments from `fromMs` on may be missing from the kept list: older ones were left
 * out of the read, or the window starts before the searched days.
 */
export function timesMayMissFrom(
  knowledge: Extract<FactoryKnowledge, { kind: 'times' }>,
  fromMs: number,
): boolean {
  if (fromMs < knowledge.searchFromMs) return true;
  if (!knowledge.olderLeftOut) return false;
  const oldest = knowledge.moments[0];
  return oldest === undefined || oldest.atMs >= fromMs;
}

function readKnowledge(key: string, activity: RepositoryActivity | null): FactoryKnowledge {
  if (activity === null) return { kind: 'not-read' };
  if (activity.moments === undefined) return { kind: 'times-not-kept', activity };
  const moments: FactoryMoment[] = [];
  const seen = new Set<string>();
  for (const item of activity.moments.items) {
    const kind = item.kind === 'merged-pull-request' ? 'pr' : 'issue';
    const momentKey = `${key}/${kind}/${item.repository}#${item.number}@${item.atMs}`;
    if (seen.has(momentKey)) continue;
    seen.add(momentKey);
    moments.push({ key: momentKey, ...item });
  }
  moments.sort((a, b) => a.atMs - b.atMs);
  return {
    kind: 'times',
    readAtMs: activity.readAt,
    moments,
    olderLeftOut: activity.moments.olderLeftOut,
    searchFromMs: localDayStart(activity.readAt, 1 - ACTIVITY_DAYS),
  };
}

function laneTimes(knowledge: FactoryKnowledge, fromMs: number, toMs: number): FactoryTimes {
  switch (knowledge.kind) {
    case 'not-read':
      return { known: false, reason: 'not-read' };
    case 'times-not-kept':
      return {
        known: false,
        reason: 'times-not-kept',
        readAtMs: knowledge.activity.readAt,
        days: dailyCounts(knowledge.activity, fromMs, toMs),
      };
    case 'times':
      return {
        known: true,
        readAtMs: knowledge.readAtMs,
        moments: momentsInWindow(knowledge.moments, fromMs, toMs),
        atLeast: timesMayMissFrom(knowledge, fromMs),
      };
  }
}

// The same days the repository read counts: 14 local days ending on the day of the read.
function dailyCounts(
  activity: RepositoryActivity,
  fromMs: number,
  toMs: number,
): FactoryDayCount[] {
  const out: FactoryDayCount[] = [];
  for (let i = 0; i < ACTIVITY_DAYS; i += 1) {
    const dayStartMs = localDayStart(activity.readAt, i + 1 - ACTIVITY_DAYS);
    const nextDayMs = localDayStart(activity.readAt, i + 2 - ACTIVITY_DAYS);
    if (dayStartMs >= toMs || nextDayMs <= fromMs) continue;
    out.push({
      dayStartMs,
      date: formatLocalDateKey(dayStartMs),
      merged: activity.merged[i] ?? 0,
      closed: activity.closed[i] ?? 0,
    });
  }
  return out;
}

function localDayStart(atMs: number, dayOffset: number): number {
  const date = new Date(atMs);
  date.setHours(0, 0, 0, 0);
  date.setDate(date.getDate() + dayOffset);
  return date.getTime();
}
