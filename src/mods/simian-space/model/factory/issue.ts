import { isRecord } from '../guards.ts';

export interface IssueCheck {
  name: string;
  status: string;
  /**
   * `action`: GitHub says that it requires action. `waiting`: it waits for a deployment rule, which
   * can be an approval; GitHub does not tell which.
   */
  outcome: 'failed' | 'action' | 'waiting' | 'passed' | 'pending' | 'unknown';
}

export interface IssueDetail {
  title: string;
  state: string;
  body: string;
  labels: string[];
  pulls: {
    number: number;
    title: string;
    state: string;
    checks: IssueCheck[];
    failures: number;
    actions: number;
  }[];
  comments: { author: string; body: string; date: string }[];
  partial: boolean;
}

export type IssueReading = {
  factoryId: string;
  cardId: string;
  repository: string;
  number: number;
} & ({ kind: 'loading' | 'failed' } | { kind: 'ready'; detail: IssueDetail });

/** How many checks of a pull request are read; with fewer than that, none is missing. */
export const CHECKS_READ = 8;

export function parseIssue(raw: unknown): IssueDetail {
  const data = isRecord(raw) && isRecord(raw.data) ? raw.data : null;
  const issue = data && isRecord(data.repository) ? data.repository.issue : null;
  if (
    !isRecord(issue) ||
    typeof issue.title !== 'string' ||
    typeof issue.body !== 'string' ||
    typeof issue.state !== 'string'
  )
    throw new Error('Issue unavailable.');
  const labels = nodes(issue.labels).flatMap((l) => (typeof l.name === 'string' ? [l.name] : []));
  const comments = nodes(issue.comments).flatMap((c) =>
    typeof c.body === 'string'
      ? [
          {
            author:
              isRecord(c.author) && typeof c.author.login === 'string'
                ? c.author.login
                : 'Unknown author',
            body: c.body,
            date: typeof c.createdAt === 'string' ? c.createdAt.slice(0, 10) : '',
          },
        ]
      : [],
  );
  const pulls = nodes(issue.closedByPullRequestsReferences).flatMap((pr) => {
    if (
      typeof pr.number !== 'number' ||
      typeof pr.title !== 'string' ||
      typeof pr.state !== 'string'
    )
      return [];
    const commit = nodes(pr.commits)[0]?.commit;
    const rollup = isRecord(commit) ? commit.statusCheckRollup : null;
    const checks = isRecord(rollup)
      ? nodes(rollup.contexts).map((c) => {
          const name = c.name ?? c.context;
          return issueCheck(
            typeof name === 'string' ? name : 'Unnamed check',
            c.conclusion ?? c.status ?? c.state,
          );
        })
      : [];
    const summary = issueCheck('Overall checks', isRecord(rollup) ? rollup.state : null);
    if (
      !checks.length ||
      (summary.outcome === 'failed' &&
        !checks.some((c) => c.outcome === 'failed') &&
        !(checks.length < CHECKS_READ && checks.some((c) => c.outcome === 'action')))
    )
      checks.push(summary);
    checks.sort((a, b) => rank(a) - rank(b));
    const failures = checks.filter((c) => c.outcome === 'failed').length;
    const actions = checks.filter((c) => c.outcome === 'action').length;
    return [{ number: pr.number, title: pr.title, state: pr.state, checks, failures, actions }];
  });
  return {
    title: issue.title,
    state: issue.state,
    body: issue.body,
    labels,
    comments,
    pulls,
    partial: isRecord(raw) && Array.isArray(raw.errors) && raw.errors.length > 0,
  };
}

/** Keep fenced and indented code literal. Remove template notes before neutralizing
 * image markers, since deleting a comment can join an exclamation mark to a link. */
