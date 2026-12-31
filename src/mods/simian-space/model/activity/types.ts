/**
 * Canonical pure types for Activity: what happened over a day (or an hour, or 14 days), and what
 * happened while you were away. Its children are `stretches` (from, to, state) and `moments`
 * (one point in time). Where something is not known, the type says so: no zero stands for
 * "unknown". Imports ONLY from `model/`.
 */

import type {
  HistoryAfterwardsSoftware,
  HistoryAgentKey,
  HistoryDayRecord,
} from '../history/types.ts';
import type { AgentStatus, Body, Factory, RepositoryMomentKind } from '../types.ts';

export type ActivityRange = '1h' | '24h' | '14d';

/** One agent in the current snapshot, with the fields Agents, Events, and Needs you read. */
export type ActivityAgentNow = Pick<
  Body,
  | 'id'
  | 'address'
  | 'createdMs'
  | 'label'
  | 'machineName'
  | 'status'
  | 'sinceMs'
  | 'blockedKind'
  | 'blockedRequest'
>;

export type ActivityFactoryInput = Pick<Factory, 'id' | 'name' | 'repositoryActivity'>;

export interface ActivityInput {
  /** Stored days, plus the recorder's unsaved days when the caller has them. */
  readonly days: readonly HistoryDayRecord[];
  readonly factories: readonly ActivityFactoryInput[];
  readonly agents: readonly ActivityAgentNow[];
  readonly nowMs: number;
  readonly range: ActivityRange;
  /** The stored time of the last visit, or null when none is stored. */
  readonly lastVisitMs: number | null;
}

/** How much of a time was observed. A share exists only when it is partial. */
export type ActivityCoverage =
  | { readonly coverage: 'none' }
  | { readonly coverage: 'part'; readonly observedShare: number }
  | { readonly coverage: 'full' };

export interface ActivityTick {
  readonly atMs: number;
  /** Local wall-clock label (`14:00`, or `Dec 30` on the 14-day axis). */
  readonly label: string;
}

export interface ActivityMidnight {
  readonly atMs: number;
  /** Local date that starts here (`YYYY-MM-DD`). */
  readonly date: string;
  readonly label: string;
}

export type ActivityLastVisit =
  | { readonly kind: 'not-stored' }
  | { readonly kind: 'before-range'; readonly atMs: number }
  | { readonly kind: 'in-range'; readonly atMs: number };

export interface ActivityAxis {
  readonly range: ActivityRange;
  readonly fromMs: number;
  readonly toMs: number;
  readonly ticks: readonly ActivityTick[];
  /** Every local midnight after `fromMs` and up to `toMs`. */
  readonly midnights: readonly ActivityMidnight[];
  readonly lastVisit: ActivityLastVisit;
}

type ActivityObservedState = 'working' | 'waiting' | 'idle';

/**
 * Why a stretch was not observed:
 * - `not-recording`: Simian Space was not open, so nothing was recorded.
 * - `not-seen`: recording, but this agent was not there (not started yet, ended, or another
 *   machine's agent while that machine was not read).
 * - `state-unknown`: seen, but Herdr reported its state as unknown.
 */
export type ActivityUnobservedReason = 'not-recording' | 'not-seen' | 'state-unknown';

export type AgentStretch =
  | {
      readonly state: ActivityObservedState;
      /** The reported state behind it (`done` and `error` are drawn as idle). */
      readonly status: AgentStatus;
      readonly fromMs: number;
      readonly toMs: number;
    }
  | {
      readonly state: 'unobserved';
      readonly reason: ActivityUnobservedReason;
      readonly fromMs: number;
      readonly toMs: number;
    };

/** One finished turn. Observed at the change that finished it, or read afterwards. */
export interface TurnMoment {
  readonly key: string;
  readonly atMs: number;
  readonly source: 'observed' | 'read-afterwards';
}

