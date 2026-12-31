/**
 * Pure serialization, validation, deduplication, two-window merge, and 256 KB
 * byte-bounding for daily history records (`history/<YYYY-MM-DD>.json`).
 *
 * Wire format strictly persists only timestamps, opaque keys, enum states,
 * integer turn counts, and integer phase counts: zero titles, names, or free text.
 * Imports ONLY from `model/` (zero `io/`, `ui/`, `herdr`, or `gpui-kit` imports).
 */

import { isNonNegativeSafeInt, isRecord } from '../guards.ts';
import { isValidEpochMs } from '../time.ts';
import { parseLocalDateKey } from './time.ts';
import {
  formatHistoryAgentKey,
  HISTORY_LEGACY_SCHEMA_VERSION,
  HISTORY_MAX_BYTES_PER_DAY,
  HISTORY_SCHEMA_VERSION,
  type HistoryAfterwardsRecord,
  type HistoryAfterwardsSoftware,
  type HistoryAfterwardsState,
  type HistoryAfterwardsTurn,
  type HistoryAgentChange,
  type HistoryAgentKey,
  type HistoryAgentState,
  type HistoryBoardHourSample,
  type HistoryCoverageSpan,
  type HistoryDayRecord,
  type HistoryTalk,
  isValidTalkAddress,
} from './types.ts';
import { parseWireSpansAndChanges, stringifyWireRecord } from './wire.ts';

const VALID_AFTERWARDS_SOFTWARE: ReadonlySet<HistoryAfterwardsSoftware> = new Set([
  'claude-code',
  'codex',
]);
const VALID_AFTERWARDS_STATES: ReadonlySet<HistoryAfterwardsState> = new Set(['live', 'ended']);

const BOARD_KEY_PATTERN = /^b-[0-9a-f]{16}$/;
const PHASE_ID_PATTERN = /^[a-z0-9][a-z0-9_-]{0,47}$/i;
const SPAN_MERGE_EPSILON_MS = 1_000;
const OBSERVED_TURN_MATCH_TOLERANCE_MS = 30_000;
const LEGACY_FULL_FILE_SLACK_BYTES = 512;

export interface ParseDayRecordOptions {
  readonly rawBytes?: number;
  readonly maxBytes?: number;
}

/** Creates an empty history record for one validated local date key. */
export function createEmptyDayRecord(date: string): HistoryDayRecord {
  return {
    version: HISTORY_SCHEMA_VERSION,
    date,
    spans: [],
    changes: [],
    boardHours: [],
  };
}

/**
 * Merges two records for the same local day without losing entries or double-counting
 * when two windows write to the same Herdr home concurrently.
 * Keeps `readAfterwards` apart from `observed`, with `observed` winning where both know the same turn.
 */
export function mergeDayRecords(a: HistoryDayRecord, b: HistoryDayRecord): HistoryDayRecord {
  const spans = coalesceSpans([...a.spans, ...b.spans]);
  const changes = deduplicateAndSortChanges([...a.changes, ...b.changes]);
  const boardHours = mergeBoardHours([...a.boardHours, ...b.boardHours]);
  const mergedAfterwards = mergeAfterwardsRecords([
    ...(a.readAfterwards ?? []),
    ...(b.readAfterwards ?? []),
  ]);
  const readAfterwards = filterAfterwardsAgainstObserved(mergedAfterwards, spans, changes);
  const talks = deduplicateAndSortTalks([...(a.talks ?? []), ...(b.talks ?? [])]);
  return {
    version: HISTORY_SCHEMA_VERSION,
    date: a.date,
    spans,
    changes,
    boardHours,
    ...(readAfterwards.length > 0 ? { readAfterwards } : {}),
    ...(talks.length > 0 ? { talks } : {}),
  };
}

/**
 * Filters retroactive `readAfterwards` entries against live-observed `spans` and `changes`
 * so `observed` always wins and no turn or question is ever counted twice.
 */
export function filterAfterwardsAgainstObserved(
  records: readonly HistoryAfterwardsRecord[],
  spans: readonly HistoryCoverageSpan[],
  changes: readonly HistoryAgentChange[],
): HistoryAfterwardsRecord[] {
  if (records.length === 0) return [];
  const coalesced = coalesceSpans(spans);
  const sortedChanges = deduplicateAndSortChanges(changes);
  const observedTurnsByTerminal = collectObservedTurnTimesByTerminal(coalesced, sortedChanges);
  const spansByMachine = collectObservedSpansByMachine(coalesced, sortedChanges);

  const out: HistoryAfterwardsRecord[] = [];
  for (const rec of records) {
    const machineKey = rec.machine ?? '';
    const machineSpans = spansByMachine.get(machineKey) ?? [];
    const termTurnTimes =
      rec.terminal !== null
        ? (observedTurnsByTerminal.get(`${machineKey}|${rec.terminal}`) ?? [])
        : [];

    const keptTurns: HistoryAfterwardsTurn[] = [];
    for (const turn of rec.turns) {
      if (isTimestampInsideSpans(turn.atMs, machineSpans)) continue;
      if (hasNearbyTimestamp(turn.atMs, termTurnTimes, OBSERVED_TURN_MATCH_TOLERANCE_MS)) continue;
      keptTurns.push(turn);
    }

    const keptQuestions: number[] = [];
    for (const qAt of rec.questions) {
      if (isTimestampInsideSpans(qAt, machineSpans)) continue;
      keptQuestions.push(qAt);
    }

    if (keptTurns.length === 0 && keptQuestions.length === 0) continue;
    out.push({
      ...rec,
      turns: keptTurns,
      questions: keptQuestions,
    });
  }
  return out;
}

