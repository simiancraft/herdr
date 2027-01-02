/**
 * Pure analytics over persisted `HistoryDayRecord`s:
 * - Per-agent daily flow summary (`finishedTurns`, `workingSec`, `waitingSec`, `longestWaitSec`)
 * - Per-agent five-minute flow steps (`finishedTurns`, `waitingSec`, `coveredSec`, `coverageRatio`)
 * - Per-factory hourly phase counts over time
 *
 * Strictly honest about observation gaps:
 * - Nothing is ever concluded or carried across an uncovered gap.
 * - Uncovered 5-minute steps report `null` (never fake `0`) for `finishedTurns` and `waitingSec`.
 * - Uncovered factory hours report `phases: null` (never fake zeros).
 * - Multi-day spans carry state across local midnight ONLY when coverage is continuous.
 *
 * Imports ONLY from `model/` (zero `io/`, `ui/`, `herdr`, or `gpui-kit` imports).
 */

import { runSteps, type Steps } from '../steps.ts';
import { filterAfterwardsAgainstObserved } from './record.ts';
import { localDayBounds, localHourStartMs } from './time.ts';
import {
  type AgentDaySummary,
  type AgentFiveMinuteStep,
  type CombinedDayActivitySummary,
  type FactoryPhaseHourPoint,
  formatHistoryAgentKey,
  HISTORY_MAX_CONTINUOUS_GAP_MS,
  HISTORY_RECORDED_NOTE,
  HISTORY_STEP_MS,
  type HistoryAfterwardsRecord,
  type HistoryAgentChange,
  type HistoryAgentKey,
  type HistoryAgentState,
  type HistoryCoverageSpan,
  type HistoryDayRecord,
  historyBoardKey,
  isGoneEntry,
} from './types.ts';

const CONTINUOUS_BOUNDARY_TOLERANCE_MS = 1_000;

interface StateSegment {
  readonly startMs: number;
  readonly endMs: number;
  /** `gone`: recorded as not there, from the look that missed it until it was seen again. */
  readonly state: HistoryAgentState | 'gone';
}

interface FinishedTurnEvent {
  readonly atMs: number;
  readonly count: number;
}

interface ChangeGroup {
  readonly agent: HistoryAgentKey;
  readonly key: string;
  readonly changes: HistoryAgentChange[];
}

/** One agent's observed stretches and finished turns across every given record. */
export interface AgentTimeline {
  readonly agent: HistoryAgentKey;
  /** `formatHistoryAgentKey(agent)`. */
  readonly key: string;
  /** Observed states, oldest first; never across a gap between coverage spans. */
  readonly segments: readonly StateSegment[];
  /** Finished turns at the change that finished them, oldest first. */
  readonly turnEvents: readonly FinishedTurnEvent[];
  /** The latest moment this agent is known to have been there. */
  readonly lastSeenMs: number;
  /** The last thing recorded of it is that it was gone. */
  readonly isGone: boolean;
}

/** Merged coverage spans and every agent's timeline, built once for many windows. */
export interface RecordTimelines {
  readonly spans: readonly HistoryCoverageSpan[];
  readonly agents: readonly AgentTimeline[];
}

/**
 * Computes one agent's flow summary for a local calendar day (`YYYY-MM-DD`).
 * Passing adjacent days' records in `records` lets continuous midnight-crossing work
 * and waits carry cleanly into the day without guessing across gaps.
 */
