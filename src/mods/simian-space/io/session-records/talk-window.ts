/**
 * In-memory 24-hour inter-agent talk and per-receiver read-coverage window
 * owned by `AgentUsagePoller`.
 */

import { createEmptyDayRecord } from '../../model/history/record.ts';
import { formatLocalDateKey } from '../../model/history/time.ts';
import {
  type HistoryDayRecord,
  type HistoryTalk,
  isValidTalkAddress,
  resolveTalkSenderAddress,
} from '../../model/history/types.ts';
import type { TalkReceiverCoverage } from '../../model/types.ts';
import {
  AGENT_USAGE_RATE_WINDOW_MS,
  FUTURE_SKEW_TOLERANCE_MS,
  type ParsedPidUsageRecord,
  sameParsedPidUsageRecord,
} from './usage-parse.ts';

const AGENT_USAGE_TALK_WINDOW_MS = 24 * 60 * 60_000;

export class SessionTalkWindow {
  private readonly talksByKey = new Map<string, HistoryTalk>();
  /** Read and not in the history yet; known messages are never read as new again. */
  private readonly unsavedTalksByDate = new Map<string, HistoryTalk[]>();
  private readonly talkCoverageByAddress = new Map<string, TalkReceiverCoverage>();
  private readonly liveCoveredUntilByAddress = new Map<string, number>();
  private historyTalksLoaded = false;

  hasData(): boolean {
    return this.talksByKey.size > 0 || this.talkCoverageByAddress.size > 0;
  }

  clear(): void {
    this.talksByKey.clear();
    this.unsavedTalksByDate.clear();
    this.talkCoverageByAddress.clear();
    this.liveCoveredUntilByAddress.clear();
    this.historyTalksLoaded = false;
  }

  needsHistoryLoad(): boolean {
    return !this.historyTalksLoaded;
  }

  markHistoryLoaded(): void {
    this.historyTalksLoaded = true;
  }

  ingestHistoryDays(recentDays: readonly HistoryDayRecord[], nowForLoad: number): boolean {
    let changed = false;
    const minLoadAt = nowForLoad - AGENT_USAGE_TALK_WINDOW_MS;
    for (const day of recentDays) {
      for (const talk of day.talks ?? []) {
        if (talk.atMs < minLoadAt) continue;
        const tKey = formatTalkMapKey(talk);
        if (!this.talksByKey.has(tKey)) {
          this.talksByKey.set(tKey, talk);
          changed = true;
        }
      }
      for (const ar of day.readAfterwards ?? []) {
        if (ar.terminal === null) continue;
        const addr = ar.machine !== null ? `${ar.machine}/${ar.terminal}` : ar.terminal;
        if (!isValidTalkAddress(addr)) continue;
        const rf = ar.readFromMs ?? ar.recordAtMs;
        const cov: TalkReceiverCoverage = {
          readFromMs: rf,
          reachedBof: ar.readFromMs === undefined || ar.readFromMs <= ar.recordAtMs,
        };
        if (this.mergeReceiverCoverage(addr, cov)) {
          changed = true;
        }
      }
    }
    return changed;
  }

  ingestRecoveredTalks(
    talks: readonly HistoryTalk[],
    coverageByAddress: ReadonlyMap<string, TalkReceiverCoverage>,
    nowMs: number,
  ): boolean {
    let changed = false;
    const minAt = nowMs - AGENT_USAGE_TALK_WINDOW_MS - FUTURE_SKEW_TOLERANCE_MS;
    for (const talk of talks) {
      if (talk.atMs < minAt) continue;
      const tKey = formatTalkMapKey(talk);
      if (!this.talksByKey.has(tKey)) {
        this.talksByKey.set(tKey, talk);
        changed = true;
      }
    }
    for (const [addr, cov] of coverageByAddress.entries()) {
      if (this.mergeReceiverCoverage(addr, cov)) {
        changed = true;
      }
    }
    return changed;
  }

  talkCoverageAt(enabled: boolean): ReadonlyMap<string, TalkReceiverCoverage> | undefined {
    if (!enabled || this.talkCoverageByAddress.size === 0) {
      return undefined;
    }
    return this.talkCoverageByAddress;
  }

