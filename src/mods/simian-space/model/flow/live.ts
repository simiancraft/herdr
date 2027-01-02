import { buildAgentFiveMinuteSteps } from '../history/aggregate.ts';
import {
  formatHistoryAgentKey,
  type HistoryAgentChange,
  type HistoryAgentKey,
  type HistoryCoverageSpan,
  type HistoryDayRecord,
} from '../history/types.ts';
import {
  type FlowRange,
  type FlowStep,
  type FlowSummary,
  flowSummary,
  STEP_MS,
} from './summary.ts';

export type FlowWindows = Readonly<Record<FlowRange, FlowSummary>>;

export function flowWindows(nowMs: number, steps: readonly FlowStep[]): FlowWindows {
  return {
    '30m': flowSummary('30m', nowMs, steps),
    '24h': flowSummary('24h', nowMs, steps),
    '14d': flowSummary('14d', nowMs, steps),
  };
}

/**
 * A file covers the whole installation. A terminal's coverage starts only at
 * its own first sighting in each continuously observed span, and stops while
 * its state is unknown or it is gone. Keep a span
 * crossing local midnight whole so waiting and turn deltas carry through.
 */
export function* liveWindows(
  records: readonly HistoryDayRecord[],
  agent: HistoryAgentKey,
  nowMs: number,
): Generator<void, FlowWindows> {
  const first = records[0];
  if (!first || agent.startMs === null) return flowWindows(nowMs, []);
  const spans: HistoryCoverageSpan[] = [];
  const changes: HistoryAgentChange[] = [];
  const key = formatHistoryAgentKey(agent);
  for (const day of records) {
    for (const span of day.spans) {
      const prev = spans.at(-1);
      if (prev && span.startMs <= prev.endMs)
        spans[spans.length - 1] = {
          startMs: prev.startMs,
          endMs: Math.max(span.endMs, prev.endMs),
        };
      else spans.push(span);
    }
    for (const change of day.changes) {
      if (change.atMs >= agent.startMs && formatHistoryAgentKey(change.agent) === key)
        changes.push(change);
    }
    yield;
  }
  const end = Math.floor(nowMs / STEP_MS) * STEP_MS;
  const start = end - 14 * 24 * 60 * 60 * 1000;
  const steps: FlowStep[] = [];
  let cursor = 0;
  const observed: HistoryCoverageSpan[] = [];
  for (const span of spans) {
    while (cursor < changes.length && (changes[cursor]?.atMs ?? 0) < span.startMs) cursor++;
    let seen: number | null = null;
    for (; cursor < changes.length; cursor++) {
      const change = changes[cursor];
      if (!change || change.atMs > span.endMs) break;
      if (change.to !== 'unknown') seen ??= change.atMs;
      else if (seen !== null) {
        if (change.atMs > seen) observed.push({ startMs: seen, endMs: change.atMs });
        seen = null;
      }
    }
    if (seen !== null && seen < span.endMs) observed.push({ startMs: seen, endMs: span.endMs });
  }
  if (!observed.length) return flowWindows(nowMs, []);
  // Bound each call to the history builder to one elapsed day. Include
  // the last event before a slice only if it shares that slice's span.
  let i = 0;
  let j = 0;
  for (let at = start; at < end; at += 288 * STEP_MS) {
    const until = at + 288 * STEP_MS;
    while ((observed[i]?.endMs ?? Infinity) <= at) i++;
    const initial = observed[i];
    if (!initial || initial.startMs >= until) continue;
    let stop = i + 1;
    while ((observed[stop]?.startMs ?? Infinity) < until) stop++;
    while ((changes[j]?.atMs ?? Infinity) < at) j++;
    const previous = changes[j - 1];
    const begin = previous && previous.atMs >= initial.startMs ? j - 1 : j;
    while ((changes[j]?.atMs ?? Infinity) < until) j++;
    const slice = { ...first, spans: observed.slice(i, stop), changes: changes.slice(begin, j) };
    for (const step of buildAgentFiveMinuteSteps([slice], at, until, agent)) {
      if (step.finishedTurns === null || step.waitingSec === null) continue;
      const coveredSeconds = (step.coverageRatio * STEP_MS) / 1000;
      steps.push({
        startMs: step.startMs,
        finishedTurns: step.finishedTurns,
        waitingSeconds: Math.min(coveredSeconds, step.waitingSec),
        coveredSeconds,
      });
    }
    yield;
  }
  return flowWindows(nowMs, steps);
}
