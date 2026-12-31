/**
 * The file that keeps one factory's record: `records/<factory id>.json`, version 1.
 * Pull requests and issues are compact arrays of numbers with times in whole seconds, since
 * GitHub gives no finer times. Pure, no I/O and no clock.
 *
 * ```json
 * {"version":1,"factory":"f-x","written":1767225600000,"lease":["w-1",1767225780000],
 *  "paused":null,"from":null,"listed":["acme/widgets"],
 *  "repositories":[{"name":"acme/widgets","started":1767225600000,"asof":null,
 *  "updated":null,"pulls":["Y3Vyc29y",0,1767225000000,null],"issues":[null,0,null,null],
 *  "p":[[12,1767000000,1767003600]],"i":[[7,1767000000,null,3]]}]}
 * ```
 *
 * A pull request costs about 30 bytes (`[12345,1767225600,1767312000],`) and an issue about
 * 32 to 35, so 10,000 items take about 320 KB. Near 30,000 the file would pass 1 MiB; the
 * oldest items are then dropped and `from` says from when the record is complete.
 */

import { isNonNegativeSafeInt, isPositiveSafeInt, isRecord } from '../guards.ts';
import { isValidEpochMs } from '../time.ts';
import type { IssueTimes, PullRequestTimes } from './score.ts';

/**
 * How far one kind has been read: the cursor and newest opening of the first reading, and in
 * `sinceMs` the newest change already merged (the next update asks for changes after it).
 * Each kind has its own mark, since the two are read at different moments.
 */
export interface KindProgress {
  readonly cursor: string | null;
  readonly complete: boolean;
  readonly reachesMs: number | null;
  readonly sinceMs: number | null;
}

/** An issue as kept: its times and size, plus its number to merge updates by. */
export interface StoredIssue extends IssueTimes {
  readonly number: number;
}

/**
 * One repository of a factory. `startedMs` (first reading) and `asOfMs` (last complete
 * update) are GitHub's clock: the record is known up to them. `updatedMs` is this computer's
 * clock and only spaces the updates.
 */
export interface RepositoryRecord {
  readonly name: string;
  readonly startedMs: number | null;
  readonly asOfMs: number | null;
  readonly updatedMs: number | null;
  readonly pulls: KindProgress;
  readonly issues: KindProgress;
  readonly pullRequests: readonly PullRequestTimes[];
  readonly issueTimes: readonly StoredIssue[];
}

/** A window that is reading this factory now, and until when its claim holds. */
export interface RecordLease {
  readonly owner: string;
  readonly untilMs: number;
}

/** The whole stored record of one factory. */
export interface StoredRecord {
  readonly factoryId: string;
  readonly writtenMs: number;
  readonly lease: RecordLease | null;
  readonly pausedUntilMs: number | null;
  /** Items last active before this were dropped to fit the file; `null` when none were. */
  readonly completeFromMs: number | null;
  /** The factory's repositories at the last run; other entries are kept for their return. */
  readonly listed: readonly string[];
  readonly repositories: readonly RepositoryRecord[];
}

const RECORD_FILE_VERSION = 1;

/** The progress of a kind nobody has read yet. */
const NO_PROGRESS: KindProgress = {
  cursor: null,
  complete: false,
  reachesMs: null,
  sinceMs: null,
};

/** Returns a record with nothing read. */
export function emptyStoredRecord(factoryId: string): StoredRecord {
  return {
    factoryId,
    writtenMs: 0,
    lease: null,
    pausedUntilMs: null,
    completeFromMs: null,
    listed: [],
    repositories: [],
  };
}

/** Returns a repository with nothing read. */
export function emptyRepository(name: string): RepositoryRecord {
  return {
    name,
    startedMs: null,
    asOfMs: null,
    updatedMs: null,
    pulls: NO_PROGRESS,
    issues: NO_PROGRESS,
    pullRequests: [],
    issueTimes: [],
  };
}

/** Writes the compact version 1 text. */
export function serializeStoredRecord(record: StoredRecord): string {
  return JSON.stringify({
    version: RECORD_FILE_VERSION,
    factory: record.factoryId,
    written: record.writtenMs,
    lease: record.lease === null ? null : [record.lease.owner, record.lease.untilMs],
    paused: record.pausedUntilMs,
    from: record.completeFromMs,
    listed: record.listed,
    repositories: record.repositories.map((repo) => ({
      name: repo.name,
      started: repo.startedMs,
      asof: repo.asOfMs,
      updated: repo.updatedMs,
      pulls: progressRow(repo.pulls),
      issues: progressRow(repo.issues),
      p: repo.pullRequests.map((pull) => [
        pull.number,
        toSeconds(pull.openedMs),
        pull.mergedMs === null ? null : toSeconds(pull.mergedMs),
      ]),
      i: repo.issueTimes.map((issue) => [
        issue.number,
        toSeconds(issue.openedMs),
        issue.closedMs === null ? null : toSeconds(issue.closedMs),
        issue.points,
      ]),
    })),
  });
}

/**
 * Reads a version 1 text for `factoryId`. Returns `null` for anything else: a damaged file,
 * another version, another factory, or a row that breaks a rule. The caller sets it aside.
 */
