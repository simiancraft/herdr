import { isRecord } from '../guards.ts';

interface IssueCheck {
  name: string;
  status: string;
  outcome: 'failed' | 'passed' | 'pending' | 'unknown';
}

export interface IssueDetail {
  title: string;
  state: string;
  body: string;
  labels: string[];
  pulls: { number: number; title: string; state: string; checks: IssueCheck[]; failures: number }[];
  comments: { author: string; body: string; date: string }[];
  partial: boolean;
}

export type IssueReading = {
  factoryId: string;
  cardId: string;
  repository: string;
  number: number;
} & ({ kind: 'loading' | 'failed' } | { kind: 'ready'; detail: IssueDetail });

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
      (summary.outcome === 'failed' && !checks.some((c) => c.outcome === 'failed'))
    )
      checks.push(summary);
    checks.sort((a, b) => Number(b.outcome === 'failed') - Number(a.outcome === 'failed'));
    const failures = checks.filter((c) => c.outcome === 'failed').length;
    return [{ number: pr.number, title: pr.title, state: pr.state, checks, failures }];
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
export function issueMarkdown(raw: string, links?: Map<string, string>): string {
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
            prose(line.slice(pos - i, tick), links),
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
        result.push(prose(source.slice(pos, next), links));
        pos = next;
        break;
      }
      result.push(prose(source.slice(pos, start), links));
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

// TextView owns its link color. Keep readable text in the paragraph and draw
// explicit links underneath it using the same navigation policy as the inspector.
function prose(value: string, links?: Map<string, string>) {
  if (!links) return value;
  return value.replace(
    /!*(?:\[([^\]\n]+)\]\((https?:\/\/[^\s)]+)\)|<?(https?:\/\/[^\s<>)]+)>?)/gi,
    (
      _all: string,
      title: string | undefined,
      href: string | undefined,
      bare: string | undefined,
    ) => {
      const url = href ?? bare ?? '';
      const label = title ?? url;
      links.set(url, label);
      return label.replace(/:\/\//g, ':\u2060//');
    },
  );
}

function protectCode(text: string) {
  return text.replace(/!(?=\[)/g, '!\u2060');
}

function nodes(connection: unknown): Record<string, unknown>[] {
  return isRecord(connection) && Array.isArray(connection.nodes)
    ? connection.nodes.filter(isRecord)
    : [];
}

function issueCheck(name: string, raw: unknown): IssueCheck {
  const status = typeof raw === 'string' ? raw.toUpperCase() : '';
  if (['FAILURE', 'ERROR', 'TIMED_OUT', 'ACTION_REQUIRED', 'STARTUP_FAILURE'].includes(status))
    return { name, status, outcome: 'failed' };
  if (status === 'SUCCESS') return { name, status, outcome: 'passed' };
  if (['PENDING', 'QUEUED', 'IN_PROGRESS', 'REQUESTED', 'WAITING'].includes(status))
    return { name, status, outcome: 'pending' };
  return {
    name,
    status: ['NEUTRAL', 'SKIPPED', 'CANCELLED', 'STALE'].includes(status) ? status : 'Unknown',
    outcome: 'unknown',
  };
}
