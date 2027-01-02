/**
 * Types of Latest: what has changed, most of all since the last visit. Its children are `changes`.
 *
 * A change is the moment at which an agent came into another state, or wrote to another agent.
 * - A state that was there when Simian Space began to look is not a change. It is one only where
 *   Herdr itself says when that state began, or where the record knows another state before it.
 * - What waits for a person is shown all the same, as "since before 12:02"; it is never new.
 * - Looking at a finished agent makes it idle in Herdr. That is no change either.
 *
 * What is not known is null or has a kind of its own. Imports ONLY from `model/`.
 */

import type { HistoryAgentState, HistoryDayRecord, HistoryTalk } from '../history/types.ts';
import type { Body } from '../types.ts';

/** `quiet`: it stopped working while somebody looked at it; whether it was done is not known. */
export type StateChangeKind = 'asks' | 'failed' | 'finished' | 'began' | 'quiet';
export type LatestKind = StateChangeKind | 'wrote';

/** One agent in the current snapshot, with the fields Latest reads. */
export type LatestAgentNow = Pick<
  Body,
  | 'id'
  | 'address'
  | 'createdMs'
  | 'label'
  | 'machineName'
  | 'systemId'
  | 'systemName'
  | 'status'
  | 'sinceMs'
  | 'blockedRequest'
  | 'currentTask'
>;

export type When =
  | { readonly kind: 'at'; readonly atMs: number }
  /** While nobody looked: it was another state at `fromMs` and this one at `toMs`. */
  | { readonly kind: 'between'; readonly fromMs: number; readonly toMs: number }
  /** It was so already when Simian Space began to look at `toMs`. */
  | { readonly kind: 'before'; readonly toMs: number };

export type ChangeEnd =
  | { readonly kind: 'still-so' }
  | { readonly kind: 'ended'; readonly when: When }
  /** The agent is gone, and how the state ended was not seen. */
  | { readonly kind: 'not-seen' };

/** The agent of a change. Who is gone and not remembered has no name and no system. */
export interface LatestAgent {
  /** `formatHistoryAgentKey`. */
  readonly key: string;
  readonly address: string;
  /** Null for this computer. */
  readonly machine: string | null;
  readonly name: string | null;
  readonly system: { readonly id: string; readonly name: string } | null;
  /** Null when it is gone. */
  readonly bodyId: string | null;
}

export interface StateChange {
  /** Stays the same for as long as the change is listed. */
  readonly id: string;
  readonly kind: StateChangeKind;
  readonly agent: LatestAgent;
  readonly when: When;
  /** The state before it, or null when that is not known. */
  readonly from: HistoryAgentState | null;
  /** Time worked up to this change, without the waits; null when nothing of it was seen. */
  readonly worked: { readonly ms: number; readonly isAtLeast: boolean } | null;
  readonly end: ChangeEnd;
  /** What it was working on at the change; never what it is working on now. */
  readonly task: string | null;
  readonly question: string | null;
  readonly isNew: boolean;
}

/** One change, or several of one kind that belong together. */
export interface StateRow {
  readonly id: string;
  readonly kind: StateChangeKind;
  /** Each agent once, the latest change first. */
  readonly agents: readonly LatestAgent[];
  /** Latest first. */
  readonly changes: readonly StateChange[];
  /** The earliest and the latest time at which one of them can have happened. */
  readonly fromMs: number;
  readonly atMs: number;
  readonly isNew: boolean;
  /** A question or a failure that still waits for a person. */
  readonly isOpen: boolean;
}

/** Messages between the same two agents, each within ten minutes of the next. */
export interface TalkRow {
  readonly id: string;
  readonly kind: 'wrote';
  /** Who wrote the first of them, and to whom. */
  readonly from: LatestAgent;
  readonly to: LatestAgent;
  readonly forward: number;
  readonly back: number;
  readonly fromMs: number;
  readonly atMs: number;
  readonly isNew: boolean;
  readonly isOpen: false;
}

export type LatestRow = StateRow | TalkRow;

/** Agents per kind of change, as the rows show them, and messages for `wrote`. */
export type LatestCounts = Readonly<Record<LatestKind, number>>;

export interface Latest {
  /** Latest first. */
  readonly rows: readonly LatestRow[];
  /** What is new since the last visit, or null when no earlier visit is known. */
  readonly news: LatestCounts | null;
  /** Older questions and failures that still wait. */
  readonly olderOpen: LatestCounts;
  /** Agents that are there and have no change in the list. */
  readonly agentsWithoutChange: number;
  /** Where the record begins within the listed time, or null without a record. */
  readonly recordedFromMs: number | null;
  /** Messages in no row, since their sender is not known. */
  readonly messagesWithoutSender: number;
}

/** What an agent said of itself while it was in one state. Held in memory only, never stored. */
export interface LatestNote {
  readonly state: HistoryAgentState;
  /** When the state began, as Herdr says. */
  readonly sinceMs: number | null;
  readonly firstSeenMs: number;
  readonly lastSeenMs: number;
  readonly name: string;
  readonly system: { readonly id: string; readonly name: string };
  readonly task: string | null;
  readonly question: string | null;
}

/** Notes per agent key, oldest first. */
export type LatestMemory = ReadonlyMap<string, readonly LatestNote[]>;

export interface LatestInput {
  /** Stored days, plus the recorder's unsaved days. */
  readonly days: readonly HistoryDayRecord[];
  /**
   * Messages known beside the days; the same message may be in both. Senders must be named alike in
   * both: a stored day has a sender on another computer under the ID of its core, as Herdr signed
   * it. Put the talks of the days through the same translation as these, or one message counts twice.
   */
  readonly talks: readonly HistoryTalk[];
  readonly agents: readonly LatestAgentNow[];
  readonly memory: LatestMemory;
  /** The list goes back to here; an open question is listed however old it is. */
  readonly fromMs: number;
  readonly nowMs: number;
  /** When the visit before this one ended, or null when none is known. */
  readonly lastVisitMs: number | null;
}