export function summarizeAgentDay(
  records: readonly HistoryDayRecord[],
  dateKey: string,
  agent: HistoryAgentKey,
): AgentDaySummary {
  const bounds = localDayBounds(dateKey);
  if (bounds === null) {
    return emptyAgentDaySummary(agent, dateKey, true);
  }
  const { startMs: dayStart, endMs: dayEnd } = bounds;
  const spans = collectMergedSpans(records);
  const daySpans = clipSpansToWindow(spans, dayStart, dayEnd);
  const coveredMs = sumSpanDurationMs(daySpans);
  const dayDurationMs = dayEnd - dayStart;
  const hasGap = coveredMs < dayDurationMs;

  if (coveredMs === 0) {
    return emptyAgentDaySummary(agent, dateKey, true);
  }

  const targetKey = formatHistoryAgentKey(agent);
  const agentChanges = collectAgentChanges(records, targetKey);
  const { segments, turnEvents } = evaluateAgentTimeline(spans, agentChanges);

  let workingMs = 0;
  let waitingMs = 0;
  let longestWaitMs = 0;
  let activeWaitStartMs: number | null = null;
  let activeWaitEndMs: number | null = null;

  for (const seg of segments) {
    const segStart = Math.max(seg.startMs, dayStart);
    const segEnd = Math.min(seg.endMs, dayEnd);
    if (segEnd <= segStart) continue;
    const dur = segEnd - segStart;

    if (seg.state === 'working') {
      workingMs += dur;
    }

    if (seg.state === 'blocked') {
      waitingMs += dur;
      if (
        activeWaitStartMs !== null &&
        activeWaitEndMs !== null &&
        segStart <= activeWaitEndMs + CONTINUOUS_BOUNDARY_TOLERANCE_MS
      ) {
        activeWaitEndMs = Math.max(activeWaitEndMs, segEnd);
      } else {
        activeWaitStartMs = segStart;
        activeWaitEndMs = segEnd;
      }
      const runMs = activeWaitEndMs - activeWaitStartMs;
      if (runMs > longestWaitMs) longestWaitMs = runMs;
    } else if (activeWaitEndMs !== null && segStart > activeWaitEndMs) {
      activeWaitStartMs = null;
      activeWaitEndMs = null;
    }
  }

  let finishedTurns = 0;
  for (const ev of turnEvents) {
    if (ev.atMs >= dayStart && ev.atMs < dayEnd) {
      finishedTurns += ev.count;
    }
  }

  return {
    agent,
    date: dateKey,
    finishedTurns,
    workingSec: Math.round(workingMs / 1000),
    waitingSec: Math.round(waitingMs / 1000),
    longestWaitSec: Math.round(longestWaitMs / 1000),
    coveredSec: Math.round(coveredMs / 1000),
    hasGap,
    note: HISTORY_RECORDED_NOTE,
  };
}

/** Summarizes every distinct agent observed on `dateKey` (including continuous midnight carries). */
export function summarizeAllAgentsForDay(
  records: readonly HistoryDayRecord[],
  dateKey: string,
): readonly AgentDaySummary[] {
  const bounds = localDayBounds(dateKey);
  if (bounds === null) return [];
  const agents = new Map<string, HistoryAgentKey>();
  for (const rec of records) {
    for (const change of rec.changes) {
      const key = formatHistoryAgentKey(change.agent);
      if (!agents.has(key)) {
        agents.set(key, change.agent);
      }
    }
  }
  const summaries: AgentDaySummary[] = [];
  for (const agent of agents.values()) {
    const summary = summarizeAgentDay(records, dateKey, agent);
    const hasActivity =
      summary.finishedTurns > 0 ||
      summary.workingSec > 0 ||
      summary.waitingSec > 0 ||
      hasChangeInWindow(records, formatHistoryAgentKey(agent), bounds.startMs, bounds.endMs);
    if (hasActivity) {
      summaries.push(summary);
    }
  }
  return summaries.sort((a, b) => {
    const ka = formatHistoryAgentKey(a.agent);
    const kb = formatHistoryAgentKey(b.agent);
    return ka < kb ? -1 : ka > kb ? 1 : 0;
  });
}

/**
 * Builds five-minute flow buckets for one agent over `[startMs, endMs)`.
 * Each step reports `finishedTurns`, `waitingSec`, and exact `coveredSec` / `coverageRatio`.
 * Steps with `coveredSec === 0` (uncovered gaps) report `null` for `finishedTurns` and `waitingSec`.
 */