export type AgentLaneIdentity =
  | { readonly kind: 'terminal'; readonly agent: HistoryAgentKey; readonly address: string }
  | {
      /** Ended session records read afterwards that were never matched to a terminal. */
      readonly kind: 'ended-sessions';
      readonly machine: string | null;
      readonly software: HistoryAfterwardsSoftware;
    };

/** A count that is either known (exact, or a lower bound) or not known at all. */
export type ActivityCount =
  | { readonly known: false }
  | { readonly known: true; readonly count: number; readonly atLeast: boolean };

export type ActivityDuration =
  | { readonly known: false }
  | { readonly known: true; readonly ms: number; readonly atLeast: boolean };

export type ActivityWaitingNow =
  | { readonly startKnown: true; readonly sinceMs: number; readonly forMs: number }
  | { readonly startKnown: false };

export type ActivityAgentState =
  | { readonly present: false }
  | {
      readonly present: true;
      readonly bodyId: string;
      readonly status: AgentStatus;
      /** Present only when the current state is waiting for a person. */
      readonly waiting: ActivityWaitingNow | null;
    };

export interface AgentLane {
  readonly key: string;
  readonly identity: AgentLaneIdentity;
  /** The agent's name as Agents shows it, or its address when it is not in the snapshot. */
  readonly label: string;
  readonly machineName: string | null;
  /** Cover the axis exactly, oldest first, without overlap. */
  readonly stretches: readonly AgentStretch[];
  /** Finished turns inside the axis, oldest first. */
  readonly moments: readonly TurnMoment[];
  readonly finishedTurns: ActivityCount;
  /** Of `finishedTurns`, how many were read afterwards. */
  readonly readAfterwardsTurns: number;
  readonly working: ActivityDuration;
  /** Observed share of the part of the axis in which this agent could have been there. */
  readonly coverage: ActivityCoverage;
  readonly now: ActivityAgentState;
}

/** Moments close enough to overlap on screen, drawn as one mark with a count. */
export interface MomentGroup {
  /** Horizontal position in pixels of the group's mark. */
  readonly x: number;
  readonly fromMs: number;
  readonly toMs: number;
  readonly count: number;
  readonly keys: readonly string[];
}

export interface FactoryMoment {
  readonly key: string;
  readonly kind: RepositoryMomentKind;
  readonly atMs: number;
  readonly repository: string;
  readonly number: number;
  readonly title: string;
  readonly url: string | null;
}

export interface FactoryDayCount {
  readonly dayStartMs: number;
  readonly date: string;
  readonly merged: number;
  readonly closed: number;
}

export type FactoryTimes =
  | {
      readonly known: true;
      readonly readAtMs: number;
      /** Inside the axis, oldest first. */
      readonly moments: readonly FactoryMoment[];
      /** True when older moments of the read were left out and may fall inside the axis. */
      readonly atLeast: boolean;
    }
  | { readonly known: false; readonly reason: 'not-read' }
  | {
      readonly known: false;
      readonly reason: 'times-not-kept';
      readonly readAtMs: number;
      /** Daily counts of the days that touch the axis; they carry no time of day. */
      readonly days: readonly FactoryDayCount[];
    };

export interface FactoryLane {
  readonly key: string;
  readonly factoryId: string;
  readonly name: string;
  readonly times: FactoryTimes;
}

/** A number and the keys of the lanes or moments it was counted from: `count === keys.length`. */
export interface ActivityCounted {
  readonly count: number;
  readonly keys: readonly string[];
}

export type ActivityPeriod =
  | { readonly kind: 'since'; readonly fromMs: number; readonly toMs: number }
  | {
      readonly kind: 'range';
      readonly range: ActivityRange;
      readonly fromMs: number;
      readonly toMs: number;
    };

export type ActivityLongestWait =
  | { readonly known: false; readonly reason: 'nobody-waiting' | 'start-not-reported' }
  | {
      readonly known: true;
      readonly forMs: number;
      readonly laneKey: string;
      /** True when another waiting agent did not report when it started. */
      readonly othersUnknown: boolean;
    };

