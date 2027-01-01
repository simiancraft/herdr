/**
 * How a factory's record grows: which page to ask for next, how an answer is merged, and
 * what the view may say about it. Pure, no I/O; every time comes in as an argument.
 */

import type { RepositoryRecord, StoredIssue, StoredRecord } from './record-file.ts';
import { emptyRepository, serializeStoredRecord } from './record-file.ts';
import type { PageItem, PageRequest, RateLimit, RecordKind } from './record-page.ts';
import { LOW_RATE_LIMIT } from './record-page.ts';
import type { FactoryRecord, PullRequestTimes } from './score.ts';

/** Why a complete record is shown with a warning. */
export type StaleReason = 'update-failed' | 'not-saved' | 'out-of-date' | 'factory-paused';

/** Why there is no record to show. */
export type FailedReason =
  'not-read' | 'read-failed' | 'not-saved' | 'unreadable-file' | 'newer-version';

/**
 * A record to show, with the date it is complete from. When `completeFromMs` is not `null`,
 * older items were dropped to fit the file: no total may be called "all time".
 */
export interface KeptRecord {
  readonly record: FactoryRecord;
  readonly completeFromMs: number | null;
}

/** What the view may say about one factory's record. */
export type FactoryRecordState =
  /** Nothing is known yet: its board has not named its repositories, or its file is unopened. */
  | { readonly kind: 'waiting'; readonly on: 'board' | 'file' }
  | { readonly kind: 'not-started' }
  | {
      readonly kind: 'reading';
      readonly from: number | null;
      readonly reachesMs: number | null;
      readonly items: number;
    }
  | (KeptRecord & { readonly kind: 'ready'; readonly readAtMs: number })
  | (KeptRecord & {
      readonly kind: 'stale';
      readonly readAtMs: number;
      readonly reason: StaleReason;
    })
  | (KeptRecord & {
      readonly kind: 'paused';
      readonly untilMs: number;
      readonly reason: 'rate-limit';
    })
  | {
      readonly kind: 'paused';
      readonly record: null;
      readonly untilMs: number;
      readonly reason: 'rate-limit';
    }
  | {
      readonly kind: 'failed';
      readonly reason: FailedReason;
      readonly repositories: readonly string[];
    };

/** What the last run of one window learned that the file does not say. */
export interface RecordNotes {
  readonly notRead: readonly string[];
  readonly failure: Exclude<FailedReason, 'not-read'> | null;
  readonly pausedUntilMs: number | null;
}

/** At most one update per factory in this time. */
export const RECORD_UPDATE_INTERVAL_MS = 15 * 60_000;
/** After a failure the next try waits at least this long. */
export const RECORD_RETRY_MS = 5 * 60_000;
/** An update asks again for changes this much older than the newest one merged. */
export const RECORD_OVERLAP_MS = 5 * 60_000;
/** A complete record older than this is shown as out of date. */
export const RECORD_STALE_MS = 2 * RECORD_UPDATE_INTERVAL_MS;
/** A reading window's claim on the file lasts this long unless it writes again. */
export const RECORD_LEASE_MS = 3 * 60_000;

/** The most a record file may hold, the most Herdr reads back. */
export const MAX_RECORD_BYTES = 1_048_576;
/** A record that has to be cut is cut to this share of the limit, to leave room. */
const RECORD_ROOM = 0.9;
const joined = new WeakMap<StoredRecord, { readonly names: string; readonly kept: KeptRecord }>();
/** Notes of a window that has learned nothing beyond the file. */
export const NO_NOTES: RecordNotes = { notRead: [], failure: null, pausedUntilMs: null };

/** Normalizes a repository name the way the record keys it. */
export function repositoryKey(name: string): string {
  return name.trim().toLowerCase();
}