export function buildAgentFiveMinuteSteps(
  records: readonly HistoryDayRecord[],
  startMs: number,
  endMs: number,
  agent: HistoryAgentKey,
): readonly AgentFiveMinuteStep[] {
  if (!(Number.isFinite(startMs) && Number.isFinite(endMs) && endMs > startMs)) {
    return [];
  }
  const firstStep = Math.floor(startMs / HISTORY_STEP_MS) * HISTORY_STEP_MS;
  const spans = collectMergedSpans(records);
  const targetKey = formatHistoryAgentKey(agent);
  const agentChanges = collectAgentChanges(records, targetKey);
  const { segments, turnEvents } = evaluateAgentTimeline(spans, agentChanges);

  const steps: AgentFiveMinuteStep[] = [];
  for (let stepStart = firstStep; stepStart < endMs; stepStart += HISTORY_STEP_MS) {
    const stepEnd = stepStart + HISTORY_STEP_MS;
    const stepSpans = clipSpansToWindow(spans, stepStart, stepEnd);
    const coveredMs = sumSpanDurationMs(stepSpans);
    const coveredSec = Math.round(coveredMs / 1000);
    const coverageRatio = Math.min(1, Math.max(0, coveredMs / HISTORY_STEP_MS));

    if (coveredMs === 0) {
      steps.push({
        startMs: stepStart,
        endMs: stepEnd,
        finishedTurns: null,
        waitingSec: null,
        coveredSec: 0,
        coverageRatio: 0,
      });
      continue;
    }

    let waitingMs = 0;
    for (const seg of segments) {
      if (seg.state !== 'blocked') continue;
      const ovStart = Math.max(seg.startMs, stepStart);
      const ovEnd = Math.min(seg.endMs, stepEnd);
      if (ovEnd > ovStart) {
        waitingMs += ovEnd - ovStart;
      }
    }

    let finishedTurns = 0;
    for (const ev of turnEvents) {
      if (ev.atMs >= stepStart && ev.atMs < stepEnd) {
        finishedTurns += ev.count;
      }
    }

    steps.push({
      startMs: stepStart,
      endMs: stepEnd,
      finishedTurns,
      waitingSec: Math.round(waitingMs / 1000),
      coveredSec,
      coverageRatio,
    });
  }

  return steps;
}

/**
 * Builds an hourly series of phase counts for one factory over `[startMs, endMs)`.
 * Hours with no recorded board sample have `phases: null` (a gap, never fake zeros).
 * Works monotonically across DST spring-forward and fall-back transitions.
 */
export function buildFactoryPhaseSeries(
  records: readonly HistoryDayRecord[],
  factoryIdOrKey: string,
  startMs: number,
  endMs: number,
): readonly FactoryPhaseHourPoint[] {
  if (!(Number.isFinite(startMs) && Number.isFinite(endMs) && endMs > startMs)) {
    return [];
  }
  const boardKey = historyBoardKey(factoryIdOrKey);
  const sampleByHour = new Map<
    number,
    { readonly recordedAtMs: number; readonly phases: ReadonlyMap<string, number> }
  >();

  for (const rec of records) {
    for (const sample of rec.boardHours) {
      if (sample.boardKey !== boardKey) continue;
      const hourStart = localHourStartMs(sample.hourMs);
      const existing = sampleByHour.get(hourStart);
      if (existing === undefined || sample.recordedAtMs >= existing.recordedAtMs) {
        sampleByHour.set(hourStart, {
          recordedAtMs: sample.recordedAtMs,
          phases: sample.phases,
        });
      }
    }
  }

  const points: FactoryPhaseHourPoint[] = [];
  let cursor = localHourStartMs(startMs);
  while (cursor < endMs) {
    const sample = sampleByHour.get(cursor);
    points.push({
      hourMs: cursor,
      phases: sample !== undefined ? sample.phases : null,
      recordedAtMs: sample !== undefined ? sample.recordedAtMs : null,
    });
    // Advance by one real hour (3,600,000 ms) so fall-back DST emits both distinct 01:00 hours
    // and spring-forward DST skips the nonexistent hour cleanly.
    const nextCursor = localHourStartMs(cursor + 3_600_000);
    cursor = nextCursor > cursor ? nextCursor : cursor + 3_600_000;
  }

  return points;
}

