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
  HISTORY_MAX_BYTES_PER_DAY,
  HISTORY_SCHEMA_VERSION,
  type HistoryAgentChange,
  type HistoryAgentKey,
  type HistoryAgentState,
  type HistoryBoardHourSample,
  type HistoryCoverageSpan,
  type HistoryDayRecord,
} from './types.ts';

const VALID_STATES: ReadonlySet<HistoryAgentState> = new Set([
  'working',
  'blocked',
  'done',
  'idle',
  'error',
  'unknown',
]);

const BOARD_KEY_PATTERN = /^b-[0-9a-f]{16}$/;
const PHASE_ID_PATTERN = /^[a-z0-9][a-z0-9_-]{0,47}$/i;
const SPAN_MERGE_EPSILON_MS = 1_000;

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
 */
export function mergeDayRecords(a: HistoryDayRecord, b: HistoryDayRecord): HistoryDayRecord {
  const spans = coalesceSpans([...a.spans, ...b.spans]);
  const changes = deduplicateAndSortChanges([...a.changes, ...b.changes]);
  const boardHours = mergeBoardHours([...a.boardHours, ...b.boardHours]);
  return {
    version: HISTORY_SCHEMA_VERSION,
    date: a.date,
    spans,
    changes,
    boardHours,
  };
}

/**
 * Strictly validates an untrusted JSON value into a `HistoryDayRecord`, or returns null.
 * Drops any extra fields so titles, names, or free text can never enter the record.
 */
export function parseDayRecord(raw: unknown, expectedDate?: string): HistoryDayRecord | null {
  if (!isRecord(raw)) return null;
  if (raw.version !== HISTORY_SCHEMA_VERSION) return null;
  if (typeof raw.date !== 'string' || parseLocalDateKey(raw.date) === null) return null;
  if (expectedDate !== undefined && raw.date !== expectedDate) return null;
  if (!(Array.isArray(raw.spans) && Array.isArray(raw.changes) && Array.isArray(raw.boardHours))) {
    return null;
  }

  const spans: HistoryCoverageSpan[] = [];
  for (const item of raw.spans) {
    const parsed = parseSpan(item);
    if (parsed !== null) spans.push(parsed);
  }

  const changes: HistoryAgentChange[] = [];
  for (const item of raw.changes) {
    const parsed = parseChange(item);
    if (parsed !== null) changes.push(parsed);
  }

  const boardHours: HistoryBoardHourSample[] = [];
  for (const item of raw.boardHours) {
    const parsed = parseBoardHour(item);
    if (parsed !== null) boardHours.push(parsed);
  }

  return {
    version: HISTORY_SCHEMA_VERSION,
    date: raw.date,
    spans: coalesceSpans(spans),
    changes: deduplicateAndSortChanges(changes),
    boardHours: mergeBoardHours(boardHours),
  };
}

/**
 * Serializes a day record into compact JSON strictly bounded by `maxBytes` (default 256 KB).
 * When trimming is required, drops the oldest agent changes first (preserving newest activity,
 * spans, and hourly board counts), then oldest board samples if still over budget.
 */
