/**
 * Canonical pure types and constants for the local observation history record.
 * Domain ontology: this feature is about a `record`; its children are `changes`
 * (agent state transitions, observation coverage spans, and hourly phase counts).
 *
 * Strictly stores only timestamps, stable opaque keys, enum states, turn numbers,
 * and integer counts per phase: zero titles, zero human names, zero free text.
 * Imports ONLY from `model/` (zero `io/`, `ui/`, `herdr`, or `gpui-kit` imports).
 */

import type { AgentStatus } from '../types.ts';
import type { LaterLists } from './later-lists.ts';

export const HISTORY_LEGACY_SCHEMA_VERSION = 1;
/**
 * May only go up once every home in use runs a build that reads the parts beside a day: an older
 * one starts a newer day anew in its place. What a build would leave out needs a new number; a list
 * of its own, as `later-lists.ts` keeps it, does not.
 */
export const HISTORY_SCHEMA_VERSION = 2;
export const HISTORY_RETENTION_DAYS = 14;
/** The limit of one file. A day that outgrows it goes on in a new one. */
export const HISTORY_MAX_BYTES_PER_DAY = 256 * 1024;
/** Files beside one day, so that one damaged again and again does not fill the disk. */
export const HISTORY_MAX_PARTS_PER_DAY = 16;
export const HISTORY_FLUSH_INTERVAL_MS = 60_000;
export const HISTORY_STEP_MS = 5 * 60_000;
export const HISTORY_MAX_CONTINUOUS_GAP_MS = 90_000;
const HISTORY_TALK_ADDRESS_PATTERN = /^(?:[A-Za-z0-9._-]{1,64}\/)?t[0-9a-z]{1,8}$/;

/** Disclosure shown by screens consuming this record. */
export const HISTORY_RECORDED_NOTE = 'Recorded while Simian Space was open.';

export type HistoryAgentState = AgentStatus;
export type HistoryAfterwardsSoftware = 'claude-code' | 'codex';
export type HistoryAfterwardsState = 'live' | 'ended';

/**
 * Stable identity of one live agent terminal: machine name (`null` for local),
 * bare terminal id (`t6`), and terminal creation timestamp (`created_ms`).
 * Including `startMs` keeps a reused terminal address distinct from an older session.
 */
export interface HistoryAgentKey {
  readonly machine: string | null;
  readonly terminal: string;
  readonly startMs: number | null;
}

/** One contiguous interval `[startMs, endMs]` during which Simian Space was actively observing. */
export interface HistoryCoverageSpan {
  readonly startMs: number;
  readonly endMs: number;
}

/**
 * One observed agent state transition or initial sighting (`from: null`) inside a covered span.
 * Never carries titles, names, prompts, or messages.
 */
export interface HistoryAgentChange {
  readonly atMs: number;
  readonly agent: HistoryAgentKey;
  readonly from: HistoryAgentState | null;
  readonly to: HistoryAgentState;
  readonly turn: number | null;
}

/**
 * The entry for an agent that was gone at a look. It uses what every build of this version can read:
 * from unknown to unknown, without a turn. An older build shows the time after it as not observed.
 */
export function goneEntry(agent: HistoryAgentKey, atMs: number): HistoryAgentChange {
  return { atMs, agent, from: 'unknown', to: 'unknown', turn: null };
}

/** No state that Herdr reports is recorded like this: an entry needs a new state or a new turn. */
export function isGoneEntry({ from, to, turn }: HistoryAgentChange): boolean {
  return from === 'unknown' && to === 'unknown' && turn === null;
}

/** One hourly snapshot of card counts per phase for a single opaque board key. */
export interface HistoryBoardHourSample {
  readonly boardKey: string;
  readonly hourMs: number;
  readonly recordedAtMs: number;
  readonly phases: ReadonlyMap<string, number>;
}

/** One finished turn recovered afterwards from an agent's session record on disk. */
export interface HistoryAfterwardsTurn {
  readonly atMs: number;
  readonly durationMs: number | null;
}

/**
 * One session record's activity recovered afterwards on one local calendar day.
 * Ended records carry `'ended'`, `software`, and timestamps (`recordAtMs`, `lastAtMs`)
 * without an invented name (`terminal: null` when never matched to a live terminal).
 * Records belonging to a running terminal carry its Herdr `(machine, terminal, startMs)`.
 */
export interface HistoryAfterwardsRecord {
  readonly machine: string | null;
  readonly software: HistoryAfterwardsSoftware;
  readonly state: HistoryAfterwardsState;
  readonly terminal: string | null;
  readonly startMs: number | null;
  readonly recordAtMs: number;
  /**
   * Epoch ms from which this record was actually read (`> recordAtMs` when truncated at the
   * 8 MB per-record tail cap). Before `readFromMs`, the record was not read and is a gap.
   */
  readonly readFromMs?: number;
  readonly lastAtMs: number;
  readonly turns: readonly HistoryAfterwardsTurn[];
  readonly questions: readonly number[];
}

/**
 * One inter-agent message delivery persisted in `history/<YYYY-MM-DD>.json`.
 * `from` is a validated Herdr terminal address (`t1` or `machine/t1`), or `null`
 * for `"sender unknown"` (counted only). Never stores any word of text or length.
 */
export interface HistoryTalk {
  readonly atMs: number;
  readonly from: string | null;
  readonly to: string;
}

/** What is wrong with the files of a day: some of it, or all of it, or its file held nothing. */
export type DayProblem = 'partly' | 'unreadable' | 'empty';

