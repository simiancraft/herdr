/**
 * Runtime collector for the local daily observation history record.
 *
 * Collects live agent state transitions, observation coverage spans, and hourly
 * factory phase counts in memory and flushes them to `io/history.ts` at most once
 * a minute. What is not saved yet goes to the next build or opening. Never records synthetic Demo data, never writes
 * titles/names/text, and never performs I/O during `render()`.
 */

import type { AsyncContext, Context } from 'gpui-kit';
import { isChecking } from '../io/herdr.ts';
import {
  type HistoryIoDeps,
  mergeAndSaveHistoryDay,
  pruneOldHistoryFiles,
  type SaveHistoryResult,
} from '../io/history.ts';
import { BURNDOWN_BLUEPRINT } from '../model/blueprint.data.ts';
import { formatTooMuchSince, formatUnsavedSince } from '../model/format/history-days.ts';
import { createEmptyDayRecord, mergeDayRecords } from '../model/history/record.ts';
import {
  formatLocalDateKey,
  localHourStartMs,
  splitSpanByLocalDay,
} from '../model/history/time.ts';
import {
  formatHistoryAgentKey,
  goneEntry,
  HISTORY_FLUSH_INTERVAL_MS,
  HISTORY_MAX_CONTINUOUS_GAP_MS,
  HISTORY_RETENTION_DAYS,
  HISTORY_SCHEMA_VERSION,
  type HistoryAgentChange,
  type HistoryAgentKey,
  type HistoryAgentState,
  type HistoryBoardHourSample,
  type HistoryCoverageSpan,
  type HistoryDayRecord,
  historyBoardKey,
  parseHistoryAgentAddress,
} from '../model/history/types.ts';
import { connectionStateOf } from '../model/live/draft.ts';
import type { Factory, LiveInput } from '../model/types.ts';
import { HistoryHandover, type UnsavedPiece, unsavedPiece } from './history-handover.ts';

/** Herdr ends a save that computes too long without a word to it; after this it is given up. */
const SAVE_GIVEN_UP_AFTER_MS = 2 * 60_000;
/**
 * What fails to be saved piles up. Kept in pieces of this size, neither a look nor a save has more
 * to compute after a day than after a minute.
 */
const PIECE_FULL_AT_CHARS = 32 * 1024;

interface LastObservedAgent {
  readonly agent: HistoryAgentKey;
  readonly state: HistoryAgentState;
  readonly turn: number | null;
  /** Not seen any more, and nobody can say whether it is still there. */
  readonly isOutOfReach?: boolean;
}

interface PendingDayBucket {
  readonly spans: HistoryCoverageSpan[];
  readonly changes: HistoryAgentChange[];
  readonly boardHours: Map<string, HistoryBoardHourSample>;
}

export interface HistoryRecorderOptions {
  readonly ioDeps?: HistoryIoDeps;
  readonly flushIntervalMs?: number;
  readonly maxContinuousGapMs?: number;
  readonly retentionDays?: number;
  readonly isChecking?: () => boolean;
  /** What outlives a build and an opening; the unsaved days are handed over there. */
  readonly engine?: object;
}

/**
 * Buffers live observation deltas per local day and persists them at most once a minute.
 */
export class HistoryRecorder {
  private readonly ioDeps: HistoryIoDeps | undefined;
  private readonly flushIntervalMs: number;
  private readonly maxContinuousGapMs: number;
  private readonly retentionDays: number;
  private readonly checkGuard: () => boolean;
  private readonly handover: HistoryHandover | null;

  private readonly pendingByDate = new Map<string, PendingDayBucket>();
  /** Taken out of the buckets to be saved and not in the files yet, in the order of time. */
  private pieces: readonly UnsavedPiece[];
  private readonly lastAgents = new Map<string, LastObservedAgent>();
  private readonly knownKeyByAddress = new Map<string, HistoryAgentKey>();
  private readonly lastBoardHourSig = new Map<string, string>();
  private activeSpanStartMs: number | null = null;
  private activeSpanEndMs: number | null = null;
  private lastFlushAtMs: number | null = null;
  private lastPrunedDate: string | null = null;
  private activeFlush: Promise<void> | null = null;
  private flushBeganAtMs = 0;
  /** The start of what is waiting since a save failed; null while saving works. */
  private unsavedSinceMs: number | null = null;
  /** The start of a part that was too long for one file, so that its oldest entries are lost. */
  private cutSinceMs: number | null = null;
  private lastSavedDate: string | null = null;
  /** A file begun in the middle of a day holds none of the agents that did not change since. */
  private needsList = false;
  private nowMs = 0;
  private closed = false;
  /** Counts the agent changes recorded so far, so a reader knows when to look again. */
  recordedChanges = 0;