/**
 * Parses raw JSON text of a daily history file (`version: 1` or `version: 2`), measuring raw
 * UTF-8 bytes before parsing so full legacy `version: 1` files drop incomplete early coverage
 * up to the start of the next span.
 */
export function parseDayJsonText(
  rawText: string,
  expectedDate?: string,
  maxBytes = HISTORY_MAX_BYTES_PER_DAY,
): HistoryDayRecord | null {
  const rawBytes = utf8ByteLength(rawText);
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText) as unknown;
  } catch {
    return null;
  }
  return parseDayRecord(parsed, expectedDate, { rawBytes, maxBytes });
}

/**
 * Strictly validates an untrusted JSON value (`version: 1` or `version: 2`) into a
 * `HistoryDayRecord` (`version: 2`), or returns null.
 * Drops any extra fields so titles, names, or free text can never enter the record.
 */
export function parseDayRecord(
  raw: unknown,
  expectedDate?: string,
  options?: ParseDayRecordOptions,
): HistoryDayRecord | null {
  if (!isRecord(raw)) return null;
  const isLegacyV1 = raw.version === HISTORY_LEGACY_SCHEMA_VERSION;
  if (!isLegacyV1 && raw.version !== HISTORY_SCHEMA_VERSION) return null;
  if (typeof raw.date !== 'string' || parseLocalDateKey(raw.date) === null) return null;
  if (expectedDate !== undefined && raw.date !== expectedDate) return null;
  if (!Array.isArray(raw.boardHours)) {
    return null;
  }

  const parsedSpansAndChanges = parseWireSpansAndChanges(raw, parseSafeIdentifier);
  if (parsedSpansAndChanges === null) return null;

  const boardHours: HistoryBoardHourSample[] = [];
  for (const item of raw.boardHours) {
    const parsed = parseBoardHour(item);
    if (parsed !== null) boardHours.push(parsed);
  }

  const rawAfterwards: HistoryAfterwardsRecord[] = [];
  if (Array.isArray(raw.readAfterwards)) {
    for (const item of raw.readAfterwards) {
      const parsed = parseAfterwardsRecord(item);
      if (parsed !== null) rawAfterwards.push(parsed);
    }
  }

  const rawTalks: HistoryTalk[] = [];
  if (Array.isArray(raw.talks)) {
    for (const item of raw.talks) {
      const parsed = parseTalk(item);
      if (parsed !== null) rawTalks.push(parsed);
    }
  }

  let effectiveSpans = coalesceSpans(parsedSpansAndChanges.spans);
  let effectiveChanges = deduplicateAndSortChanges(parsedSpansAndChanges.changes);

  if (isLegacyV1 && options?.rawBytes !== undefined) {
    const maxBytes = options.maxBytes ?? HISTORY_MAX_BYTES_PER_DAY;
    const slack = Math.min(LEGACY_FULL_FILE_SLACK_BYTES, Math.floor(maxBytes / 4));
    if (options.rawBytes >= maxBytes - slack) {
      const cut = cutLegacyFullFileAtNextSpan(effectiveSpans, effectiveChanges);
      effectiveSpans = cut.spans;
      effectiveChanges = cut.changes;
    }
  }

  const readAfterwards = filterAfterwardsAgainstObserved(
    mergeAfterwardsRecords(rawAfterwards),
    effectiveSpans,
    effectiveChanges,
  );
  const talks = deduplicateAndSortTalks(rawTalks);

  return {
    version: HISTORY_SCHEMA_VERSION,
    date: raw.date,
    spans: effectiveSpans,
    changes: effectiveChanges,
    boardHours: mergeBoardHours(boardHours),
    ...(readAfterwards.length > 0 ? { readAfterwards } : {}),
    ...(talks.length > 0 ? { talks } : {}),
  };
}

/**
 * Serializes a day record into compact `version: 2` JSON strictly bounded by `maxBytes`
 * (default 256 KB). When trimming is required, drops the oldest agent changes first and cuts
 * `spans` to the first kept change (rolling active agents' pre-cut state into the cut span's
 * starting state so every agent remains true and dropped time becomes an honest gap), while
 * leaving `boardHours`, `talks`, and `readAfterwards` untouched unless they themselves exceed
 * `maxBytes`.
 */
