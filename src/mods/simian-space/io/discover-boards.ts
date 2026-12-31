import { checking, exec } from 'herdr';
import { parseBoardUrl } from '../model/board-url.ts';
import { isRecord } from '../model/guards.ts';
import type { ExecFn } from './github.ts';

export interface FoundBoard {
  name: string;
  url: string;
  checked: boolean;
}

/** Cursor through memberships and projects without writing to GitHub. */
export async function discoverBoards(
  machine: string | null,
  current: () => boolean,
  run: ExecFn = exec,
): Promise<FoundBoard[]> {
  if (checking()) return [];
  const list = new Map<string, FoundBoard>();
  const owners: string[] = [];
  let login = '';
  async function pages(org: string | null, memberships: boolean) {
    const field = memberships ? 'organizations' : 'projectsV2';
    const parent = org ? 'organization(login:$org)' : 'viewer';
    const query = `query($cursor:String${org ? ', $org:String!' : ''}){${parent}{login ${field}(first:50,after:$cursor){pageInfo{hasNextPage endCursor} nodes{${memberships ? 'login' : 'title url closed'}}}}}`;
    let cursor: string | null = null;
    const seen = new Set<string>();
    while (current()) {
      const args = ['api', 'graphql', '-f', `query=${query}`];
      if (org) args.push('-f', `org=${org}`);
      if (cursor) args.push('-f', `cursor=${cursor}`);
      const result = await run('gh', args, { on: machine, timeout: 20000 });
      if (result.code !== 0)
        throw new Error('Check the GitHub login and project permissions on this machine.');
      const raw: unknown = JSON.parse(result.stdout);
      const data = isRecord(raw) && !raw.errors && isRecord(raw.data) ? raw.data : null;
      const owner = data?.[org ? 'organization' : 'viewer'];
      const page = isRecord(owner) ? owner[field] : null;
      if (
        !isRecord(owner) ||
        typeof owner.login !== 'string' ||
        !isRecord(page) ||
        !Array.isArray(page.nodes) ||
        !isRecord(page.pageInfo)
      )
        throw new Error('Cannot read the board list.');
      if (!org) login = owner.login.toLowerCase();
      for (const item of page.nodes) {
        if (!isRecord(item)) continue;
        if (memberships) {
          if (typeof item.login === 'string') owners.push(item.login);
          continue;
        }
        if (item.closed || typeof item.url !== 'string' || typeof item.title !== 'string') continue;
        const target = parseBoardUrl(item.url);
        if (!target) continue;
        const name =
          item.title
            .replace(/[\p{Cc}]/gu, ' ')
            .trim()
            .slice(0, 128) || `Project ${target.number}`;
        list.set(target.url.toLowerCase(), {
          url: target.url,
          name,
          checked: name.toLowerCase().endsWith(`_burndown_${login}`),
        });
      }
      if (!page.pageInfo.hasNextPage) return;
      const next = page.pageInfo.endCursor;
      if (typeof next !== 'string' || !next || seen.has(next))
        throw new Error('Incomplete board list.');
      cursor = next;
      seen.add(next);
    }
  }
  await pages(null, true);
  await pages(null, false);
  for (const org of owners) await pages(org, false);
  const rank = (b: FoundBoard) => (b.checked ? 0 : /_burndown_[a-z0-9-]+$/i.test(b.name) ? 1 : 2);
  return [...list.values()].sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name));
}
