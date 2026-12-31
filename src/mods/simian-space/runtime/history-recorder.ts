/**
 * Runtime collector for the local daily observation history record.
 *
 * Collects live agent state transitions, observation coverage spans, and hourly
 * factory phase counts in memory and flushes them to `io/history.ts` at most once
 * a minute (and once on close). Never records synthetic Demo data, never writes
 * titles/names/text, and never performs I/O during `render()`.
 */

import type { AsyncContext, Context } from 'gpui-kit';
import { isChecking } from '../io/herdr.ts';
import { type HistoryIoDeps, mergeAndSaveHistoryDay, pruneOldHistoryFiles } from '../io/history.ts';
import { BURNDOWN_BLUEPRINT } from '../model/blueprint.data.ts';
import { createEmptyDayRecord, mergeDayRecords } from '../model/history/record.ts';
import {
  formatLocalDateKey,
  localHourStartMs,
  splitSpanByLocalDay,
} from '../model/history/time.ts';
import {
  formatHistoryAgentKey,
  HISTORY_FLUSH_INTERVAL_MS,
  HISTORY_MAX_CONTINUOUS_GAP_MS,
  HISTORY_RETENTION_DAYS,
  type HistoryAgentChange,
  type HistoryAgentKey,
  type HistoryAgentState,
  type HistoryBoardHourSample,
  type HistoryCoverageSpan,
  type HistoryDayRecord,
  historyBoardKey,
  parseHistoryAgentAddress,
} from '../model/history/types.ts';
import type { Factory, LiveInput } from '../model/types.ts';

interface LastObservedAgent {
  readonly agent: HistoryAgentKey;
  readonly state: HistoryAgentState;
  readonly turn: number | null;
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

  private readonly pendingByDate = new Map<string, PendingDayBucket>();
  private readonly lastAgents = new Map<string, LastObservedAgent>();
  private readonly lastBoardHourSig = new Map<string, string>();
  private activeSpanStartMs: number | null = null;
  private activeSpanEndMs: number | null = null;
  private lastFlushAtMs: number | null = null;
  private lastPrunedDate: string | null = null;
  private flushing = false;
  private closed = false;

  constructor(options?: HistoryRecorderOptions) {
    this.ioDeps = options?.ioDeps;
    this.flushIntervalMs = options?.flushIntervalMs ?? HISTORY_FLUSH_INTERVAL_MS;
    this.maxContinuousGapMs = options?.maxContinuousGapMs ?? HISTORY_MAX_CONTINUOUS_GAP_MS;
    this.retentionDays = options?.retentionDays ?? HISTORY_RETENTION_DAYS;
    this.checkGuard = options?.isChecking ?? isChecking;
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
    this.observe(input, factories, nowMs);
    if (!this.shouldFlush(nowMs)) return;
    this.lastFlushAtMs = nowMs;
    this.spawnFlush(nowMs, cx);
  }

  /** Flushes all pending day deltas immediately (for tests or controlled shutdown). */
  async flushNow(nowMs: number): Promise<void> {
    if (this.checkGuard() || this.flushing) return;
    const snapshots = this.takePendingSnapshots();
    if (snapshots.length === 0) return;
    this.flushing = true;
    this.lastFlushAtMs = nowMs;
    try {
      for (const delta of snapshots) {
        const res = await mergeAndSaveHistoryDay(delta, this.ioDeps);
        if (!res.saved && res.reason !== 'checking') {
          this.requeueFailedDelta(delta);
        }
      }
      const todayKey = formatLocalDateKey(nowMs);
      if (this.lastPrunedDate !== todayKey) {
        await pruneOldHistoryFiles(nowMs, this.retentionDays, this.ioDeps);
        this.lastPrunedDate = todayKey;
      }
    } finally {
      this.flushing = false;
    }
  }

  /** Returns a read-only view of buffered un-flushed day records (useful for unit tests). */
  pendingRecords(): readonly HistoryDayRecord[] {
    const out: HistoryDayRecord[] = [];
    for (const [date, bucket] of this.pendingByDate.entries()) {
      out.push(bucketToDayRecord(date, bucket));
    }
    return out.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  }

