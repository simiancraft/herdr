import { checking, exec } from 'herdr';
import { keepNewestMoments, readRepositoryMoment } from '../model/factory/repository-moments.ts';
import { isNonNegativeSafeInt, isRecord } from '../model/guards.ts';
import type { RepositoryActivity, RepositoryMoment } from '../model/types.ts';
import type { ExecFn } from './github.ts';

interface Source {
  machine: string | null;
  now: number;
  current: () => boolean;
  run?: ExecFn | undefined;
}

const SEARCH = `query($queryText:String!,$after:String){
 search(query:$queryText,type:ISSUE,first:100,after:$after){
 issueCount pageInfo{hasNextPage endCursor}
 nodes{
 ... on PullRequest{id mergedAt number title url repository{nameWithOwner}}
 ... on Issue{id closedAt number title url repository{nameWithOwner}}
 }
 }
}`;

/**
 * Count only complete results. Never store raw records or combine a partial page with a previous
 * read. Keep the newest moments (time, repository, number, cleaned title, GitHub address) from
 * the same pages; a node whose details cannot be read drops the list, never the counts.
 */
export async function readRepositoryActivity(
  repositories: readonly string[],
  source: Source,
): Promise<RepositoryActivity> {
  if (checking() || !source.current()) throw new Error('Activity read cancelled.');
  const days = Array.from({ length: 14 }, (_, i) => {
    const date = new Date(source.now);
    date.setHours(0, 0, 0, 0);
    date.setDate(date.getDate() - 13 + i);
    return date.getTime();
  });
  const first = days[0];
  if (first === undefined) throw new Error('Missing start day.');
  const since = new Date(first).toISOString().replace('.000Z', 'Z');
  const result: RepositoryActivity = {
    merged: days.map(() => 0),
    closed: days.map(() => 0),
    readAt: source.now,
    latest: null,
  };
  const moments: RepositoryMoment[] = [];
  let momentsDamaged = false;
  const deadline = Date.now() + 30000;
  const scopes: string[] = [];
  for (const repo of new Set(repositories.map((r) => r.toLowerCase()))) {
    if (!/^[a-z0-9-]+\/[a-z0-9._-]+$/.test(repo) || repo.length > 160)
      throw new Error('Invalid repository.');
    const term = `repo:${repo}`;
    const prev = scopes.at(-1);
    if (prev && prev.length + term.length < 185) scopes[scopes.length - 1] = `${prev} ${term}`;
    else scopes.push(term);
  }
  if (!scopes.length || scopes.length > 8) throw new Error('Repository scope unavailable.');
  for (const kind of ['merged', 'closed'] as const) {
    const seen = new Set<string>();
    for (const scope of scopes) {
      const filter = kind === 'merged' ? 'is:pr is:merged merged' : 'is:issue is:closed closed';
      const query = `${scope} ${filter}:>=${since}`;
      let cursor: string | null = null;
      const initial = seen.size;
      let expected: number | undefined;
      for (let page = 0; page < 10; page++) {
        const timeout = deadline - Date.now();
        if (!source.current() || timeout <= 0) throw new Error('Activity read interrupted.');
        const args = ['api', 'graphql', '-f', `query=${SEARCH}`, '-f', `queryText=${query}`];
        if (cursor !== null) args.push('-f', `after=${cursor}`);
        const response = await (source.run ?? exec)('gh', args, { on: source.machine, timeout });
        if (response.code !== 0 || !source.current() || Date.now() >= deadline)
          throw new Error('Activity unavailable.');
        const raw: unknown = JSON.parse(response.stdout);
        if (!isRecord(raw) || raw.errors || !isRecord(raw.data) || !isRecord(raw.data.search))
          throw new Error('Activity unavailable.');
        const { nodes, pageInfo, issueCount } = raw.data.search;
        if (
          !(isRecord(pageInfo) && Array.isArray(nodes) && isNonNegativeSafeInt(issueCount)) ||
          issueCount > 1000 ||
          (expected !== undefined && expected !== issueCount)
        )
          throw new Error('Incomplete activity.');
        expected = issueCount;
        for (const item of nodes) {
          if (!isRecord(item) || typeof item.id !== 'string' || seen.has(item.id))
            throw new Error('Incomplete activity.');
          seen.add(item.id);
          const stamp = item[kind === 'merged' ? 'mergedAt' : 'closedAt'];
          const at = typeof stamp === 'string' ? Date.parse(stamp) : NaN;
          if (!Number.isFinite(at) || at < first) throw new Error('Invalid activity time.');
          if (at > source.now) continue;
          let index = 13;
          while (index > 0 && (days[index] ?? 0) > at) index--;
          result[kind][index] = (result[kind][index] ?? 0) + 1;
          result.latest = Math.max(result.latest ?? 0, at);
          const moment = readRepositoryMoment(
            kind === 'merged' ? 'merged-pull-request' : 'closed-issue',
            item,
            at,
          );
          if (moment === null) momentsDamaged = true;
          else moments.push(moment);
        }
        if (pageInfo.hasNextPage === false && seen.size - initial === expected) break;
        if (
          pageInfo.hasNextPage !== true ||
          typeof pageInfo.endCursor !== 'string' ||
          !pageInfo.endCursor ||
          pageInfo.endCursor === cursor ||
          page === 9
        )
          throw new Error('Incomplete activity pages.');
        cursor = pageInfo.endCursor;
      }
    }
  }
  return momentsDamaged ? result : { ...result, moments: keepNewestMoments(moments) };
}