/**
 * Summarizes one local calendar day combining `observed` and `readAfterwards` activity
 * while keeping both sources distinct and guaranteeing `observed` wins across day boundaries.
 */
export function summarizeCombinedDayActivity(
  records: readonly HistoryDayRecord[],
  dateKey: string,
): CombinedDayActivitySummary {
  const bounds = localDayBounds(dateKey);
  if (bounds === null) {
    return {
      date: dateKey,
      observedFinishedTurns: 0,
      afterwardsFinishedTurns: 0,
      totalFinishedTurns: 0,
      afterwardsQuestions: 0,
      afterwardsRecords: [],
    };
  }

  const observedSummaries = summarizeAllAgentsForDay(records, dateKey);
  let observedFinishedTurns = 0;
  for (const s of observedSummaries) {
    observedFinishedTurns += s.finishedTurns;
  }

  const allSpans = collectMergedSpans(records);
  const allChanges: HistoryAgentChange[] = [];
  const rawAfterwardsInDay: HistoryAfterwardsRecord[] = [];
  for (const rec of records) {
    allChanges.push(...rec.changes);
    for (const ar of rec.readAfterwards ?? []) {
      const turnsInDay = ar.turns.filter((t) => t.atMs >= bounds.startMs && t.atMs < bounds.endMs);
      const questionsInDay = ar.questions.filter((q) => q >= bounds.startMs && q < bounds.endMs);
      if (turnsInDay.length > 0 || questionsInDay.length > 0) {
        rawAfterwardsInDay.push({
          ...ar,
          turns: turnsInDay,
          questions: questionsInDay,
        });
      }
    }
  }

  const afterwardsRecords = filterAfterwardsAgainstObserved(
    rawAfterwardsInDay,
    allSpans,
    allChanges,
  );
  let afterwardsFinishedTurns = 0;
  let afterwardsQuestions = 0;
  for (const ar of afterwardsRecords) {
    afterwardsFinishedTurns += ar.turns.length;
    afterwardsQuestions += ar.questions.length;
  }

  return {
    date: dateKey,
    observedFinishedTurns,
    afterwardsFinishedTurns,
    totalFinishedTurns: observedFinishedTurns + afterwardsFinishedTurns,
    afterwardsQuestions,
    afterwardsRecords,
  };
}

/**
 * Builds every agent's timeline in one pass, with the same span merge, the same turn rule, and
 * the same refusal to carry a state across a gap as the day summaries. Linear in the number of
 * changes and spans. When `openUntilMs` is given and the newest span ended no more than
 * `HISTORY_MAX_CONTINUOUS_GAP_MS` before it, that span stays open until `openUntilMs`: the
 * recorder itself treats such a pause as continuous and has only not written it yet.
 */
export function buildRecordTimelines(
  records: readonly HistoryDayRecord[],
  openUntilMs?: number,
): RecordTimelines {
  return runSteps(recordTimelineSteps(records, openUntilMs));
}

/** `buildRecordTimelines` in small pieces: it pauses after each day and each agent. */
export function* recordTimelineSteps(
  records: readonly HistoryDayRecord[],
  openUntilMs?: number,
): Steps<RecordTimelines> {
  const spans = collectMergedSpans(records);
  const last = spans[spans.length - 1];
  if (
    openUntilMs !== undefined &&
    last !== undefined &&
    openUntilMs > last.endMs &&
    openUntilMs - last.endMs <= HISTORY_MAX_CONTINUOUS_GAP_MS
  ) {
    spans[spans.length - 1] = { startMs: last.startMs, endMs: openUntilMs };
  }
  const agents: AgentTimeline[] = [];
  for (const group of yield* groupChangesByAgent(records)) {
    const { segments, turnEvents } = evaluateAgentTimeline(spans, group.changes);
    const lastChange = group.changes[group.changes.length - 1];
    const lastSegment = segments.filter((segment) => segment.state !== 'gone').at(-1);
    agents.push({
      agent: group.agent,
      key: group.key,
      segments,
      turnEvents,
      lastSeenMs: Math.max(lastChange?.atMs ?? 0, lastSegment?.endMs ?? 0),
      isGone: lastChange !== undefined && isGoneEntry(lastChange),
    });
    yield;
  }
  return { spans, agents };
}