export function serializeDayRecordBounded(
  record: HistoryDayRecord,
  maxBytes = HISTORY_MAX_BYTES_PER_DAY,
): { readonly text: string; readonly bytes: number; readonly trimmed: boolean } {
  const coalescedSpans = coalesceSpans(record.spans);
  const dedupedChanges = deduplicateAndSortChanges(record.changes);
  const mergedAfterwards = mergeAfterwardsRecords(record.readAfterwards ?? []);
  const mergedBoardHours = mergeBoardHours(record.boardHours);
  const dedupedTalks = deduplicateAndSortTalks(record.talks ?? []);
  const fullReadAfterwards = filterAfterwardsAgainstObserved(
    mergedAfterwards,
    coalescedSpans,
    dedupedChanges,
  );
  const normalized: HistoryDayRecord = {
    version: HISTORY_SCHEMA_VERSION,
    date: record.date,
    spans: coalescedSpans,
    changes: dedupedChanges,
    boardHours: mergedBoardHours,
    ...(fullReadAfterwards.length > 0 ? { readAfterwards: fullReadAfterwards } : {}),
    ...(dedupedTalks.length > 0 ? { talks: dedupedTalks } : {}),
  };

  let text = stringifyWireRecord(normalized);
  let bytes = utf8ByteLength(text);
  if (bytes <= maxBytes) {
    return { text, bytes, trimmed: false };
  }

  // Binary-search how many newest changes fit within maxBytes, cutting spans to the first kept change.
  const buildTrimmedChangesCandidate = (keep: number): HistoryDayRecord => {
    const sliced = sliceChangesAndSpans(coalescedSpans, dedupedChanges, keep);
    const readAfterwards = filterAfterwardsAgainstObserved(
      mergedAfterwards,
      sliced.spans,
      sliced.changes,
    );
    return {
      version: HISTORY_SCHEMA_VERSION,
      date: record.date,
      spans: sliced.spans,
      changes: sliced.changes,
      boardHours: mergedBoardHours,
      ...(readAfterwards.length > 0 ? { readAfterwards } : {}),
      ...(dedupedTalks.length > 0 ? { talks: dedupedTalks } : {}),
    };
  };

  let lo = 0;
  let hi = dedupedChanges.length - 1;
  let bestKeep = -1;
  let bestText: string | null = null;
  let bestBytes = 0;
  while (lo <= hi) {
    const keep = Math.floor((lo + hi) / 2);
    const candText = stringifyWireRecord(buildTrimmedChangesCandidate(keep));
    const candBytes = utf8ByteLength(candText);
    if (candBytes <= maxBytes) {
      bestKeep = keep;
      bestText = candText;
      bestBytes = candBytes;
      lo = keep + 1;
    } else {
      hi = keep - 1;
    }
  }
  if (bestText !== null) {
    for (
      let probe = bestKeep + 1;
      probe < dedupedChanges.length && probe <= bestKeep + 4;
      probe += 1
    ) {
      const candText = stringifyWireRecord(buildTrimmedChangesCandidate(probe));
      const candBytes = utf8ByteLength(candText);
      if (candBytes <= maxBytes) {
        bestText = candText;
        bestBytes = candBytes;
      }
    }
    return { text: bestText, bytes: bestBytes, trimmed: true };
  }

  // Next binary-search how many newest talks fit within maxBytes (with all dropped-change spans cleared).
  const fallbackSpans = dedupedChanges.length > 0 ? [] : coalescedSpans;
  const fallbackAfterwards = filterAfterwardsAgainstObserved(mergedAfterwards, fallbackSpans, []);
  const withoutChanges: HistoryDayRecord = {
    version: HISTORY_SCHEMA_VERSION,
    date: record.date,
    spans: fallbackSpans,
    changes: [],
    boardHours: mergedBoardHours,
    ...(fallbackAfterwards.length > 0 ? { readAfterwards: fallbackAfterwards } : {}),
    ...(dedupedTalks.length > 0 ? { talks: dedupedTalks } : {}),
  };
  const talksList = withoutChanges.talks ?? [];
  if (talksList.length > 0) {
    let tLo = 0;
    let tHi = talksList.length;
    let bestTalkText: string | null = null;
    let bestTalkBytes = 0;
    while (tLo <= tHi) {
      const keep = Math.floor((tLo + tHi) / 2);
      const slicedTalks = talksList.slice(talksList.length - keep);
      const candRecord: HistoryDayRecord = {
        version: withoutChanges.version,
        date: withoutChanges.date,
        spans: withoutChanges.spans,
        changes: [],
        boardHours: withoutChanges.boardHours,
        ...(withoutChanges.readAfterwards !== undefined
          ? { readAfterwards: withoutChanges.readAfterwards }
          : {}),
        ...(slicedTalks.length > 0 ? { talks: slicedTalks } : {}),
      };
      const candText = stringifyWireRecord(candRecord);
      const candBytes = utf8ByteLength(candText);
      if (candBytes <= maxBytes) {
        bestTalkText = candText;
        bestTalkBytes = candBytes;
        tLo = keep + 1;
      } else {
        tHi = keep - 1;
      }
    }
    if (bestTalkText !== null) {
      return { text: bestTalkText, bytes: bestTalkBytes, trimmed: true };
    }
  }

  // Next trim oldest readAfterwards records (keeping newest by lastAtMs), then boardHours, then spans.
  const withoutTalks: HistoryDayRecord = {
    version: withoutChanges.version,
    date: withoutChanges.date,
    spans: withoutChanges.spans,
    changes: [],
    boardHours: withoutChanges.boardHours,
    ...(withoutChanges.readAfterwards !== undefined
      ? { readAfterwards: withoutChanges.readAfterwards }
      : {}),
  };
  const afterwardsList = withoutTalks.readAfterwards ?? [];
  if (afterwardsList.length > 0) {
    const byNewest = [...afterwardsList].sort(
      (x, y) => x.lastAtMs - y.lastAtMs || x.recordAtMs - y.recordAtMs,
    );
    let raKeep = byNewest.length;
    while (raKeep > 0) {
      raKeep -= 1;
      const sliced = byNewest.slice(byNewest.length - raKeep);
      const candRecord: HistoryDayRecord = {
        version: withoutTalks.version,
        date: withoutTalks.date,
        spans: withoutTalks.spans,
        changes: [],
        boardHours: withoutTalks.boardHours,
        ...(sliced.length > 0 ? { readAfterwards: mergeAfterwardsRecords(sliced) } : {}),
      };
      const candText = stringifyWireRecord(candRecord);
      const candBytes = utf8ByteLength(candText);
      if (candBytes <= maxBytes) {
        return { text: candText, bytes: candBytes, trimmed: true };
      }
    }
  }

  const withoutAfterwards: HistoryDayRecord = {
    version: withoutTalks.version,
    date: withoutTalks.date,
    spans: withoutTalks.spans,
    changes: [],
    boardHours: withoutTalks.boardHours,
  };
  let bhKeep = withoutAfterwards.boardHours.length;
  while (bhKeep > 0) {
    bhKeep -= 1;
    const candText = stringifyWireRecord({
      ...withoutAfterwards,
      boardHours: withoutAfterwards.boardHours.slice(withoutAfterwards.boardHours.length - bhKeep),
    });
    const candBytes = utf8ByteLength(candText);
    if (candBytes <= maxBytes) {
      return { text: candText, bytes: candBytes, trimmed: true };
    }
  }

  let spanKeep = withoutAfterwards.spans.length;
  while (spanKeep > 0) {
    spanKeep -= 1;
    const candText = stringifyWireRecord({
      ...withoutAfterwards,
      boardHours: [],
      spans: withoutAfterwards.spans.slice(withoutAfterwards.spans.length - spanKeep),
    });
    const candBytes = utf8ByteLength(candText);
    if (candBytes <= maxBytes) {
      return { text: candText, bytes: candBytes, trimmed: true };
    }
  }

  text = stringifyWireRecord(createEmptyDayRecord(record.date));
  bytes = utf8ByteLength(text);
  return { text, bytes, trimmed: true };
}