  constructor(options?: HistoryRecorderOptions) {
    this.ioDeps = options?.ioDeps;
    this.flushIntervalMs = options?.flushIntervalMs ?? HISTORY_FLUSH_INTERVAL_MS;
    this.maxContinuousGapMs = options?.maxContinuousGapMs ?? HISTORY_MAX_CONTINUOUS_GAP_MS;
    this.retentionDays = options?.retentionDays ?? HISTORY_RETENTION_DAYS;
    this.checkGuard = options?.isChecking ?? isChecking;
    const engine = this.checkGuard() ? undefined : options?.engine;
    this.handover = engine === undefined ? null : new HistoryHandover(engine);
    this.pieces = this.handover?.taken ?? [];
    this.leaveUnsaved();
  }

  /**
   * Records one live observation point in memory without touching disk.
   * Opens a fresh coverage span after any gap longer than `maxContinuousGapMs`
   * so nothing is ever inferred across an unobserved gap.
   */
  observe(input: LiveInput | null, factories: readonly Factory[], nowMs: number): void {
    if (this.closed || !Number.isFinite(nowMs) || nowMs <= 0) return;

    const hadGap =
      this.activeSpanStartMs === null ||
      this.activeSpanEndMs === null ||
      nowMs < this.activeSpanEndMs ||
      nowMs - this.activeSpanEndMs > this.maxContinuousGapMs;

    if (hadGap) {
      this.activeSpanStartMs = nowMs;
      this.activeSpanEndMs = nowMs;
      this.lastAgents.clear();
    } else if (this.activeSpanEndMs !== null && nowMs > this.activeSpanEndMs) {
      this.recordSpanSlices(this.activeSpanEndMs, nowMs);
      this.activeSpanEndMs = nowMs;
    }

    if (hadGap) {
      this.recordSpanSlices(nowMs, nowMs);
    }

    if (input !== null) {
      this.observeAgents(input, nowMs);
    }
    this.observeFactories(factories, nowMs);
  }

  /**
   * Called from the view's periodic timer tick: observes live state and schedules a
   * disk flush at most once every `flushIntervalMs` (default 60 s).
   */
  tick(
    input: LiveInput | null,
    factories: readonly Factory[],
    nowMs: number,
    cx: Context | AsyncContext,
  ): void {
    if (this.closed || this.checkGuard()) return;
    this.nowMs = nowMs;
    this.observe(input, factories, nowMs);
    this.giveUpLostSave(nowMs);
    if (this.shouldFlush(nowMs)) {
      this.lastFlushAtMs = nowMs;
      this.spawnFlush(nowMs, cx);
    }
    // Last, so that nothing it costs can stand in the way of a save.
    this.leaveUnsaved();
  }

  /**
   * Flushes all pending day deltas immediately (for tests).
   * If a write is already running, waits for it to finish and then writes any newer deltas once.
   */
  async flushNow(nowMs: number): Promise<void> {
    if (this.checkGuard()) return;
    if (this.activeFlush !== null) {
      await this.activeFlush;
      if (this.checkGuard() || this.pendingByDate.size === 0) return;
      if (this.activeFlush !== null) {
        await this.activeFlush;
        return;
      }
    }
    await this.startSingleFlush(nowMs);
  }

  /** Returns a read-only view of buffered un-flushed day records (useful for unit tests). */
  pendingRecords(): readonly HistoryDayRecord[] {
    const out: HistoryDayRecord[] = [];
    for (const [date, bucket] of this.pendingByDate.entries()) {
      out.push(bucketToDayRecord(date, bucket));
    }
    return out.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  }

  /**
   * Everything recorded that is not in the files yet: the pieces that wait for a save and the
   * buffered days. A reader adds these to the stored days, or the last minute looks unobserved.
   */
  unsavedRecords(): readonly HistoryDayRecord[] {
    return [...this.pieces.map((piece) => piece.day), ...this.pendingRecords()];
  }

  /** Says since when nothing could be saved; what is waiting is kept and tried again. */
  get saveFailure(): string | undefined {
    if (this.unsavedSinceMs !== null) return formatUnsavedSince(this.unsavedSinceMs, this.nowMs);
    return this.cutSinceMs === null ? undefined : formatTooMuchSince(this.cutSinceMs, this.nowMs);
  }