  talksAt(enabled: boolean, nowMs: number): readonly HistoryTalk[] | undefined {
    if (!enabled || this.talksByKey.size === 0) {
      return undefined;
    }
    const minAt = nowMs - AGENT_USAGE_TALK_WINDOW_MS;
    const maxAt = nowMs + FUTURE_SKEW_TOLERANCE_MS;
    const out: HistoryTalk[] = [];
    for (const talk of this.talksByKey.values()) {
      if (talk.atMs >= minAt && talk.atMs <= maxAt) {
        out.push(talk);
      }
    }
    if (out.length === 0) return undefined;
    return out.sort((a, b) => {
      if (a.atMs !== b.atMs) return a.atMs - b.atMs;
      const fa = a.from ?? '';
      const fb = b.from ?? '';
      if (fa !== fb) return fa < fb ? -1 : 1;
      return a.to < b.to ? -1 : a.to > b.to ? 1 : 0;
    });
  }

  async applyPolledBucket(
    addressesByPid: ReadonlyMap<number, readonly string[]>,
    parsedByPid: ReadonlyMap<number, ParsedPidUsageRecord>,
    polledAddresses: readonly string[],
    recordByAddress: Map<string, ParsedPidUsageRecord>,
    createdMsByAddress: ReadonlyMap<string, number>,
    pollStamp: number,
    mergeAndSaveHistoryDay:
      | ((delta: HistoryDayRecord) => Promise<{ readonly saved: boolean }>)
      | undefined,
    isChecking: boolean,
    isCancelled: () => boolean,
  ): Promise<boolean> {
    let changed = false;
    const matchedAddresses = new Set<string>();

    for (const [pid, addrs] of addressesByPid) {
      const rec = parsedByPid.get(pid);
      if (rec === undefined) continue;
      for (const addr of addrs) {
        matchedAddresses.add(addr);
        const prev = recordByAddress.get(addr);
        if (!sameParsedPidUsageRecord(prev, rec)) {
          recordByAddress.set(addr, rec);
          changed = true;
        }
        if (this.ingestPolledAddress(addr, rec, pollStamp, createdMsByAddress.get(addr) ?? null)) {
          changed = true;
        }
      }
    }

    this.pruneBefore(pollStamp);
    await this.persistNewTalks(mergeAndSaveHistoryDay, isChecking, isCancelled);
    if (isCancelled()) return false;

    for (const addr of polledAddresses) {
      if (!matchedAddresses.has(addr) && recordByAddress.delete(addr)) {
        changed = true;
      }
    }
    return changed;
  }

  private ingestPolledAddress(
    addr: string,
    rec: ParsedPidUsageRecord,
    pollStamp: number,
    createdMs: number | null,
  ): boolean {
    if (!isValidTalkAddress(addr)) return false;
    let changed = false;
    const minTalkAt = pollStamp - AGENT_USAGE_TALK_WINDOW_MS;
    const maxTalkAt = pollStamp + FUTURE_SKEW_TOLERANCE_MS;
    if (this.updateLivePollCoverage(addr, rec, pollStamp, createdMs)) {
      changed = true;
    }
    for (const rawTalk of rec.recentTalks ?? []) {
      if (rawTalk.atMs < minTalkAt || rawTalk.atMs > maxTalkAt) continue;
      const from = resolveTalkSenderAddress(rawTalk.rawSender, addr);
      const talk: HistoryTalk = { atMs: rawTalk.atMs, from, to: addr };
      const tKey = formatTalkMapKey(talk);
      if (!this.talksByKey.has(tKey)) {
        this.talksByKey.set(tKey, talk);
        changed = true;
        const dateKey = formatLocalDateKey(talk.atMs);
        const list = this.unsavedTalksByDate.get(dateKey);
        if (list !== undefined) list.push(talk);
        else this.unsavedTalksByDate.set(dateKey, [talk]);
      }
    }
    return changed;
  }

  private pruneBefore(pollStamp: number): void {
    const minTalkAt = pollStamp - AGENT_USAGE_TALK_WINDOW_MS;
    for (const [tKey, talk] of [...this.talksByKey.entries()]) {
      if (talk.atMs < minTalkAt - FUTURE_SKEW_TOLERANCE_MS) {
        this.talksByKey.delete(tKey);
      }
    }
  }