export interface NeedsYouTile {
  readonly kind: 'needs-you';
  /** Counts the current state, so its period is now. */
  readonly period: { readonly kind: 'now'; readonly atMs: number };
  readonly agents: ActivityCounted;
  readonly longestWait: ActivityLongestWait;
}

type FinishedTurnsTileData =
  | { readonly known: false }
  | {
      readonly known: true;
      readonly turns: ActivityCounted;
      /** Agents that finished at least one turn. */
      readonly agents: ActivityCounted;
      /** Of `agents`, those no longer in the current snapshot. */
      readonly ended: ActivityCounted;
      /** Of `turns`, those read afterwards. */
      readonly readAfterwards: ActivityCounted;
      readonly atLeast: boolean;
      readonly coverage: ActivityCoverage;
    };

export interface FinishedTurnsTile {
  readonly kind: 'finished-turns';
  readonly period: ActivityPeriod;
  readonly data: FinishedTurnsTileData;
}

type RepositoryTileData =
  | {
      readonly known: false;
      readonly reason: 'no-factories' | 'times-not-known';
      readonly factoriesWithoutTimes: ActivityCounted;
    }
  | {
      readonly known: true;
      /** Merged pull requests or closed issues. */
      readonly items: ActivityCounted;
      /** Factories with at least one of them. */
      readonly factories: ActivityCounted;
      readonly factoriesWithoutTimes: ActivityCounted;
      readonly atLeast: boolean;
      /** The oldest read among the factories counted; later moments are not known yet. */
      readonly knownUntilMs: number;
    };

export interface RepositoryTile {
  readonly kind: 'merged' | 'closed';
  readonly period: ActivityPeriod;
  readonly data: RepositoryTileData;
}

export interface ActivityTiles {
  readonly needsYou: NeedsYouTile;
  readonly finishedTurns: FinishedTurnsTile;
  readonly merged: RepositoryTile;
  readonly closed: RepositoryTile;
}

export type ActivityTarget =
  | { readonly kind: 'agent'; readonly laneKey: string; readonly bodyId: string | null }
  | { readonly kind: 'factory'; readonly factoryId: string }
  | { readonly kind: 'url'; readonly url: string };

export type ActivityEntry =
  | {
      readonly kind: 'request';
      readonly key: string;
      /** When the wait started, or now when it was not reported (then `waitingSinceMs` is null). */
      readonly atMs: number;
      readonly waitingSinceMs: number | null;
      readonly laneKey: string;
      readonly label: string;
      /** The current request as Events shows it, or null when neither text nor kind is known. */
      readonly text: string | null;
      readonly isReportedText: boolean;
      readonly momentKeys: readonly string[];
      readonly target: ActivityTarget;
    }
  | {
      readonly kind: 'turns';
      readonly key: string;
      /** The latest turn of the group. */
      readonly atMs: number;
      readonly hourStartMs: number;
      readonly laneKey: string;
      readonly label: string;
      readonly count: number;
      readonly readAfterwards: boolean;
      readonly momentKeys: readonly string[];
      readonly target: ActivityTarget;
    }
  | {
      readonly kind: RepositoryMomentKind;
      readonly key: string;
      readonly atMs: number;
      readonly factoryId: string;
      readonly factoryName: string;
      readonly repository: string;
      readonly number: number;
      readonly title: string;
      readonly momentKeys: readonly string[];
      readonly target: ActivityTarget;
    };

export interface ActivityView {
  readonly axis: ActivityAxis;
  /** Observed share of the axis, for all of Simian Space. */
  readonly coverage: ActivityCoverage;
  /** All lanes in order; the view shows six and then the rest. */
  readonly agentLanes: readonly AgentLane[];
  readonly factoryLanes: readonly FactoryLane[];
  readonly tiles: ActivityTiles;
  /** Newest first, covering the axis and the tiles' period, whichever starts earlier. */
  readonly entries: readonly ActivityEntry[];
}
