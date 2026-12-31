/**
 * Strict numeric/address stdout parser, equality guard, rate formatter, and
 * `LiveBodyUsageOverlay` projector for 30-second live session-record polling.
 */

import { formatTokens } from '../../model/format/agent.ts';
import { isNonNegativeSafeInt, isPositiveSafeInt } from '../../model/guards.ts';
import { isValidTalkAddress } from '../../model/history/types.ts';
import { isValidEpochMs } from '../../model/time.ts';
import type { LiveBodyUsageOverlay, TokenRates } from '../../model/types.ts';

export const AGENT_USAGE_RATE_WINDOW_MS = 300_000;
export const FUTURE_SKEW_TOLERANCE_MS = 60_000;

const STRICT_USAGE_LINE_RE =
  /^\d+ (?:-|\d+) (?:-|\d+) (?:-|\d+) (?:-|\d+:\d+(?::(?:-|\d+):(?:-|\d+)(?::1)?)?(?:,\d+:\d+(?::(?:-|\d+):(?:-|\d+)(?::1)?)?)*)(?: (?:-|\d+:(?:\?|(?:[A-Za-z0-9._-]{1,64}\/)?t[0-9a-z]{1,8})(?:,\d+:(?:\?|(?:[A-Za-z0-9._-]{1,64}\/)?t[0-9a-z]{1,8}))*)(?: (?:0|1))?)?$/;

interface RecentAnswerTokens {
  readonly atMs: number;
  readonly outputTokens: number;
  readonly newInputTokens: number | null;
  readonly cachedInputTokens: number | null;
  /** Set for an answer of a helper, which counts toward its parent's rates. */
  readonly helper?: true;
}

interface ParsedRawTalk {
  readonly atMs: number;
  /** Validated sender address (`t6` or `machine/t6`), or `null` for `"sender unknown"`. */
  readonly rawSender: string | null;
}

export interface ParsedPidUsageRecord {
  readonly pid: number;
  readonly latestAtMs: number | null;
  readonly contextUsed: number | null;
  readonly contextCapacity: number | null;
  readonly recentAnswers: readonly RecentAnswerTokens[];
  readonly recentTalks?: readonly ParsedRawTalk[];
  /** False when the 5-minute window hit the 8 MB per-record or 64 MB per-machine cap before an older line. */
  readonly windowCovered?: boolean;
}

/**
 * Parses numeric-only `stdout` lines emitted by `AGENT_USAGE_SH_SCRIPT`.
 * Rejects any line that does not conform strictly to digits and punctuation.
 */
export function parseAgentUsageStdout(stdout: string): Map<number, ParsedPidUsageRecord> {
  const byPid = new Map<number, ParsedPidUsageRecord>();
  for (const rawLine of stdout.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (line.length === 0 || !STRICT_USAGE_LINE_RE.test(line)) {
      continue;
    }
    const parts = line.split(' ');
    if (parts.length < 5 || parts.length > 7) continue;
    const [pidRaw, timeRaw, ctxRaw, winRaw, answersRaw, talksRaw, covRaw] = parts;
    if (!(pidRaw && timeRaw && ctxRaw && winRaw && answersRaw)) continue;

    const pid = Number(pidRaw);
    if (!isPositiveSafeInt(pid)) continue;

    const latestAtMs = timeRaw === '-' ? null : Number(timeRaw);
    if (latestAtMs !== null && !isValidEpochMs(latestAtMs)) continue;

    const contextUsed = ctxRaw === '-' ? null : Number(ctxRaw);
    if (contextUsed !== null && !isNonNegativeSafeInt(contextUsed)) continue;

    const contextCapacity = winRaw === '-' ? null : Number(winRaw);
    if (contextCapacity !== null && !isPositiveSafeInt(contextCapacity)) continue;

    const windowCovered = covRaw === undefined ? true : covRaw === '1';

    const recentAnswers: RecentAnswerTokens[] = [];
    if (answersRaw !== '-') {
      for (const pair of answersRaw.split(',')) {
        const fields = pair.split(':');
        if (fields.length !== 2 && fields.length !== 4 && fields.length !== 5) continue;
        const [tsStr, outStr, newInStr, cachedInStr, helperStr] = fields;
        if (!(tsStr && outStr)) continue;
        const atMs = Number(tsStr);
        const outputTokens = Number(outStr);
        if (!(isValidEpochMs(atMs) && isNonNegativeSafeInt(outputTokens))) continue;

        let newInputTokens: number | null = null;
        if (newInStr !== undefined && newInStr !== '-') {
          const parsedNew = Number(newInStr);
          if (!isNonNegativeSafeInt(parsedNew)) continue;
          newInputTokens = parsedNew;
        }

        let cachedInputTokens: number | null = null;
        if (cachedInStr !== undefined && cachedInStr !== '-') {
          const parsedCached = Number(cachedInStr);
          if (!isNonNegativeSafeInt(parsedCached)) continue;
          cachedInputTokens = parsedCached;
        }

        recentAnswers.push({
          atMs,
          outputTokens,
          newInputTokens,
          cachedInputTokens,
          ...(helperStr === '1' ? { helper: true as const } : {}),
        });
      }
    }

    const recentTalks: ParsedRawTalk[] = [];
    if (talksRaw !== undefined && talksRaw !== '-') {
      for (const pair of talksRaw.split(',')) {
        const colonIdx = pair.indexOf(':');
        if (colonIdx <= 0) continue;
        const tsStr = pair.slice(0, colonIdx);
        const senderStr = pair.slice(colonIdx + 1);
        const atMs = Number(tsStr);
        if (!isValidEpochMs(atMs)) continue;
        const rawSender = isValidTalkAddress(senderStr) ? senderStr : null;
        recentTalks.push({ atMs, rawSender });
      }
    }

    if (latestAtMs === null && recentTalks.length === 0 && windowCovered) continue;

    byPid.set(pid, {
      pid,
      latestAtMs,
      contextUsed,
      contextCapacity,
      recentAnswers,
      recentTalks,
      windowCovered,
    });
  }
  return byPid;
}

