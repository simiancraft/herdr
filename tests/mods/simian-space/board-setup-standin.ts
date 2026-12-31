/** Stand-ins for the board setup tests: the skill scripts, GitHub, the register file, and the host. */

export const isSkillProbe = (args: readonly string[]) => args[2] === 'probe';
export const isBunDryRun = (args: readonly string[]) =>
  args[2] === 'bun' && args.includes('--dry-run');
export const isBunBoard = (args: readonly string[]) =>
  args[2] === 'bun' && args.some((a) => a.endsWith('/board.ts')) && !args.includes('--dry-run');
export const isBunLanes = (args: readonly string[]) =>
  args[2] === 'bun' && args.some((a) => a.endsWith('/lanes.ts'));
/** The targeted read of one board by owner and number (`readBoard`). */
export const isBoardRead = (args: readonly string[]) =>
  args.some((a) => a.includes('projectV2(number:$number)'));
/** The targeted search of one owner's boards by title (`findOwnerBoardsByTitle`). */
export const isOwnerSearch = (args: readonly string[]) =>
  args.some((a) => a.includes('repositoryOwner(login:$owner)'));
/** Any query of the full discovery (`discoverBoards`). */
export const isDiscovery = (args: readonly string[]) =>
  args.some(
    (a) =>
      a.includes('organizations(') ||
      a.includes('HEAD:burn-down-github-issues.config.ts') ||
      (a.includes('projectsV2(') && !a.includes('repositoryOwner(')),
  );

/** GitHub's answer to `readBoard` for `url`, under `organization` or `user` as the address says. */
export function boardReadAnswer(
  url: string,
  title: string,
  totalCount: number,
  options: { closed?: boolean; repositories?: readonly string[] } = {},
) {
  const ownerField = url.includes('/users/') ? 'user' : 'organization';
  return {
    code: 0,
    stderr: '',
    stdout: JSON.stringify({
      data: {
        [ownerField]: {
          projectV2: {
            title,
            url,
            closed: options.closed ?? false,
            items: { totalCount },
            repositories: {
              nodes: (options.repositories ?? []).map((nameWithOwner) => ({ nameWithOwner })),
            },
          },
        },
      },
    }),
  };
}

/** GitHub's answer to one page of `findOwnerBoardsByTitle`. */
export function ownerSearchAnswer(
  login: string,
  nodes: ReadonlyArray<{ title: string; url: string; closed?: boolean }>,
  endCursor: string | null = null,
) {
  return {
    code: 0,
    stderr: '',
    stdout: JSON.stringify({
      data: {
        repositoryOwner: {
          login,
          projectsV2: {
            nodes: nodes.map((n) => ({ title: n.title, url: n.url, closed: n.closed ?? false })),
            pageInfo: { hasNextPage: endCursor !== null, endCursor },
          },
        },
      },
    }),
  };
}

export const argValue = (args: readonly string[], key: string) =>
  args.find((a) => a.startsWith(`${key}=`))?.slice(key.length + 1) ?? null;

export function makeMemoryCache() {
  const files = new Map<string, string>();
  const deps = {
    appHome: () => '/app-home',
    checking: () => false,
    readTextFile: (path: string) => Promise.resolve(files.get(path) ?? null),
    writeTextFile: (path: string, text: string, expected: string | null) => {
      const current = files.get(path) ?? null;
      if (current !== expected) return Promise.reject(new Error('CAS conflict'));
      files.set(path, text);
      return Promise.resolve(null);
    },
  };
  return { files, deps };
}

export function makeFakeHost() {
  return {
    spawn: () => ({ cancel: () => {} }),
    notify: () => {},
  };
}