/** Exact UTF-8 byte length in pure ES2022 (no Node Buffer required). */
export function utf8ByteLength(text: string): number {
  let bytes = 0;
  for (let i = 0; i < text.length; i += 1) {
    const code = text.charCodeAt(i);
    if (code < 0x80) {
      bytes += 1;
    } else if (code < 0x800) {
      bytes += 2;
    } else if (code >= 0xd800 && code <= 0xdbff && i + 1 < text.length) {
      const next = text.charCodeAt(i + 1);
      if (next >= 0xdc00 && next <= 0xdfff) {
        bytes += 4;
        i += 1;
      } else {
        bytes += 3;
      }
    } else {
      bytes += 3;
    }
  }
  return bytes;
}

function cutLegacyFullFileAtNextSpan(
  coalescedSpans: readonly HistoryCoverageSpan[],
  dedupedChanges: readonly HistoryAgentChange[],
): { readonly spans: HistoryCoverageSpan[]; readonly changes: HistoryAgentChange[] } {
  const firstKept = dedupedChanges[0];
  if (firstKept === undefined) {
    return { spans: [], changes: [] };
  }
  const nextSpan = coalescedSpans.find((s) => s.startMs > firstKept.atMs);
  if (nextSpan === undefined) {
    return { spans: [], changes: [] };
  }
  const cutMs = nextSpan.startMs;
  return {
    spans: coalescedSpans.filter((s) => s.startMs >= cutMs),
    changes: dedupedChanges.filter((c) => c.atMs >= cutMs),
  };
}

