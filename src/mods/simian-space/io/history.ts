/**
 * The days of the local history under `${appHome()}/data/simian-space/history/`.
 *
 * A day is its file `<YYYY-MM-DD>.json` and the parts beside it. Every reader gets them joined;
 * the join is made while reading and never written, so nothing can cut it off or count twice.
 * - `<date>.part-<16 hex>.json`: a file that was full or damaged, kept as it was under a name
 *   made from its content.
 * - `<date>.v2.json`: what this build records while the day's file is not its to replace, because
 *   it cannot read all of it. Two builds in turns would otherwise undo each other every minute.
 * - `<date>.unreadable.json`: what older builds set aside.
 *
 * Guarantees:
 * - A file is replaced only by a text that holds everything that was in it, or after a copy.
 * - Two windows on one Herdr home merge with compare-and-swap: no entry is lost or counted twice.
 * - A save cut off at any point leaves the day as it was or as it should be, never half of it.
 * - 256 KB per file (`HISTORY_MAX_BYTES_PER_DAY`), 16 parts per day, 14 days.
 * - Zero titles, names, prompts, or free text are ever persisted.
 */

// biome-ignore lint/style/useNodejsImportProtocol: Herdr exposes the bare module.
import { mkdir, readdir, unlink } from 'fs/promises';
import { appHome, checking, readTextFile } from 'herdr';
// biome-ignore lint/style/useNodejsImportProtocol: Herdr exposes the bare module.
import { join } from 'path';
import { fitLaterLists } from '../model/history/later-lists.ts';
import {
  type DayReading,
  mergeDayRecords,
  parseDayJsonText,
  readDayText,
  serializeDayRecordBounded,
} from '../model/history/record.ts';
import {
  dateKeyFromHistoryFileName,
  formatLocalDateKey,
  isOwnedHistoryFileName,
  parseLocalDateKey,
  recentLocalDateKeys,
} from '../model/history/time.ts';
import {
  type DayProblem,
  fingerprint,
  HISTORY_MAX_BYTES_PER_DAY,
  HISTORY_MAX_PARTS_PER_DAY,
  HISTORY_RETENTION_DAYS,
  HISTORY_SCHEMA_VERSION,
  type HistoryDayRecord,
} from '../model/history/types.ts';
import { keepAt } from './set-aside.ts';
import { readWholeFile, writeWholeFile } from './whole-file.ts';

const HISTORY_SUBDIR = 'data/simian-space/history';
const MAX_CAS_ATTEMPTS = 4;

export interface HistoryIoDeps {
  readonly onReadFailure?: (problem: DayProblem, dateKey: string) => void;
  readonly appHome?: () => string;
  readonly checking?: () => boolean;
  readonly readTextFile?: (path: string) => Promise<string | null>;
  readonly writeTextFile?: (path: string, text: string, expected: string | null) => Promise<null>;
  readonly mkdir?: (path: string, options?: { recursive?: boolean }) => Promise<unknown>;
  readonly readdir?: (path: string) => Promise<readonly string[]>;
  readonly unlink?: (path: string) => Promise<unknown>;
  readonly maxBytes?: number;
}

export type SaveHistoryResult =
  | {
      readonly saved: true;
      readonly bytes: number;
      readonly trimmed: boolean;
      /** The file it went into held no look at the agents before, whoever began that file. */
      readonly isNewFile: boolean;
      readonly attempts: number;
    }
  | {
      readonly saved: false;
      readonly reason: 'checking' | 'invalid-date' | 'conflict' | 'io-error';
    };

/** Everything there is of one day. */
export interface StoredDay {
  /** Its file and all parts that can be read, joined; null when there is none. */
  readonly record: HistoryDayRecord | null;
  readonly problem: DayProblem | null;
}

type DaySavedListener = (record: HistoryDayRecord, problem: DayProblem | null) => void;

const daySavedListeners = new Set<DaySavedListener>();

/**
 * Tells `listener` every day this window writes, as a reader would get it afterwards, parts
 * included, so that it never has to be read again. Returns the way to stop.
 */
export function onHistoryDaySaved(listener: DaySavedListener): () => void {
  daySavedListeners.add(listener);
  return () => {
    daySavedListeners.delete(listener);
  };
}

/** Resolves the absolute history directory path inside Herdr's app home. */
export function resolveHistoryDir(deps?: HistoryIoDeps): string {
  const homeDir = (deps?.appHome ?? appHome)().replace(/[\\/]+$/, '');
  return join(homeDir, HISTORY_SUBDIR);
}

/** Resolves one owned daily history file path (`<YYYY-MM-DD>.json`), or null if `dateKey` is invalid. */
export function resolveHistoryFilePath(dateKey: string, deps?: HistoryIoDeps): string | null {
  if (parseLocalDateKey(dateKey) === null) return null;
  return join(resolveHistoryDir(deps), `${dateKey}.json`);
}

/** Loads one whole local day, or null when there is nothing of it that can be read. */
export async function loadHistoryDay(
  dateKey: string,
  deps?: HistoryIoDeps,
): Promise<HistoryDayRecord | null> {
  const { record, problem } = await readStoredDay(dateKey, deps);
  if (problem !== null) deps?.onReadFailure?.(problem, dateKey);
  return record;
}

