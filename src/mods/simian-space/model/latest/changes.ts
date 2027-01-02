/**
 * The changes of one agent, from its recorded states and from what Herdr says about the time of a
 * state. Nothing is concluded about a time in which nobody looked, except that the state before it
 * and the state after it differ. Imports ONLY from `model/`.
 */

import {
  HISTORY_MAX_CONTINUOUS_GAP_MS,
  type HistoryAgentChange,
  type HistoryAgentState,
  type HistoryCoverageSpan,
} from '../history/types.ts';
import type { ChangeEnd, LatestNote, StateChange, StateChangeKind, When } from './types.ts';

/** The clock of another computer may be off by this much. */
const CLOCK_TOLERANCE_MS = 60_000;

const KIND_OF_STATE: Readonly<Record<HistoryAgentState, StateChangeKind | null>> = {
  blocked: 'asks',
  error: 'failed',
  done: 'finished',
  working: 'began',
  idle: 'quiet',
  unknown: null,
};

export interface AgentChange extends Pick<StateChange, 'kind' | 'when' | 'from' | 'worked'> {
  readonly end: ChangeEnd;
  readonly note: LatestNote | null;
}

interface OpenChange extends Pick<StateChange, 'kind' | 'when' | 'from' | 'worked'> {
  end: ChangeEnd;
  readonly note: LatestNote | null;
}

/** The latest time at which it can have happened. */
export function latestMs(when: When): number {
  return when.kind === 'at' ? when.atMs : when.toMs;
}

export function earliestMs(when: When): number {
  return when.kind === 'between' ? when.fromMs : latestMs(when);
}

/** Questions and failures wait for a person. */
export function waitsForPerson(kind: StateChangeKind): boolean {
  return kind === 'asks' || kind === 'failed';
}

/**
 * Changes of one agent, oldest first. `recorded` and `notes` are in the order of time, `spans`
 * merged. `now` is the agent's state when it is there, else null.
 */
export function readAgentChanges(
  recorded: readonly HistoryAgentChange[],
  spans: readonly HistoryCoverageSpan[],
  notes: readonly LatestNote[],
  now: HistoryAgentState | null,
): readonly AgentChange[] {
  const reader = new AgentReader(spans);
  for (const [i, entry] of recorded.entries()) {
    const untilMs = recorded[i + 1]?.atMs ?? Infinity;
    reader.read(
      entry,
      notes.filter(
        (note) =>
          note.state === entry.to && note.lastSeenMs >= entry.atMs && note.firstSeenMs < untilMs,
      ),
    );
  }
  return reader.finish(now);
}

/** Goes through the record once; what it holds is the state up to there. */
class AgentReader {
  private readonly changes: OpenChange[] = [];
  private readonly spans: readonly HistoryCoverageSpan[];
  private state: HistoryAgentState | null = null;
  /** The state is known up to here at least. */
  private knownMs = 0;
  /** It reported no state since; what comes next is seen anew. */
  private isLost = false;
  /** The change whose state still holds. */
  private open: OpenChange | null = null;
  private workedMs = 0;
  private isWorkedAtLeast = true;
  private workingSinceMs: number | null = null;

  constructor(spans: readonly HistoryCoverageSpan[]) {
    this.spans = spans;
  }

  read(entry: HistoryAgentChange, notes: readonly LatestNote[]): void {
    if (entry.to === 'unknown') {
      this.isLost = true;
      return;
    }
    const isSighting = entry.from === null || entry.from === 'unknown' || this.isLost;
    this.isLost = false;
    if (isSighting) this.sight(entry, notes);
    else this.follow(entry, notes[0] ?? null);
    for (const note of notes) this.repeat(entry.to, note);
    this.knownMs = Math.max(this.knownMs, entry.atMs);
  }

  finish(now: HistoryAgentState | null): readonly AgentChange[] {
    const { open } = this;
    if (open !== null) {
      const isStillSo = now !== null && isSameState(this.state, now);
      open.end = isStillSo ? { kind: 'still-so' } : { kind: 'not-seen' };
    }
    return this.changes;
  }

