/**
 * Pure serialization, validation, deduplication, two-window merge, and 256 KB
 * byte-bounding for daily history records (`history/<YYYY-MM-DD>.json`).
 *
 * Wire format strictly persists only timestamps, opaque keys, enum states,
 * integer turn counts, and integer phase counts: zero titles, names, or free text.
 * Imports ONLY from `model/` (zero `io/`, `ui/`, `herdr`, or `gpui-kit` imports).
 */

import { countOtherKeys, isNonNegativeSafeInt, isRecord } from '../guards.ts';
import { isValidEpochMs } from '../time.ts';
import { utf8ByteLength } from '../utf8-length.ts';
import {
  countLaterRows,
  type LaterLists,
  mergeLaterLists,
  newestLaterRows,
  parseLaterLists,
} from './later-lists.ts';
import {
  coalesceSpans,
  cutLegacyFullFileAtNextSpan,
  deduplicateAndSortChanges,
  joinChanges,
  SPAN_MERGE_EPSILON_MS,
  sliceChangesAndSpans,
} from './observed.ts';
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
  isGoneEntry,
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
const OBSERVED_TURN_MATCH_TOLERANCE_MS = 30_000;
const LEGACY_FULL_FILE_SLACK_BYTES = 512;

const knownAgentKeys = new WeakMap<HistoryAgentKey, string>();

const NO_LATER_LISTS: LaterLists = new Map();

const DAY_KEYS = new Set([
  'version',
  'date',
  'spans',
  'agents',
  'spanStates',
  'changes',
  'boardHours',
  'readAfterwards',
  'talks',
]);
const BOARD_HOUR_KEYS = new Set(['b', 'h', 'r', 'p']);
const AFTERWARDS_KEYS = new Set(['m', 'sw', 'st', 't', 's', 'ra', 'rf', 'la', 'turns', 'q']);
const AFTERWARDS_TURN_KEYS = new Set(['atMs', 'durationMs']);
const TALK_KEYS = new Set(['at', 'from', 'to']);

/** What the text of a file is to this build. */
export type DayReading =
  /** `record` holds everything that is in the text, also the lists that only a later build knows. */
  | { readonly kind: 'whole'; readonly record: HistoryDayRecord }
  /** A day, but with more in it than this build can read: most likely a later one wrote it. */
  | { readonly kind: 'foreign'; readonly record: HistoryDayRecord | null }
  | { readonly kind: 'damaged' };

/** Counts what is in a text and not in the record read from it. */
interface Tally {
  dropped: number;
}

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
  const changes = joinChanges(a.changes, b.changes);
  const boardHours = mergeBoardHours([...a.boardHours, ...b.boardHours]);
  const mergedAfterwards = mergeAfterwardsRecords([
    ...(a.readAfterwards ?? []),
    ...(b.readAfterwards ?? []),
  ]);
  const readAfterwards = dropObserved(mergedAfterwards, spans, changes);
  const talks = deduplicateAndSortTalks([...(a.talks ?? []), ...(b.talks ?? [])]);
  const laterLists = mergeLaterLists(
    a.laterLists ?? NO_LATER_LISTS,
    b.laterLists ?? NO_LATER_LISTS,
  );
  return {
    version: HISTORY_SCHEMA_VERSION,
    date: a.date,
    spans,
    changes,
    boardHours,
    ...(readAfterwards.length > 0 ? { readAfterwards } : {}),
    ...(talks.length > 0 ? { talks } : {}),
    ...(laterLists.size > 0 ? { laterLists } : {}),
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
  return dropObserved(records, coalesceSpans(spans), deduplicateAndSortChanges(changes));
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
  const parsed = parseJson(rawText);
  return parseDayRecord(parsed, expectedDate, { rawBytes: utf8ByteLength(rawText), maxBytes });
}

/** Reads the text of a file of `date`, and says whether anything in it was left out. */
export function readDayText(
  text: string,
  date: string,
  maxBytes = HISTORY_MAX_BYTES_PER_DAY,
): DayReading {
  const raw = parseJson(text);
  if (!isRecord(raw) || raw.date !== date) return { kind: 'damaged' };
  if (!isNonNegativeSafeInt(raw.version) || raw.version < HISTORY_LEGACY_SCHEMA_VERSION)
    return { kind: 'damaged' };
  const tally: Tally = { dropped: 0 };
  const record = decodeDay(raw, date, { rawBytes: utf8ByteLength(text), maxBytes }, tally);
  if (record === null || tally.dropped > 0) return { kind: 'foreign', record };
  return { kind: 'whole', record };
}