function sliceChangesAndSpans(
  coalescedSpans: readonly HistoryCoverageSpan[],
  dedupedChanges: readonly HistoryAgentChange[],
  keep: number,
): { readonly spans: HistoryCoverageSpan[]; readonly changes: HistoryAgentChange[] } {
  if (keep <= 0) {
    return {
      spans: dedupedChanges.length > 0 ? [] : [...coalescedSpans],
      changes: [],
    };
  }
  if (keep >= dedupedChanges.length) {
    return { spans: [...coalescedSpans], changes: [...dedupedChanges] };
  }

  const splitIdx = dedupedChanges.length - keep;
  const keptTail = dedupedChanges.slice(splitIdx);
  const firstKept = keptTail[0];
  if (firstKept === undefined) {
    return { spans: [], changes: [] };
  }
  const cutMs = firstKept.atMs;

  const cutSpans: HistoryCoverageSpan[] = [];
  let splitSpan: HistoryCoverageSpan | null = null;
  for (const span of coalescedSpans) {
    if (span.endMs < cutMs) continue;
    if (span.startMs <= cutMs) {
      splitSpan = span;
      cutSpans.push({ startMs: cutMs, endMs: span.endMs });
    } else {
      cutSpans.push(span);
    }
  }

  if (splitSpan === null) {
    return { spans: cutSpans, changes: keptTail };
  }

  const activeAtCut = new Map<
    string,
    {
      readonly agent: HistoryAgentKey;
      readonly state: HistoryAgentState;
      readonly turn: number | null;
    }
  >();
  for (let i = 0; i < splitIdx; i += 1) {
    const c = dedupedChanges[i];
    if (c === undefined) continue;
    if (c.atMs < splitSpan.startMs || c.atMs > splitSpan.endMs) continue;
    const key = formatHistoryAgentKey(c.agent);
    const prev = activeAtCut.get(key);
    activeAtCut.set(key, {
      agent: c.agent,
      state: c.to,
      turn: c.turn ?? prev?.turn ?? null,
    });
  }

  if (activeAtCut.size === 0) {
    return { spans: cutSpans, changes: keptTail };
  }

  const sightedAtCut = new Set<string>();
  for (const c of keptTail) {
    if (c.atMs > cutMs) break;
    if (c.atMs === cutMs && c.from === null) {
      sightedAtCut.add(formatHistoryAgentKey(c.agent));
    }
  }

  const rolled: HistoryAgentChange[] = [];
  for (const [key, snap] of activeAtCut.entries()) {
    if (sightedAtCut.has(key)) continue;
    rolled.push({
      atMs: cutMs,
      agent: snap.agent,
      from: null,
      to: snap.state,
      turn: snap.turn,
    });
  }
  if (rolled.length === 0) {
    return { spans: cutSpans, changes: keptTail };
  }
  return {
    spans: cutSpans,
    changes: deduplicateAndSortChanges([...rolled, ...keptTail]),
  };
}

function coalesceSpans(raw: readonly HistoryCoverageSpan[]): HistoryCoverageSpan[] {
  const valid = raw
    .filter((s) => isValidEpochMs(s.startMs) && isValidEpochMs(s.endMs) && s.endMs >= s.startMs)
    .sort((x, y) => x.startMs - y.startMs || x.endMs - y.endMs);
  const out: HistoryCoverageSpan[] = [];
  for (const span of valid) {
    const prev = out[out.length - 1];
    if (prev !== undefined && span.startMs <= prev.endMs + SPAN_MERGE_EPSILON_MS) {
      out[out.length - 1] = {
        startMs: prev.startMs,
        endMs: Math.max(prev.endMs, span.endMs),
      };
    } else {
      out.push({ startMs: span.startMs, endMs: span.endMs });
    }
  }
  return out;
}

function changeDedupKey(change: HistoryAgentChange): string {
  return `${change.atMs}|${formatHistoryAgentKey(change.agent)}|${change.from ?? ''}|${change.to}|${change.turn ?? ''}`;
}

function deduplicateAndSortChanges(raw: readonly HistoryAgentChange[]): HistoryAgentChange[] {
  const seen = new Map<string, HistoryAgentChange>();
  for (const change of raw) {
    const key = changeDedupKey(change);
    if (!seen.has(key)) {
      seen.set(key, change);
    }
  }
  return [...seen.values()].sort((x, y) => {
    if (x.atMs !== y.atMs) return x.atMs - y.atMs;
    const kx = formatHistoryAgentKey(x.agent);
    const ky = formatHistoryAgentKey(y.agent);
    if (kx !== ky) return kx < ky ? -1 : 1;
    const xInit = x.from === null ? 0 : 1;
    const yInit = y.from === null ? 0 : 1;
    if (xInit !== yInit) return xInit - yInit;
    const tx = x.turn ?? -1;
    const ty = y.turn ?? -1;
    if (tx !== ty) return tx - ty;
    const fx = x.from ?? '';
    const fy = y.from ?? '';
    if (fx !== fy) return fx < fy ? -1 : 1;
    return x.to < y.to ? -1 : x.to > y.to ? 1 : 0;
  });
}

function mergeBoardHours(raw: readonly HistoryBoardHourSample[]): HistoryBoardHourSample[] {
  const byKey = new Map<string, HistoryBoardHourSample>();
  for (const sample of raw) {
    const key = `${sample.boardKey}|${sample.hourMs}`;
    const existing = byKey.get(key);
    if (existing === undefined || sample.recordedAtMs >= existing.recordedAtMs) {
      byKey.set(key, sample);
    }
  }
  return [...byKey.values()].sort((x, y) => {
    if (x.hourMs !== y.hourMs) return x.hourMs - y.hourMs;
    return x.boardKey < y.boardKey ? -1 : x.boardKey > y.boardKey ? 1 : 0;
  });
}