export function issueMarkdown(raw: string): string {
  const source = raw.replace(/\r\n?/g, '\n');
  let fence = '';
  let i = 0;
  const result: string[] = [];
  while (i < source.length) {
    const end = source.indexOf('\n', i);
    const next = end < 0 ? source.length : end + 1;
    const line = source.slice(i, next);
    const marker = /^ {0,3}(`{3,}|~{3,})/.exec(line)?.[1];
    if (fence || marker || /^(?: {4}|\t)/.test(line)) {
      if (!fence && marker) fence = marker;
      else if (marker?.startsWith(fence) && line.trim() === marker) fence = '';
      result.push(protectCode(line));
      i = next;
      continue;
    }
    let pos = i;
    while (pos < next) {
      const at = line.indexOf('<!--', pos - i);
      const tick = line.indexOf('`', pos - i);
      if (tick >= 0 && (at < 0 || tick < at)) {
        const delimiter = /^`+/.exec(line.slice(tick))?.[0] ?? '`';
        const from = tick + delimiter.length;
        const endTick = line.indexOf(delimiter, from);
        if (endTick >= 0) {
          result.push(
            line.slice(pos - i, tick),
            protectCode(line.slice(tick, endTick + delimiter.length)),
          );
          pos = i + endTick + delimiter.length;
          continue;
        }
        result.push(line.slice(pos - i, from));
        pos = i + from;
        continue;
      }
      const start = at < 0 ? -1 : i + at;
      if (start < 0 || start >= next) {
        result.push(source.slice(pos, next));
        pos = next;
        break;
      }
      result.push(source.slice(pos, start));
      const close = source.indexOf('-->', start + 4);
      if (close >= 0) pos = close + 3;
      else {
        const paragraph = /\n[ \t]*\n/g;
        paragraph.lastIndex = start + 4;
        pos = paragraph.exec(source)?.index ?? source.length;
      }
    }
    i = pos;
  }
  return result
    .join('')
    .replace(/!+\[/g, '[')
    .replace(/^\n+|\n+$/g, '');
}

/** GitHub's own word for the state of a check, but for the two plain ones: "Passed" and "Failed". */
export function checkWord(status: string): string {
  if (status === 'SUCCESS') return 'Passed';
  if (status === 'FAILURE') return 'Failed';
  return status.charAt(0) + status.slice(1).toLowerCase().replaceAll('_', ' ');
}

/** The exact state, and what it can mean where the word does not say it; short lines, as a tooltip does not wrap. */
export function checkTip({ name, status }: IssueCheck): string {
  const tip = `${name} · ${status}`;
  if (status === 'WAITING')
    return `${tip}\nWaits for a deployment rule:\nan approval, a timer, or another service`;
  if (status === 'ACTION_REQUIRED') return `${tip}\nSomebody must act.\nGitHub does not say who.`;
  return tip;
}

function protectCode(text: string) {
  return text.replace(/!(?=\[)/g, '!\u2060');
}

function nodes(connection: unknown): Record<string, unknown>[] {
  return isRecord(connection) && Array.isArray(connection.nodes)
    ? connection.nodes.filter(isRecord)
    : [];
}

const OUTCOMES: ReadonlyMap<string, IssueCheck['outcome']> = new Map([
  ['FAILURE', 'failed'],
  ['ERROR', 'failed'],
  ['TIMED_OUT', 'failed'],
  ['STARTUP_FAILURE', 'failed'],
  ['ACTION_REQUIRED', 'action'],
  ['WAITING', 'waiting'],
  ['SUCCESS', 'passed'],
  ['PENDING', 'pending'],
  ['QUEUED', 'pending'],
  ['IN_PROGRESS', 'pending'],
  ['REQUESTED', 'pending'],
  ['EXPECTED', 'unknown'],
  ['NEUTRAL', 'unknown'],
  ['SKIPPED', 'unknown'],
  ['CANCELLED', 'unknown'],
  ['STALE', 'unknown'],
]);

function issueCheck(name: string, raw: unknown): IssueCheck {
  const status = typeof raw === 'string' ? raw.toUpperCase() : '';
  const outcome = OUTCOMES.get(status);
  return outcome === undefined
    ? { name, status: 'Unknown', outcome: 'unknown' }
    : { name, status, outcome };
}

/** The failed checks come first, then those that need or may need somebody. */
function rank({ outcome }: IssueCheck): number {
  const at = ['failed', 'action', 'waiting'].indexOf(outcome);
  return at < 0 ? 3 : at;
}