export function parseStoredRecord(text: string, factoryId: string): StoredRecord | null {
  const raw = parseJson(text);
  if (
    !isRecord(raw) ||
    raw.version !== RECORD_FILE_VERSION ||
    raw.factory !== factoryId ||
    !isNonNegativeSafeInt(raw.written) ||
    !(isNullableEpoch(raw.paused) && isNullableEpoch(raw.from)) ||
    !isNames(raw.listed) ||
    !Array.isArray(raw.repositories)
  ) {
    return null;
  }
  const lease = parseLease(raw.lease);
  if (lease === undefined) return null;
  const repositories: RepositoryRecord[] = [];
  const names = new Set<string>();
  for (const entry of raw.repositories) {
    const repo = parseRepository(entry);
    if (repo === null || names.has(repo.name)) return null;
    names.add(repo.name);
    repositories.push(repo);
  }
  return {
    factoryId,
    writtenMs: raw.written,
    lease,
    pausedUntilMs: raw.paused,
    completeFromMs: raw.from,
    listed: raw.listed,
    repositories,
  };
}

/** True for a file of a later version: not damaged, and not this window's to touch. */
export function isNewerRecordFile(text: string): boolean {
  const raw = parseJson(text);
  return isRecord(raw) && isPositiveSafeInt(raw.version) && raw.version > RECORD_FILE_VERSION;
}

/** Of two copies of one record, returns the one written last; `a` wins a tie. */
export function newerRecord(a: StoredRecord | null, b: StoredRecord | null): StoredRecord | null {
  if (a === null) return b;
  if (b === null) return a;
  return b.writtenMs > a.writtenMs ? b : a;
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return null;
  }
}

function toSeconds(ms: number): number {
  return Math.floor(ms / 1000);
}

function progressRow(progress: KindProgress): readonly (string | number | null)[] {
  return [progress.cursor, progress.complete ? 1 : 0, progress.reachesMs, progress.sinceMs];
}

function isNullableEpoch(value: unknown): value is number | null {
  return value === null || isValidEpochMs(value);
}

function isSeconds(value: unknown): value is number {
  return isNonNegativeSafeInt(value) && isValidEpochMs(value * 1000);
}

function isNames(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((name) => typeof name === 'string' && name !== '');
}

function parseLease(raw: unknown): RecordLease | null | undefined {
  if (raw === null) return null;
  if (!Array.isArray(raw) || raw.length !== 2) return undefined;
  const [owner, untilMs]: readonly unknown[] = raw;
  if (typeof owner !== 'string' || owner.length === 0 || !isValidEpochMs(untilMs)) {
    return undefined;
  }
  return { owner, untilMs };
}

function parseProgress(raw: unknown): KindProgress | null {
  if (!Array.isArray(raw) || raw.length !== 4) return null;
  const [first, complete, reachesMs, sinceMs]: readonly unknown[] = raw;
  const cursor = first === null ? null : typeof first === 'string' && first ? first : undefined;
  if (cursor === undefined) return null;
  if (complete !== 0 && complete !== 1) return null;
  if (!(isNullableEpoch(reachesMs) && isNullableEpoch(sinceMs))) return null;
  return { cursor, complete: complete === 1, reachesMs, sinceMs };
}

function parseRepository(raw: unknown): RepositoryRecord | null {
  if (!isRecord(raw) || typeof raw.name !== 'string' || raw.name.length === 0) return null;
  if (!(isNullableEpoch(raw.started) && isNullableEpoch(raw.updated))) return null;
  if (!isNullableEpoch(raw.asof)) return null;
  const pulls = parseProgress(raw.pulls);
  const issues = parseProgress(raw.issues);
  if (pulls === null || issues === null || !Array.isArray(raw.p) || !Array.isArray(raw.i)) {
    return null;
  }
  const pullRequests: PullRequestTimes[] = [];
  const pullNumbers = new Set<number>();
  for (const row of raw.p) {
    if (!Array.isArray(row) || row.length !== 3) return null;
    const [number, opened, merged]: readonly unknown[] = row;
    if (!(isPositiveSafeInt(number) && isSeconds(opened)) || pullNumbers.has(number)) return null;
    if (merged !== null && !isSeconds(merged)) return null;
    pullNumbers.add(number);
    pullRequests.push({
      number,
      openedMs: opened * 1000,
      mergedMs: merged === null ? null : merged * 1000,
    });
  }
  const issueTimes: StoredIssue[] = [];
  const issueNumbers = new Set<number>();
  for (const row of raw.i) {
    if (!Array.isArray(row) || row.length !== 4) return null;
    const [number, opened, closed, points]: readonly unknown[] = row;
    if (!(isPositiveSafeInt(number) && isSeconds(opened)) || issueNumbers.has(number)) {
      return null;
    }
    if (closed !== null && !isSeconds(closed)) return null;
    if (points !== null && !isNonNegativeSafeInt(points)) return null;
    issueNumbers.add(number);
    issueTimes.push({
      number,
      openedMs: opened * 1000,
      closedMs: closed === null ? null : closed * 1000,
      points,
    });
  }
  return {
    name: raw.name,
    startedMs: raw.started,
    asOfMs: raw.asof,
    updatedMs: raw.updated,
    pulls,
    issues,
    pullRequests,
    issueTimes,
  };
}