/** Adds an empty entry for every listed repository; entries of others stay for later reuse. */
export function withRepositories(record: StoredRecord, names: readonly string[]): StoredRecord {
  const known = new Set(record.repositories.map((repo) => repo.name));
  const added: RepositoryRecord[] = [];
  for (const name of names) {
    const key = repositoryKey(name);
    if (known.has(key)) continue;
    known.add(key);
    added.push(emptyRepository(key));
  }
  if (added.length === 0) return record;
  return { ...record, repositories: [...record.repositories, ...added] };
}

/** Returns the repository entry for `name`, or an empty one. */
export function repositoryOf(record: StoredRecord | null, name: string): RepositoryRecord {
  const key = repositoryKey(name);
  return record?.repositories.find((repo) => repo.name === key) ?? emptyRepository(key);
}

/** Replaces the entry of `repo.name`, adding it when missing. */
export function replaceRepository(record: StoredRecord, repo: RepositoryRecord): StoredRecord {
  const found = record.repositories.some((entry) => entry.name === repo.name);
  return {
    ...record,
    repositories: found
      ? record.repositories.map((entry) => (entry.name === repo.name ? repo : entry))
      : [...record.repositories, repo],
  };
}

/** True once both kinds of a repository have been read to the end once. */
export function firstReadingComplete(repo: RepositoryRecord): boolean {
  return repo.pulls.complete && repo.issues.complete;
}

/** Returns the next page of the first reading, oldest first, or `null` when it is complete. */
export function firstReadingRequest(repo: RepositoryRecord): PageRequest | null {
  if (!repo.pulls.complete) {
    return { repository: repo.name, kind: 'pulls', order: 'first', after: repo.pulls.cursor };
  }
  if (!repo.issues.complete) {
    return { repository: repo.name, kind: 'issues', order: 'first', after: repo.issues.cursor };
  }
  return null;
}

/**
 * Merges one page of the first reading and moves its cursor. When the last page of the last
 * kind arrives, both update marks are set to the time the reading started, so that one update
 * picks up whatever opened or changed meanwhile.
 */
export function applyFirstPage(
  repo: RepositoryRecord,
  kind: RecordKind,
  page: {
    readonly items: readonly PageItem[];
    readonly hasNextPage: boolean;
    readonly endCursor: string | null;
  },
  startedMs: number,
): RepositoryRecord {
  const progress = kind === 'pulls' ? repo.pulls : repo.issues;
  let reachesMs = progress.reachesMs;
  for (const item of page.items) {
    if (reachesMs === null || item.openedMs > reachesMs) reachesMs = item.openedMs;
  }
  const nextProgress = {
    cursor: page.hasNextPage ? page.endCursor : null,
    complete: !page.hasNextPage,
    reachesMs,
    sinceMs: progress.sinceMs,
  };
  const merged = mergeItems({ ...repo, startedMs: repo.startedMs ?? startedMs }, kind, page.items);
  const next =
    kind === 'pulls' ? { ...merged, pulls: nextProgress } : { ...merged, issues: nextProgress };
  if (!firstReadingComplete(next)) return next;
  return {
    ...next,
    pulls: { ...next.pulls, sinceMs: next.pulls.sinceMs ?? next.startedMs },
    issues: { ...next.issues, sinceMs: next.issues.sinceMs ?? next.startedMs },
  };
}

/** True when a repository's first reading is complete and its last update is old enough. */
export function updateDue(repo: RepositoryRecord, nowMs: number): boolean {
  if (!firstReadingComplete(repo)) return false;
  return repo.updatedMs === null || nowMs - repo.updatedMs >= RECORD_UPDATE_INTERVAL_MS;
}

/** True when any listed repository still has a page to read at `nowMs`. */
export function hasWork(record: StoredRecord | null, names: readonly string[], nowMs: number) {
  return names.some((name) => {
    const repo = repositoryOf(record, name);
    return !firstReadingComplete(repo) || updateDue(repo, nowMs);
  });
}

/** Returns the request of one page of an update, newest change first. */
export function updateRequest(
  repo: RepositoryRecord,
  kind: RecordKind,
  after: string | null,
): PageRequest {
  return { repository: repo.name, kind, order: 'update', after };
}