export function serializeDayRecordBounded(
  record: HistoryDayRecord,
  maxBytes = HISTORY_MAX_BYTES_PER_DAY,
): { readonly text: string; readonly bytes: number; readonly trimmed: boolean } {
  const normalized: HistoryDayRecord = {
    version: HISTORY_SCHEMA_VERSION,
    date: record.date,
    spans: coalesceSpans(record.spans),
    changes: deduplicateAndSortChanges(record.changes),
    boardHours: mergeBoardHours(record.boardHours),
  };

  let text = stringifyWireRecord(normalized);
  let bytes = utf8ByteLength(text);
  if (bytes <= maxBytes) {
    return { text, bytes, trimmed: false };
  }

  // Binary-search how many newest changes fit within maxBytes.
  let lo = 0;
  let hi = normalized.changes.length;
  let bestText: string | null = null;
  let bestBytes = 0;
  while (lo <= hi) {
    const keep = Math.floor((lo + hi) / 2);
    const candidate: HistoryDayRecord = {
      ...normalized,
      changes: normalized.changes.slice(normalized.changes.length - keep),
    };
    const candText = stringifyWireRecord(candidate);
    const candBytes = utf8ByteLength(candText);
    if (candBytes <= maxBytes) {
      bestText = candText;
      bestBytes = candBytes;
      lo = keep + 1;
    } else {
      hi = keep - 1;
    }
  }
  if (bestText !== null) {
    return { text: bestText, bytes: bestBytes, trimmed: true };
  }

  // Even with zero changes, trim oldest boardHours then oldest spans so file stays strictly <= maxBytes.
  const withoutChanges: HistoryDayRecord = { ...normalized, changes: [] };
  let bhKeep = withoutChanges.boardHours.length;
  while (bhKeep > 0) {
    bhKeep -= 1;
    const candText = stringifyWireRecord({
      ...withoutChanges,
      boardHours: withoutChanges.boardHours.slice(withoutChanges.boardHours.length - bhKeep),
    });
    const candBytes = utf8ByteLength(candText);
    if (candBytes <= maxBytes) {
      return { text: candText, bytes: candBytes, trimmed: true };
    }
  }

  let spanKeep = withoutChanges.spans.length;
  while (spanKeep > 0) {
    spanKeep -= 1;
    const candText = stringifyWireRecord({
      ...withoutChanges,
      boardHours: [],
      spans: withoutChanges.spans.slice(withoutChanges.spans.length - spanKeep),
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

function stringifyWireRecord(record: HistoryDayRecord): string {
  return JSON.stringify({
    version: record.version,
    date: record.date,
    spans: record.spans.map((s) => [s.startMs, s.endMs]),
    changes: record.changes.map((c) => ({
      at: c.atMs,
      m: c.agent.machine,
      t: c.agent.terminal,
      s: c.agent.startMs,
      from: c.from,
      to: c.to,
      turn: c.turn,
    })),
    boardHours: record.boardHours.map((b) => {
      const phasesObj: Record<string, number> = {};
      const sortedPhaseIds = [...b.phases.keys()].sort();
      for (const phaseId of sortedPhaseIds) {
        const count = b.phases.get(phaseId);
        if (count !== undefined) {
          Object.defineProperty(phasesObj, phaseId, {
            value: count,
            enumerable: true,
            writable: true,
            configurable: true,
          });
        }
      }
      return {
        b: b.boardKey,
        h: b.hourMs,
        r: b.recordedAtMs,
        p: phasesObj,
      };
    }),
  });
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

function parseSpan(raw: unknown): HistoryCoverageSpan | null {
  if (Array.isArray(raw) && raw.length === 2) {
    const startMs = raw[0];
    const endMs = raw[1];
    if (isValidEpochMs(startMs) && isValidEpochMs(endMs) && endMs >= startMs) {
      return { startMs, endMs };
    }
    return null;
  }
  if (isRecord(raw) && isValidEpochMs(raw.startMs) && isValidEpochMs(raw.endMs)) {
    if (raw.endMs >= raw.startMs) {
      return { startMs: raw.startMs, endMs: raw.endMs };
    }
  }
  return null;
}

function parseState(raw: unknown): HistoryAgentState | null {
  if (typeof raw !== 'string') return null;
  for (const state of VALID_STATES) {
    if (state === raw) return state;
  }
  return null;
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

function parseChange(raw: unknown): HistoryAgentChange | null {
  if (!isRecord(raw)) return null;
  const atMs = raw.at;
  if (!isValidEpochMs(atMs)) return null;

  let machine: string | null;
  if (raw.m === null || raw.m === undefined) {
    machine = null;
  } else {
    machine = parseSafeIdentifier(raw.m, 64);
    if (machine === null) return null;
  }
  const terminal = parseSafeIdentifier(raw.t, 64);
  if (terminal === null) return null;

  let startMs: number | null;
  if (raw.s === null || raw.s === undefined) {
    startMs = null;
  } else if (isValidEpochMs(raw.s)) {
    startMs = raw.s;
  } else {
    return null;
  }

  let from: HistoryAgentState | null;
  if (raw.from === null || raw.from === undefined) {
    from = null;
  } else {
    from = parseState(raw.from);
    if (from === null) return null;
  }
  const to = parseState(raw.to);
  if (to === null) return null;

  let turn: number | null;
  if (raw.turn === null || raw.turn === undefined) {
    turn = null;
  } else if (isNonNegativeSafeInt(raw.turn)) {
    turn = raw.turn;
  } else {
    return null;
  }

  const agent: HistoryAgentKey = { machine, terminal, startMs };
  return { atMs, agent, from, to, turn };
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
