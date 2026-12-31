import { checking, exec } from 'herdr';
import { parseBoardUrl } from '../model/board-url.ts';
import { isRecord } from '../model/guards.ts';
import type { ExecFn } from './github.ts';

export const BURNDOWN_CONFIG_FILE = 'burn-down-github-issues.config.ts';

export interface FoundBoard {
  name: string;
  url: string;
  checked: boolean;
  owner: string;
  /** Another operator's login when the title ends with `_burndown_<other>`, else null. */
  otherOperator: string | null;
}

export interface PendingSetupRepo {
  /** Full `owner/name` repository slug. */
  repository: string;
  /** Repository web URL when returned by GitHub, else null. */
  url: string | null;
}

/**
 * Cursor through memberships, open projects (with linked repositories), and non-archived
 * repositories (checking for `burn-down-github-issues.config.ts` on `HEAD`) in one GraphQL
 * query per owner without writing to GitHub.
 */
export async function discoverBoards(
  machine: string | null,
  current: () => boolean,
  run: ExecFn = exec,
) {
  const warnings: string[] = [];
  if (checking()) {
    return {
      boards: [] as FoundBoard[],
      pendingRepos: [] as PendingSetupRepo[],
      warnings,
    };
  }
  const list = new Map<string, FoundBoard>();
  const ownedBoardRepos = new Set<string>();
  const configuredRepos = new Map<string, PendingSetupRepo>();
  const owners: string[] = [];
  let login = '';

  async function readMemberships() {
    const query =
      'query($cursor:String){viewer{login organizations(first:50,after:$cursor){pageInfo{hasNextPage endCursor} nodes{login}}}}';
    let cursor: string | null = null;
    const seen = new Set<string>();
    while (current()) {
      const args = ['api', 'graphql', '-f', `query=${query}`];
      if (cursor) args.push('-f', `cursor=${cursor}`);
      const result = await run('gh', args, { on: machine, timeout: 20000 });
      if (result.code !== 0)
        throw new Error('Check the GitHub login and project permissions on this machine.');
      const raw: unknown = JSON.parse(result.stdout);
      const data = isRecord(raw) && !raw.errors && isRecord(raw.data) ? raw.data : null;
      const viewer = data?.viewer;
      const page = isRecord(viewer) ? viewer.organizations : null;
      if (
        !isRecord(viewer) ||
        typeof viewer.login !== 'string' ||
        !isRecord(page) ||
        !Array.isArray(page.nodes) ||
        !isRecord(page.pageInfo)
      )
        throw new Error('Cannot read the board list.');
      login = viewer.login.toLowerCase();
      for (const item of page.nodes) {
        if (isRecord(item) && typeof item.login === 'string') owners.push(item.login);
      }
      if (!page.pageInfo.hasNextPage) return;
      const next = page.pageInfo.endCursor;
      if (typeof next !== 'string' || !next || seen.has(next))
        throw new Error('Incomplete board list.');
      cursor = next;
      seen.add(next);
    }
  }

  async function readOwner(org: string | null) {
    let projectCursor: string | null = null;
    let repoCursor: string | null = null;
    let needProjects = true;
    let needRepos = true;
    const seenProjectCursors = new Set<string>();
    const seenRepoCursors = new Set<string>();

    while (current() && (needProjects || needRepos)) {
      const varDefs: string[] = [];
      if (org) varDefs.push('$org:String!');
      if (needProjects) varDefs.push('$projectCursor:String');
      if (needRepos) varDefs.push('$repoCursor:String');

      const fields: string[] = ['login'];
      if (needProjects) {
        fields.push(
          'projectsV2(first:50,after:$projectCursor){pageInfo{hasNextPage endCursor} nodes{title url closed repositories(first:50){nodes{nameWithOwner}}}}',
        );
      }
      if (needRepos) {
        const repoArgs = org
          ? 'first:50,after:$repoCursor,isArchived:false'
          : 'first:50,after:$repoCursor,ownerAffiliations:OWNER,isArchived:false';
        fields.push(
          `repositories(${repoArgs}){pageInfo{hasNextPage endCursor} nodes{nameWithOwner url isArchived config:object(expression:"HEAD:${BURNDOWN_CONFIG_FILE}"){__typename}}}`,
        );
      }

      const parent = org ? 'organization(login:$org)' : 'viewer';
      const query = `query(${varDefs.join(',')}){${parent}{${fields.join(' ')}}}`;
      const args = ['api', 'graphql', '-f', `query=${query}`];
      if (org) args.push('-f', `org=${org}`);
      if (needProjects && projectCursor) args.push('-f', `projectCursor=${projectCursor}`);
      if (needRepos && repoCursor) args.push('-f', `repoCursor=${repoCursor}`);

      const result = await run('gh', args, { on: machine, timeout: 20000 });
      if (result.code !== 0)
        throw new Error('Check the GitHub login and project permissions on this machine.');
      const raw: unknown = JSON.parse(result.stdout);
      const data = isRecord(raw) && !raw.errors && isRecord(raw.data) ? raw.data : null;
      const ownerNode = data?.[org ? 'organization' : 'viewer'];
      if (!isRecord(ownerNode) || typeof ownerNode.login !== 'string')
        throw new Error('Cannot read the board list.');
      if (!(org || login)) login = ownerNode.login.toLowerCase();

      if (needProjects) {
        const page = ownerNode.projectsV2;
        if (!(isRecord(page) && Array.isArray(page.nodes) && isRecord(page.pageInfo)))
          throw new Error('Cannot read the board list.');
        for (const item of page.nodes) {
          if (!isRecord(item)) continue;
          if (item.closed || typeof item.url !== 'string' || typeof item.title !== 'string')
            continue;
          const target = parseBoardUrl(item.url);
          if (!target) continue;
          const name =
            item.title
              .replace(/[\p{Cc}]/gu, ' ')
              .trim()
              .slice(0, 128) || `Project ${target.number}`;
          const operator = parseBurndownOperator(name);
          const isOwned = operator !== null && login.length > 0 && operator.toLowerCase() === login;
          const otherOperator = operator !== null && !isOwned ? operator : null;
          list.set(target.url.toLowerCase(), {
            url: target.url,
            owner: target.owner,
            name,
            checked: isOwned,
            otherOperator,
          });
          if (isOwned) {
            collectLinkedRepositories(item.repositories, ownedBoardRepos);
          }
        }
        if (page.pageInfo.hasNextPage) {
          const next = page.pageInfo.endCursor;
          if (typeof next !== 'string' || !next || seenProjectCursors.has(next))
            throw new Error('Incomplete board list.');
          projectCursor = next;
          seenProjectCursors.add(next);
        } else {
          needProjects = false;
        }
      }

      if (needRepos) {
        const repoPage = ownerNode.repositories;
        if (isRecord(repoPage) && Array.isArray(repoPage.nodes) && isRecord(repoPage.pageInfo)) {
          for (const repo of repoPage.nodes) {
            if (!isRecord(repo) || repo.isArchived === true) continue;
            if (typeof repo.nameWithOwner !== 'string' || !repo.nameWithOwner.trim()) continue;
            if (!isRecord(repo.config)) continue;
            const slug = repo.nameWithOwner.trim();
            configuredRepos.set(slug.toLowerCase(), {
              repository: slug,
              url: typeof repo.url === 'string' && repo.url.trim() ? repo.url.trim() : null,
            });
          }
          if (repoPage.pageInfo.hasNextPage) {
            const next = repoPage.pageInfo.endCursor;
            if (typeof next !== 'string' || !next || seenRepoCursors.has(next))
              throw new Error('Incomplete repository list.');
            repoCursor = next;
            seenRepoCursors.add(next);
          } else {
            needRepos = false;
          }
        } else {
          needRepos = false;
        }
      }
    }
  }

  try {
    await readMemberships();
  } catch (error) {
    if (!login) throw error;
    warnings.push('The organization list is incomplete.');
  }
  try {
    await readOwner(null);
  } catch {
    warnings.push('Personal projects could not be read.');
  }
  const denied: string[] = [];
  for (const org of new Set(owners)) {
    if (!current()) break;
    try {
      await readOwner(org);
    } catch {
      denied.push(org);
    }
  }
  if (denied.length)
    warnings.push(
      `${denied.length} organization${denied.length === 1 ? '' : 's'} could not be read (${denied.join(', ')}).`,
    );

  const pendingRepos = [...configuredRepos.entries()]
    .filter(([key]) => !ownedBoardRepos.has(key))
    .map(([, entry]) => entry)
    .sort((a, b) => a.repository.localeCompare(b.repository));

  const rank = (b: FoundBoard) => (b.checked ? 0 : b.otherOperator !== null ? 1 : 2);
  return {
    warnings,
    boards: [...list.values()].sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name)),
    pendingRepos,
  };
}

function parseBurndownOperator(boardName: string): string | null {
  const match = /_burndown_([a-z0-9-]+)$/i.exec(boardName.trim());
  return match?.[1] ?? null;
}

function collectLinkedRepositories(rawRepos: unknown, target: Set<string>): void {
  if (!(isRecord(rawRepos) && Array.isArray(rawRepos.nodes))) return;
  for (const repo of rawRepos.nodes) {
    if (!isRecord(repo) || typeof repo.nameWithOwner !== 'string') continue;
    const slug = repo.nameWithOwner.trim().toLowerCase();
    if (slug.length > 0) target.add(slug);
  }
}