/**
 * Merges one page of an update by number. `more` says whether the next page can still hold
 * changes newer than this kind's mark minus the overlap; `newestMs` is the newest change on the page.
 */
export function applyUpdatePage(
  repo: RepositoryRecord,
  kind: RecordKind,
  page: { readonly items: readonly PageItem[]; readonly hasNextPage: boolean },
): { readonly repo: RepositoryRecord; readonly more: boolean; readonly newestMs: number | null } {
  const progress = kind === 'pulls' ? repo.pulls : repo.issues;
  const floorMs = (progress.sinceMs ?? 0) - RECORD_OVERLAP_MS;
  let newestMs: number | null = null;
  let oldestMs: number | null = null;
  for (const item of page.items) {
    if (newestMs === null || item.updatedMs > newestMs) newestMs = item.updatedMs;
    if (oldestMs === null || item.updatedMs < oldestMs) oldestMs = item.updatedMs;
  }
  const changed = page.items.filter((item) => item.updatedMs >= floorMs);
  const more = page.hasNextPage && oldestMs !== null && oldestMs >= floorMs;
  return { repo: mergeItems(repo, kind, changed), more, newestMs };
}

/**
 * Ends an update: moves each kind's mark to the newest change seen of that kind, and notes
 * when the update began, on this computer's clock (`updatedMs`) and on GitHub's (`asOfMs`),
 * which is as far as the record is known to be current.
 */
export function finishUpdate(
  repo: RepositoryRecord,
  newest: Readonly<Record<RecordKind, number | null>>,
  updatedMs: number,
  asOfMs: number,
): RepositoryRecord {
  return {
    ...repo,
    pulls: { ...repo.pulls, sinceMs: laterOf(repo.pulls.sinceMs, newest.pulls) },
    issues: { ...repo.issues, sinceMs: laterOf(repo.issues.sinceMs, newest.issues) },
    asOfMs,
    updatedMs,
  };
}

/** True when the remaining budget is too low to go on. */
export function rateLimitLow(rateLimit: RateLimit | null): boolean {
  return rateLimit !== null && rateLimit.remaining < LOW_RATE_LIMIT;
}

/**
 * Keeps a record within `maxBytes`. Items whose last moment (merge or close, else opening) is
 * before `completeFromMs` are dropped, also when an update brings them again. When the file
 * would pass the limit, repositories the factory no longer lists go first, then the oldest
 * items, and `completeFromMs` moves forward; every event after it is still there.
 */
export function fitRecord(record: StoredRecord, maxBytes: number): StoredRecord {
  let next = withoutDropped(record);
  // The text is ASCII (numbers, repository names, and cursors), so length is its size.
  let size = serializeStoredRecord(next).length;
  if (size <= maxBytes) return next;
  if (next.listed.length > 0) {
    const listed = new Set(next.listed);
    next = { ...next, repositories: next.repositories.filter((repo) => listed.has(repo.name)) };
    size = serializeStoredRecord(next).length;
  }
  const target = Math.floor(maxBytes * RECORD_ROOM);
  while (size > target) {
    const times = itemTimes(next);
    const oldest = times[0];
    if (oldest === undefined) break;
    const count = Math.max(1, Math.ceil(times.length * (1 - target / size)));
    const at = times[Math.min(count, times.length - 1)] ?? oldest;
    const completeFromMs = at > oldest ? at : (times.find((t) => t > oldest) ?? oldest + 1000);
    next = withoutDropped({ ...next, completeFromMs });
    size = serializeStoredRecord(next).length;
  }
  return next;
}

/** Joins the listed repositories into one record for the score, read at `readAtMs`. */
export function toFactoryRecord(
  record: StoredRecord,
  names: readonly string[],
  readAtMs: number,
): FactoryRecord {
  const pullRequests: PullRequestTimes[] = [];
  const issues: StoredIssue[] = [];
  for (const name of names) {
    const repo = repositoryOf(record, name);
    // One push per item: spreading a large array would pass the engine's argument limit.
    for (const pull of repo.pullRequests) pullRequests.push({ ...pull, repository: repo.name });
    for (const issue of repo.issueTimes) issues.push(issue);
  }
  return { factoryId: record.factoryId, readAtMs, pullRequests, issues };
}