  /** Ends the recording. What is not in the files yet stays with the handover. */
  close(): void {
    this.closed = true;
    this.lastAgents.clear();
    this.knownKeyByAddress.clear();
    this.lastBoardHourSig.clear();
  }

  private giveUpLostSave(nowMs: number): void {
    if (this.activeFlush === null || nowMs - this.flushBeganAtMs < SAVE_GIVEN_UP_AFTER_MS) return;
    this.activeFlush = null;
    this.noteFailure();
  }

  private noteFailure(): void {
    this.unsavedSinceMs = this.pieces[0]?.day.spans[0]?.startMs ?? this.nowMs;
  }

  private shouldFlush(nowMs: number): boolean {
    if (this.activeFlush !== null || this.pendingByDate.size === 0) return false;
    if (this.lastFlushAtMs === null) return true;
    return nowMs - this.lastFlushAtMs >= this.flushIntervalMs;
  }

  private spawnFlush(nowMs: number, cx: Context | AsyncContext): void {
    cx.spawn(() => this.startSingleFlush(nowMs));
  }

  private startSingleFlush(nowMs: number): Promise<void> {
    if (this.activeFlush !== null) return this.activeFlush;
    this.takePending();
    if (this.pieces.length === 0) return Promise.resolve();
    this.lastFlushAtMs = nowMs;
    this.flushBeganAtMs = nowMs;
    this.nowMs = nowMs;
    const run: Promise<void> = this.savePieces(nowMs, () => this.activeFlush !== run).finally(
      () => {
        if (this.activeFlush === run) this.activeFlush = null;
      },
    );
    this.activeFlush = run;
    return run;
  }

  private async savePieces(nowMs: number, isGivenUp: () => boolean): Promise<void> {
    const failedDates = new Set<string>();
    for (const piece of this.pieces) {
      const { date, spans } = piece.day;
      // What stands in the way of one piece of a day does so for the others, too.
      if (failedDates.has(date)) continue;
      const res = await this.saveDay(piece.day);
      // Its pieces are with the next save by now, and that one speaks for itself.
      if (isGivenUp()) return;
      if (res.saved) {
        this.pieces = this.pieces.filter((other) => other !== piece);
        if (res.trimmed) this.cutSinceMs = spans[0]?.startMs ?? nowMs;
        if (res.isNewFile && date === this.lastSavedDate) this.needsList = true;
        this.lastSavedDate = date;
        // Many pieces may take longer than one save may.
        this.flushBeganAtMs = this.nowMs;
        this.leaveUnsaved();
      } else if (res.reason !== 'checking') {
        failedDates.add(date);
      }
    }
    if (failedDates.size > 0) this.noteFailure();
    else this.unsavedSinceMs = null;
    const todayKey = formatLocalDateKey(nowMs);
    if (this.lastPrunedDate !== todayKey) {
      await pruneOldHistoryFiles(nowMs, this.retentionDays, this.ioDeps);
      this.lastPrunedDate = todayKey;
    }
  }

  /** What a save throws is a failed save like any other: its day stays in memory. */
  private async saveDay(delta: HistoryDayRecord): Promise<SaveHistoryResult> {
    try {
      return await mergeAndSaveHistoryDay(delta, this.ioDeps);
    } catch {
      return { saved: false, reason: 'io-error' };
    }
  }

  private observeAgents(input: LiveInput, nowMs: number): void {
    const current = extractLiveAgents(input, this.knownKeyByAddress);
    const dateKey = formatLocalDateKey(nowMs);
    const bucket = this.ensureBucket(dateKey);

    for (const [keyStr, obs] of current.entries()) {
      const prev = this.lastAgents.get(keyStr);
      if (prev === undefined || prev.isOutOfReach === true) {
        this.recordedChanges += 1;
        bucket.changes.push({
          atMs: nowMs,
          agent: obs.agent,
          from: null,
          to: obs.state,
          turn: obs.turn,
        });
        this.lastAgents.set(keyStr, obs);
      } else if (prev.state !== obs.state || (obs.turn !== null && obs.turn !== prev.turn)) {
        const effectiveTurn = obs.turn ?? prev.turn;
        this.recordedChanges += 1;
        bucket.changes.push({
          atMs: nowMs,
          agent: obs.agent,
          from: prev.state,
          to: obs.state,
          turn: obs.turn,
        });
        this.lastAgents.set(keyStr, {
          agent: obs.agent,
          state: obs.state,
          turn: effectiveTurn,
        });
      } else if (this.needsList) {
        this.recordedChanges += 1;
        bucket.changes.push({
          atMs: nowMs,
          agent: obs.agent,
          from: null,
          to: obs.state,
          turn: obs.turn,
        });
      }
    }
    this.needsList = false;

    for (const [keyStr, last] of this.lastAgents) {
      if (!current.has(keyStr)) bucket.changes.push(...this.missAgent(keyStr, last, input, nowMs));
    }
  }

