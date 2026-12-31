/**
 * Invented work of three demo agents, in the types the live view reads: the Architect with pull
 * requests of the last 60 hours, most of them merged; the Ingest Worker with
 * none in its record; and the Landing Driver, whose Codex notes none. Pure.
 */

import type { FactoryRecord } from '../factory/score.ts';
import type { BackgroundTask } from '../live/background-tasks.ts';
import {
  type PullRequestSource,
  type SessionPullRequest,
  sessionPullRequests,
} from '../session/pull-requests.ts';
import type { TrailPullRequest, TrailPullRequests } from '../session/trail.ts';
import { DEMO_REPO } from './factory-data.ts';

interface DemoAgentWork {
  readonly pullRequests: TrailPullRequests | null;
  readonly outcomes: readonly SessionPullRequest[];
  readonly backgroundTasks: readonly BackgroundTask[];
}

const MINUTE_MS = 60_000;
const HOUR_MS = 60 * MINUTE_MS;
/** A repository whose record was not read. */
const UNREAD_REPO = 'example/nebula-core';
/** Number, hours since first named, hours since merged, and the issues that its merge closed. */
const ARCHITECT_PULLS: readonly (readonly [number, number, number | null, readonly number[]])[] = [
  [386, 57.5, 55.1, [371]],
  [389, 49.8, 44.6, [374, 375]],
  [391, 43.2, 42.7, []],
  [395, 32.4, 27.9, [380]],
  [399, 26.1, 21.3, [383]],
  [402, 18.7, null, []],
  [407, 7.6, 4.4, [388]],
  [411, 1.3, null, []],
];

/** Returns the work of a demo agent, or null for one that has none to show. */
export function demoAgentWork(address: string, anchorMs: number): DemoAgentWork | null {
  const task = (id: string, title: string, minutes: number, app = 'claude-code') => ({
    id,
    app,
    title,
    state: 'working' as const,
    firstSeenMs: anchorMs - minutes * MINUTE_MS,
  });
  if (address === 'orbital-west/t1') {
    return {
      ...architectPullRequests(anchorMs),
      backgroundTasks: [
        task('a1', 'Compare the two camera paths', 6),
        { ...task('a2', 'List callers of the old tile reader', 21), state: 'done' },
      ],
    };
  }
  if (address === 'orbital-west/t4') {
    return {
      pullRequests: { links: [], elsewhere: 0, atLeast: false },
      outcomes: [],
      backgroundTasks: [],
    };
  }
  if (address === 'forge-east/t9') {
    return {
      pullRequests: null,
      outcomes: [],
      backgroundTasks: [task('b1', 'Merge check of the release branch', 3, 'codex')],
    };
  }
  return null;
}

function architectPullRequests(anchorMs: number) {
  const ago = (hours: number) => anchorMs - hours * HOUR_MS;
  const links = [
    ...ARCHITECT_PULLS.map(([number, first]) => ({ repository: DEMO_REPO, number, first })),
    { repository: UNREAD_REPO, number: 58, first: 9.2 },
  ]
    .sort((a, b) => b.first - a.first)
    .map(({ first, ...link }): TrailPullRequest => ({ ...link, firstMs: ago(first) }));
  const readAtMs = ago(0.1);
  const record: FactoryRecord = {
    factoryId: 'fac-nebula',
    readAtMs,
    pullRequests: ARCHITECT_PULLS.map(([number, first, merged]) => ({
      number,
      openedMs: ago(first),
      mergedMs: merged === null ? null : ago(merged),
      repository: DEMO_REPO,
    })),
    issues: [],
  };
  const source: PullRequestSource = {
    repositories: [DEMO_REPO],
    record: { kind: 'ready', record, completeFromMs: null, readAtMs },
    activity: null,
    cards: [],
  };
  const issuesOf = new Map(ARCHITECT_PULLS.map(([number, , , issues]) => [number, issues]));
  const outcomes = sessionPullRequests(links, [source]).map((item): SessionPullRequest => {
    const { outcome, repository } = item;
    if (outcome.kind !== 'merged') return item;
    const issues = (issuesOf.get(item.number) ?? []).map((number) => ({
      repository,
      number,
      closedMs: outcome.atMs + 2000,
    }));
    return {
      ...item,
      closedIssues:
        issues.length > 0 ? { kind: 'known', issues } : { kind: 'not-known', reason: 'no-card' },
    };
  });
  return { pullRequests: { links, elsewhere: 2, atLeast: false }, outcomes };
}