/**
 * Says what the view may show. A repository that could not be read fails the whole factory
 * by name, never as zero; an incomplete first reading is `reading`, never a whole record.
 */
export function recordState(
  record: StoredRecord | null,
  names: readonly string[],
  notes: RecordNotes,
  nowMs: number,
): FactoryRecordState {
  const keys = uniqueKeys(names);
  if (notes.failure === 'unreadable-file' || notes.failure === 'newer-version') {
    return { kind: 'failed', reason: notes.failure, repositories: keys };
  }
  if (notes.notRead.length > 0) {
    return { kind: 'failed', reason: 'not-read', repositories: uniqueKeys(notes.notRead) };
  }
  if (keys.length === 0) return { kind: 'not-started' };
  const repos = keys.map((key) => repositoryOf(record, key));
  const whole = wholeRecord(record, keys, repos);
  const pausedUntilMs = laterOf(notes.pausedUntilMs, record?.pausedUntilMs ?? null);
  if (pausedUntilMs !== null && pausedUntilMs > nowMs) {
    const paused = { kind: 'paused', untilMs: pausedUntilMs, reason: 'rate-limit' } as const;
    return whole === null ? { ...paused, record: null } : { ...paused, ...whole.kept };
  }
  if (notes.failure !== null) {
    if (whole !== null) {
      const reason = notes.failure === 'read-failed' ? 'update-failed' : 'not-saved';
      return { kind: 'stale', ...whole.kept, readAtMs: whole.readAtMs, reason };
    }
    const unfinished = repos.filter((repo) => !firstReadingComplete(repo)).map((r) => r.name);
    return { kind: 'failed', reason: notes.failure, repositories: unfinished };
  }
  if (whole === null) return unfinishedState(repos);
  const { kept, readAtMs } = whole;
  // Age is measured on this computer's clock; `readAtMs` is GitHub's.
  const readHereMs = Math.min(...repos.map((repo) => repo.updatedMs ?? record?.writtenMs ?? nowMs));
  if (nowMs - readHereMs > RECORD_STALE_MS) {
    return { kind: 'stale', ...kept, readAtMs, reason: 'out-of-date' };
  }
  return { kind: 'ready', ...kept, readAtMs };
}

/**
 * What the view may say about a factory the user paused: its stored record as it was, without
 * asking GitHub. An unfinished first reading stays `reading`.
 */
export function pausedFactoryState(
  record: StoredRecord | null,
  notes: RecordNotes,
): FactoryRecordState {
  if (notes.failure === 'unreadable-file' || notes.failure === 'newer-version') {
    return { kind: 'failed', reason: notes.failure, repositories: record?.listed ?? [] };
  }
  const keys = record?.listed ?? [];
  if (keys.length === 0) return { kind: 'not-started' };
  const repos = keys.map((key) => repositoryOf(record, key));
  const whole = wholeRecord(record, keys, repos);
  if (whole === null) return unfinishedState(repos);
  return { kind: 'stale', ...whole.kept, readAtMs: whole.readAtMs, reason: 'factory-paused' };
}

/** The record once every listed repository's first reading is complete, else `null`. */
function wholeRecord(
  record: StoredRecord | null,
  keys: readonly string[],
  repos: readonly RepositoryRecord[],
): { readonly kept: KeptRecord; readonly readAtMs: number } | null {
  const readAtMs = repos.every(firstReadingComplete) ? readAtOf(repos) : null;
  if (record === null || readAtMs === null) return null;
  // The same stored record gives the same joined record, so that views can keep what they
  // worked out from it.
  const names = keys.join('\n');
  const known = joined.get(record);
  if (known?.names === names) return { kept: known.kept, readAtMs };
  const kept = {
    record: toFactoryRecord(record, keys, readAtMs),
    completeFromMs: record.completeFromMs,
  };
  joined.set(record, { names, kept });
  return { kept, readAtMs };
}