/**
 * Formats a 5-minute token sum as a compact per-minute rate (`'12k/min'`, `'450/min'`,
 * `'0/min'`), prefixing `'at least '` when the 5-minute window was not completely covered.
 */
export function formatPerMinuteTokenRate(
  tokensInWindow: number,
  windowCovered = true,
  windowMs = AGENT_USAGE_RATE_WINDOW_MS,
): string {
  const minutes = Math.max(1 / 60, windowMs / 60_000);
  const clamped = Math.max(0, tokensInWindow);
  const perMin = clamped <= 0 ? 0 : Math.max(1, Math.round(clamped / minutes));
  const prefix = windowCovered ? '' : 'at least ';
  return `${prefix}${formatTokens(perMin)}/min`;
}

/** Projects one terminal's stored reading and `createdMs` onto `LiveBodyUsageOverlay` at `nowMs`. */
export function projectBodyUsageOverlay(
  record: ParsedPidUsageRecord | undefined,
  createdMs: number | null,
  enabled: boolean,
  nowMs: number,
): LiveBodyUsageOverlay {
  const covered = record?.windowCovered ?? true;
  if (!enabled || record === undefined || (record.latestAtMs === null && covered)) {
    return {
      createdMs,
      contextUsed: null,
      contextCapacity: null,
      readPerMin: null,
      readCachedPerMin: null,
      writtenPerMin: null,
      rateCovered: true,
    };
  }
  const rates = computeOverlayTokenRates(
    record.recentAnswers,
    nowMs,
    covered,
    record.latestAtMs !== null,
  );
  return {
    createdMs,
    contextUsed: record.contextUsed,
    contextCapacity: record.contextUsed !== null ? record.contextCapacity : null,
    readPerMin: rates.readPerMin,
    readCachedPerMin: rates.readCachedPerMin,
    writtenPerMin: rates.writtenPerMin,
    rateCovered: rates.rateCovered,
    ...(rates.helpers !== undefined ? { helpers: rates.helpers } : {}),
  };
}

/** Builds the current per-address overlay map for `buildLiveSnapshot` at `nowMs`. */
export function buildBodyUsageOverlays(
  recordByAddress: ReadonlyMap<string, ParsedPidUsageRecord>,
  createdMsByAddress: ReadonlyMap<string, number>,
  enabled: boolean,
  nowMs: number,
): ReadonlyMap<string, LiveBodyUsageOverlay> | undefined {
  if (createdMsByAddress.size === 0 && (!enabled || recordByAddress.size === 0)) {
    return undefined;
  }
  const out = new Map<string, LiveBodyUsageOverlay>();
  const addresses = new Set<string>([
    ...createdMsByAddress.keys(),
    ...(enabled ? recordByAddress.keys() : []),
  ]);
  for (const addr of addresses) {
    out.set(
      addr,
      projectBodyUsageOverlay(
        recordByAddress.get(addr),
        createdMsByAddress.get(addr) ?? null,
        enabled,
        nowMs,
      ),
    );
  }
  return out;
}