  /** What to record of an agent that a look did not find, so that its last state goes no further. */
  private missAgent(
    keyStr: string,
    last: LastObservedAgent,
    input: LiveInput,
    nowMs: number,
  ): readonly HistoryAgentChange[] {
    const { agent, state } = last;
    if (isKnownGone(input, agent)) {
      this.lastAgents.delete(keyStr);
      this.recordedChanges += 1;
      return [goneEntry(agent, nowMs)];
    }
    if (last.isOutOfReach === true) return [];
    this.lastAgents.set(keyStr, { ...last, isOutOfReach: true });
    if (state === 'unknown') return [];
    this.recordedChanges += 1;
    return [{ atMs: nowMs, agent, from: state, to: 'unknown', turn: null }];
  }

  private observeFactories(factories: readonly Factory[], nowMs: number): void {
    if (factories.length === 0) return;
    const hourMs = localHourStartMs(nowMs);
    const dateKey = formatLocalDateKey(hourMs);
    const bucket = this.ensureBucket(dateKey);

    for (const factory of factories) {
      if (
        factory.fromCache ||
        factory.staleError !== null ||
        // Boards are read only while Factories is open: older counts say nothing about this hour.
        factory.refreshedAtMs < hourMs ||
        !(factory.phases.length || factory.summary)
      )
        continue;
      const boardKey = historyBoardKey(factory.id);
      const phases = countCardsPerPhase(factory);
      const sig = formatPhaseCountsSignature(phases);
      const mapKey = `${boardKey}|${hourMs}`;
      if (this.lastBoardHourSig.get(mapKey) === sig) continue;
      this.lastBoardHourSig.set(mapKey, sig);
      bucket.boardHours.set(mapKey, {
        boardKey,
        hourMs,
        recordedAtMs: nowMs,
        phases,
      });
    }
  }

  private recordSpanSlices(startMs: number, endMs: number): void {
    for (const slice of splitSpanByLocalDay(startMs, endMs)) {
      const bucket = this.ensureBucket(slice.date);
      bucket.spans.push({ startMs: slice.startMs, endMs: slice.endMs });
    }
  }

  private ensureBucket(dateKey: string): PendingDayBucket {
    let bucket = this.pendingByDate.get(dateKey);
    if (bucket === undefined) {
      bucket = { spans: [], changes: [], boardHours: new Map() };
      this.pendingByDate.set(dateKey, bucket);
    }
    return bucket;
  }

  /** Moves the buffered days to the pieces: into the last one of their day until that is full. */
  private takePending(): void {
    const pieces = [...this.pieces];
    for (const day of this.pendingRecords()) {
      const open = pieces.filter((piece) => piece.day.date === day.date).at(-1);
      if (open === undefined || open.text.length >= PIECE_FULL_AT_CHARS) {
        pieces.push(unsavedPiece(day));
      } else {
        pieces[pieces.indexOf(open)] = unsavedPiece(mergeDayRecords(open.day, day));
      }
    }
    this.pieces = pieces;
    this.pendingByDate.clear();
  }

  private leaveUnsaved(): void {
    this.handover?.leave([...this.pieces, ...this.pendingRecords().map(unsavedPiece)]);
  }
}

function bucketToDayRecord(date: string, bucket: PendingDayBucket): HistoryDayRecord {
  return mergeDayRecords(createEmptyDayRecord(date), {
    version: HISTORY_SCHEMA_VERSION,
    date,
    spans: bucket.spans,
    changes: bucket.changes,
    boardHours: [...bucket.boardHours.values()],
  });
}

/** Herdr keeps the rows of a machine that it lost, with the state they had. Those are not seen. */
function isReporting({ machines }: LiveInput, machine: string | null): boolean {
  const listed = machines.find(({ name }) => name === machine);
  const connection = connectionStateOf(listed);
  return listed !== undefined && connection !== 'unavailable' && connection !== 'loading';
}

/** Its machine answers and lists no terminal of which this build cannot tell whether it runs. */
function isKnownGone({ machines, terminals }: LiveInput, { machine, terminal }: HistoryAgentKey) {
  if (connectionStateOf(machines.find(({ name }) => name === machine)) !== 'connected')
    return false;
  const address = machine === null ? terminal : `${machine}/${terminal}`;
  return !terminals.some((row) => row.address === address && row.state === 'unknown');
}