  /** Marks the recorder closed and drops in-memory tracking cleanly. */
  close(cx?: Context | AsyncContext, nowMs = Date.now()): void {
    if (this.closed) return;
    if (cx !== undefined && !this.checkGuard() && this.pendingByDate.size > 0) {
      this.spawnFlush(nowMs, cx);
    }
    this.closed = true;
    this.lastAgents.clear();
    this.lastBoardHourSig.clear();
  }

  private shouldFlush(nowMs: number): boolean {
    if (this.flushing || this.pendingByDate.size === 0) return false;
    if (this.lastFlushAtMs === null) return true;
    return nowMs - this.lastFlushAtMs >= this.flushIntervalMs;
  }

  private spawnFlush(nowMs: number, cx: Context | AsyncContext): void {
    cx.spawn(async () => {
      await this.flushNow(nowMs);
    });
  }

  private observeAgents(input: LiveInput, nowMs: number): void {
    const current = extractLiveAgents(input);
    const seenKeys = new Set<string>();
    const dateKey = formatLocalDateKey(nowMs);
    const bucket = this.ensureBucket(dateKey);

    for (const [keyStr, obs] of current.entries()) {
      seenKeys.add(keyStr);
      const prev = this.lastAgents.get(keyStr);
      if (prev === undefined) {
        bucket.changes.push({
          atMs: nowMs,
          agent: obs.agent,
          from: null,
          to: obs.state,
          turn: obs.turn,
        });
        this.lastAgents.set(keyStr, obs);
      } else if (prev.state !== obs.state || (obs.turn !== null && obs.turn !== prev.turn)) {
        bucket.changes.push({
          atMs: nowMs,
          agent: obs.agent,
          from: prev.state,
          to: obs.state,
          turn: obs.turn,
        });
        this.lastAgents.set(keyStr, obs);
      }
    }

    for (const keyStr of [...this.lastAgents.keys()]) {
      if (!seenKeys.has(keyStr)) {
        this.lastAgents.delete(keyStr);
      }
    }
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

  private takePendingSnapshots(): HistoryDayRecord[] {
    const out: HistoryDayRecord[] = [];
    for (const [date, bucket] of this.pendingByDate.entries()) {
      out.push(bucketToDayRecord(date, bucket));
    }
    this.pendingByDate.clear();
    return out.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  }

  private requeueFailedDelta(delta: HistoryDayRecord): void {
    const bucket = this.ensureBucket(delta.date);
    const merged = mergeDayRecords(delta, bucketToDayRecord(delta.date, bucket));
    bucket.spans.length = 0;
    bucket.spans.push(...merged.spans);
    bucket.changes.length = 0;
    bucket.changes.push(...merged.changes);
    bucket.boardHours.clear();
    for (const bh of merged.boardHours) {
      bucket.boardHours.set(`${bh.boardKey}|${bh.hourMs}`, bh);
    }
  }
}

function bucketToDayRecord(date: string, bucket: PendingDayBucket): HistoryDayRecord {
  return mergeDayRecords(createEmptyDayRecord(date), {
    version: 1,
    date,
    spans: bucket.spans,
    changes: bucket.changes,
    boardHours: [...bucket.boardHours.values()],
  });
}

function extractLiveAgents(input: LiveInput): Map<string, LastObservedAgent> {
  const out = new Map<string, LastObservedAgent>();
  const agentStatusByAddress = new Map<string, HistoryAgentState>();
  for (const agent of input.agents) {
    agentStatusByAddress.set(agent.address, agent.status);
  }

  for (const term of input.terminals) {
    if (term.state !== 'live') continue;
    const status = term.status ?? agentStatusByAddress.get(term.address) ?? null;
    if (status === null) continue;
    const key = parseHistoryAgentAddress(term.address, term.createdMs ?? null);
    if (key === null) continue;
    const keyStr = formatHistoryAgentKey(key);
    out.set(keyStr, {
      agent: key,
      state: status,
      turn: term.turn ?? null,
    });
  }

  // Fallback for agents reported in `agents()` without a matching `terminals()` row.
  for (const agent of input.agents) {
    const key = parseHistoryAgentAddress(agent.address, null);
    if (key === null) continue;
    const alreadySeen = hasTerminalAddress(out, key.machine, key.terminal);
    if (alreadySeen) continue;
    out.set(formatHistoryAgentKey(key), {
      agent: key,
      state: agent.status,
      turn: null,
    });
  }

  return out;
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
