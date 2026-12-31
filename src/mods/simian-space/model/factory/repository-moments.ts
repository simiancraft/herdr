/**
 * Pure helpers that keep the time of each merged pull request and closed issue the repository
 * search already returns, and that read a saved repository activity back.
 * A list that is missing means the times are unknown; a damaged list is dropped and the daily
 * counts stay. Imports ONLY from `model/`.
 */

import { isNonNegativeSafeInt, isPositiveSafeInt, isRecord } from '../guards.ts';
import { isValidEpochMs } from '../time.ts';
import type {
  RepositoryActivity,
  RepositoryMoment,
  RepositoryMomentKind,
  RepositoryMoments,
} from '../types.ts';

/** At most this many moments are kept per factory, the newest first. */
export const MOMENTS_KEPT_MAX = 200;
/** A kept title is at most this many characters long. */
export const TITLE_MAX_CHARACTERS = 160;

const ACTIVITY_DAYS = 14;
const REPOSITORY_MAX = 160;
const URL_MAX = 512;
const REPOSITORY_PATTERN = /^[A-Za-z0-9-]+\/[A-Za-z0-9._-]+$/;
// Printable ASCII only after the host, so no space, control character, or other host can follow.
const GITHUB_URL_PATTERN = /^https:\/\/github\.com\/[!-~]+$/;
const ELLIPSIS = '\u2026';

/**
 * Reads one search result node into a moment, or returns null when the node lacks a readable
 * repository, number, or title. The caller decides the time and the kind.
 */
export function readRepositoryMoment(
  kind: RepositoryMomentKind,
  raw: unknown,
  atMs: number,
): RepositoryMoment | null {
  if (!(isRecord(raw) && isValidEpochMs(atMs))) return null;
  const repository = isRecord(raw.repository) ? raw.repository.nameWithOwner : undefined;
  if (!isRepositoryName(repository)) return null;
  if (!isPositiveSafeInt(raw.number) || typeof raw.title !== 'string') return null;
  return {
    kind,
    atMs,
    repository,
    number: raw.number,
    title: cleanMomentTitle(raw.title),
    url: githubUrlOrNull(raw.url),
  };
}

/** Keeps the newest `max` moments, newest first, and says whether older ones were left out. */
export function keepNewestMoments(
  moments: readonly RepositoryMoment[],
  max = MOMENTS_KEPT_MAX,
): RepositoryMoments {
  const sorted = [...moments].sort(compareNewestFirst);
  return { items: sorted.slice(0, max), olderLeftOut: sorted.length > max };
}

/**
 * Removes control and text-direction characters (each run of them and of spaces becomes one
 * space), trims, and cuts to `TITLE_MAX_CHARACTERS` characters with an ellipsis.
 */
export function cleanMomentTitle(raw: string): string {
  const points: string[] = [];
  for (const ch of raw) {
    if (isSeparator(ch.codePointAt(0) ?? 0)) {
      if (points.length > 0 && points[points.length - 1] !== ' ') points.push(' ');
      continue;
    }
    points.push(ch);
    if (points.length > TITLE_MAX_CHARACTERS) break;
  }
  while (points[points.length - 1] === ' ') points.pop();
  if (points.length <= TITLE_MAX_CHARACTERS) return points.join('');
  const kept = points
    .slice(0, TITLE_MAX_CHARACTERS - 1)
    .join('')
    .trimEnd();
  return `${kept}${ELLIPSIS}`;
}

/** Returns the address when it is an `https://github.com/` address, otherwise null. */
export function githubUrlOrNull(raw: unknown): string | null {
  return typeof raw === 'string' && raw.length <= URL_MAX && GITHUB_URL_PATTERN.test(raw)
    ? raw
    : null;
}

/**
 * Reads a saved repository activity. Without `moments` (an older file) it stays readable and the
 * times are unknown; a damaged `moments` list is dropped while the daily counts stay.
 * Returns null only when the daily counts themselves cannot be read.
 */