function parseSafeIdentifier(raw: unknown, maxLen: number): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (trimmed.length === 0 || trimmed.length > maxLen) return null;
  for (let i = 0; i < trimmed.length; i += 1) {
    const code = trimmed.charCodeAt(i);
    if (code <= 0x1f || code === 0x7f) return null;
  }
  return trimmed;
}

function parseBoardHour(raw: unknown): HistoryBoardHourSample | null {
  if (!isRecord(raw)) return null;
  if (typeof raw.b !== 'string' || !BOARD_KEY_PATTERN.test(raw.b)) return null;
  if (!(isValidEpochMs(raw.h) && isValidEpochMs(raw.r))) return null;
  if (!isRecord(raw.p)) return null;

  const phases = new Map<string, number>();
  for (const [phaseId, count] of Object.entries(raw.p)) {
    if (!PHASE_ID_PATTERN.test(phaseId)) continue;
    if (!isNonNegativeSafeInt(count)) continue;
    phases.set(phaseId, count);
  }
  return {
    boardKey: raw.b,
    hourMs: raw.h,
    recordedAtMs: raw.r,
    phases,
  };
}

function mergeAfterwardsRecords(
  raw: readonly HistoryAfterwardsRecord[],
): HistoryAfterwardsRecord[] {
  const buckets: HistoryAfterwardsRecord[] = [];
  for (const item of raw) {
    const normalized = normalizeSingleAfterwardsRecord(item);
    if (normalized === null) continue;
    const normReadFrom = normalized.readFromMs ?? normalized.recordAtMs;
    const matchIdx = buckets.findIndex((existing) => {
      if (
        !(
          existing.machine === normalized.machine &&
          existing.software === normalized.software &&
          existing.recordAtMs === normalized.recordAtMs &&
          (existing.terminal === null ||
            normalized.terminal === null ||
            existing.terminal === normalized.terminal)
        )
      ) {
        return false;
      }
      const exReadFrom = existing.readFromMs ?? existing.recordAtMs;
      // Only merge when the two read stretches overlap or touch; keep an unread middle as a gap.
      return (
        Math.min(existing.lastAtMs, normalized.lastAtMs) + SPAN_MERGE_EPSILON_MS >=
        Math.max(exReadFrom, normReadFrom)
      );
    });
    if (matchIdx < 0) {
      buckets.push(normalized);
      continue;
    }
    const prev = buckets[matchIdx];
    if (prev === undefined) continue;
    const prevReadFrom = prev.readFromMs ?? prev.recordAtMs;
    const mergedReadFrom = Math.min(prevReadFrom, normReadFrom);
    const newerIsNext = normalized.lastAtMs >= prev.lastAtMs;
    const state: HistoryAfterwardsState = newerIsNext ? normalized.state : prev.state;
    const terminal = normalized.terminal ?? prev.terminal;
    const startMs = normalized.startMs ?? prev.startMs;
    buckets[matchIdx] = {
      machine: prev.machine,
      software: prev.software,
      state,
      terminal,
      startMs,
      recordAtMs: prev.recordAtMs,
      ...(mergedReadFrom > prev.recordAtMs ? { readFromMs: mergedReadFrom } : {}),
      lastAtMs: Math.max(prev.lastAtMs, normalized.lastAtMs),
      turns: mergeAfterwardsTurns([...prev.turns, ...normalized.turns]),
      questions: mergeAfterwardsQuestions([...prev.questions, ...normalized.questions]),
    };
  }
  return buckets.sort((a, b) => {
    if (a.recordAtMs !== b.recordAtMs) return a.recordAtMs - b.recordAtMs;
    const af = a.readFromMs ?? a.recordAtMs;
    const bf = b.readFromMs ?? b.recordAtMs;
    if (af !== bf) return af - bf;
    const ma = a.machine ?? '';
    const mb = b.machine ?? '';
    if (ma !== mb) return ma < mb ? -1 : 1;
    if (a.software !== b.software) return a.software < b.software ? -1 : 1;
    const ta = a.terminal ?? '';
    const tb = b.terminal ?? '';
    return ta < tb ? -1 : ta > tb ? 1 : 0;
  });
}