/** One local calendar day's persisted history file (`history/<YYYY-MM-DD>.json`). */
export interface HistoryDayRecord {
  readonly version: typeof HISTORY_SCHEMA_VERSION;
  readonly date: string;
  readonly spans: readonly HistoryCoverageSpan[];
  readonly changes: readonly HistoryAgentChange[];
  readonly boardHours: readonly HistoryBoardHourSample[];
  readonly readAfterwards?: readonly HistoryAfterwardsRecord[];
  readonly talks?: readonly HistoryTalk[];
  /** What a later build added, kept for it. */
  readonly laterLists?: LaterLists;
}

/** Per-agent daily flow summary computed strictly inside covered spans. */
export interface AgentDaySummary {
  readonly agent: HistoryAgentKey;
  readonly date: string;
  /** Completed turns observed inside covered spans ("finished turns", never "performance"). */
  readonly finishedTurns: number;
  /** Seconds observed in `'working'` state inside covered spans. */
  readonly workingSec: number;
  /** Seconds observed in `'blocked'` state waiting for a person inside covered spans. */
  readonly waitingSec: number;
  /** Longest single contiguous `'blocked'` wait inside covered spans, in seconds. */
  readonly longestWaitSec: number;
  /** Total seconds Simian Space was open and observing on this day. */
  readonly coveredSec: number;
  /** True when the day had less than full coverage (at least one gap). */
  readonly hasGap: boolean;
  readonly note: string;
}

/**
 * Per-agent five-minute flow bucket for screens.
 * When `coveredSec === 0` (a gap), `finishedTurns` and `waitingSec` are `null`, never `0`.
 */
export interface AgentFiveMinuteStep {
  readonly startMs: number;
  readonly endMs: number;
  readonly finishedTurns: number | null;
  readonly waitingSec: number | null;
  readonly coveredSec: number;
  readonly coverageRatio: number;
}

/** Per-factory hourly phase counts; `phases` is `null` for hours without a sample (gap). */
export interface FactoryPhaseHourPoint {
  readonly hourMs: number;
  readonly phases: ReadonlyMap<string, number> | null;
  readonly recordedAtMs: number | null;
}

/** Combined daily summary keeping live-observed activity and afterwards-recovered activity distinct. */
export interface CombinedDayActivitySummary {
  readonly date: string;
  readonly observedFinishedTurns: number;
  readonly afterwardsFinishedTurns: number;
  readonly totalFinishedTurns: number;
  readonly afterwardsQuestions: number;
  readonly afterwardsRecords: readonly HistoryAfterwardsRecord[];
}

const OPAQUE_BOARD_KEY_PATTERN = /^b-[0-9a-f]{16}$/;

/** Returns true strictly for a valid Herdr terminal talk address (`t6` or `machine/t6`). */
export function isValidTalkAddress(value: unknown): value is string {
  return typeof value === 'string' && HISTORY_TALK_ADDRESS_PATTERN.test(value);
}

/**
 * Resolves a sender address against the receiver's machine:
 * - An address without a machine (`t4`) inherits the receiver's machine (`east/t4`, or `t4` locally).
 * - Returns `null` ("sender unknown") for anything not matching `HISTORY_TALK_ADDRESS_PATTERN`.
 */
export function resolveTalkSenderAddress(
  rawSender: string | null,
  receiverAddress: string,
): string | null {
  if (rawSender === null || !isValidTalkAddress(rawSender)) {
    return null;
  }
  if (rawSender.includes('/')) {
    return rawSender;
  }
  const receiverSlash = receiverAddress.indexOf('/');
  if (receiverSlash <= 0) {
    return rawSender;
  }
  const qualified = `${receiverAddress.slice(0, receiverSlash)}/${rawSender}`;
  return isValidTalkAddress(qualified) ? qualified : null;
}

/** Formats a deterministic collision-free map key for one `HistoryAgentKey`. */
export function formatHistoryAgentKey(key: HistoryAgentKey): string {
  const machinePart = key.machine === null ? '' : encodeURIComponent(key.machine);
  const terminalPart = encodeURIComponent(key.terminal);
  const startPart = key.startMs === null ? '' : String(key.startMs);
  return `${machinePart}|${terminalPart}|${startPart}`;
}

/** Splits a Herdr terminal address (`t6` or `machine/t6`) into `(machine, terminal)`. */
export function parseHistoryAgentAddress(
  address: string,
  startMs: number | null,
): HistoryAgentKey | null {
  const trimmed = address.trim();
  if (trimmed.length === 0) return null;
  const slash = trimmed.indexOf('/');
  if (slash < 0) {
    return { machine: null, terminal: trimmed, startMs };
  }
  const machine = trimmed.slice(0, slash).trim();
  const terminal = trimmed.slice(slash + 1).trim();
  if (terminal.length === 0) return null;
  return { machine: machine.length > 0 ? machine : null, terminal, startMs };
}

/**
 * Derives an opaque 16-hex-character board key (`b-<hex>`) from any factory identifier so
 * no board title, owner login, or repository name is ever written to a history file.
 * Already-opaque keys pass through unchanged.
 */
export function historyBoardKey(factoryIdOrKey: string): string {
  if (OPAQUE_BOARD_KEY_PATTERN.test(factoryIdOrKey)) {
    return factoryIdOrKey;
  }
  return `b-${fingerprint(factoryIdOrKey)}`;
}

/** 16 hex characters that tell texts apart; no protection against someone who wants a double. */
export function fingerprint(text: string): string {
  const h1 = fnv1a32(text, 0x811c9dc5);
  const h2 = fnv1a32(`${text}\u0000simian-history`, 0x01000193);
  return `${h1.toString(16).padStart(8, '0')}${h2.toString(16).padStart(8, '0')}`;
}

function fnv1a32(input: string, offsetBasis: number): number {
  let hash = offsetBasis >>> 0;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619) >>> 0;
  }
  return hash >>> 0;
}
