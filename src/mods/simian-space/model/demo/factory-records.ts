/**
 * Invented records for the demo factories: of different ages, one young, one that overtakes
 * another, and one whose reading is paused. The same hour always gives the same records.
 */

import type { FactoryRecordState } from '../factory/record-progress.ts';
import type { FactoryRecord, IssueTimes, PullRequestTimes } from '../factory/score.ts';

interface DemoLife {
  readonly ageDays: number;
  /** Merges a day at the start and at the end. */
  readonly pace: readonly [number, number];
  /** Days, counted from birth, in which nothing happened. */
  readonly rest?: readonly [number, number];
  readonly paused?: boolean;
}

const LIVES: ReadonlyMap<string, DemoLife> = new Map([
  ['fac-nebula', { ageDays: 210, pace: [0.5, 3.4] }],
  ['ember-kiln', { ageDays: 14, pace: [8, 5] }],
  ['tidal-archive', { ageDays: 900, pace: [0.3, 0.2] }],
  ['zephyr-foundry', { ageDays: 145, pace: [0.6, 0.8], paused: true }],
  ['solstice-array', { ageDays: 175, pace: [1.9, 0.2], rest: [96, 110] }],
]);
const OTHER: DemoLife = { ageDays: 60, pace: [1, 1] };

const DAY_MS = 86_400_000;
const HOUR_MS = 3_600_000;

let kept: { readonly hour: number; readonly states: Map<string, FactoryRecordState> } | null = null;

/** Returns the record state of a demo factory. */
export function demoRecordState(
  factoryId: string,
  repository: string,
  nowMs: number,
): FactoryRecordState {
  const hour = Math.floor(nowMs / HOUR_MS);
  if (kept?.hour !== hour) kept = { hour, states: new Map() };
  let state = kept.states.get(factoryId);
  if (state === undefined) {
    const life = LIVES.get(factoryId) ?? OTHER;
    const record = demoRecord(factoryId, repository, life, hour * HOUR_MS);
    const shared = { record, completeFromMs: null };
    state = life.paused
      ? { kind: 'paused', ...shared, untilMs: (hour + 1) * HOUR_MS, reason: 'rate-limit' }
      : { kind: 'ready', ...shared, readAtMs: record.readAtMs };
    kept.states.set(factoryId, state);
  }
  return state;
}

function demoRecord(
  factoryId: string,
  repository: string,
  life: DemoLife,
  readAtMs: number,
): FactoryRecord {
  const random = sequence(factoryId);
  const birthMs = readAtMs - life.ageDays * DAY_MS;
  const pullRequests: PullRequestTimes[] = [];
  const issues: IssueTimes[] = [];
  let owed = 0;
  for (let day = 0; day < life.ageDays; day += 1) {
    if (life.rest !== undefined && day >= life.rest[0] && day < life.rest[1]) continue;
    const [first, last] = life.pace;
    owed += (first + ((last - first) * day) / life.ageDays) * (0.4 + 1.2 * random());
    for (; owed >= 1; owed -= 1) {
      const openedMs = birthMs + day * DAY_MS + Math.floor(random() * DAY_MS * 0.6);
      const waited = Math.floor(random() * random() * 12 * DAY_MS);
      const merged = openedMs + waited;
      pullRequests.push({
        number: pullRequests.length + 1,
        openedMs,
        mergedMs: merged < readAtMs ? merged : null,
        repository,
      });
      const closed = openedMs + Math.floor(random() * 9 * DAY_MS);
      issues.push({
        openedMs: Math.max(birthMs, openedMs - Math.floor(random() * 3 * DAY_MS)),
        closedMs: closed < readAtMs && random() > 0.15 ? closed : null,
        points: random() < 0.2 ? null : 1 + Math.floor(random() * 5),
      });
    }
  }
  // The first item marks the birth.
  issues.push({ openedMs: birthMs, closedMs: null, points: null });
  return { factoryId, readAtMs, pullRequests, issues };
}

/** Numbers from 0 to 1 that depend only on the seed. */
function sequence(seed: string): () => number {
  let state = 2166136261;
  for (let i = 0; i < seed.length; i += 1) {
    state = Math.imul(state ^ seed.charCodeAt(i), 16777619) >>> 0;
  }
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}