function normalizeSingleAfterwardsRecord(
  item: HistoryAfterwardsRecord,
): HistoryAfterwardsRecord | null {
  if (!(isValidEpochMs(item.recordAtMs) && isValidEpochMs(item.lastAtMs))) return null;
  if (item.readFromMs !== undefined && !isValidEpochMs(item.readFromMs)) return null;
  const turns = mergeAfterwardsTurns(item.turns);
  const questions = mergeAfterwardsQuestions(item.questions);
  if (turns.length === 0 && questions.length === 0) return null;
  const terminal = item.terminal !== null ? parseSafeIdentifier(item.terminal, 64) : null;
  const machine = item.machine !== null ? parseSafeIdentifier(item.machine, 64) : null;
  if (item.machine !== null && machine === null) return null;
  if (item.terminal !== null && terminal === null) return null;
  const startMs = item.startMs !== null && isValidEpochMs(item.startMs) ? item.startMs : null;
  const lastAtMs = Math.max(item.recordAtMs, item.lastAtMs);
  const clampedReadFrom =
    item.readFromMs !== undefined
      ? Math.min(lastAtMs, Math.max(item.recordAtMs, item.readFromMs))
      : item.recordAtMs;
  return {
    machine,
    software: item.software,
    state: terminal === null ? 'ended' : item.state,
    terminal,
    startMs,
    recordAtMs: item.recordAtMs,
    ...(clampedReadFrom > item.recordAtMs ? { readFromMs: clampedReadFrom } : {}),
    lastAtMs,
    turns,
    questions,
  };
}

function mergeAfterwardsTurns(raw: readonly HistoryAfterwardsTurn[]): HistoryAfterwardsTurn[] {
  const byAt = new Map<number, number | null>();
  for (const t of raw) {
    if (!isValidEpochMs(t.atMs)) continue;
    const dur = t.durationMs !== null && isNonNegativeSafeInt(t.durationMs) ? t.durationMs : null;
    const existing = byAt.get(t.atMs);
    if (existing === undefined || (existing === null && dur !== null)) {
      byAt.set(t.atMs, dur);
    }
  }
  return [...byAt.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([atMs, durationMs]) => ({ atMs, durationMs }));
}

function mergeAfterwardsQuestions(raw: readonly number[]): number[] {
  const seen = new Set<number>();
  for (const q of raw) {
    if (isValidEpochMs(q)) seen.add(q);
  }
  return [...seen].sort((a, b) => a - b);
}

function parseAfterwardsSoftware(raw: unknown): HistoryAfterwardsSoftware | null {
  if (typeof raw !== 'string') return null;
  for (const sw of VALID_AFTERWARDS_SOFTWARE) {
    if (sw === raw) return sw;
  }
  return null;
}

function parseAfterwardsState(raw: unknown): HistoryAfterwardsState | null {
  if (typeof raw !== 'string') return null;
  for (const st of VALID_AFTERWARDS_STATES) {
    if (st === raw) return st;
  }
  return null;
}

function parseAfterwardsTurn(raw: unknown): HistoryAfterwardsTurn | null {
  if (Array.isArray(raw) && (raw.length === 1 || raw.length === 2)) {
    const atMs = raw[0];
    if (!isValidEpochMs(atMs)) return null;
    if (raw.length === 1 || raw[1] === null || raw[1] === undefined) {
      return { atMs, durationMs: null };
    }
    if (!isNonNegativeSafeInt(raw[1])) return null;
    return { atMs, durationMs: raw[1] };
  }
  if (isRecord(raw) && isValidEpochMs(raw.atMs)) {
    if (raw.durationMs === null || raw.durationMs === undefined) {
      return { atMs: raw.atMs, durationMs: null };
    }
    if (isNonNegativeSafeInt(raw.durationMs)) {
      return { atMs: raw.atMs, durationMs: raw.durationMs };
    }
  }
  return null;
}

function parseAfterwardsRecord(raw: unknown): HistoryAfterwardsRecord | null {
  if (!isRecord(raw)) return null;
  const software = parseAfterwardsSoftware(raw.sw);
  const state = parseAfterwardsState(raw.st);
  if (software === null || state === null) return null;
  if (!(isValidEpochMs(raw.ra) && isValidEpochMs(raw.la))) return null;

  let machine: string | null = null;
  if (raw.m !== null && raw.m !== undefined) {
    machine = parseSafeIdentifier(raw.m, 64);
    if (machine === null) return null;
  }

  let terminal: string | null = null;
  if (raw.t !== null && raw.t !== undefined) {
    terminal = parseSafeIdentifier(raw.t, 64);
    if (terminal === null) return null;
  }

  let startMs: number | null = null;
  if (raw.s !== null && raw.s !== undefined) {
    if (!isValidEpochMs(raw.s)) return null;
    startMs = raw.s;
  }

  if (!(Array.isArray(raw.turns) && Array.isArray(raw.q))) return null;
  const turns: HistoryAfterwardsTurn[] = [];
  for (const item of raw.turns) {
    const parsed = parseAfterwardsTurn(item);
    if (parsed !== null) turns.push(parsed);
  }
  const questions: number[] = [];
  for (const item of raw.q) {
    if (isValidEpochMs(item)) questions.push(item);
  }

  let readFromMs: number | undefined;
  if (raw.rf !== null && raw.rf !== undefined) {
    if (!isValidEpochMs(raw.rf)) return null;
    readFromMs = raw.rf;
  }

  return normalizeSingleAfterwardsRecord({
    machine,
    software,
    state,
    terminal,
    startMs,
    recordAtMs: raw.ra,
    ...(readFromMs !== undefined ? { readFromMs } : {}),
    lastAtMs: raw.la,
    turns,
    questions,
  });
}