function unfinishedState(repos: readonly RepositoryRecord[]): FactoryRecordState {
  const started = repos.some((repo) => repo.startedMs !== null);
  if (!started) return { kind: 'not-started' };
  return { kind: 'reading', ...readingProgress(repos) };
}

function withoutDropped(record: StoredRecord): StoredRecord {
  const from = record.completeFromMs;
  if (from === null) return record;
  return {
    ...record,
    repositories: record.repositories.map((repo) => ({
      ...repo,
      pullRequests: repo.pullRequests.filter((pull) => (pull.mergedMs ?? pull.openedMs) >= from),
      issueTimes: repo.issueTimes.filter((issue) => (issue.closedMs ?? issue.openedMs) >= from),
    })),
  };
}

/** The last moment of every kept item, oldest first. */
function itemTimes(record: StoredRecord): readonly number[] {
  const times: number[] = [];
  for (const repo of record.repositories) {
    for (const pull of repo.pullRequests) times.push(pull.mergedMs ?? pull.openedMs);
    for (const issue of repo.issueTimes) times.push(issue.closedMs ?? issue.openedMs);
  }
  return times.sort((a, b) => a - b);
}

function mergeItems(
  repo: RepositoryRecord,
  kind: RecordKind,
  items: readonly PageItem[],
): RepositoryRecord {
  if (items.length === 0) return repo;
  if (kind === 'pulls') {
    const pulls = new Map<number, PullRequestTimes>();
    for (const pull of repo.pullRequests) pulls.set(pull.number, pull);
    for (const item of items) {
      pulls.set(item.number, {
        number: item.number,
        openedMs: item.openedMs,
        mergedMs: item.doneMs,
      });
    }
    return { ...repo, pullRequests: [...pulls.values()].sort(byNumberAscending) };
  }
  const issues = new Map<number, StoredIssue>();
  for (const issue of repo.issueTimes) issues.set(issue.number, issue);
  for (const item of items) {
    issues.set(item.number, {
      number: item.number,
      openedMs: item.openedMs,
      closedMs: item.doneMs,
      points: item.points,
    });
  }
  return { ...repo, issueTimes: [...issues.values()].sort(byNumberAscending) };
}

function byNumberAscending(a: { number: number }, b: { number: number }): number {
  return a.number - b.number;
}

function uniqueKeys(names: readonly string[]): readonly string[] {
  return [...new Set(names.map(repositoryKey))];
}

function laterOf(a: number | null, b: number | null): number | null {
  if (a === null) return b;
  if (b === null) return a;
  return Math.max(a, b);
}

/** A complete record is known up to the oldest of its repositories' last reads (GitHub). */
function readAtOf(repos: readonly RepositoryRecord[]): number | null {
  let readAtMs: number | null = null;
  for (const repo of repos) {
    const at = repo.asOfMs ?? repo.startedMs;
    if (at === null) return null;
    if (readAtMs === null || at < readAtMs) readAtMs = at;
  }
  return readAtMs;
}

function readingProgress(repos: readonly RepositoryRecord[]): {
  readonly from: number | null;
  readonly reachesMs: number | null;
  readonly items: number;
} {
  let from: number | null = null;
  let items = 0;
  const reaches: (number | null)[] = [];
  for (const repo of repos) {
    items += repo.pullRequests.length + repo.issueTimes.length;
    for (const row of [...repo.pullRequests, ...repo.issueTimes]) {
      if (from === null || row.openedMs < from) from = row.openedMs;
    }
    if (!repo.pulls.complete) reaches.push(repo.pulls.reachesMs);
    if (!repo.issues.complete) reaches.push(repo.issues.reachesMs);
  }
  let reachesMs: number | null = null;
  for (const at of reaches) {
    if (at === null) return { from, reachesMs: null, items };
    if (reachesMs === null || at < reachesMs) reachesMs = at;
  }
  return { from, reachesMs, items };
}