  /** A change that was seen as it happened. Two windows may both have recorded it. */
  private follow(entry: HistoryAgentChange, note: LatestNote | null): void {
    const from = this.state ?? entry.from;
    if (isSameState(from, entry.to)) {
      this.state = entry.to;
      return;
    }
    if (from === 'working' && this.workingSinceMs !== null) {
      this.workedMs += Math.max(0, entry.atMs - this.workingSinceMs);
    }
    if (entry.to === 'working' && from !== 'blocked') {
      this.workedMs = 0;
      this.isWorkedAtLeast = false;
    }
    this.enter(entry.to, from, { kind: 'at', atMs: entry.atMs }, note, true);
  }

  /** A state that was there when somebody began to look. */
  private sight(entry: HistoryAgentChange, notes: readonly LatestNote[]): void {
    const isSame = isSameState(this.state, entry.to);
    // A second window began to look at the same time.
    if (isSame && this.isWatched(this.knownMs, entry.atMs)) return;
    this.workedMs = 0;
    this.isWorkedAtLeast = true;
    if (isSame) {
      this.state = entry.to;
      this.workingSinceMs = entry.to === 'working' ? entry.atMs : null;
      return;
    }
    const note = notes[0] ?? null;
    const when = this.timeOfSighted(entry, note);
    if (when === null) {
      this.state = entry.to;
      this.knownMs = entry.atMs;
      this.workingSinceMs = entry.to === 'working' ? entry.atMs : null;
      return;
    }
    this.enter(entry.to, this.state, when, note, false);
  }

  /** Null where nothing tells of a change: the state was there, and nothing waits for a person. */
  private timeOfSighted(entry: HistoryAgentChange, note: LatestNote | null): When | null {
    const sinceMs = note?.sinceMs ?? null;
    if (sinceMs !== null && (this.state === null || sinceMs > this.knownMs)) {
      return { kind: 'at', atMs: Math.min(sinceMs, entry.atMs) };
    }
    if (this.state !== null) return { kind: 'between', fromMs: this.knownMs, toMs: entry.atMs };
    // Its terminal has only just been opened, so nothing can have been before.
    const { startMs } = entry.agent;
    if (startMs !== null && Math.abs(entry.atMs - startMs) <= HISTORY_MAX_CONTINUOUS_GAP_MS) {
      return { kind: 'at', atMs: entry.atMs };
    }
    const kind = KIND_OF_STATE[entry.to];
    return kind !== null && waitsForPerson(kind) ? { kind: 'before', toMs: entry.atMs } : null;
  }

  /** Herdr dates the same state later: it left the state and came back between two looks. */
  private repeat(state: HistoryAgentState, note: LatestNote): void {
    if (note.sinceMs === null) return;
    // No state begins after it was first seen; the clock of its computer is ahead then.
    const sinceMs = Math.min(note.sinceMs, note.firstSeenMs);
    if (sinceMs <= this.knownMs + CLOCK_TOLERANCE_MS) return;
    this.workedMs = 0;
    this.isWorkedAtLeast = true;
    this.enter(state, null, { kind: 'at', atMs: sinceMs }, note, false);
  }

  private enter(
    state: HistoryAgentState,
    from: HistoryAgentState | null,
    when: When,
    note: LatestNote | null,
    isWorkKnown: boolean,
  ): void {
    const kind = KIND_OF_STATE[state];
    const { open } = this;
    if (open !== null) {
      open.end = { kind: 'ended', when };
      // The change after it tells of the beginning too: "after 34m of work".
      if (open.kind === 'began') this.changes.pop();
    }
    this.open = null;
    this.state = state;
    this.knownMs = latestMs(when);
    this.workingSinceMs = state === 'working' ? latestMs(when) : null;
    // Going on after an answer is the end of the question, not a change beside it.
    if (kind === null || (kind === 'began' && from === 'blocked')) return;
    const isWorkTold = kind !== 'began' && isWorkKnown && this.workedMs > 0;
    const change: OpenChange = {
      kind,
      when,
      from,
      worked: isWorkTold ? { ms: this.workedMs, isAtLeast: this.isWorkedAtLeast } : null,
      end: { kind: 'not-seen' },
      note,
    };
    this.changes.push(change);
    this.open = change;
  }

  private isWatched(fromMs: number, toMs: number): boolean {
    return this.spans.some((span) => span.startMs <= fromMs && span.endMs >= toMs);
  }
}

/** Herdr turns "done" into "idle" as soon as somebody looks. */
function isSameState(before: HistoryAgentState | null, after: HistoryAgentState): boolean {
  return before === after || (before === 'done' && after === 'idle');
}