  private async persistNewTalks(
    mergeAndSaveHistoryDay:
      | ((delta: HistoryDayRecord) => Promise<{ readonly saved: boolean }>)
      | undefined,
    isChecking: boolean,
    isCancelled: () => boolean,
  ): Promise<void> {
    if (mergeAndSaveHistoryDay === undefined || isChecking) {
      this.unsavedTalksByDate.clear();
      return;
    }
    for (const [dateKey, dayTalks] of [...this.unsavedTalksByDate.entries()].sort((a, b) =>
      a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0,
    )) {
      if (isCancelled()) return;
      this.unsavedTalksByDate.delete(dateKey);
      let isSaved = false;
      try {
        const day = { ...createEmptyDayRecord(dateKey), talks: dayTalks };
        isSaved = (await mergeAndSaveHistoryDay(day)).saved;
      } catch {
        // Transient save errors do not block live projection.
      }
      if (isCancelled()) return;
      if (isSaved) continue;
      // The next poll tries again, with what came in meanwhile.
      const since = this.unsavedTalksByDate.get(dateKey) ?? [];
      this.unsavedTalksByDate.set(dateKey, [...dayTalks, ...since]);
    }
  }

  private mergeReceiverCoverage(addr: string, incoming: TalkReceiverCoverage): boolean {
    const prev = this.talkCoverageByAddress.get(addr);
    if (prev === undefined) {
      this.talkCoverageByAddress.set(addr, incoming);
      return true;
    }
    const nextReachedBof = prev.reachedBof || incoming.reachedBof;
    const nextReadFromMs = Math.min(prev.readFromMs, incoming.readFromMs);
    if (prev.reachedBof === nextReachedBof && prev.readFromMs === nextReadFromMs) {
      return false;
    }
    this.talkCoverageByAddress.set(addr, {
      readFromMs: nextReadFromMs,
      reachedBof: nextReachedBof,
    });
    return true;
  }

  private updateLivePollCoverage(
    addr: string,
    rec: ParsedPidUsageRecord,
    pollStamp: number,
    createdMs: number | null,
  ): boolean {
    const winCovered = rec.windowCovered ?? true;
    const pollWindowStart = pollStamp - AGENT_USAGE_RATE_WINDOW_MS;
    const prevUntil = this.liveCoveredUntilByAddress.get(addr);
    this.liveCoveredUntilByAddress.set(addr, pollStamp);

    if (!winCovered) {
      const prev = this.talkCoverageByAddress.get(addr);
      // If a single 5-minute burst exceeded 8 MB and broke continuity from an earlier read,
      // only the current poll's tail is guaranteed continuous up to now.
      if (prev === undefined || (prevUntil !== undefined && pollWindowStart > prevUntil)) {
        const next: TalkReceiverCoverage = { readFromMs: pollWindowStart, reachedBof: false };
        if (
          prev === undefined ||
          prev.readFromMs !== next.readFromMs ||
          prev.reachedBof !== next.reachedBof
        ) {
          this.talkCoverageByAddress.set(addr, next);
          return true;
        }
      }
      return false;
    }

    const createdInsideWindow = createdMs !== null && createdMs >= pollWindowStart;
    if (createdInsideWindow) {
      return this.mergeReceiverCoverage(addr, { readFromMs: createdMs, reachedBof: true });
    }

    const prev = this.talkCoverageByAddress.get(addr);
    if (prev === undefined) {
      this.talkCoverageByAddress.set(addr, { readFromMs: pollWindowStart, reachedBof: false });
      return true;
    }
    if (!prev.reachedBof && prevUntil !== undefined && pollWindowStart > prevUntil) {
      // Window was closed or unpolled for >5 minutes without an away-pass bridge yet.
      this.talkCoverageByAddress.set(addr, { readFromMs: pollWindowStart, reachedBof: false });
      return prev.readFromMs !== pollWindowStart;
    }
    return false;
  }
}

function formatTalkMapKey(talk: HistoryTalk): string {
  return `${talk.atMs}|${talk.from ?? '?'}|${talk.to}`;
}