/** Loads the whole days among the last `days` local days, ordered oldest first. */
export async function loadRecentHistory(
  nowMs: number,
  days = HISTORY_RETENTION_DAYS,
  deps?: HistoryIoDeps,
): Promise<readonly HistoryDayRecord[]> {
  const out: HistoryDayRecord[] = [];
  for (const key of [...recentLocalDateKeys(nowMs, days)].reverse()) {
    const record = await loadHistoryDay(key, deps);
    if (record !== null) out.push(record);
  }
  return out;
}

/** The one way to read a day: its file joined with every part beside it. */
export async function readStoredDay(dateKey: string, deps?: HistoryIoDeps): Promise<StoredDay> {
  if (parseLocalDateKey(dateKey) === null) return { record: null, problem: null };
  // The file first: should it be full and begun anew meanwhile, its part is in the list already.
  const file = await readFileOfDay(`${dateKey}.json`, dateKey, deps);
  const parts = await listParts(dateKey, deps);
  let day = joinPart(NOTHING_STORED, file);
  for (const name of parts ?? []) day = joinPart(day, await readFileOfDay(name, dateKey, deps));
  if (parts === null && file !== null) return { ...day, problem: problemOf(day.record) };
  return day.problem === null && file === 'empty' ? { ...day, problem: 'empty' } : day;
}

/** What was found at a name; null when nothing is there. */
type Found = DayReading | 'empty' | 'rejected' | null;

const NOTHING_STORED: StoredDay = { record: null, problem: null };

/**
 * Adds `delta` to its day using compare-and-swap retries so two Simian Space windows on the same
 * Herdr home never lose or double-count entries. Skips writes during `herdr-app check`.
 */
export async function mergeAndSaveHistoryDay(
  delta: HistoryDayRecord,
  deps?: HistoryIoDeps,
): Promise<SaveHistoryResult> {
  const isChecking = deps?.checking ?? checking;
  if (isChecking()) return { saved: false, reason: 'checking' };
  if (parseLocalDateKey(delta.date) === null) return { saved: false, reason: 'invalid-date' };

  try {
    await (deps?.mkdir ?? mkdir)(resolveHistoryDir(deps), { recursive: true });
  } catch {
    return { saved: false, reason: 'io-error' };
  }

  const entries = onlyReadable(delta);
  for (let attempt = 1; attempt <= MAX_CAS_ATTEMPTS; attempt += 1) {
    const outcome = await saveOnce(entries, deps);
    if (outcome === 'io-error') return { saved: false, reason: 'io-error' };
    if (outcome !== 'changed') return { saved: true, ...outcome, attempts: attempt };
  }
  return { saved: false, reason: 'conflict' };
}

interface SavedText {
  readonly bytes: number;
  readonly trimmed: boolean;
  readonly isNewFile: boolean;
}

/**
 * Removes the files of days older than `retentionDays`, but only those with as many recorded days
 * between them and today: a clock that is wrong once cannot clear the history.
 */
export async function pruneOldHistoryFiles(
  nowMs: number,
  retentionDays = HISTORY_RETENTION_DAYS,
  deps?: HistoryIoDeps,
): Promise<readonly string[]> {
  const isChecking = deps?.checking ?? checking;
  if (isChecking()) return [];

  let dir: string;
  let entries: readonly string[];
  try {
    dir = resolveHistoryDir(deps);
    entries = await (deps?.readdir ?? readdir)(dir);
  } catch {
    return [];
  }

  const owned = entries.filter((name) => isOwnedHistoryFileName(name));
  const today = formatLocalDateKey(nowMs);
  const recorded = new Set<string>();
  for (const name of owned) {
    const date = dateKeyFromHistoryFileName(name);
    if (date !== null && date < today) recorded.add(date);
  }
  const oldestKept = recentLocalDateKeys(nowMs, retentionDays).at(-1);
  const oldestRecorded = [...recorded].sort().at(-retentionDays);
  if (oldestKept === undefined || oldestRecorded === undefined) return [];

  const removed: string[] = [];
  for (const name of owned) {
    const date = dateKeyFromHistoryFileName(name);
    if (date === null || date >= oldestKept || date >= oldestRecorded) continue;
    try {
      await (deps?.unlink ?? unlink)(join(dir, name));
      removed.push(name);
    } catch {
      // Ignore individual unlink failures (for example another window already removed the file).
    }
  }
  return removed.sort();
}

// Reads back the written text: what did not fit into one file is not in it.
function publishDaySaved(text: string, date: string, beside: StoredDay, maxBytes?: number): void {
  if (daySavedListeners.size === 0) return;
  const { record, problem } = joinPart(beside, readDayText(text, date, maxBytes));
  if (record === null) return;
  for (const listener of [...daySavedListeners]) {
    try {
      listener(record, problem);
    } catch {
      // The day is saved; a reader that fails must not make it look unsaved.
    }
  }
}