function emptyAgentDaySummary(
  agent: HistoryAgentKey,
  date: string,
  hasGap: boolean,
): AgentDaySummary {
  return {
    agent,
    date,
    finishedTurns: 0,
    workingSec: 0,
    waitingSec: 0,
    longestWaitSec: 0,
    coveredSec: 0,
    hasGap,
    note: HISTORY_RECORDED_NOTE,
  };
}

function collectMergedSpans(records: readonly HistoryDayRecord[]): HistoryCoverageSpan[] {
  const all: HistoryCoverageSpan[] = [];
  for (const rec of records) {
    for (const span of rec.spans) {
      if (span.endMs >= span.startMs) {
        all.push(span);
      }
    }
  }
  all.sort((a, b) => a.startMs - b.startMs || a.endMs - b.endMs);
  const merged: HistoryCoverageSpan[] = [];
  for (const span of all) {
    const prev = merged[merged.length - 1];
    if (prev !== undefined && span.startMs <= prev.endMs + CONTINUOUS_BOUNDARY_TOLERANCE_MS) {
      merged[merged.length - 1] = {
        startMs: prev.startMs,
        endMs: Math.max(prev.endMs, span.endMs),
      };
    } else {
      merged.push({ startMs: span.startMs, endMs: span.endMs });
    }
  }
  return merged;
}

function clipSpansToWindow(
  spans: readonly HistoryCoverageSpan[],
  startMs: number,
  endMs: number,
): HistoryCoverageSpan[] {
  const out: HistoryCoverageSpan[] = [];
  for (const span of spans) {
    const s = Math.max(span.startMs, startMs);
    const e = Math.min(span.endMs, endMs);
    if (e > s) {
      out.push({ startMs: s, endMs: e });
    }
  }
  return out;
}

function sumSpanDurationMs(spans: readonly HistoryCoverageSpan[]): number {
  let total = 0;
  for (const span of spans) {
    if (span.endMs > span.startMs) {
      total += span.endMs - span.startMs;
    }
  }
  return total;
}

function collectAgentChanges(
  records: readonly HistoryDayRecord[],
  targetKey: string,
): HistoryAgentChange[] {
  const out: HistoryAgentChange[] = [];
  for (const rec of records) {
    for (const change of rec.changes) {
      if (formatHistoryAgentKey(change.agent) === targetKey) {
        out.push(change);
      }
    }
  }
  out.sort(compareAgentChanges);
  return out;
}

function compareAgentChanges(a: HistoryAgentChange, b: HistoryAgentChange): number {
  if (a.atMs !== b.atMs) return a.atMs - b.atMs;
  const ta = a.turn ?? -1;
  const tb = b.turn ?? -1;
  return ta - tb;
}

/**
 * Groups changes per agent in the order `collectAgentChanges` gives, formatting each distinct
 * key object once (parsed records share one key object per agent and file).
 */
function* groupChangesByAgent(records: readonly HistoryDayRecord[]): Steps<readonly ChangeGroup[]> {
  const keyByObject = new Map<HistoryAgentKey, string>();
  const groups = new Map<string, ChangeGroup>();
  for (const rec of records) {
    for (const change of rec.changes) {
      let key = keyByObject.get(change.agent);
      if (key === undefined) {
        key = formatHistoryAgentKey(change.agent);
        keyByObject.set(change.agent, key);
      }
      const group = groups.get(key);
      if (group === undefined) groups.set(key, { agent: change.agent, key, changes: [change] });
      else group.changes.push(change);
    }
    yield;
  }
  for (const group of groups.values()) {
    if (!isSortedBy(group.changes, compareAgentChanges)) group.changes.sort(compareAgentChanges);
    yield;
  }
  return [...groups.values()];
}