function extractLiveAgents(
  input: LiveInput,
  knownKeyByAddress: Map<string, HistoryAgentKey>,
): Map<string, LastObservedAgent> {
  const out = new Map<string, LastObservedAgent>();
  const agentStatusByAddress = new Map<string, HistoryAgentState>();
  for (const agent of input.agents) {
    agentStatusByAddress.set(agent.address, agent.status);
  }

  for (const term of input.terminals) {
    if (term.state !== 'live') continue;
    const status = term.status ?? agentStatusByAddress.get(term.address) ?? null;
    if (status === null) continue;
    const parsed = parseHistoryAgentAddress(term.address, term.createdMs ?? null);
    if (parsed === null || !isReporting(input, parsed.machine)) continue;
    const key = resolveAgentKeyWithContinuity(parsed, knownKeyByAddress);
    const keyStr = formatHistoryAgentKey(key);
    out.set(keyStr, {
      agent: key,
      state: status,
      turn: term.turn ?? null,
    });
  }

  // Fallback for agents reported in `agents()` without a matching `terminals()` row.
  for (const agent of input.agents) {
    const parsed = parseHistoryAgentAddress(agent.address, null);
    if (parsed === null || !isReporting(input, parsed.machine)) continue;
    const alreadySeen = hasTerminalAddress(out, parsed.machine, parsed.terminal);
    if (alreadySeen) continue;
    const key = resolveAgentKeyWithContinuity(parsed, knownKeyByAddress);
    out.set(formatHistoryAgentKey(key), {
      agent: key,
      state: agent.status,
      turn: null,
    });
  }

  return out;
}

function resolveAgentKeyWithContinuity(
  parsed: HistoryAgentKey,
  knownKeyByAddress: Map<string, HistoryAgentKey>,
): HistoryAgentKey {
  const slotKey = formatAddressSlotKey(parsed.machine, parsed.terminal);
  if (parsed.startMs !== null) {
    knownKeyByAddress.set(slotKey, parsed);
    return parsed;
  }
  const existing = knownKeyByAddress.get(slotKey);
  if (existing !== undefined) {
    return existing;
  }
  knownKeyByAddress.set(slotKey, parsed);
  return parsed;
}

function formatAddressSlotKey(machine: string | null, terminal: string): string {
  const machinePart = machine === null ? '' : encodeURIComponent(machine);
  return `${machinePart}|${encodeURIComponent(terminal)}`;
}

function hasTerminalAddress(
  map: ReadonlyMap<string, LastObservedAgent>,
  machine: string | null,
  terminal: string,
): boolean {
  for (const item of map.values()) {
    if (item.agent.machine === machine && item.agent.terminal === terminal) {
      return true;
    }
  }
  return false;
}

function countCardsPerPhase(factory: Factory): Map<string, number> {
  // Registered detail carries the same counts as its overview. Opening it cannot
  // turn closed cards in their old stations into new activity.
  if (factory.summary) {
    const summary = new Map<string, number>();
    for (const phase of BURNDOWN_BLUEPRINT.phases) summary.set(`phase-${phase.key}`, 0);
    summary.set('phase-board-only', 0);
    // Keep user-defined board labels out of the history file.
    for (const [label, n] of Object.entries(factory.summary.phases)) {
      const name = label
        .replace(/^[^a-z0-9]+/i, '')
        .trim()
        .toLowerCase();
      const known = BURNDOWN_BLUEPRINT.phases.find((p) => p.label.toLowerCase() === name);
      const id = known ? `phase-${known.key}` : 'phase-board-only';
      summary.set(id, (summary.get(id) ?? 0) + n);
    }
    if (factory.summary.line) summary.set('phase-terminal', factory.summary.line.done);
    return summary;
  }
  const stationToPhase = new Map<string, string>();
  for (const station of factory.stations) {
    stationToPhase.set(station.id, station.phaseId);
  }
  const counts = new Map<string, number>();
  for (const phase of factory.phases) {
    counts.set(phase.id, 0);
  }
  for (const card of factory.cards) {
    if (card.stationId === null) continue;
    const phaseId = stationToPhase.get(card.stationId);
    if (phaseId === undefined) continue;
    counts.set(phaseId, (counts.get(phaseId) ?? 0) + 1);
  }
  return counts;
}

function formatPhaseCountsSignature(phases: ReadonlyMap<string, number>): string {
  const keys = [...phases.keys()].sort();
  return keys.map((k) => `${k}:${phases.get(k) ?? 0}`).join(',');
}
