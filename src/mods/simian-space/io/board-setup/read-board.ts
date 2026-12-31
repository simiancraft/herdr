/** Reading boards back from GitHub: one board by its address, or one owner's boards by title. */

import { checking, exec } from 'herdr';
import { parseBoardUrl } from '../../model/board-url.ts';
import { isRecord } from '../../model/guards.ts';
import { extractFailureDetail } from '../../model/provisioning.ts';
import type { ExecFn } from '../github.ts';

/** One board as GitHub returned it, read by owner and number. */
export interface BoardReadBack {
  /** The board's address as GitHub returned it. */
  readonly url: string;
  readonly owner: string;
  /** The board's title, cleaned of control characters. */
  readonly name: string;
  readonly closed: boolean;
  /** `items.totalCount`: `lanes.ts` is only allowed when this is strictly `0`. */
  readonly itemCount: number;
  /** Linked repositories as `owner/name`, lowercased. */
  readonly linkedRepositories: readonly string[];
}

/** One open board whose title equals the searched title. */
export interface OwnerBoardMatch {
  readonly name: string;
  readonly url: string;
  readonly owner: string;
}

const BOARD_READ_TIMEOUT_MS = 20_000;
/** At 50 boards a page, more than 1000 boards with a similar title counts as incomplete. */
const BOARD_SEARCH_MAX_PAGES = 20;

/**
 * Reads one GitHub Projects v2 board on `machine` in ONE GraphQL query by owner and number:
 * title, address, closed state, `items.totalCount`, and linked repositories. Whether the owner
 * is an organization or a user comes from the address (`/orgs/` or `/users/`). Throws when
 * GitHub could not be read completely or `current()` turned false while waiting.
 */
export async function readBoard(
  boardUrl: string,
  machine: string | null,
  current: () => boolean,
  run: ExecFn = exec,
): Promise<BoardReadBack> {
  if (checking()) throw new Error('Unavailable during check mode.');
  const target = parseBoardUrl(boardUrl);
  if (!target) throw new Error('Invalid board address.');
  const ownerField = target.ownerType === 'org' ? 'organization' : 'user';
  const query = `query($owner:String!,$number:Int!){${ownerField}(login:$owner){projectV2(number:$number){title url closed items{totalCount} repositories(first:50){nodes{nameWithOwner}}}}}`;
  const res = await run(
    'gh',
    [
      'api',
      'graphql',
      '-f',
      `query=${query}`,
      '-f',
      `owner=${target.owner}`,
      '-F',
      `number=${target.number}`,
    ],
    { on: machine, timeout: BOARD_READ_TIMEOUT_MS },
  );
  if (!current()) throw new Error('Could not read the board from GitHub.');
  if (res.code !== 0) {
    throw new Error(
      extractFailureDetail(res.stderr, res.stdout) || 'Could not read board card count.',
    );
  }
  const raw = parseJson(res.stdout);
  const data = isRecord(raw) && !raw.errors && isRecord(raw.data) ? raw.data : null;
  const ownerNode = data?.[ownerField];
  const project = isRecord(ownerNode) ? ownerNode.projectV2 : null;
  const items = isRecord(project) ? project.items : null;
  const totalCount = isRecord(items) ? items.totalCount : null;
  if (typeof totalCount !== 'number' || !Number.isInteger(totalCount) || totalCount < 0) {
    throw new Error('Could not read board card count.');
  }
  if (
    !isRecord(project) ||
    typeof project.title !== 'string' ||
    typeof project.closed !== 'boolean'
  )
    throw new Error('Could not read the board from GitHub.');
  const returned = typeof project.url === 'string' ? parseBoardUrl(project.url) : null;
  if (!returned || returned.number !== target.number)
    throw new Error('Could not read the board from GitHub.');
  const linked: string[] = [];
  const repos = project.repositories;
  if (isRecord(repos) && Array.isArray(repos.nodes)) {
    for (const repo of repos.nodes) {
      if (!isRecord(repo) || typeof repo.nameWithOwner !== 'string') continue;
      const slug = repo.nameWithOwner.trim().toLowerCase();
      if (slug) linked.push(slug);
    }
  }
  return {
    url: returned.url,
    owner: returned.owner,
    name: cleanBoardTitle(project.title, returned.number),
    closed: project.closed,
    itemCount: totalCount,
    linkedRepositories: linked,
  };
}

/**
 * Looks for open boards titled exactly `title` (case-insensitive) at `owner` with
 * `projectsV2(first:50, query:<title>)`, following every page. `repositoryOwner` covers an
 * organization and a user in the same query, so a user owner needs no second search.
 * Returns an empty list only after GitHub answered every page; a failed, malformed, or
 * incomplete read, or `current()` turning false, throws instead.
 */
export async function findOwnerBoardsByTitle(
  owner: string,
  title: string,
  machine: string | null,
  current: () => boolean,
  run: ExecFn = exec,
): Promise<readonly OwnerBoardMatch[]> {
  if (checking()) throw new Error('Unavailable during check mode.');
  const wanted = title.trim();
  const ownerLower = owner.trim().toLowerCase();
  if (!(wanted && ownerLower)) throw new Error('Cannot read the board list.');
  const wantedLower = wanted.toLowerCase();
  const query =
    'query($owner:String!,$title:String!,$cursor:String){repositoryOwner(login:$owner){login ... on ProjectV2Owner{projectsV2(first:50,after:$cursor,query:$title){pageInfo{hasNextPage endCursor} nodes{title url closed}}}}}';
  const matches: OwnerBoardMatch[] = [];
  const seen = new Set<string>();
  let cursor: string | null = null;
  for (let page = 0; page < BOARD_SEARCH_MAX_PAGES; page += 1) {
    const args = [
      'api',
      'graphql',
      '-f',
      `query=${query}`,
      '-f',
      `owner=${owner.trim()}`,
      '-f',
      `title=${wanted}`,
    ];
    if (cursor) args.push('-f', `cursor=${cursor}`);
    const res = await run('gh', args, { on: machine, timeout: BOARD_READ_TIMEOUT_MS });
    if (!current()) throw new Error('Incomplete board list.');
    if (res.code !== 0)
      throw new Error('Check the GitHub login and project permissions on this machine.');
    const raw = parseJson(res.stdout);
    const data = isRecord(raw) && !raw.errors && isRecord(raw.data) ? raw.data : null;
    const ownerNode = data?.repositoryOwner;
    const projects = isRecord(ownerNode) ? ownerNode.projectsV2 : null;
    if (!(isRecord(projects) && Array.isArray(projects.nodes) && isRecord(projects.pageInfo)))
      throw new Error('Cannot read the board list.');
    for (const item of projects.nodes) {
      if (!isRecord(item) || item.closed !== false) continue;
      if (typeof item.title !== 'string' || typeof item.url !== 'string') continue;
      const target = parseBoardUrl(item.url);
      if (!target || target.owner.toLowerCase() !== ownerLower) continue;
      const name = cleanBoardTitle(item.title, target.number);
      if (name.toLowerCase() !== wantedLower) continue;
      matches.push({ name, url: target.url, owner: target.owner });
    }
    if (projects.pageInfo.hasNextPage !== true) return matches;
    const next = projects.pageInfo.endCursor;
    if (typeof next !== 'string' || !next || seen.has(next))
      throw new Error('Incomplete board list.');
    seen.add(next);
    cursor = next;
  }
  throw new Error('Incomplete board list.');
}

function cleanBoardTitle(title: string, number: number): string {
  return (
    title
      .replace(/[\p{Cc}]/gu, ' ')
      .trim()
      .slice(0, 128) || `Project ${number}`
  );
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}
