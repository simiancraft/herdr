import { isRecord } from '../guards.ts';

export interface IssueDetail {
  title: string;
  state: string;
  body: string;
  labels: string[];
  pulls: { number: number; title: string; state: string; checks: string[] }[];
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
      ? nodes(rollup.contexts).flatMap((c) => {
          const name = c.name ?? c.context;
          const status = c.conclusion ?? c.status ?? c.state;
          return typeof name === 'string' && typeof status === 'string'
            ? [`${name} · ${status}`]
            : [];
        })
      : [];
    if (isRecord(rollup) && typeof rollup.state === 'string')
      checks.unshift(`Checks · ${rollup.state}`);
    return [{ number: pr.number, title: pr.title, state: pr.state, checks }];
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
      result.push(line);
      i = next;
      continue;
    }
    let pos = i;
    while (pos < next) {
      const at = line.indexOf('<!--', pos - i);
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

function nodes(connection: unknown): Record<string, unknown>[] {
  return isRecord(connection) && Array.isArray(connection.nodes)
    ? connection.nodes.filter(isRecord)
    : [];
}
