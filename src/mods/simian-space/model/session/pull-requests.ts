/**
 * What became of the pull requests a session is linked to, told only from what was already read
 * for the factories: their stored records, the recent moments of their repositories, and the
 * cards of the open board. Pure; asks nobody anything.
 */

import type { FactoryRecordState } from '../factory/record-progress.ts';
import type { Card, RepositoryActivity, RepositoryMomentKind } from '../types.ts';
import type { TrailPullRequest } from './trail.ts';

/** What is known of one factory. */
export interface PullRequestSource {
  /** The repositories its record covers. */
  readonly repositories: readonly string[];
  readonly record: FactoryRecordState;
  readonly activity: RepositoryActivity | null;
  /** Empty while its board is not open. */
  readonly cards: readonly Card[];
}

type PullRequestOutcome =
  | { readonly kind: 'merged'; readonly atMs: number }
  /**
   * Not merged when GitHub was last read, at `asOfMs`. The records do not keep whether such a
   * pull request is still open or was closed, so a view cannot say which.
   */
  | { readonly kind: 'not-merged'; readonly asOfMs: number }
  /**
   * `not-read`: no complete record of its repository was read in this window. `not-in-record`:
   * there is one, but without this number; it is newer than the reading or older than the record.
   */
  | { readonly kind: 'not-known'; readonly reason: 'not-read' | 'not-in-record' };

interface ClosedIssue {
  readonly repository: string;
  readonly number: number;
  /** Null when the time was not read. */
  readonly closedMs: number | null;
}

/** The issues a pull request closed, as far as the cards of an open board tell. */
type ClosedIssues =
  /**
   * Never empty, and "at least": a board holds only some issues, and only the first pull request
   * of each card is read.
   */
  | { readonly kind: 'known'; readonly issues: readonly ClosedIssue[] }
  /** Nothing was merged, so nothing was closed by it. */
  | { readonly kind: 'none' }
  /**
   * `board-not-read`: no board with issues of its repository is open. `no-card`: one is, but no
   * card names this pull request. `outcome-not-known`: whether it was merged is not known.
   */
  | {
      readonly kind: 'not-known';
      readonly reason: 'board-not-read' | 'no-card' | 'outcome-not-known';
    };

export interface SessionPullRequest extends TrailPullRequest {
  readonly outcome: PullRequestOutcome;
  readonly closedIssues: ClosedIssues;
}

/** Joins the links of one session with what is known of the factories, in the links' order. */
export function sessionPullRequests(
  links: readonly TrailPullRequest[],
  sources: readonly PullRequestSource[],
): readonly SessionPullRequest[] {
  if (links.length === 0) return [];
  const wanted = new Set(links.map((link) => itemKey(link.repository, link.number)));
  const read = readRepositories(sources);
  const merged = mergedTimes(wanted, sources);
  const unmerged = unmergedTimes(wanted, sources);
  const issues = closedIssuesByPull(wanted, sources);
  const onBoards = new Set(
    sources.flatMap((source) => source.cards.map((card) => card.repository?.toLowerCase())),
  );
  return links.map((link) => {
    const key = itemKey(link.repository, link.number);
    const repository = link.repository.toLowerCase();
    const mergedMs = merged.get(key);
    if (mergedMs !== undefined) {
      const closed = issues.get(key);
      const reason = onBoards.has(repository) ? 'no-card' : 'board-not-read';
      return {
        ...link,
        outcome: { kind: 'merged', atMs: mergedMs },
        closedIssues:
          closed === undefined ? { kind: 'not-known', reason } : { kind: 'known', issues: closed },
      };
    }
    const asOfMs = unmerged.get(key);
    if (asOfMs !== undefined) {
      return { ...link, outcome: { kind: 'not-merged', asOfMs }, closedIssues: { kind: 'none' } };
    }
    return {
      ...link,
      outcome: { kind: 'not-known', reason: read.has(repository) ? 'not-in-record' : 'not-read' },
      closedIssues: { kind: 'not-known', reason: 'outcome-not-known' },
    };
  });
}