/** Compares two parsed PID usage records for value equality across polls. */
export function sameParsedPidUsageRecord(
  a: ParsedPidUsageRecord | undefined,
  b: ParsedPidUsageRecord,
): boolean {
  if (a === undefined) return false;
  const aTalks = a.recentTalks ?? [];
  const bTalks = b.recentTalks ?? [];
  if (
    a.pid !== b.pid ||
    a.latestAtMs !== b.latestAtMs ||
    a.contextUsed !== b.contextUsed ||
    a.contextCapacity !== b.contextCapacity ||
    (a.windowCovered ?? true) !== (b.windowCovered ?? true) ||
    a.recentAnswers.length !== b.recentAnswers.length ||
    aTalks.length !== bTalks.length
  ) {
    return false;
  }
  for (let i = 0; i < a.recentAnswers.length; i += 1) {
    const x = a.recentAnswers[i];
    const y = b.recentAnswers[i];
    if (
      x === undefined ||
      y === undefined ||
      x.atMs !== y.atMs ||
      x.outputTokens !== y.outputTokens ||
      x.newInputTokens !== y.newInputTokens ||
      x.cachedInputTokens !== y.cachedInputTokens ||
      x.helper !== y.helper
    ) {
      return false;
    }
  }
  for (let i = 0; i < aTalks.length; i += 1) {
    const x = aTalks[i];
    const y = bTalks[i];
    if (x === undefined || y === undefined || x.atMs !== y.atMs || x.rawSender !== y.rawSender) {
      return false;
    }
  }
  return true;
}

function computeOverlayTokenRates(
  recentAnswers: readonly RecentAnswerTokens[],
  nowMs: number,
  rateCovered: boolean,
  hasUsageRecord: boolean,
): TokenRates {
  if (!hasUsageRecord && rateCovered) {
    return {
      readPerMin: null,
      readCachedPerMin: null,
      writtenPerMin: null,
      rateCovered: true,
    };
  }

  const windowStart = nowMs - AGENT_USAGE_RATE_WINDOW_MS;
  const windowEnd = nowMs + FUTURE_SKEW_TOLERANCE_MS;
  const minutes = AGENT_USAGE_RATE_WINDOW_MS / 60_000;

  let totalOut = 0;
  let totalNewIn = 0;
  let totalCachedIn = 0;
  let hasNewIn = false;
  let hasCachedIn = false;
  let inWindowCount = 0;
  let helperOut = 0;
  let helperRead = 0;

  for (const ans of recentAnswers) {
    if (ans.atMs < windowStart || ans.atMs > windowEnd) continue;
    inWindowCount += 1;
    if (ans.outputTokens > 0) totalOut += ans.outputTokens;
    if (ans.newInputTokens !== null) {
      hasNewIn = true;
      totalNewIn += ans.newInputTokens;
    }
    if (ans.cachedInputTokens !== null) {
      hasCachedIn = true;
      totalCachedIn += ans.cachedInputTokens;
    }
    if (ans.helper) {
      helperOut += ans.outputTokens;
      helperRead += (ans.newInputTokens ?? 0) + (ans.cachedInputTokens ?? 0);
    }
  }

  if (inWindowCount === 0) {
    if (!hasUsageRecord) {
      return {
        readPerMin: null,
        readCachedPerMin: null,
        writtenPerMin: null,
        rateCovered,
      };
    }
    return {
      readPerMin: 0,
      readCachedPerMin: 0,
      writtenPerMin: 0,
      rateCovered,
    };
  }

  const writtenPerMin = totalOut / minutes;
  const hasAnyRead = hasNewIn || hasCachedIn;
  const totalRead = (hasNewIn ? totalNewIn : 0) + (hasCachedIn ? totalCachedIn : 0);
  const readPerMin = hasAnyRead ? totalRead / minutes : null;
  const readCachedPerMin = hasCachedIn ? totalCachedIn / minutes : null;

  return {
    readPerMin,
    readCachedPerMin,
    writtenPerMin,
    rateCovered,
    ...(helperOut + helperRead > 0
      ? { helpers: { readPerMin: helperRead / minutes, writtenPerMin: helperOut / minutes } }
      : {}),
  };
}
