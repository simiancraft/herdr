/**
 * Disk and GitHub access for factory records: `data/simian-space/records/<factory id>.json`
 * and one `gh api graphql` request per page. Parsing lives in `model/factory/`; this file
 * only reads, writes, and runs.
 */

// biome-ignore lint/style/useNodejsImportProtocol: Herdr exposes the bare module.
import { mkdir } from 'fs/promises';
import { appHome, checking, exec } from 'herdr';
import {
  isNewerRecordFile,
  parseStoredRecord,
  type StoredRecord,
  serializeStoredRecord,
} from '../model/factory/record-file.ts';
import {
  type PageRequest,
  parseRecordPage,
  type RecordPage,
  recordArgs,
} from '../model/factory/record-page.ts';
import { utf8ByteLength } from '../model/utf8-length.ts';
import { MAX_CACHE_BYTES } from './cache.ts';
import type { ExecFn } from './github.ts';
import { setAside } from './set-aside.ts';
import { readWholeFile, writeWholeFile } from './whole-file.ts';

/**
 * A record file as found: absent, readable, written by a later version (left alone), or
 * unreadable (set aside once when possible).
 */
export type LoadedRecordFile =
  | { readonly kind: 'missing' }
  | { readonly kind: 'newer' }
  | { readonly kind: 'ok'; readonly record: StoredRecord; readonly text: string }
  | { readonly kind: 'unreadable'; readonly text: string | null; readonly preserved: boolean };

/** The outcome of one write; `changed` means another window wrote the file first. */
export type SaveRecordResult =
  | { readonly saved: true; readonly text: string; readonly bytes: number }
  | {
      readonly saved: false;
      readonly reason: 'checking' | 'too-large' | 'changed' | 'write-failed';
    };

/** What the record runtime needs from the outside world. */
export interface RecordIo {
  readonly checking: () => boolean;
  readonly load: (factoryId: string) => Promise<LoadedRecordFile>;
  readonly save: (record: StoredRecord, expected: string | null) => Promise<SaveRecordResult>;
  readonly page: (machine: string | null, request: PageRequest) => Promise<RecordPage>;
}

/** Replaceable host functions, for tests. */
export interface RecordIoDeps {
  readonly appHome?: () => string;
  readonly checking?: () => boolean;
  readonly readTextFile?: (path: string) => Promise<string | null>;
  readonly writeTextFile?: (path: string, text: string, expected: string | null) => Promise<null>;
  readonly mkdir?: (path: string, options?: { recursive?: boolean }) => Promise<unknown>;
  readonly exec?: ExecFn;
  readonly maxBytes?: number;
}

const RECORDS_DIR = 'data/simian-space/records';
const PAGE_TIMEOUT_MS = 30_000;

/** Returns the record file of a factory; refuses an id that is not a registration id. */
export function recordPath(factoryId: string, deps?: RecordIoDeps): string {
  return `${recordsDir(deps)}/${checkedId(factoryId)}.json`;
}

/** Binds the record I/O to Herdr, or to the given stand-ins. */
export function createRecordIo(deps: RecordIoDeps = {}): RecordIo {
  return {
    checking: () => (deps.checking ?? checking)(),
    load: (factoryId) => loadRecordFile(factoryId, deps),
    save: (record, expected) => saveRecordFile(record, expected, deps),
    page: (machine, request) => readRecordPage(machine, request, deps),
  };
}

/**
 * Reads a factory's record. A file that cannot be parsed is copied once to
 * `<factory id>.unreadable.json` beside it and never deleted; a later write replaces the
 * original only after that copy exists.
 */
export async function loadRecordFile(
  factoryId: string,
  deps: RecordIoDeps = {},
): Promise<LoadedRecordFile> {
  let text: string | null;
  try {
    text = await readWholeFile(recordPath(factoryId, deps), deps.readTextFile);
  } catch {
    return { kind: 'unreadable', text: null, preserved: false };
  }
  if (text === null) return { kind: 'missing' };
  const record = parseStoredRecord(text, factoryId);
  if (record !== null) return { kind: 'ok', record, text };
  if (isNewerRecordFile(text)) return { kind: 'newer' };
  if ((deps.checking ?? checking)()) return { kind: 'unreadable', text, preserved: false };
  const preserved = await setAside(
    `${recordsDir(deps)}/${checkedId(factoryId)}.unreadable.json`,
    text,
    (file) => readWholeFile(file, deps.readTextFile),
    (file, content, prior) => writeWholeFile(file, content, prior, deps.writeTextFile),
  );
  return { kind: 'unreadable', text, preserved };
}

/**
 * Writes a record only if the file still holds `expected`, so that a file another window
 * changed is never overwritten. Refuses more than 1 MiB.
 */
export async function saveRecordFile(
  record: StoredRecord,
  expected: string | null,
  deps: RecordIoDeps = {},
): Promise<SaveRecordResult> {
  if ((deps.checking ?? checking)()) return { saved: false, reason: 'checking' };
  const text = serializeStoredRecord(record);
  const bytes = utf8ByteLength(text);
  if (bytes > (deps.maxBytes ?? MAX_CACHE_BYTES)) return { saved: false, reason: 'too-large' };
  const path = recordPath(record.factoryId, deps);
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      await writeWholeFile(path, text, expected, deps.writeTextFile);
      return { saved: true, text, bytes };
    } catch {
      let found: string | null;
      try {
        found = await readWholeFile(path, deps.readTextFile);
      } catch {
        return { saved: false, reason: 'write-failed' };
      }
      if (found !== expected) return { saved: false, reason: 'changed' };
      if (attempt > 0 || expected !== null) return { saved: false, reason: 'write-failed' };
      // A first file may fail only because its folder does not exist yet.
      try {
        await (deps.mkdir ?? mkdir)(recordsDir(deps), { recursive: true });
      } catch {
        return { saved: false, reason: 'write-failed' };
      }
    }
  }
  return { saved: false, reason: 'write-failed' };
}

/** Runs one page request on `machine` and parses the answer. */
export async function readRecordPage(
  machine: string | null,
  request: PageRequest,
  deps: RecordIoDeps = {},
): Promise<RecordPage> {
  const args = recordArgs(request);
  if (args === null) return { kind: 'not-read', reason: 'missing' };
  if ((deps.checking ?? checking)()) return { kind: 'failed' };
  try {
    const result = await (deps.exec ?? exec)('gh', args, {
      on: machine,
      timeout: PAGE_TIMEOUT_MS,
    });
    return parseRecordPage(result, request);
  } catch {
    return { kind: 'failed' };
  }
}

function recordsDir(deps?: RecordIoDeps): string {
  const home = (deps?.appHome ?? appHome)().replace(/[\\/]+$/, '');
  return `${home}/${RECORDS_DIR}`;
}

function checkedId(factoryId: string): string {
  if (!/^f-[a-z0-9-]{1,64}$/.test(factoryId)) throw new Error('Invalid factory ID.');
  return factoryId;
}
