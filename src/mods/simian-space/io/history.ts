/**
 * Local daily history persistence under `${appHome()}/data/simian-space/history/<YYYY-MM-DD>.json`.
 *
 * Guarantees:
 * - One file per local calendar day, strictly bounded to 256 KB (`HISTORY_MAX_BYTES_PER_DAY`).
 * - Retention of 14 local days (`HISTORY_RETENTION_DAYS`); older files are removed strictly
 *   by exact owned filename (`YYYY-MM-DD.json` with a valid calendar date).
 * - Safe with two windows on one Herdr home: reads, merges (deduplicating changes and
 *   coalescing spans), and writes with compare-and-swap retry so no entry is lost or
 *   counted twice.
 * - A save cut off at any point leaves the day as it was or as it should be, never half of it.
 * - Zero titles, names, prompts, or free text are ever persisted.
 */

// biome-ignore lint/style/useNodejsImportProtocol: Herdr exposes the bare module.
import { mkdir, readdir, unlink } from 'fs/promises';
import { appHome, checking } from 'herdr';
// biome-ignore lint/style/useNodejsImportProtocol: Herdr exposes the bare module.
import { join } from 'path';
import {
  mergeDayRecords,
  parseDayJsonText,
  serializeDayRecordBounded,
} from '../model/history/record.ts';
import {
  dateKeyFromHistoryFileName,
  isOwnedHistoryFileName,
  parseLocalDateKey,
  recentLocalDateKeys,
} from '../model/history/time.ts';
import {
  HISTORY_MAX_BYTES_PER_DAY,
  HISTORY_RETENTION_DAYS,
  type HistoryDayRecord,
} from '../model/history/types.ts';
import { setAside } from './set-aside.ts';
import { readWholeFile, writeWholeFile } from './whole-file.ts';

const HISTORY_SUBDIR = 'data/simian-space/history';
const MAX_CAS_ATTEMPTS = 4;

export interface HistoryIoDeps {
  readonly onReadFailure?: (reason: string, dateKey: string) => void;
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
      readonly attempts: number;
    }
  | {
      readonly saved: false;
      readonly reason: 'checking' | 'invalid-date' | 'conflict' | 'io-error';
    };

type DaySavedListener = (record: HistoryDayRecord) => void;

const daySavedListeners = new Set<DaySavedListener>();

/**
 * Tells `listener` every day this window writes, as it stands in the file afterwards, so a
 * reader of the stored days never has to read them again. Returns the way to stop.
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

/** Resolves the aside backup path (`<YYYY-MM-DD>.unreadable.json`) for an unreadable daily file. */
export function resolveUnreadableHistoryFilePath(
  dateKey: string,
  deps?: HistoryIoDeps,
): string | null {
  if (parseLocalDateKey(dateKey) === null) return null;
  return join(resolveHistoryDir(deps), `${dateKey}.unreadable.json`);
}

/** Loads and strictly validates one local day's history record, or returns null when absent/invalid. */
export async function loadHistoryDay(
  dateKey: string,
  deps?: HistoryIoDeps,
): Promise<HistoryDayRecord | null> {
  const path = resolveHistoryFilePath(dateKey, deps);
  if (path === null) return null;
  let text: string | null;
  try {
    text = await readWholeFile(path, deps?.readTextFile);
  } catch {
    deps?.onReadFailure?.('The local history file could not be read.', dateKey);
    return null;
  }
  if (text === null) return null;
  const maxBytes = deps?.maxBytes ?? HISTORY_MAX_BYTES_PER_DAY;
  const record = parseDayJsonText(text, dateKey, maxBytes);
  if (!record) deps?.onReadFailure?.('A local history record was invalid.', dateKey);
  return record;
}

/** Loads available daily records over the last `days` local days, ordered oldest first. */
export async function loadRecentHistory(
  nowMs: number,
  days = HISTORY_RETENTION_DAYS,
  deps?: HistoryIoDeps,
): Promise<readonly HistoryDayRecord[]> {
  const keysNewestFirst = recentLocalDateKeys(nowMs, days);
  const keysOldestFirst = [...keysNewestFirst].reverse();
  const out: HistoryDayRecord[] = [];
  for (const key of keysOldestFirst) {
    const rec = await loadHistoryDay(key, deps);
    if (rec !== null) {
      out.push(rec);
    }
  }
  return out;
}

/**
 * Merges `delta` into `history/<delta.date>.json` using compare-and-swap retries so
 * two Simian Space windows on the same Herdr home never lose or double-count entries.
 * Strictly enforces the 256 KB per-day cap and skips writes during `herdr-app check`.
 */