/** One file more. Joined as each is read, since Herdr ends a script that computes for too long. */
function joinPart(day: StoredDay, found: Found): StoredDay {
  if (found === null || found === 'empty') return day;
  const read = found === 'rejected' || found.kind === 'damaged' ? null : found.record;
  const record =
    day.record === null || read === null ? (day.record ?? read) : mergeDayRecords(day.record, read);
  const isWhole = day.problem === null && found !== 'rejected' && found.kind === 'whole';
  return { record, problem: isWhole ? null : problemOf(record) };
}

function problemOf(record: HistoryDayRecord | null): DayProblem {
  return record === null ? 'unreadable' : 'partly';
}

async function readFileOfDay(name: string, dateKey: string, deps?: HistoryIoDeps): Promise<Found> {
  try {
    const text = await (deps?.readTextFile ?? readTextFile)(join(resolveHistoryDir(deps), name));
    if (text === null) return null;
    if (text === '') return 'empty';
    return readDayText(text, dateKey, deps?.maxBytes);
  } catch {
    return 'rejected';
  }
}

/** The names of the parts beside a day, or null when the folder cannot be listed. */
async function listParts(dateKey: string, deps?: HistoryIoDeps): Promise<readonly string[] | null> {
  try {
    const names = await (deps?.readdir ?? readdir)(resolveHistoryDir(deps));
    return names
      .filter((name) => dateKeyFromHistoryFileName(name) === dateKey && name !== `${dateKey}.json`)
      .sort();
  } catch {
    return null;
  }
}

/** One attempt; `changed` when another window wrote in between. */
async function saveOnce(
  delta: HistoryDayRecord,
  deps?: HistoryIoDeps,
): Promise<SavedText | 'changed' | 'io-error'> {
  const { date } = delta;
  const dir = resolveHistoryDir(deps);
  const read = (file: string) => readWholeFile(file, deps?.readTextFile);
  const write = (file: string, text: string, expected: string | null) =>
    writeWholeFile(file, text, expected, deps?.writeTextFile);
  const parts = (await listParts(date, deps)) ?? [];

  // The day's own file, or the part of this build while that one is not its to replace.
  for (const name of [`${date}.json`, `${date}.v${HISTORY_SCHEMA_VERSION}.json`]) {
    const path = join(dir, name);
    let prior: string | null;
    try {
      prior = await read(path);
    } catch {
      continue;
    }
    const reading = prior === null ? null : readDayText(prior, date, deps?.maxBytes);
    if (reading?.kind === 'foreign') continue;
    const next = nextText(reading, delta, deps?.maxBytes ?? HISTORY_MAX_BYTES_PER_DAY);
    let kept = parts;
    if (prior !== null && next.isNewFile) {
      const part = `${date}.part-${fingerprint(prior)}.json`;
      if (!parts.includes(part)) {
        if (parts.length >= HISTORY_MAX_PARTS_PER_DAY) continue;
        kept = [...parts, part];
      }
      if (!(await keepAt(join(dir, part), prior, read, write))) return 'io-error';
    }
    // Read before the write, so that two saves tell their listeners in the order they wrote.
    const beside = await readBeside(name, kept, date, deps);
    if (prior !== next.text) {
      try {
        await write(path, next.text, prior);
      } catch {
        try {
          return (await read(path)) === prior ? 'io-error' : 'changed';
        } catch {
          return 'io-error';
        }
      }
    }
    publishDaySaved(next.text, date, beside, deps?.maxBytes);
    const isNewFile =
      next.isNewFile || (reading?.kind === 'whole' && reading.record.spans.length === 0);
    return { bytes: next.bytes, trimmed: next.trimmed, isNewFile };
  }
  return 'io-error';
}

/**
 * What is left of `delta` when it is read back. One value that the reader refuses would make the
 * file look like another build's, and nothing more of the day could be written into it.
 */
function onlyReadable(delta: HistoryDayRecord): HistoryDayRecord {
  const { text } = serializeDayRecordBounded(delta, Infinity);
  return parseDayJsonText(text, delta.date, Infinity) ?? delta;
}

/** The day's file with `delta` in it, or a new one when the prior is damaged or full. */
function nextText(
  prior: DayReading | null,
  delta: HistoryDayRecord,
  maxBytes: number,
): SavedText & { readonly text: string } {
  if (prior?.kind === 'whole') {
    const day = mergeDayRecords(prior.record, delta);
    const whole = serializeDayRecordBounded(day, Infinity);
    const isFull = whole.bytes > maxBytes || !fitLaterLists(day.laterLists);
    if (!isFull) return { ...whole, isNewFile: false };
  }
  return { ...serializeDayRecordBounded(delta, maxBytes), isNewFile: true };
}

/** What the other files of a day hold, for those who are told about a save. */
async function readBeside(
  saved: string,
  parts: readonly string[],
  date: string,
  deps?: HistoryIoDeps,
): Promise<StoredDay> {
  let day = NOTHING_STORED;
  if (daySavedListeners.size === 0) return day;
  for (const name of [`${date}.json`, ...parts]) {
    if (name !== saved) day = joinPart(day, await readFileOfDay(name, date, deps));
  }
  return day;
}