/**
 * Strictly validates an untrusted JSON value (`version: 1` or `version: 2`) into a
 * `HistoryDayRecord` (`version: 2`), or returns null.
 * Drops any extra fields so titles, names, or free text can never enter the record. Only what
 * `later-lists.ts` takes stays, and no text in that is longer than an identifier.
 */
export function parseDayRecord(
  raw: unknown,
  expectedDate?: string,
  options?: ParseDayRecordOptions,
): HistoryDayRecord | null {
  return decodeDay(raw, expectedDate, options, { dropped: 0 });
}

/**
 * Serializes a day record into compact `version: 2` JSON strictly bounded by `maxBytes`
 * (default 256 KB). When trimming is required, drops the oldest agent changes first and cuts
 * `spans` to the first kept change (rolling active agents' pre-cut state into the cut span's
 * starting state so every agent remains true and dropped time becomes an honest gap), while
 * leaving `boardHours`, `talks`, and `readAfterwards` untouched unless they themselves exceed
 * `maxBytes`. The lists of a later build are cut last.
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
  const laterLists = record.laterLists ?? NO_LATER_LISTS;
  const normalized: HistoryDayRecord = {
    version: HISTORY_SCHEMA_VERSION,
    date: record.date,
    spans: coalescedSpans,
    changes: dedupedChanges,
    boardHours: mergedBoardHours,
    ...(fullReadAfterwards.length > 0 ? { readAfterwards: fullReadAfterwards } : {}),
    ...(dedupedTalks.length > 0 ? { talks: dedupedTalks } : {}),
    laterLists,
  };

  const whole = writeDay(normalized);
  if (whole.bytes <= maxBytes) return { ...whole, trimmed: false };

  // Without any change their spans go too, so that no dropped time counts as observed.
  const spans = dedupedChanges.length > 0 ? [] : coalescedSpans;
  const readAfterwards = filterAfterwardsAgainstObserved(mergedAfterwards, spans, []);
  const withoutChanges: HistoryDayRecord = { ...normalized, spans, changes: [], readAfterwards };
  const withoutTalks: HistoryDayRecord = { ...withoutChanges, talks: [] };
  const withoutAfterwards: HistoryDayRecord = { ...withoutTalks, readAfterwards: [] };
  const afterwardsByEnd = [...readAfterwards].sort(
    (x, y) => x.lastAtMs - y.lastAtMs || x.recordAtMs - y.recordAtMs,
  );
  const parts: readonly DayPart[] = [
    {
      count: dedupedChanges.length,
      keepNewest: (keep) => {
        const kept = sliceChangesAndSpans(coalescedSpans, dedupedChanges, keep);
        return {
          ...normalized,
          ...kept,
          readAfterwards: filterAfterwardsAgainstObserved(
            mergedAfterwards,
            kept.spans,
            kept.changes,
          ),
        };
      },
    },
    {
      count: dedupedTalks.length,
      keepNewest: (keep) => ({ ...withoutChanges, talks: newest(dedupedTalks, keep) }),
    },
    {
      count: afterwardsByEnd.length,
      keepNewest: (keep) => ({
        ...withoutTalks,
        readAfterwards: mergeAfterwardsRecords(newest(afterwardsByEnd, keep)),
      }),
    },
    {
      count: mergedBoardHours.length,
      keepNewest: (keep) => ({
        ...withoutAfterwards,
        boardHours: newest(mergedBoardHours, keep),
      }),
    },
    {
      count: spans.length,
      keepNewest: (keep) => ({ ...withoutAfterwards, boardHours: [], spans: newest(spans, keep) }),
    },
    {
      count: countLaterRows(laterLists),
      keepNewest: (keep) => ({
        ...createEmptyDayRecord(record.date),
        laterLists: newestLaterRows(laterLists, keep),
      }),
    },
  ];
  let { bytes } = whole;
  for (const part of parts) {
    if (part.count === 0) continue;
    const without = writeDay(part.keepNewest(0));
    if (without.bytes <= maxBytes) {
      return { ...fitNewest(part, bytes, without, maxBytes), trimmed: true };
    }
    bytes = without.bytes;
  }
  return { ...writeDay(createEmptyDayRecord(record.date)), trimmed: true };
}

interface WrittenDay {
  readonly text: string;
  readonly bytes: number;
}

/** One kind of entry of a day over its limit, and the day with only the newest of them. */
interface DayPart {
  readonly count: number;
  readonly keepNewest: (keep: number) => HistoryDayRecord;
}

/**
 * Writing a full day takes tens of milliseconds in Herdr, which ends a script after 500. So the
 * number that fits is estimated from the sizes seen, not searched for.
 */
const FIT_TRIES = 3;
/** Leaves some of the limit free, or every later save of the day would have to cut again. */
const FIT_SHARE = 0.9;
/** Above this share of the limit the entries kept are longer than estimated: try fewer. */
const FULL_SHARE = 0.95;