export function parseRepositoryActivity(raw: unknown): RepositoryActivity | null {
  if (!isRecord(raw)) return null;
  const merged = readDailyCounts(raw.merged);
  const closed = readDailyCounts(raw.closed);
  if (merged === null || closed === null || !isValidEpochMs(raw.readAt)) return null;
  const latest = raw.latest === null ? null : isValidEpochMs(raw.latest) ? raw.latest : undefined;
  if (latest === undefined) return null;
  const counts: RepositoryActivity = { merged, closed, readAt: raw.readAt, latest };
  const moments = raw.moments === undefined ? null : readSavedMoments(raw.moments, counts);
  return moments === null ? counts : { ...counts, moments };
}

function isRepositoryName(value: unknown): value is string {
  return (
    typeof value === 'string' && value.length <= REPOSITORY_MAX && REPOSITORY_PATTERN.test(value)
  );
}

function isSeparator(code: number): boolean {
  return (
    code <= 0x20 ||
    (code >= 0x7f && code <= 0x9f) ||
    code === 0x200e ||
    code === 0x200f ||
    code === 0x2028 ||
    code === 0x2029 ||
    (code >= 0x202a && code <= 0x202e) ||
    (code >= 0x2066 && code <= 0x2069)
  );
}

function compareNewestFirst(a: RepositoryMoment, b: RepositoryMoment): number {
  if (a.atMs !== b.atMs) return b.atMs - a.atMs;
  if (a.kind !== b.kind) return a.kind < b.kind ? -1 : 1;
  if (a.repository !== b.repository) return a.repository < b.repository ? -1 : 1;
  return a.number - b.number;
}

function readDailyCounts(raw: unknown): number[] | null {
  if (!Array.isArray(raw) || raw.length !== ACTIVITY_DAYS) return null;
  const out: number[] = [];
  for (const value of raw) {
    if (!isNonNegativeSafeInt(value)) return null;
    out.push(value);
  }
  return out;
}

function readSavedMoments(raw: unknown, counts: RepositoryActivity): RepositoryMoments | null {
  if (!(isRecord(raw) && Array.isArray(raw.items) && typeof raw.olderLeftOut === 'boolean')) {
    return null;
  }
  if (raw.items.length > MOMENTS_KEPT_MAX) return null;
  const items: RepositoryMoment[] = [];
  for (const item of raw.items) {
    const moment = readSavedMoment(item, counts.readAt);
    if (moment === null) return null;
    items.push(moment);
  }
  if (!(raw.olderLeftOut || matchesDailyCounts(items, counts))) return null;
  return { items: [...items].sort(compareNewestFirst), olderLeftOut: raw.olderLeftOut };
}

function readSavedMoment(raw: unknown, readAt: number): RepositoryMoment | null {
  if (!isRecord(raw)) return null;
  const kind = raw.kind;
  if (kind !== 'merged-pull-request' && kind !== 'closed-issue') return null;
  if (!isValidEpochMs(raw.atMs) || raw.atMs > readAt) return null;
  if (!(isRepositoryName(raw.repository) && isPositiveSafeInt(raw.number))) return null;
  if (typeof raw.title !== 'string') return null;
  return {
    kind,
    atMs: raw.atMs,
    repository: raw.repository,
    number: raw.number,
    title: cleanMomentTitle(raw.title),
    url: githubUrlOrNull(raw.url),
  };
}

// A complete list holds exactly the merges and closes the daily counts count.
function matchesDailyCounts(items: readonly RepositoryMoment[], counts: RepositoryActivity) {
  let merged = 0;
  for (const item of items) if (item.kind === 'merged-pull-request') merged += 1;
  const mergedTotal = counts.merged.reduce((sum, n) => sum + n, 0);
  const closedTotal = counts.closed.reduce((sum, n) => sum + n, 0);
  return merged === mergedTotal && items.length - merged === closedTotal;
}