function itemKey(repository: string, number: number): string {
  return `${repository.toLowerCase()}#${number}`;
}

/** The record to look into, when a complete one was read. */
function keptRecord(state: FactoryRecordState) {
  if (state.kind === 'ready' || state.kind === 'stale') return state.record;
  return state.kind === 'paused' ? state.record : null;
}

function readRepositories(sources: readonly PullRequestSource[]): ReadonlySet<string> {
  return new Set(
    sources
      .filter((source) => keptRecord(source.record) !== null)
      .flatMap((source) => source.repositories.map((name) => name.toLowerCase())),
  );
}

function mergedTimes(
  wanted: ReadonlySet<string>,
  sources: readonly PullRequestSource[],
): ReadonlyMap<string, number> {
  const times = new Map<string, number>();
  for (const { activity, record } of sources) {
    for (const [key, atMs] of momentTimes(activity, 'merged-pull-request')) {
      if (wanted.has(key)) times.set(key, atMs);
    }
    for (const pull of keptRecord(record)?.pullRequests ?? []) {
      if (pull.mergedMs === null || pull.repository === undefined) continue;
      const key = itemKey(pull.repository, pull.number);
      if (wanted.has(key)) times.set(key, pull.mergedMs);
    }
  }
  return times;
}

/** When each was last read as not merged: the newest reading where several have it. */
function unmergedTimes(
  wanted: ReadonlySet<string>,
  sources: readonly PullRequestSource[],
): ReadonlyMap<string, number> {
  const times = new Map<string, number>();
  for (const source of sources) {
    const record = keptRecord(source.record);
    for (const pull of record?.pullRequests ?? []) {
      if (record === null || pull.mergedMs !== null || pull.repository === undefined) continue;
      const key = itemKey(pull.repository, pull.number);
      if (wanted.has(key)) times.set(key, Math.max(times.get(key) ?? 0, record.readAtMs));
    }
  }
  return times;
}

function closedIssuesByPull(
  wanted: ReadonlySet<string>,
  sources: readonly PullRequestSource[],
): ReadonlyMap<string, readonly ClosedIssue[]> {
  const closedMs = new Map(
    sources.flatMap((source) => [...momentTimes(source.activity, 'closed-issue')]),
  );
  const found = new Map<string, Map<string, ClosedIssue>>();
  for (const card of sources.flatMap((source) => source.cards)) {
    if (card.itemType !== 'issue' || card.trackerState !== 'closed') continue;
    const pull = pullRequestOf(card.prUrl);
    if (pull === null || !wanted.has(pull)) continue;
    const { repository, number } = card;
    if (repository === null || number === null) continue;
    const key = itemKey(repository, number);
    const issues = found.get(pull) ?? new Map<string, ClosedIssue>();
    issues.set(key, { repository, number, closedMs: closedMs.get(key) ?? null });
    found.set(pull, issues);
  }
  return new Map(
    [...found].map(([pull, issues]) => [
      pull,
      [...issues.values()].sort((a, b) => a.number - b.number),
    ]),
  );
}

function momentTimes(
  activity: RepositoryActivity | null,
  kind: RepositoryMomentKind,
): ReadonlyMap<string, number> {
  const items = activity?.moments?.items ?? [];
  return new Map(
    items
      .filter((item) => item.kind === kind)
      .map((item) => [itemKey(item.repository, item.number), item.atMs]),
  );
}

/** The card's own number may belong to another repository, so only the address counts. */
function pullRequestOf(url: string | null): string | null {
  const match = /^https:\/\/github\.com\/([^/]+\/[^/]+)\/pull\/(\d+)$/.exec(url ?? '');
  const [, repository, number] = match ?? [];
  return repository === undefined ? null : itemKey(repository, Number(number));
}
