import { isValidEpochMs } from '../time.ts';

export const STEP_MS = 300_000;
const WINDOWS = {
  '30m': { count: 6, steps: 1 },
  '24h': { count: 24, steps: 12 },
  '14d': { count: 14, steps: 288 },
} as const;

export type FlowRange = keyof typeof WINDOWS;

/** One five-minute observation for a single agent instance. */
export interface FlowStep {
  readonly startMs: number;
  readonly finishedTurns: number;
  readonly waitingSeconds: number;
  readonly coveredSeconds: number;
}

export interface FlowBucket {
  readonly startMs: number;
  readonly endMs: number;
  readonly finishedTurns: number | null;
  readonly waitingSeconds: number | null;
  readonly coveredSeconds: number;
  readonly complete: boolean;
}

export interface FlowSummary extends FlowBucket {
  readonly readFailure?: string;
  readonly range: FlowRange;
  readonly buckets: readonly FlowBucket[];
}

/**
 * Report closed five-minute intervals. Elapsed windows are independent of local
 * clock changes. Partial totals include only observed work, never extrapolation.
 */
export function flowSummary(
  range: FlowRange,
  nowMs: number,
  steps: readonly FlowStep[],
): FlowSummary {
  const { count, steps: perBucket } = WINDOWS[range];
  const endMs = isValidEpochMs(nowMs) ? Math.floor(nowMs / STEP_MS) * STEP_MS : 0;
  const span = perBucket * STEP_MS;
  const startMs = endMs - count * span;
  const slots = new Map<number, FlowStep>();
  for (const step of steps) {
    const { startMs: at, finishedTurns, coveredSeconds, waitingSeconds } = step;
    if (
      !isValidEpochMs(at) ||
      at < startMs ||
      at >= endMs ||
      at % STEP_MS !== 0 ||
      !Number.isSafeInteger(finishedTurns) ||
      finishedTurns < 0 ||
      !Number.isFinite(coveredSeconds) ||
      coveredSeconds <= 0 ||
      coveredSeconds > STEP_MS / 1000 ||
      !Number.isFinite(waitingSeconds) ||
      waitingSeconds < 0 ||
      waitingSeconds > coveredSeconds
    )
      continue;
    // Overlapping reads of a step are revisions of one measurement.
    if ((slots.get(at)?.coveredSeconds ?? 0) <= coveredSeconds) slots.set(at, step);
  }
  const totals = Array.from({ length: count }, () => ({ turns: 0, waiting: 0, covered: 0 }));
  let turns = 0,
    waiting = 0,
    covered = 0;
  for (const step of slots.values()) {
    const target = totals[Math.floor((step.startMs - startMs) / span)];
    if (!target) continue;
    target.turns += step.finishedTurns;
    target.waiting += step.waitingSeconds;
    target.covered += step.coveredSeconds;
    turns += step.finishedTurns;
    waiting += step.waitingSeconds;
    covered += step.coveredSeconds;
  }
  return {
    ...bucket(startMs, endMs, turns, waiting, covered),
    range,
    buckets: totals.map((value, i) =>
      bucket(
        startMs + i * span,
        startMs + (i + 1) * span,
        value.turns,
        value.waiting,
        value.covered,
      ),
    ),
  };
}

export function formatFlowTurns(turns: number | null): string {
  if (turns === null) return 'History unavailable';
  return `${turns} ${turns === 1 ? 'turn' : 'turns'}`;
}

export function formatFlowWaiting(seconds: number | null): string {
  if (seconds === null) return 'History unavailable';
  if (seconds === 0) return '0 min waiting';
  if (seconds < 60) return `${Math.ceil(seconds)} s waiting`;
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes} min waiting`;
  const remainder = minutes % 60;
  return `${Math.floor(minutes / 60)} h${remainder === 0 ? '' : ` ${remainder} min`} waiting`;
}

function bucket(
  startMs: number,
  endMs: number,
  turns: number,
  waiting: number,
  covered: number,
): FlowBucket {
  return {
    startMs,
    endMs,
    finishedTurns: covered > 0 ? turns : null,
    waitingSeconds: covered > 0 ? waiting : null,
    coveredSeconds: covered,
    complete: covered === (endMs - startMs) / 1000,
  };
}