function fitNewest(
  { count, keepNewest }: DayPart,
  wholeBytes: number,
  without: WrittenDay,
  maxBytes: number,
): WrittenDay {
  const room = (maxBytes - without.bytes) * FIT_SHARE;
  let keep = count;
  let bytes = wholeBytes;
  let best = without;
  for (let tries = 0; tries < FIT_TRIES; tries += 1) {
    keep = Math.floor((keep * room) / (bytes - without.bytes));
    if (keep === 0) break;
    const day = writeDay(keepNewest(keep));
    if (day.bytes <= maxBytes) best = day;
    if (day.bytes <= maxBytes * FULL_SHARE) break;
    bytes = day.bytes;
  }
  return best;
}

function writeDay(day: HistoryDayRecord): WrittenDay {
  const text = stringifyWireRecord(day);
  return { text, bytes: utf8ByteLength(text) };
}

function newest<T>(entries: readonly T[], keep: number): readonly T[] {
  return entries.slice(entries.length - keep);
}

/** The entries of `raw` that can be read; the others are counted. */
function parseEach<T>(
  raw: unknown,
  parse: (item: unknown, tally: Tally) => T | null,
  tally: Tally,
): T[] {
  if (!Array.isArray(raw)) {
    if (raw !== undefined) tally.dropped += 1;
    return [];
  }
  const out: T[] = [];
  for (const item of raw as readonly unknown[]) {
    const parsed = parse(item, tally);
    if (parsed === null) tally.dropped += 1;
    else out.push(parsed);
  }
  return out;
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

function parseBoardHour(raw: unknown, tally: Tally): HistoryBoardHourSample | null {
  if (!isRecord(raw)) return null;
  tally.dropped += countOtherKeys(raw, BOARD_HOUR_KEYS);
  if (typeof raw.b !== 'string' || !BOARD_KEY_PATTERN.test(raw.b)) return null;
  if (!(isValidEpochMs(raw.h) && isValidEpochMs(raw.r))) return null;
  if (!isRecord(raw.p)) return null;

  const phases = new Map<string, number>();
  for (const [phaseId, count] of Object.entries(raw.p)) {
    if (PHASE_ID_PATTERN.test(phaseId) && isNonNegativeSafeInt(count)) phases.set(phaseId, count);
    else tally.dropped += 1;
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

function parseAfterwardsTurn(raw: unknown, tally: Tally): HistoryAfterwardsTurn | null {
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
    tally.dropped += countOtherKeys(raw, AFTERWARDS_TURN_KEYS);
    if (raw.durationMs === null || raw.durationMs === undefined) {
      return { atMs: raw.atMs, durationMs: null };
    }
    if (isNonNegativeSafeInt(raw.durationMs)) {
      return { atMs: raw.atMs, durationMs: raw.durationMs };
    }
  }
  return null;
}

function parseAfterwardsRecord(raw: unknown, tally: Tally): HistoryAfterwardsRecord | null {
  if (!isRecord(raw)) return null;
  tally.dropped += countOtherKeys(raw, AFTERWARDS_KEYS);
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
  const turns = parseEach(raw.turns, parseAfterwardsTurn, tally);
  const questions = parseEach(raw.q, (at) => (isValidEpochMs(at) ? at : null), tally);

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

/** `formatHistoryAgentKey` once per key object; parsed records share one per agent and file. */
function agentKeyOf(agent: HistoryAgentKey): string {
  let key = knownAgentKeys.get(agent);
  if (key === undefined) {
    key = formatHistoryAgentKey(agent);
    knownAgentKeys.set(agent, key);
  }
  return key;
}

/**
 * When each machine was observed. A turn can only have been counted while an agent of its machine
 * was seen, so the time in which all of them are out of reach is left out. A remote machine also
 * has to be seen first: after midnight its loss stands in the record of the day before.
 */
function collectObservedSpansByMachine(
  spans: readonly HistoryCoverageSpan[],
  changes: readonly HistoryAgentChange[],
): Map<string, HistoryCoverageSpan[]> {
  const changesByMachine = new Map<string, HistoryAgentChange[]>([['', []]]);
  for (const change of changes) {
    const machine = change.agent.machine ?? '';
    const list = changesByMachine.get(machine);
    if (list === undefined) changesByMachine.set(machine, [change]);
    else list.push(change);
  }
  const byMachine = new Map<string, HistoryCoverageSpan[]>();
  for (const [machine, own] of changesByMachine) {
    let cursor = 0;
    const observed = spans.flatMap((span) => {
      while ((own[cursor]?.atMs ?? Infinity) < span.startMs) cursor += 1;
      const from = cursor;
      while ((own[cursor]?.atMs ?? Infinity) <= span.endMs) cursor += 1;
      return observedIn(span, own.slice(from, cursor), machine === '');
    });
    byMachine.set(machine, observed);
  }
  return byMachine;
}

/** The parts of one span in which a machine was observed, from the entries of its agents. */
function observedIn(
  span: HistoryCoverageSpan,
  changes: readonly HistoryAgentChange[],
  isHere: boolean,
): HistoryCoverageSpan[] {
  const seen = new Set<string>();
  const unknown = new Set<string>();
  const note = (key: string, state: HistoryAgentState): void => {
    (state === 'unknown' ? seen : unknown).delete(key);
    (state === 'unknown' ? unknown : seen).add(key);
  };
  const met = new Set<string>();
  for (const change of changes) {
    const key = agentKeyOf(change.agent);
    // An agent that goes on from a state was there when the span began.
    if (!met.has(key) && change.from !== null && !isGoneEntry(change)) note(key, change.from);
    met.add(key);
  }
  let isAnswering = isHere || seen.size > 0;
  const isObserved = (): boolean => seen.size > 0 || (isAnswering && unknown.size === 0);

  const out: HistoryCoverageSpan[] = [];
  let sinceMs = isObserved() ? span.startMs : null;
  for (const change of changes) {
    const key = agentKeyOf(change.agent);
    if (isGoneEntry(change)) {
      seen.delete(key);
      unknown.delete(key);
      isAnswering = true;
    } else {
      note(key, change.to);
      isAnswering ||= seen.size > 0;
    }
    if (isObserved()) sinceMs ??= change.atMs;
    else if (sinceMs !== null) {
      out.push({ startMs: sinceMs, endMs: change.atMs });
      sinceMs = null;
    }
  }
  if (sinceMs !== null) out.push({ startMs: sinceMs, endMs: span.endMs });
  return out;
}

function collectObservedTurnTimesByTerminal(
  spans: readonly HistoryCoverageSpan[],
  changes: readonly HistoryAgentChange[],
): Map<string, number[]> {
  const byAgentKey = new Map<string, HistoryAgentChange[]>();
  for (const c of changes) {
    const key = agentKeyOf(c.agent);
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

function parseTalk(raw: unknown, tally: Tally): HistoryTalk | null {
  if (!isRecord(raw)) return null;
  tally.dropped += countOtherKeys(raw, TALK_KEYS);
  const atMs = raw.at;
  if (!(isValidEpochMs(atMs) && isValidTalkAddress(raw.to))) return null;
  const from = isValidTalkAddress(raw.from) ? raw.from : null;
  if (from === null && raw.from !== null && raw.from !== undefined) tally.dropped += 1;
  return {
    atMs,
    from,
    to: raw.to,
  };
}

/** The same for `spans` and `changes` that are in order already. */
function dropObserved(
  records: readonly HistoryAfterwardsRecord[],
  spans: readonly HistoryCoverageSpan[],
  changes: readonly HistoryAgentChange[],
): HistoryAfterwardsRecord[] {
  if (records.length === 0) return [];
  const observedTurnsByTerminal = collectObservedTurnTimesByTerminal(spans, changes);
  const spansByMachine = collectObservedSpansByMachine(spans, changes);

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

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return null;
  }
}

function decodeDay(
  raw: unknown,
  expectedDate: string | undefined,
  options: ParseDayRecordOptions | undefined,
  tally: Tally,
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
  const { lists: laterLists, refused } = parseLaterLists(raw, DAY_KEYS);
  tally.dropped += isLegacyV1 ? countOtherKeys(raw, DAY_KEYS) : refused;
  tally.dropped += parsedSpansAndChanges.dropped;

  const boardHours = parseEach(raw.boardHours, parseBoardHour, tally);
  const rawAfterwards = parseEach(raw.readAfterwards, parseAfterwardsRecord, tally);
  const rawTalks = parseEach(raw.talks, parseTalk, tally);

  let effectiveSpans = coalesceSpans(parsedSpansAndChanges.spans);
  let effectiveChanges = deduplicateAndSortChanges(parsedSpansAndChanges.changes);

  if (isLegacyV1 && options?.rawBytes !== undefined) {
    const maxBytes = options.maxBytes ?? HISTORY_MAX_BYTES_PER_DAY;
    const slack = Math.min(LEGACY_FULL_FILE_SLACK_BYTES, Math.floor(maxBytes / 4));
    if (options.rawBytes >= maxBytes - slack) {
      const cut = cutLegacyFullFileAtNextSpan(effectiveSpans, effectiveChanges);
      if (cut.changes.length < effectiveChanges.length) tally.dropped += 1;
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
    ...(laterLists.size > 0 && !isLegacyV1 ? { laterLists } : {}),
  };
}
