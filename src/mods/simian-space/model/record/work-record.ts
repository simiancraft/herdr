/**
 * What came of one agent's session: the pull requests its record names, what became of each, and
 * the issues they closed, as marks on the axis of its charts. Imports ONLY from `model/`.
 */

import type { SessionPullRequest } from '../session/pull-requests.ts';
import type { TrailPullRequests } from '../session/trail.ts';
import { hourOf } from './hours.ts';

export type WorkOutcome = SessionPullRequest['outcome']['kind'];

export interface WorkPullRequest {
  readonly id: string;
  /**
   * Where it stands on the axis: when it was merged, and otherwise, or when that lies outside the
   * record, when the record first names it.
   */
  readonly atMs: number;
  /** `#12`, with the name of its repository where there are several. */
  readonly name: string;
  readonly outcome: SessionPullRequest['outcome'];
  /** The names of the issues it closed, as far as known. */
  readonly closed: readonly string[];
}

export interface WorkIssue {
  readonly id: string;
  readonly atMs: number;
  readonly name: string;
}

export interface WorkRecord {
  readonly pulls: readonly WorkPullRequest[];
  /** The closed issues whose time is known. */
  readonly issues: readonly WorkIssue[];
  readonly counts: Readonly<Record<WorkOutcome, number>>;
  /** More pull requests in repositories this window does not know. */
  readonly elsewhere: number;
  /** Older ones may be missing. */
  readonly atLeast: boolean;
  /** All closed issues that are known; some may have no time. */
  readonly issueCount: number;
}

/** Null when the software of the agent notes no pull requests. */
export function workRecord(
  found: TrailPullRequests | null,
  items: readonly SessionPullRequest[],
  fromMs: number,
  toMs: number,
): WorkRecord | null {
  if (found === null) return null;
  const several = new Set(items.map((item) => item.repository.toLowerCase())).size > 1;
  const nameOf = ({ repository, number }: { repository: string; number: number }): string =>
    `${several ? shortName(repository) : ''}#${number}`;
  // What happened after the last reading of the record stands in its last hour.
  const lastMs = toMs - 1;
  const counts = { merged: 0, 'not-merged': 0, 'not-known': 0 };
  const issues = new Map<string, { name: string; atMs: number | null }>();
  const pulls = items.map((item): WorkPullRequest => {
    const { outcome, closedIssues } = item;
    counts[outcome.kind] += 1;
    const closed = closedIssues.kind === 'known' ? closedIssues.issues : [];
    for (const issue of closed) {
      issues.set(`${issue.repository}#${issue.number}`, {
        name: nameOf(issue),
        atMs: issue.closedMs,
      });
    }
    const mergedMs = outcome.kind === 'merged' ? outcome.atMs : null;
    const atMs = mergedMs === null || mergedMs < fromMs ? item.firstMs : Math.min(lastMs, mergedMs);
    return {
      id: `${item.repository}#${item.number}`,
      atMs,
      name: nameOf(item),
      outcome,
      closed: closed.map(nameOf),
    };
  });
  return {
    pulls: pulls.sort((a, b) => a.atMs - b.atMs),
    issues: [...issues]
      .flatMap(([id, { name, atMs }]) =>
        atMs === null || atMs < fromMs ? [] : [{ id, name, atMs: Math.min(lastMs, atMs) }],
      )
      .sort((a, b) => a.atMs - b.atMs),
    counts,
    elsewhere: found.elsewhere,
    atLeast: found.atLeast,
    issueCount: issues.size,
  };
}

/** The pull requests and issues of the hour a time lies in. */
export function workAt(
  work: WorkRecord,
  atMs: number,
): { readonly pulls: readonly WorkPullRequest[]; readonly issues: readonly WorkIssue[] } {
  const { fromMs, toMs } = hourOf(atMs);
  const inside = (item: { readonly atMs: number }): boolean =>
    item.atMs >= fromMs && item.atMs < toMs;
  return { pulls: work.pulls.filter(inside), issues: work.issues.filter(inside) };
}

function shortName(repository: string): string {
  return repository.slice(repository.lastIndexOf('/') + 1);
}
