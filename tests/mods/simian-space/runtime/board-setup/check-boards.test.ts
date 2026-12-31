import { describe, expect, test } from 'bun:test';
import {
  argValue,
  boardReadAnswer,
  isBunBoard,
  isBunDryRun,
  isDiscovery,
  isOwnerSearch,
  isSkillProbe,
  makeFakeHost,
  makeMemoryCache,
  ownerSearchAnswer,
} from '../../board-setup-standin.ts';
import { installKitStandin } from '../../kit-standin.ts';

await installKitStandin();

const { findOwnerBoardsByTitle, readBoard } = await import(
  '../../../../../src/mods/simian-space/io/board-setup/read-board.ts'
);
const { changeRepositoryRegister, readRepositoryRegister } = await import(
  '../../../../../src/mods/simian-space/io/repository-register.ts'
);
const { PROVISION_LOCK_TTL_MS } = await import(
  '../../../../../src/mods/simian-space/model/provisioning.ts'
);
const { RepoProvisioning } = await import(
  '../../../../../src/mods/simian-space/runtime/repo-provisioning.ts'
);

describe('Check boards reads only the board it needs (fakes only)', () => {
  const T0 = 1_760_000_000_000;
  const AFTER_LOCK = T0 + PROVISION_LOCK_TTL_MS + 1_000;
  type Answer = { code: number; stdout: string; stderr: string };
  const failed: Answer = { code: 1, stdout: '', stderr: 'unexpected call' };

  /** A repository in phase `creating`, locked at `T0`, with the expected title and owner. */
  async function creatingEntry(
    deps: ReturnType<typeof makeMemoryCache>['deps'],
    expectedBoardTitle: string | null,
    expectedBoardOwner: string | null,
  ) {
    let reg = await readRepositoryRegister(deps);
    reg = await changeRepositoryRegister(
      reg,
      { kind: 'add', repository: 'acme/aurora', machine: null, folder: '/work/aurora' },
      deps,
    );
    const id = reg.entries[0]?.id ?? '';
    reg = await changeRepositoryRegister(
      reg,
      {
        kind: 'acquire-lock',
        id,
        phase: 'creating',
        nowMs: T0,
        expectedBoardTitle,
        expectedBoardOwner,
      },
      deps,
    );
    const entry = reg.entries[0];
    if (!entry) throw new Error('Missing entry');
    return entry;
  }

  /** Provisioning whose every `gh` call goes to `answer` and is recorded in `calls`. */
  function checkingProvisioning(
    deps: ReturnType<typeof makeMemoryCache>['deps'],
    answer: (args: readonly string[]) => Answer,
  ) {
    const calls: string[][] = [];
    const prov = new RepoProvisioning({
      cache: deps,
      now: () => AFTER_LOCK,
      exec: (cmd, args = []) => {
        if (cmd !== 'gh') return Promise.resolve(failed);
        calls.push([...args]);
        return Promise.resolve(answer(args));
      },
    });
    return { prov, calls };
  }

  test('review #1: Check boards after timeout rejects unrelated boards and matches ONLY exact dry-run title and owner', async () => {
    const { deps } = makeMemoryCache();
    let now = 1_760_000_000_000;
    const prov = new RepoProvisioning({
      cache: deps,
      now: () => now,
      exec: (cmd, args = []) => {
        const joined = `${cmd} ${args.join(' ')}`;
        if (isSkillProbe(args)) {
          return Promise.resolve({
            code: 0,
            stdout: '/home/me/.claude/skills/burn-down-github-issues\n',
            stderr: '',
          });
        }
        if (cmd === 'sh' && joined.includes('burn-down-github-issues.config.ts')) {
          return Promise.resolve({ code: 0, stdout: '', stderr: '' });
        }
        if (isBunDryRun(args)) {
          return Promise.resolve({
            code: 0,
            stdout:
              'board aurora_burndown_demo  owner acme  repo acme/aurora  scopes project, repo\n',
            stderr: '',
          });
        }
        if (isBunBoard(args)) {
          return Promise.reject(new Error('Command timed out after 45000ms'));
        }
        if (cmd === 'gh' && isOwnerSearch(args)) {
          const owner = argValue(args, 'owner');
          return Promise.resolve(
            owner === 'other-org'
              ? ownerSearchAnswer('other-org', [
                  {
                    title: 'aurora_burndown_demo',
                    url: 'https://github.com/orgs/other-org/projects/99',
                  },
                ])
              : ownerSearchAnswer('acme', [
                  {
                    title: 'unrelated_burndown_demo',
                    url: 'https://github.com/orgs/acme/projects/77',
                  },
                ]),
          );
        }
        if (cmd === 'gh' && joined.includes('organizations(')) {
          return Promise.resolve({
            code: 0,
            stdout: JSON.stringify({
              data: {
                viewer: {
                  login: 'demo',
                  organizations: {
                    nodes: [{ login: 'acme' }, { login: 'other-org' }],
                    pageInfo: { hasNextPage: false, endCursor: null },
                  },
                },
              },
            }),
            stderr: '',
          });
        }
        if (cmd === 'gh' && args.includes('org=acme')) {
          return Promise.resolve({
            code: 0,
            stdout: JSON.stringify({
              data: {
                organization: {
                  login: 'acme',
                  projectsV2: {
                    nodes: [
                      {
                        title: 'unrelated_burndown_demo',
                        url: 'https://github.com/orgs/acme/projects/77',
                        closed: false,
                        repositories: { nodes: [] },
                      },
                    ],
                    pageInfo: { hasNextPage: false, endCursor: null },
                  },
                  repositories: { nodes: [], pageInfo: { hasNextPage: false, endCursor: null } },
                },
              },
            }),
            stderr: '',
          });
        }
        if (cmd === 'gh' && args.includes('org=other-org')) {
          return Promise.resolve({
            code: 0,
            stdout: JSON.stringify({
              data: {
                organization: {
                  login: 'other-org',
                  projectsV2: {
                    nodes: [
                      {
                        title: 'aurora_burndown_demo',
                        url: 'https://github.com/orgs/other-org/projects/99',
                        closed: false,
                        repositories: { nodes: [] },
                      },
                    ],
                    pageInfo: { hasNextPage: false, endCursor: null },
                  },
                  repositories: { nodes: [], pageInfo: { hasNextPage: false, endCursor: null } },
                },
              },
            }),
            stderr: '',
          });
        }
        return Promise.resolve({
          code: 0,
          stdout: JSON.stringify({
            data: {
              viewer: {
                login: 'demo',
                projectsV2: { nodes: [], pageInfo: { hasNextPage: false, endCursor: null } },
                repositories: { nodes: [], pageInfo: { hasNextPage: false, endCursor: null } },
              },
            },
          }),
          stderr: '',
        });
      },
    });

    const entry = await prov.addRepository({
      rawRepository: 'acme/aurora',
      machine: null,
      machineLabel: 'This machine',
      spaceFolders: [],
      hasConfigOnDefaultBranch: true,
    });
    await prov.chooseFolder(entry.id, '/work/aurora');
    await prov.prepareSetup({
      entry: prov.entries[0] ?? entry,
      machineLabel: 'This machine',
      spaceFolders: [],
    });
    await prov.runConfirmed({
      current: () => true,
      host: makeFakeHost(),
      registerBoard: () => Promise.resolve(true),
    });
    expect(prov.entries[0]?.expectedBoardTitle).toBe('aurora_burndown_demo');
    expect(prov.entries[0]?.expectedBoardOwner).toBe('acme');

    now += PROVISION_LOCK_TTL_MS + 1_000;
    const status = await prov.checkBoardsAfterTimeout({
      entry: prov.entries[0] ?? entry,
      current: () => true,
    });
    expect(status).toBe('absent');
    expect(prov.entries[0]?.boardUrl).toBeUndefined();
    expect(prov.entries[0]?.phase).toBe('added');
  });

  test('review #4: Check boards while lock is still valid says how long to wait when absent, but accepts found immediately', async () => {
    const { deps } = makeMemoryCache();
    let now = 1_760_000_000_000;
    let boardVisible = false;
    const prov = new RepoProvisioning({
      cache: deps,
      now: () => now,
      exec: (cmd, args = []) => {
        const joined = `${cmd} ${args.join(' ')}`;
        if (isSkillProbe(args)) {
          return Promise.resolve({
            code: 0,
            stdout: '/home/me/.claude/skills/burn-down-github-issues\n',
            stderr: '',
          });
        }
        if (cmd === 'sh' && joined.includes('burn-down-github-issues.config.ts')) {
          return Promise.resolve({ code: 0, stdout: '', stderr: '' });
        }
        if (isBunDryRun(args)) {
          return Promise.resolve({
            code: 0,
            stdout:
              'board aurora_burndown_demo  owner acme  repo acme/aurora  scopes project, repo\n',
            stderr: '',
          });
        }
        if (isBunBoard(args)) {
          return Promise.reject(new Error('Command timed out after 45000ms'));
        }
        if (cmd === 'gh' && isOwnerSearch(args)) {
          return Promise.resolve(
            ownerSearchAnswer(
              'acme',
              boardVisible
                ? [
                    {
                      title: 'aurora_burndown_demo',
                      url: 'https://github.com/orgs/acme/projects/55',
                    },
                  ]
                : [],
            ),
          );
        }
        if (cmd === 'gh' && joined.includes('organizations(')) {
          return Promise.resolve({
            code: 0,
            stdout: JSON.stringify({
              data: {
                viewer: {
                  login: 'demo',
                  organizations: {
                    nodes: [{ login: 'acme' }],
                    pageInfo: { hasNextPage: false, endCursor: null },
                  },
                },
              },
            }),
            stderr: '',
          });
        }
        if (cmd === 'gh' && args.includes('org=acme')) {
          return Promise.resolve({
            code: 0,
            stdout: JSON.stringify({
              data: {
                organization: {
                  login: 'acme',
                  projectsV2: {
                    nodes: boardVisible
                      ? [
                          {
                            title: 'aurora_burndown_demo',
                            url: 'https://github.com/orgs/acme/projects/55',
                            closed: false,
                            repositories: { nodes: [] },
                          },
                        ]
                      : [],
                    pageInfo: { hasNextPage: false, endCursor: null },
                  },
                  repositories: { nodes: [], pageInfo: { hasNextPage: false, endCursor: null } },
                },
              },
            }),
            stderr: '',
          });
        }
        return Promise.resolve({
          code: 0,
          stdout: JSON.stringify({
            data: {
              viewer: {
                login: 'demo',
                projectsV2: { nodes: [], pageInfo: { hasNextPage: false, endCursor: null } },
                repositories: { nodes: [], pageInfo: { hasNextPage: false, endCursor: null } },
              },
            },
          }),
          stderr: '',
        });
      },
    });

    const entry = await prov.addRepository({
      rawRepository: 'acme/aurora',
      machine: null,
      machineLabel: 'This machine',
      spaceFolders: [],
      hasConfigOnDefaultBranch: true,
    });
    await prov.chooseFolder(entry.id, '/work/aurora');
    await prov.prepareSetup({
      entry: prov.entries[0] ?? entry,
      machineLabel: 'This machine',
      spaceFolders: [],
    });
    await prov.runConfirmed({
      current: () => true,
      host: makeFakeHost(),
      registerBoard: () => Promise.resolve(true),
    });

    now += 20_000;
    const early = await prov.checkBoardsAfterTimeout({
      entry: prov.entries[0] ?? entry,
      current: () => true,
    });
    expect(early).toBe('waiting');
    expect(prov.entries[0]?.phase).toBe('creating');
    expect(prov.entries[0]?.lockedAtMs).not.toBeNull();
    expect(prov.stopByRepo.get(entry.id)?.kind).toBe('lock-active');
    expect(prov.stopByRepo.get(entry.id)?.nextStep).toContain('2m 10s');

    boardVisible = true;
    const foundEarly = await prov.checkBoardsAfterTimeout({
      entry: prov.entries[0] ?? entry,
      current: () => true,
    });
    expect(foundEarly).toBe('found');
    expect(prov.entries[0]?.phase).toBe('lanes-missing');
    expect(prov.entries[0]?.lockedAtMs).toBeNull();
  });

  test('Check boards with fewer than 50 similar titles asks GitHub once and says so on the card while it reads', async () => {
    const { deps } = makeMemoryCache();
    const entry = await creatingEntry(deps, 'aurora_burndown_demo', 'acme');
    const checkingDuringRead: boolean[] = [];
    const { prov, calls } = checkingProvisioning(deps, (args) => {
      checkingDuringRead.push(prov.isCheckingGitHub(entry.id));
      return isOwnerSearch(args)
        ? ownerSearchAnswer('acme', [
            { title: 'aurora_burndown_demo_old', url: 'https://github.com/orgs/acme/projects/3' },
            { title: 'Aurora_Burndown_Demo', url: 'https://github.com/orgs/acme/projects/42' },
            { title: 'aurora_burndown_demo2', url: 'https://github.com/orgs/acme/projects/7' },
          ])
        : failed;
    });
    let notified = 0;
    const status = await prov.checkBoardsAfterTimeout({
      entry,
      current: () => true,
      notify: () => {
        notified += 1;
      },
    });
    expect(status).toBe('found');
    expect(calls).toHaveLength(1);
    const [only] = calls;
    expect(only && isOwnerSearch(only)).toBe(true);
    expect(only?.some((a) => a.includes('projectsV2(first:50,after:$cursor,query:$title)'))).toBe(
      true,
    );
    expect(only && argValue(only, 'owner')).toBe('acme');
    expect(only && argValue(only, 'title')).toBe('aurora_burndown_demo');
    expect(only && argValue(only, 'cursor')).toBeNull();
    expect(checkingDuringRead).toEqual([true]);
    expect(prov.isCheckingGitHub(entry.id)).toBe(false);
    expect(notified).toBeGreaterThanOrEqual(2);
    expect(prov.entries[0]?.phase).toBe('lanes-missing');
    expect(prov.entries[0]?.boardUrl).toBe('https://github.com/orgs/acme/projects/42');
    expect(prov.entries[0]?.lockedAtMs).toBeNull();
  });

  test('Check boards follows a second page of matches', async () => {
    const { deps } = makeMemoryCache();
    const entry = await creatingEntry(deps, 'aurora_burndown_demo', 'acme');
    const { prov, calls } = checkingProvisioning(deps, (args) => {
      if (!isOwnerSearch(args)) return failed;
      return argValue(args, 'cursor') === 'page-2'
        ? ownerSearchAnswer('acme', [
            { title: 'aurora_burndown_demo', url: 'https://github.com/orgs/acme/projects/88' },
          ])
        : ownerSearchAnswer(
            'acme',
            [{ title: 'aurora_burndown_demo_old', url: 'https://github.com/orgs/acme/projects/3' }],
            'page-2',
          );
    });
    expect(await prov.checkBoardsAfterTimeout({ entry, current: () => true })).toBe('found');
    expect(calls).toHaveLength(2);
    expect(calls[0] && argValue(calls[0], 'cursor')).toBeNull();
    expect(calls[1] && argValue(calls[1], 'cursor')).toBe('page-2');
    expect(prov.entries[0]?.boardUrl).toBe('https://github.com/orgs/acme/projects/88');
  });

  test('Check boards does not take a similar title or a closed board for the expected one', async () => {
    for (const nodes of [
      [
        { title: 'aurora_burndown_demo2', url: 'https://github.com/orgs/acme/projects/7' },
        { title: 'aurora_burndown_dem', url: 'https://github.com/orgs/acme/projects/8' },
        { title: 'old aurora_burndown_demo', url: 'https://github.com/orgs/acme/projects/9' },
      ],
      [
        {
          title: 'aurora_burndown_demo',
          url: 'https://github.com/orgs/acme/projects/42',
          closed: true,
        },
      ],
    ]) {
      const { deps } = makeMemoryCache();
      const entry = await creatingEntry(deps, 'aurora_burndown_demo', 'acme');
      const { prov, calls } = checkingProvisioning(deps, (args) =>
        isOwnerSearch(args) ? ownerSearchAnswer('acme', nodes) : failed,
      );
      expect(await prov.checkBoardsAfterTimeout({ entry, current: () => true })).toBe('absent');
      expect(calls).toHaveLength(1);
      expect(prov.entries[0]?.phase).toBe('added');
      expect(prov.entries[0]?.boardUrl).toBeUndefined();
    }
  });

  test('a failed or incomplete Check boards read keeps the creating lock and its error text', async () => {
    const cases: Array<{ answer: (args: readonly string[]) => Answer; error: string }> = [
      {
        answer: () => ({ code: 1, stdout: '', stderr: 'HTTP 502' }),
        error: 'Check the GitHub login and project permissions on this machine.',
      },
      {
        answer: () => ({ code: 0, stdout: JSON.stringify({ data: null }), stderr: '' }),
        error: 'Cannot read the board list.',
      },
      {
        answer: () => ({
          code: 0,
          stdout: JSON.stringify({ data: { repositoryOwner: null } }),
          stderr: '',
        }),
        error: 'Cannot read the board list.',
      },
      {
        answer: () => ({
          code: 0,
          stdout: JSON.stringify({
            data: {
              repositoryOwner: {
                login: 'acme',
                projectsV2: { nodes: [], pageInfo: { hasNextPage: true, endCursor: null } },
              },
            },
          }),
          stderr: '',
        }),
        error: 'Incomplete board list.',
      },
    ];
    for (const { answer, error } of cases) {
      const { deps } = makeMemoryCache();
      const entry = await creatingEntry(deps, 'aurora_burndown_demo', 'acme');
      const { prov } = checkingProvisioning(deps, answer);
      await expect(prov.checkBoardsAfterTimeout({ entry, current: () => true })).rejects.toThrow(
        error,
      );
      const kept = (await readRepositoryRegister(deps)).entries[0];
      expect(kept?.phase).toBe('creating');
      expect(kept?.lockedAtMs).toBe(T0);
      expect(kept?.expectedBoardTitle).toBe('aurora_burndown_demo');
      expect(prov.isCheckingGitHub(entry.id)).toBe(false);
    }

    // Leaving while GitHub answers counts as an incomplete read, not as "no board".
    const { deps } = makeMemoryCache();
    const entry = await creatingEntry(deps, 'aurora_burndown_demo', 'acme');
    let live = true;
    const { prov } = checkingProvisioning(deps, () => {
      live = false;
      return ownerSearchAnswer('acme', []);
    });
    await expect(prov.checkBoardsAfterTimeout({ entry, current: () => live })).rejects.toThrow(
      'Incomplete board list.',
    );
    expect((await readRepositoryRegister(deps)).entries[0]?.lockedAtMs).toBe(T0);
  });

  test('a user owner is searched by the same single query, and a /users/ board is read under user', async () => {
    const { deps } = makeMemoryCache();
    const entry = await creatingEntry(deps, 'aurora_burndown_demo', 'demo');
    const { prov, calls } = checkingProvisioning(deps, (args) =>
      isOwnerSearch(args)
        ? ownerSearchAnswer('demo', [
            { title: 'aurora_burndown_demo', url: 'https://github.com/users/demo/projects/3' },
          ])
        : failed,
    );
    expect(await prov.checkBoardsAfterTimeout({ entry, current: () => true })).toBe('found');
    expect(calls).toHaveLength(1);
    expect(prov.entries[0]?.boardUrl).toBe('https://github.com/users/demo/projects/3');

    const direct = await findOwnerBoardsByTitle(
      'demo',
      'AURORA_BURNDOWN_DEMO',
      null,
      () => true,
      () =>
        Promise.resolve(
          ownerSearchAnswer('demo', [
            { title: 'aurora_burndown_demo', url: 'https://github.com/users/demo/projects/3' },
          ]),
        ),
    );
    expect(direct.map((b) => b.url)).toEqual(['https://github.com/users/demo/projects/3']);

    const seen: string[][] = [];
    const board = await readBoard(
      'https://github.com/users/demo/projects/3',
      null,
      () => true,
      (_cmd, args = []) => {
        seen.push([...args]);
        return Promise.resolve(
          boardReadAnswer('https://github.com/users/demo/projects/3', 'aurora_burndown_demo', 2, {
            repositories: ['demo/aurora'],
          }),
        );
      },
    );
    expect(seen).toHaveLength(1);
    expect(seen[0]?.some((a) => a.includes('user(login:$owner)'))).toBe(true);
    expect(board).toEqual({
      url: 'https://github.com/users/demo/projects/3',
      owner: 'demo',
      name: 'aurora_burndown_demo',
      closed: false,
      itemCount: 2,
      linkedRepositories: ['demo/aurora'],
    });
  });

  test('an entry without a recorded owner still falls back to the full discovery', async () => {
    const { deps } = makeMemoryCache();
    const entry = await creatingEntry(deps, 'aurora_burndown_demo', null);
    const { prov, calls } = checkingProvisioning(deps, (args) => {
      const query = args.join(' ');
      if (query.includes('organizations(')) {
        return {
          code: 0,
          stderr: '',
          stdout: JSON.stringify({
            data: {
              viewer: {
                login: 'demo',
                organizations: {
                  nodes: [{ login: 'acme' }],
                  pageInfo: { hasNextPage: false, endCursor: null },
                },
              },
            },
          }),
        };
      }
      const org = argValue(args, 'org');
      return {
        code: 0,
        stderr: '',
        stdout: JSON.stringify({
          data: {
            [org ? 'organization' : 'viewer']: {
              login: org ?? 'demo',
              projectsV2: {
                nodes: org
                  ? [
                      {
                        title: 'aurora_burndown_demo',
                        url: 'https://github.com/orgs/acme/projects/42',
                        closed: false,
                        repositories: { nodes: [] },
                      },
                    ]
                  : [],
                pageInfo: { hasNextPage: false, endCursor: null },
              },
              repositories: { nodes: [], pageInfo: { hasNextPage: false, endCursor: null } },
            },
          },
        }),
      };
    });
    expect(await prov.checkBoardsAfterTimeout({ entry, current: () => true })).toBe('found');
    expect(calls.filter(isDiscovery).length).toBeGreaterThan(0);
    expect(calls.filter(isOwnerSearch)).toHaveLength(0);
    expect(prov.entries[0]?.boardUrl).toBe('https://github.com/orgs/acme/projects/42');
  });
});