function isSortedBy<T>(items: readonly T[], compare: (a: T, b: T) => number): boolean {
  for (let i = 1; i < items.length; i += 1) {
    const prev = items[i - 1];
    const next = items[i];
    if (prev !== undefined && next !== undefined && compare(prev, next) > 0) return false;
  }
  return true;
}

function hasChangeInWindow(
  records: readonly HistoryDayRecord[],
  targetKey: string,
  startMs: number,
  endMs: number,
): boolean {
  for (const rec of records) {
    for (const change of rec.changes) {
      if (
        change.atMs >= startMs &&
        change.atMs < endMs &&
        formatHistoryAgentKey(change.agent) === targetKey
      ) {
        return true;
      }
    }
  }
  return false;
}

/**
 * Walks each continuous coverage span independently so NO state, wait duration, or
 * turn delta is ever concluded across an uncovered gap between spans. Only an agent that was gone
 * is still gone in the next span, until it is seen again.
 * `spans` are merged and sorted, `changes` sorted by time: one cursor walks both, so the
 * cost is linear (each change belongs to at most one span).
 */
function evaluateAgentTimeline(
  spans: readonly HistoryCoverageSpan[],
  changes: readonly HistoryAgentChange[],
): { readonly segments: StateSegment[]; readonly turnEvents: FinishedTurnEvent[] } {
  const segments: StateSegment[] = [];
  const turnEvents: FinishedTurnEvent[] = [];
  let cursor = 0;
  let isGone = false;

  for (const span of spans) {
    while (cursor < changes.length && (changes[cursor]?.atMs ?? Infinity) < span.startMs) {
      cursor += 1;
    }

    let currentState: StateSegment['state'] | null = isGone ? 'gone' : null;
    let currentSinceMs = span.startMs;
    let prevTurn: number | null = null;

    for (; cursor < changes.length; cursor += 1) {
      const change = changes[cursor];
      if (change === undefined || change.atMs > span.endMs) break;
      if (currentState !== null && change.atMs > currentSinceMs) {
        segments.push({
          startMs: currentSinceMs,
          endMs: change.atMs,
          state: currentState,
        });
      }

      const completed = countFinishedTurnsOnChange(currentState, prevTurn, change);
      if (completed > 0) {
        turnEvents.push({ atMs: change.atMs, count: completed });
      }

      isGone = isGoneEntry(change);
      currentState = isGone ? 'gone' : change.to;
      currentSinceMs = change.atMs;
      if (change.turn !== null) {
        prevTurn = change.turn;
      }
    }

    if (currentState !== null && span.endMs > currentSinceMs) {
      segments.push({
        startMs: currentSinceMs,
        endMs: span.endMs,
        state: currentState,
      });
    }
  }

  return { segments, turnEvents };
}

function countFinishedTurnsOnChange(
  prevState: StateSegment['state'] | null,
  prevTurn: number | null,
  change: HistoryAgentChange,
): number {
  if (change.from === null || prevState === null) {
    return 0;
  }
  // If turn moved backwards (reused terminal without created_ms), never fabricate a turn.
  if (prevTurn !== null && change.turn !== null && change.turn < prevTurn) {
    return 0;
  }

  const fromActive = prevState === 'working' || prevState === 'blocked';
  if (change.to === 'done' && fromActive) {
    if (prevTurn !== null && change.turn !== null && change.turn > prevTurn) {
      return change.turn - prevTurn;
    }
    return 1;
  }

  // Catch multiple rapid turns completed while the agent stayed working between polls.
  if (
    prevState === 'working' &&
    change.to === 'working' &&
    prevTurn !== null &&
    change.turn !== null &&
    change.turn > prevTurn
  ) {
    return change.turn - prevTurn;
  }

  return 0;
}