export async function mergeAndSaveHistoryDay(
  delta: HistoryDayRecord,
  deps?: HistoryIoDeps,
): Promise<SaveHistoryResult> {
  const isChecking = deps?.checking ?? checking;
  if (isChecking()) return { saved: false, reason: 'checking' };

  const path = resolveHistoryFilePath(delta.date, deps);
  if (path === null) return { saved: false, reason: 'invalid-date' };

  const dir = resolveHistoryDir(deps);
  const ensureDir = deps?.mkdir ?? mkdir;
  const read = (file: string) => readWholeFile(file, deps?.readTextFile);
  const write = (file: string, text: string, expected: string | null) =>
    writeWholeFile(file, text, expected, deps?.writeTextFile);
  const maxBytes = deps?.maxBytes ?? HISTORY_MAX_BYTES_PER_DAY;

  try {
    await ensureDir(dir, { recursive: true });
  } catch {
    return { saved: false, reason: 'io-error' };
  }

  for (let attempt = 1; attempt <= MAX_CAS_ATTEMPTS; attempt += 1) {
    let priorRaw: string | null = null;
    try {
      priorRaw = await read(path);
    } catch {
      return { saved: false, reason: 'io-error' };
    }

    const priorRecord = priorRaw !== null ? parseDayJsonText(priorRaw, delta.date, maxBytes) : null;
    if (priorRaw !== null && priorRecord === null) {
      const asidePath = resolveUnreadableHistoryFilePath(delta.date, deps);
      if (asidePath !== null) {
        const keptAside = await setAside(asidePath, priorRaw, read, write);
        if (!keptAside) return { saved: false, reason: 'io-error' };
      }
    }
    const merged = priorRecord !== null ? mergeDayRecords(priorRecord, delta) : delta;
    const { text, bytes, trimmed } = serializeDayRecordBounded(merged, maxBytes);

    if (priorRaw === text) {
      publishDaySaved(text, delta.date, maxBytes);
      return { saved: true, bytes, trimmed, attempts: attempt };
    }

    try {
      await write(path, text, priorRaw);
      publishDaySaved(text, delta.date, maxBytes);
      return { saved: true, bytes, trimmed, attempts: attempt };
    } catch {
      // Check whether another window updated the file concurrently; if so, re-read and re-merge.
      if (attempt >= MAX_CAS_ATTEMPTS) {
        return { saved: false, reason: 'conflict' };
      }
      let currentRaw: string | null = null;
      try {
        currentRaw = await read(path);
      } catch {
        return { saved: false, reason: 'io-error' };
      }
      if (currentRaw === priorRaw) {
        return { saved: false, reason: 'io-error' };
      }
    }
  }

  return { saved: false, reason: 'conflict' };
}

/**
 * Removes owned `<YYYY-MM-DD>.json` and `<YYYY-MM-DD>.unreadable.json` files older than
 * `retentionDays` local days. Strictly ignores any non-matching file name or subdirectory.
 */
export async function pruneOldHistoryFiles(
  nowMs: number,
  retentionDays = HISTORY_RETENTION_DAYS,
  deps?: HistoryIoDeps,
): Promise<readonly string[]> {
  const isChecking = deps?.checking ?? checking;
  if (isChecking()) return [];

  const keepKeys = recentLocalDateKeys(nowMs, retentionDays);
  const oldestKeepDate = keepKeys[keepKeys.length - 1];
  if (oldestKeepDate === undefined) return [];

  const dir = resolveHistoryDir(deps);
  const listDir = deps?.readdir ?? readdir;
  const removeFile = deps?.unlink ?? unlink;

  let entries: readonly string[];
  try {
    entries = await listDir(dir);
  } catch {
    return [];
  }

  const removed: string[] = [];
  for (const name of entries) {
    if (!isOwnedHistoryFileName(name)) continue;
    const dateKey = dateKeyFromHistoryFileName(name);
    if (dateKey === null || dateKey >= oldestKeepDate) continue;
    try {
      await removeFile(join(dir, name));
      removed.push(name);
    } catch {
      // Ignore individual unlink failures (for example another window already removed the file).
    }
  }
  return removed.sort();
}

// Reads back the written text: a day over its size limit is stored without its oldest changes.
function publishDaySaved(text: string, dateKey: string, maxBytes: number): void {
  if (daySavedListeners.size === 0) return;
  const record = parseDayJsonText(text, dateKey, maxBytes);
  if (record === null) return;
  for (const listener of [...daySavedListeners]) listener(record);
}