function collectObservedSpansByMachine(
  spans: readonly HistoryCoverageSpan[],
  changes: readonly HistoryAgentChange[],
): Map<string, HistoryCoverageSpan[]> {
  const byMachine = new Map<string, HistoryCoverageSpan[]>();
  byMachine.set('', [...spans]);

  const remoteMachines = new Set<string>();
  for (const c of changes) {
    if (c.agent.machine !== null) {
      remoteMachines.add(c.agent.machine);
    }
  }
  for (const machine of remoteMachines) {
    const activeSpans: HistoryCoverageSpan[] = [];
    for (const span of spans) {
      const hasSighting = changes.some(
        (c) => c.agent.machine === machine && c.atMs >= span.startMs && c.atMs <= span.endMs,
      );
      if (hasSighting) {
        activeSpans.push(span);
      }
    }
    byMachine.set(machine, activeSpans);
  }
  return byMachine;
}

function collectObservedTurnTimesByTerminal(
  spans: readonly HistoryCoverageSpan[],
  changes: readonly HistoryAgentChange[],
): Map<string, number[]> {
  const byAgentKey = new Map<string, HistoryAgentChange[]>();
  for (const c of changes) {
    const key = formatHistoryAgentKey(c.agent);
    const list = byAgentKey.get(key);
    if (list !== undefined) list.push(c);
    else byAgentKey.set(key, [c]);
  }

  const out = new Map<string, number[]>();
  for (const agentChanges of byAgentKey.values()) {
    const first = agentChanges[0];
    if (first === undefined) continue;
    const termKey = `${first.agent.machine ?? ''}|${first.agent.terminal}`;
    let termTimes = out.get(termKey);
    if (termTimes === undefined) {
      termTimes = [];
      out.set(termKey, termTimes);
    }

    for (const span of spans) {
      let prevState: HistoryAgentState | null = null;
      let prevTurn: number | null = null;
      for (const change of agentChanges) {
        if (change.atMs < span.startMs || change.atMs > span.endMs) continue;
        if (didCompleteTurnOnObservedChange(prevState, prevTurn, change)) {
          termTimes.push(change.atMs);
        }
        prevState = change.to;
        if (change.turn !== null) {
          prevTurn = change.turn;
        }
      }
    }
    termTimes.sort((a, b) => a - b);
  }
  return out;
}

function didCompleteTurnOnObservedChange(
  prevState: HistoryAgentState | null,
  prevTurn: number | null,
  change: HistoryAgentChange,
): boolean {
  if (change.from === null || prevState === null) return false;
  if (prevTurn !== null && change.turn !== null && change.turn < prevTurn) return false;
  const fromActive = prevState === 'working' || prevState === 'blocked';
  if (change.to === 'done' && fromActive) return true;
  return (
    prevState === 'working' &&
    change.to === 'working' &&
    prevTurn !== null &&
    change.turn !== null &&
    change.turn > prevTurn
  );
}

function isTimestampInsideSpans(atMs: number, spans: readonly HistoryCoverageSpan[]): boolean {
  for (const span of spans) {
    if (atMs >= span.startMs && atMs <= span.endMs) {
      return true;
    }
  }
  return false;
}

function hasNearbyTimestamp(
  atMs: number,
  sortedTimestamps: readonly number[],
  toleranceMs: number,
): boolean {
  for (const candidate of sortedTimestamps) {
    if (Math.abs(candidate - atMs) <= toleranceMs) {
      return true;
    }
  }
  return false;
}

function deduplicateAndSortTalks(raw: readonly HistoryTalk[]): HistoryTalk[] {
  const seen = new Map<string, HistoryTalk>();
  for (const item of raw) {
    if (!(isValidEpochMs(item.atMs) && isValidTalkAddress(item.to))) continue;
    const from = item.from !== null && isValidTalkAddress(item.from) ? item.from : null;
    const normalized: HistoryTalk = { atMs: item.atMs, from, to: item.to };
    const key = `${normalized.atMs}|${normalized.from ?? '?'}|${normalized.to}`;
    if (!seen.has(key)) {
      seen.set(key, normalized);
    }
  }
  return [...seen.values()].sort((a, b) => {
    if (a.atMs !== b.atMs) return a.atMs - b.atMs;
    const fa = a.from ?? '';
    const fb = b.from ?? '';
    if (fa !== fb) return fa < fb ? -1 : 1;
    return a.to < b.to ? -1 : a.to > b.to ? 1 : 0;
  });
}

function parseTalk(raw: unknown): HistoryTalk | null {
  if (!isRecord(raw)) return null;
  const atMs = raw.at;
  if (!(isValidEpochMs(atMs) && isValidTalkAddress(raw.to))) return null;
  const from = isValidTalkAddress(raw.from) ? raw.from : null;
  return {
    atMs,
    from,
    to: raw.to,
  };
}
