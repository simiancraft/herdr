import { describe, expect, test } from 'bun:test';
import { execFileSync } from 'node:child_process';
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { cleanGitEnv } from '../../../../scripts/private.ts';
import { herdrMock, installKitStandin, makeFakeContext } from '../kit-standin.ts';

await installKitStandin();

const { discoverBoards } = await import('../../../../src/mods/simian-space/io/discover-boards.ts');
const {
  findMatchingCheckouts,
  findOwnerBoardsByTitle,
  findSkillDir,
  readBoard,
  runBoardCreate,
  runBoardDryRun,
  runLanesSetup,
  verifyRemoteCheckoutPath,
  verifySkillDirPath,
} = await import('../../../../src/mods/simian-space/io/provision-board.ts');
const { changeRepositoryRegister, getSkillDirForMachine, readRepositoryRegister } = await import(
  '../../../../src/mods/simian-space/io/repository-register.ts'
);
const { describeProvisionStop, extractFailureDetail, PROVISION_LOCK_TTL_MS } = await import(
  '../../../../src/mods/simian-space/model/provisioning.ts'
);
const { FactorySettings } = await import(
  '../../../../src/mods/simian-space/runtime/factory-settings.ts'
);
const { LiveFactories } = await import(
  '../../../../src/mods/simian-space/runtime/live-factories.ts'
);
const { RepoProvisioning } = await import(
  '../../../../src/mods/simian-space/runtime/repo-provisioning.ts'
);

const isSkillProbe = (args: readonly string[]) => args[2] === 'probe';
const isBunDryRun = (args: readonly string[]) => args[2] === 'bun' && args.includes('--dry-run');
const isBunBoard = (args: readonly string[]) =>
  args[2] === 'bun' && args.some((a) => a.endsWith('/board.ts')) && !args.includes('--dry-run');
const isBunLanes = (args: readonly string[]) =>
  args[2] === 'bun' && args.some((a) => a.endsWith('/lanes.ts'));
/** The targeted read of one board by owner and number (`readBoard`). */
const isBoardRead = (args: readonly string[]) =>
  args.some((a) => a.includes('projectV2(number:$number)'));
/** The targeted search of one owner's boards by title (`findOwnerBoardsByTitle`). */
const isOwnerSearch = (args: readonly string[]) =>
  args.some((a) => a.includes('repositoryOwner(login:$owner)'));
/** Any query of the full discovery (`discoverBoards`). */
const isDiscovery = (args: readonly string[]) =>
  args.some(
    (a) =>
      a.includes('organizations(') ||
      a.includes('HEAD:burn-down-github-issues.config.ts') ||
      (a.includes('projectsV2(') && !a.includes('repositoryOwner(')),
  );

/** GitHub's answer to `readBoard` for `url`, under `organization` or `user` as the address says. */
function boardReadAnswer(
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
function ownerSearchAnswer(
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

const argValue = (args: readonly string[], key: string) =>
  args.find((a) => a.startsWith(`${key}=`))?.slice(key.length + 1) ?? null;

function makeMemoryCache() {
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

function makeFakeHost() {
  return {
    spawn: () => ({ cancel: () => {} }),
    notify: () => {},
  };
}

describe('io/discover-boards, repository-register, and RepoProvisioning (fakes only)', () => {
  test('discoverBoards reads projects, linked repos, and HEAD config in one query per owner and marks other operators', async () => {
    const ownerQueries: string[] = [];
    const res = await discoverBoards(
      null,
      () => true,
      (_cmd, args = []) => {
        const query = args.join(' ');
        const org = args.find((a) => a.startsWith('org='))?.slice(4) ?? null;
        if (query.includes('organizations(')) {
          return Promise.resolve({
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
          });
        }
        ownerQueries.push(org ?? 'viewer');
        expect(query).toContain('HEAD:burn-down-github-issues.config.ts');
        expect(query).not.toContain('mutation');
        if (!org) {
          return Promise.resolve({
            code: 0,
            stderr: '',
            stdout: JSON.stringify({
              data: {
                viewer: {
                  login: 'operator',
                  projectsV2: {
                    nodes: [
                      {
                        title: 'custom_burndown_demo',
                        url: 'https://github.com/users/demo/projects/1',
                        closed: false,
                        repositories: { nodes: [{ nameWithOwner: 'acme/platform-core' }] },
                      },
                      {
                        title: 'unlinked-repo_burndown_demo',
                        url: 'https://github.com/users/demo/projects/2',
                        closed: false,
                        repositories: { nodes: [] },
                      },
                    ],
                    pageInfo: { hasNextPage: false, endCursor: null },
                  },
                  repositories: {
                    nodes: [
                      {
                        nameWithOwner: 'demo/unlinked-repo',
                        url: 'https://github.com/demo/unlinked-repo',
                        isArchived: false,
                        config: { __typename: 'Blob' },
                      },
                    ],
                    pageInfo: { hasNextPage: false, endCursor: null },
                  },
                },
              },
            }),
          });
        }
        return Promise.resolve({
          code: 0,
          stderr: '',
          stdout: JSON.stringify({
            data: {
              organization: {
                login: 'acme',
                projectsV2: {
                  nodes: [
                    {
                      title: 'aurora_burndown_coworker',
                      url: 'https://github.com/orgs/acme/projects/5',
                      closed: false,
                      repositories: { nodes: [{ nameWithOwner: 'acme/aurora' }] },
                    },
                  ],
                  pageInfo: { hasNextPage: false, endCursor: null },
                },
                repositories: {
                  nodes: [
                    {
                      nameWithOwner: 'acme/platform-core',
                      url: 'https://github.com/acme/platform-core',
                      isArchived: false,
                      config: { __typename: 'Blob' },
                    },
                    {
                      nameWithOwner: 'acme/aurora',
                      url: 'https://github.com/acme/aurora',
                      isArchived: false,
                      config: { __typename: 'Blob' },
                    },
                  ],
                  pageInfo: { hasNextPage: false, endCursor: null },
                },
              },
            },
          }),
        });
      },
    );

    expect(ownerQueries).toEqual(['viewer', 'acme']);
    expect(res.boards.map((b) => [b.name, b.checked, b.otherOperator])).toEqual([
      ['custom_burndown_demo', true, null],
      ['unlinked-repo_burndown_demo', true, null],
      ['aurora_burndown_coworker', false, 'coworker'],
    ]);
    expect(res.pendingRepos.map((r) => r.repository)).toEqual([
      'acme/aurora',
      'demo/unlinked-repo',
    ]);
  });

  test('repository-register stores entries and per-machine skillDirs separately from factories.json with CAS locks', async () => {
    const { files, deps } = makeMemoryCache();
    let reg = await readRepositoryRegister(deps);
    expect(reg.entries).toEqual([]);
    reg = await changeRepositoryRegister(
      reg,
      { kind: 'set-skill-dir', machine: null, path: '/skills/local' },
      deps,
    );
    reg = await changeRepositoryRegister(
      reg,
      { kind: 'set-skill-dir', machine: 'node-b', path: '/skills/remote' },
      deps,
    );
    expect(getSkillDirForMachine(reg, null)).toBe('/skills/local');
    expect(getSkillDirForMachine(reg, 'node-b')).toBe('/skills/remote');

    reg = await changeRepositoryRegister(
      reg,
      {
        kind: 'add',
        repository: 'acme/aurora',
        machine: null,
        folder: '/work/aurora',
        hasConfigOnDefaultBranch: true,
      },
      deps,
    );
    expect(files.has('/app-home/data/simian-space/repositories.json')).toBe(true);
    expect(files.has('/app-home/data/simian-space/factories.json')).toBe(false);
    const id = reg.entries[0]?.id ?? '';
    const t0 = 1_760_000_000_000;
    reg = await changeRepositoryRegister(
      reg,
      { kind: 'acquire-lock', id, phase: 'creating', nowMs: t0 },
      deps,
    );
    // Active lock blocks a second acquisition.
    await expect(
      changeRepositoryRegister(
        reg,
        { kind: 'acquire-lock', id, phase: 'creating', nowMs: t0 + 1000 },
        deps,
      ),
    ).rejects.toThrow('already running');
    // Expired lock counts as broken and allows recovery.
    reg = await changeRepositoryRegister(
      reg,
      { kind: 'acquire-lock', id, phase: 'creating', nowMs: t0 + PROVISION_LOCK_TTL_MS },
      deps,
    );
    expect(reg.entries[0]?.lockedAtMs).toBe(t0 + PROVISION_LOCK_TTL_MS);
  });

  test('nothing writes before Confirm; confirmed happy path persists phases, checks items.totalCount === 0 before lanes.ts, reads back, and registers', async () => {
    const { files, deps } = makeMemoryCache();
    const trace: string[] = [];
    const phasesWritten: string[] = [];
    const wrappedDeps = {
      ...deps,
      writeTextFile: (path: string, text: string, expected: string | null) => {
        if (path.endsWith('repositories.json')) {
          const parsed = JSON.parse(text) as {
            entries: Array<{ phase: string; lockedAtMs: number | null }>;
          };
          phasesWritten.push(
            parsed.entries
              .map((e) => `${e.phase}:${e.lockedAtMs !== null ? 'locked' : 'free'}`)
              .join(','),
          );
        }
        return deps.writeTextFile(path, text, expected);
      },
    };

    let createdOnServer = false;
    const prov = new RepoProvisioning({
      cache: wrappedDeps,
      now: () => 1_760_000_000_000,
      exec: (cmd, args = []) => {
        const joined = `${cmd} ${args.join(' ')}`;
        trace.push(joined);
        if (args[2] === 'scan-main') {
          return Promise.resolve({
            code: 0,
            stdout: '/work/aurora\thttps://github.com/acme/aurora.git\n',
            stderr: '',
          });
        }
        if (args[2] === 'scan-worktree') {
          return Promise.resolve({ code: 0, stdout: '', stderr: '' });
        }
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
            stdout: createdOnServer
              ? 'board aurora_burndown_operator  owner acme  repo acme/aurora  scopes project, repo\n  exists: #19 https://github.com/orgs/acme/projects/19\n'
              : "board aurora_burndown_operator  owner acme  repo acme/aurora  scopes project, repo\n  DRY RUN  would create project 'aurora_burndown_operator' under acme and link it to acme/aurora\n",
            stderr: '',
          });
        }
        if (isBunBoard(args)) {
          createdOnServer = true;
          return Promise.resolve({
            code: 0,
            stdout: [
              'board aurora_burndown_operator  owner acme  repo acme/aurora  scopes project, repo',
              '  created: #19 https://github.com/orgs/acme/projects/19',
              '  linked to acme/aurora',
              "  verified: #19 'aurora_burndown_operator' PVT_19 https://github.com/orgs/acme/projects/19",
            ].join('\n'),
            stderr: '',
          });
        }
        if (isBunLanes(args)) {
          return Promise.resolve({
            code: 0,
            stdout: 'lanes on aurora_burndown_operator #19\n',
            stderr: '',
          });
        }
        if (cmd === 'gh' && isBoardRead(args)) {
          return Promise.resolve(
            boardReadAnswer(
              'https://github.com/orgs/acme/projects/19',
              'aurora_burndown_operator',
              0,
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
                    nodes: [
                      {
                        title: 'aurora_burndown_operator',
                        url: 'https://github.com/orgs/acme/projects/19',
                        closed: false,
                        repositories: { nodes: [{ nameWithOwner: 'acme/aurora' }] },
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
      spaceFolders: ['/work/aurora'],
      hasConfigOnDefaultBranch: true,
    });
    expect(entry.folder).toBe('/work/aurora');

    // Dry run prepares confirm dialog without running board.ts (without --dry-run) or lanes.ts.
    const ready = await prov.prepareSetup({
      entry,
      machineLabel: 'This machine',
      spaceFolders: ['/work/aurora'],
    });
    expect(ready).toBe(true);
    expect(prov.confirm?.dryRun.title).toBe('aurora_burndown_operator');
    expect(
      trace.some(
        (c) => c.includes('exec bun') && c.includes('/board.ts') && !c.includes('--dry-run'),
      ),
    ).toBe(false);
    expect(trace.some((c) => c.includes('exec bun') && c.includes('/lanes.ts'))).toBe(false);

    // Confirm runs board.ts -> persists lanes-missing -> checks totalCount === 0 -> dry-run exists -> board.ts pointer sync -> lanes.ts -> discovery -> register -> remove.
    const registered: Array<{ name: string; url: string; machine: string | null }> = [];
    const ok = await prov.runConfirmed({
      current: () => true,
      host: makeFakeHost(),
      registerBoard: (board) => {
        registered.push(board);
        return Promise.resolve(true);
      },
    });
    expect(ok).toBe(true);
    expect(registered.map(({ name, url, machine }) => ({ name, url, machine }))).toEqual([
      {
        name: 'aurora',
        url: 'https://github.com/orgs/acme/projects/19',
        machine: null,
      },
    ]);
    expect(prov.entries).toHaveLength(0);
    // Phase written BEFORE board.ts (`creating:locked`), then IMMEDIATELY after (`lanes-missing:locked`), then removed (`""`).
    expect(phasesWritten).toContain('creating:locked');
    expect(phasesWritten).toContain('lanes-missing:locked');
    const boardIdx = trace.findIndex(
      (c) => c.includes('exec bun') && c.includes('/board.ts') && !c.includes('--dry-run'),
    );
    const countIdx = trace.findIndex((c) => c.includes('items{totalCount}'));
    const pointerDryIdx = trace.findIndex(
      (c, i) => i > countIdx && c.includes('exec bun') && c.includes('--dry-run'),
    );
    const pointerSyncIdx = trace.findIndex(
      (c, i) =>
        i > pointerDryIdx &&
        c.includes('exec bun') &&
        c.includes('/board.ts') &&
        !c.includes('--dry-run'),
    );
    const lanesIdx = trace.findIndex((c) => c.includes('exec bun') && c.includes('/lanes.ts'));
    expect(boardIdx).toBeGreaterThan(-1);
    expect(countIdx).toBeGreaterThan(boardIdx);
    expect(pointerDryIdx).toBeGreaterThan(countIdx);
    expect(pointerSyncIdx).toBeGreaterThan(pointerDryIdx);
    expect(lanesIdx).toBeGreaterThan(pointerSyncIdx);
    expect(files.get('/app-home/data/simian-space/repositories.json')).toContain('"entries":[]');
  });

  test('never runs lanes.ts when board already has cards (items.totalCount > 0) or when dry-run saw exists:', async () => {
    const { deps } = makeMemoryCache();
    let lanesRan = false;
    let boardWriteRan = false;

    const prov = new RepoProvisioning({
      cache: deps,
      now: () => 1_760_000_000_000,
      exec: (cmd, args = []) => {
        const joined = `${cmd} ${args.join(' ')}`;
        if (isSkillProbe(args)) {
          return Promise.resolve({ code: 0, stdout: '/skills/bd\n', stderr: '' });
        }
        if (cmd === 'sh' && joined.includes('burn-down-github-issues.config.ts')) {
          return Promise.resolve({ code: 0, stdout: '', stderr: '' });
        }
        if (isBunDryRun(args)) {
          return Promise.resolve({
            code: 0,
            stdout: [
              'board aurora_burndown_operator  owner acme  repo acme/aurora  scopes project, repo',
              '  exists: #19 https://github.com/orgs/acme/projects/19',
            ].join('\n'),
            stderr: '',
          });
        }
        if (isBunBoard(args)) {
          boardWriteRan = true;
          return Promise.resolve({ code: 0, stdout: '', stderr: '' });
        }
        if (isBunLanes(args)) {
          lanesRan = true;
          return Promise.resolve({ code: 0, stdout: '', stderr: '' });
        }
        if (cmd === 'gh' && isBoardRead(args)) {
          return Promise.resolve(
            boardReadAnswer(
              'https://github.com/orgs/acme/projects/19',
              'aurora_burndown_operator',
              5,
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
                    nodes: [
                      {
                        title: 'aurora_burndown_operator',
                        url: 'https://github.com/orgs/acme/projects/19',
                        closed: false,
                        repositories: { nodes: [{ nameWithOwner: 'acme/aurora' }] },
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

    // Case A: Finish setup on lanes-missing when board has 5 cards -> refuses lanes.ts, stops with board-has-cards.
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
        kind: 'release-lock',
        id,
        phase: 'lanes-missing',
        boardUrl: 'https://github.com/orgs/acme/projects/19',
        boardTitle: 'aurora_burndown_operator',
      },
      deps,
    );
    prov.register = reg;
    const finishEntry = reg.entries[0];
    if (!finishEntry) throw new Error('Missing entry');

    const finishOk = await prov.finishSetup({
      entry: finishEntry,
      machineLabel: 'This machine',
      spaceFolders: [],
      current: () => true,
      host: makeFakeHost(),
      registerBoard: () => Promise.resolve(true),
    });
    expect(finishOk).toBe(false);
    expect(lanesRan).toBe(false);
    expect(prov.stopByRepo.get(id)?.kind).toBe('board-has-cards');

    // Case B: Existing board (`exists:` in dry-run) -> Confirm registers directly without board.ts or lanes.ts.
    await prov.removeRepository(id);
    const entry2 = await prov.addRepository({
      rawRepository: 'acme/aurora',
      machine: null,
      spaceFolders: [],
    });
    await prov.chooseFolder(entry2.id, '/work/aurora');
    const refreshed2 = prov.entries[0];
    if (!refreshed2) throw new Error('Missing entry2');
    const ready2 = await prov.prepareSetup({
      entry: refreshed2,
      machineLabel: 'This machine',
      spaceFolders: [],
    });
    expect(ready2).toBe(true);
    expect(prov.confirm?.dryRun.exists?.number).toBe(19);
    const added: string[] = [];
    const ok2 = await prov.runConfirmed({
      current: () => true,
      host: makeFakeHost(),
      registerBoard: (b) => {
        added.push(b.url);
        return Promise.resolve(true);
      },
    });
    expect(ok2).toBe(true);
    expect(added).toEqual(['https://github.com/orgs/acme/projects/19']);
    expect(boardWriteRan).toBe(false);
    expect(lanesRan).toBe(false);
  });

  test('timeout leaves creating lock and blocks retry until Check boards runs; checkout-behind never pulls', async () => {
    const { deps } = makeMemoryCache();
    let now = 1_760_000_000_000;
    const gitCommands: string[] = [];
    const prov = new RepoProvisioning({
      cache: deps,
      now: () => now,
      exec: (cmd, args = []) => {
        const joined = `${cmd} ${args.join(' ')}`;
        if (cmd === 'git') gitCommands.push(joined);
        if (cmd === 'sh' && joined.includes('board.ts')) {
          return Promise.resolve({ code: 0, stdout: '/skills/bd\n', stderr: '' });
        }
        if (cmd === 'sh' && joined.includes('burn-down-github-issues.config.ts')) {
          return Promise.resolve({ code: 1, stdout: '', stderr: '' });
        }
        if (cmd === 'gh' && joined.includes('organizations(')) {
          return Promise.resolve({
            code: 0,
            stdout: JSON.stringify({
              data: {
                viewer: {
                  login: 'demo',
                  organizations: { nodes: [], pageInfo: { hasNextPage: false, endCursor: null } },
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

    // Checkout missing config when default branch has it -> checkout-behind, never runs git pull.
    const behind = await prov.addRepository({
      rawRepository: 'acme/behind',
      machine: null,
      spaceFolders: [],
      hasConfigOnDefaultBranch: true,
    });
    await prov.chooseFolder(behind.id, '/work/behind');
    const behindEntry = prov.entries[0];
    if (!behindEntry) throw new Error('Missing behind entry');
    const behindOk = await prov.prepareSetup({
      entry: behindEntry,
      machineLabel: 'This machine',
      spaceFolders: [],
    });
    expect(behindOk).toBe(false);
    expect(prov.stopByRepo.get(behindEntry.id)?.kind).toBe('checkout-behind');
    expect(gitCommands.some((c) => c.includes('pull'))).toBe(false);

    // Broken `creating` lock -> prepareSetup stops as timeout until checkBoardsAfterTimeout runs.
    const reg = await changeRepositoryRegister(
      prov.register ?? (await readRepositoryRegister(deps)),
      { kind: 'acquire-lock', id: behindEntry.id, phase: 'creating', nowMs: now },
      deps,
    );
    prov.register = reg;
    now += PROVISION_LOCK_TTL_MS + 1000;
    const lockedEntry = prov.entries[0];
    if (!lockedEntry) throw new Error('Missing locked entry');
    expect(
      await prov.prepareSetup({
        entry: lockedEntry,
        machineLabel: 'This machine',
        spaceFolders: [],
      }),
    ).toBe(false);
    expect(prov.stopByRepo.get(lockedEntry.id)?.kind).toBe('timeout');

    const checkResult = await prov.checkBoardsAfterTimeout({
      entry: lockedEntry,
      current: () => true,
    });
    expect(checkResult).toBe('absent');
    expect(prov.entries[0]?.phase).toBe('added');
    expect(prov.entries[0]?.lockedAtMs).toBeNull();
  });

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

  test('review #2: any non-timeout failure after real board.ts keeps phase creating and requires Check boards', async () => {
    const { deps } = makeMemoryCache();
    let boardCreatedOnServer = false;
    const prov = new RepoProvisioning({
      cache: deps,
      now: () => 1_760_000_000_000,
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
          boardCreatedOnServer = true;
          return Promise.resolve({
            code: 1,
            stdout: '',
            stderr: 'ECONNRESET after createProjectV2 while writing runs/board.json\n',
          });
        }
        if (cmd === 'gh' && isOwnerSearch(args)) {
          return Promise.resolve(
            ownerSearchAnswer(
              'acme',
              boardCreatedOnServer
                ? [
                    {
                      title: 'aurora_burndown_demo',
                      url: 'https://github.com/orgs/acme/projects/42',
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
                    nodes: boardCreatedOnServer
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
      spaceFolders: [],
      hasConfigOnDefaultBranch: true,
    });
    await prov.chooseFolder(entry.id, '/work/aurora');
    await prov.prepareSetup({
      entry: prov.entries[0] ?? entry,
      machineLabel: 'This machine',
      spaceFolders: [],
    });
    const ok = await prov.runConfirmed({
      current: () => true,
      host: makeFakeHost(),
      registerBoard: () => Promise.resolve(true),
    });
    expect(ok).toBe(false);
    expect(prov.entries[0]?.phase).toBe('creating');
    expect(prov.entries[0]?.expectedBoardTitle).toBe('aurora_burndown_demo');
    expect(prov.stopByRepo.get(entry.id)?.kind).toBe('create-uncertain');
    expect(
      await prov.prepareSetup({
        entry: prov.entries[0] ?? entry,
        machineLabel: 'This machine',
        spaceFolders: [],
      }),
    ).toBe(false);
    const checked = await prov.checkBoardsAfterTimeout({
      entry: prov.entries[0] ?? entry,
      current: () => true,
    });
    expect(checked).toBe('found');
    expect(prov.entries[0]?.phase).toBe('lanes-missing');
    expect(prov.entries[0]?.boardUrl).toBe('https://github.com/orgs/acme/projects/42');
  });

  test('review #3: re-runs board.ts before lanes.ts in both runConfirmed and finishSetup and refuses lanes.ts on pointer mismatch', async () => {
    const { deps } = makeMemoryCache();
    let lanesCalls = 0;
    let boardCalls = 0;
    let pointerMismatch = true;
    const prov = new RepoProvisioning({
      cache: deps,
      now: () => 1_760_000_000_000,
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
              boardCalls === 0
                ? 'board aurora_burndown_demo  owner acme  repo acme/aurora  scopes project, repo\n'
                : 'board aurora_burndown_demo  owner acme  repo acme/aurora  scopes project, repo\n  exists: #19 https://github.com/orgs/acme/projects/19\n',
            stderr: '',
          });
        }
        if (isBunBoard(args)) {
          boardCalls += 1;
          if (boardCalls === 1) {
            return Promise.resolve({
              code: 0,
              stdout:
                'board aurora_burndown_demo  owner acme  repo acme/aurora  scopes project, repo\n  created: #19 https://github.com/orgs/acme/projects/19\n',
              stderr: '',
            });
          }
          const url = pointerMismatch
            ? 'https://github.com/orgs/acme/projects/88'
            : 'https://github.com/orgs/acme/projects/19';
          const num = pointerMismatch ? 88 : 19;
          return Promise.resolve({
            code: 0,
            stdout: `board aurora_burndown_demo  owner acme  repo acme/aurora  scopes project, repo\n  exists: #${num} ${url}\n`,
            stderr: '',
          });
        }
        if (isBunLanes(args)) {
          lanesCalls += 1;
          return Promise.resolve({ code: 0, stdout: 'ok\n', stderr: '' });
        }
        if (cmd === 'gh' && isBoardRead(args)) {
          return Promise.resolve(
            boardReadAnswer('https://github.com/orgs/acme/projects/19', 'aurora_burndown_demo', 0),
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
                    nodes: [
                      {
                        title: 'aurora_burndown_demo',
                        url: 'https://github.com/orgs/acme/projects/19',
                        closed: false,
                        repositories: { nodes: [{ nameWithOwner: 'acme/aurora' }] },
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
      spaceFolders: [],
      hasConfigOnDefaultBranch: true,
    });
    await prov.chooseFolder(entry.id, '/work/aurora');
    await prov.prepareSetup({
      entry: prov.entries[0] ?? entry,
      machineLabel: 'This machine',
      spaceFolders: [],
    });

    const ok1 = await prov.runConfirmed({
      current: () => true,
      host: makeFakeHost(),
      registerBoard: () => Promise.resolve(true),
    });
    expect(ok1).toBe(false);
    expect(lanesCalls).toBe(0);
    expect(boardCalls).toBe(2);
    expect(prov.stopByRepo.get(entry.id)?.kind).toBe('pointer-mismatch');

    const ok2 = await prov.finishSetup({
      entry: prov.entries[0] ?? entry,
      machineLabel: 'This machine',
      spaceFolders: [],
      current: () => true,
      host: makeFakeHost(),
      registerBoard: () => Promise.resolve(true),
    });
    expect(ok2).toBe(false);
    expect(lanesCalls).toBe(0);
    expect(boardCalls).toBe(3);

    pointerMismatch = false;
    const registered: string[] = [];
    const ok3 = await prov.finishSetup({
      entry: prov.entries[0] ?? entry,
      machineLabel: 'This machine',
      spaceFolders: [],
      current: () => true,
      host: makeFakeHost(),
      registerBoard: (b) => {
        registered.push(b.url);
        return Promise.resolve(true);
      },
    });
    expect(ok3).toBe(true);
    expect(lanesCalls).toBe(1);
    expect(boardCalls).toBe(4);
    expect(registered).toEqual(['https://github.com/orgs/acme/projects/19']);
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

  test('review #5 and #6: remote path verification, deep checkout scan (3 levels), ancestor skill scan, and multiple-skill choice', async () => {
    const root = mkdtempSync(join(tmpdir(), 'prov1-deep-'));
    try {
      const level3Repo = join(root, 'a', 'b', 'repo-three');
      const level4Repo = join(root, 'a', 'b', 'c', 'repo-four');
      const skillA = join(root, 'skills', 'burn-down-github-issues');
      const skillB = join(root, 'a', 'simiancraft-skills', 'skills', 'burn-down-github-issues');
      mkdirSync(level3Repo, { recursive: true });
      mkdirSync(level4Repo, { recursive: true });
      mkdirSync(skillA, { recursive: true });
      mkdirSync(skillB, { recursive: true });
      writeFileSync(join(skillA, 'board.ts'), '');
      writeFileSync(join(skillA, 'lanes.ts'), '');
      writeFileSync(join(skillB, 'board.ts'), '');
      writeFileSync(join(skillB, 'lanes.ts'), '');

      const cleanEnv = cleanGitEnv();

      for (const dir of [level3Repo, level4Repo]) {
        execFileSync('git', ['init', '-q'], { cwd: dir, env: cleanEnv });
        execFileSync('git', ['remote', 'add', 'origin', 'https://github.com/acme/deep-demo.git'], {
          cwd: dir,
          env: cleanEnv,
        });
      }

      const realExec = (cmd: string, args: readonly string[] = []) => {
        try {
          const out = execFileSync(cmd, [...args], {
            encoding: 'utf8',
            env: cleanEnv,
            stdio: ['ignore', 'pipe', 'pipe'],
          });
          return Promise.resolve({ code: 0, stdout: out, stderr: '' });
        } catch (err) {
          const e = err as { status?: number; stdout?: string; stderr?: string };
          return Promise.resolve({
            code: e.status ?? 1,
            stdout: String(e.stdout ?? ''),
            stderr: String(e.stderr ?? ''),
          });
        }
      };

      const found = await findMatchingCheckouts('acme/deep-demo', null, [root], realExec);
      expect(found.chosen).toBe(level3Repo);
      expect(found.choices.map((c) => c.folder)).toEqual([level3Repo]);

      const skills = await findSkillDir(null, null, realExec, {
        checkoutFolder: level3Repo,
        spaceFolders: [root],
      });
      expect(skills.path).toBeNull();
      expect(skills.choices).toEqual(expect.arrayContaining([skillA, skillB]));

      const { deps } = makeMemoryCache();
      const prov = new RepoProvisioning({
        cache: deps,
        exec: (cmd, args = [], opts) => {
          expect(opts?.on).toBe('forge-east');
          const joined = `${cmd} ${args.join(' ')}`;
          if (cmd === 'sh' && joined.includes('test -d')) {
            return Promise.resolve({
              code: args.at(-1) === '/remote/ok' ? 0 : 1,
              stdout: '',
              stderr: '',
            });
          }
          if (args.includes('get-url')) {
            return Promise.resolve({
              code: 0,
              stdout: 'https://github.com/acme/deep-demo.git\n',
              stderr: '',
            });
          }
          if (cmd === 'sh' && joined.includes('check-skill')) {
            return Promise.resolve({
              code: args.at(-1) === '/remote/skills/burn-down-github-issues' ? 0 : 1,
              stdout: '',
              stderr: '',
            });
          }
          return Promise.resolve({ code: 1, stdout: '', stderr: '' });
        },
      });
      const remoteEntry = await prov.addRepository({
        rawRepository: 'acme/deep-demo',
        machine: 'forge-east',
        spaceFolders: [],
      });
      expect(await prov.setRemoteCheckoutPath(remoteEntry, '/remote/missing', 'forge-east')).toBe(
        false,
      );
      expect(prov.stopByRepo.get(remoteEntry.id)?.kind).toBe('invalid-remote-path');
      expect(await prov.setRemoteCheckoutPath(remoteEntry, '/remote/ok', 'forge-east')).toBe(true);
      expect(prov.entries[0]?.folder).toBe('/remote/ok');
      expect(await prov.setRemoteSkillPath(remoteEntry, '/remote/bad-skill', 'forge-east')).toBe(
        false,
      );
      expect(
        await prov.setRemoteSkillPath(
          remoteEntry,
          '/remote/skills/burn-down-github-issues',
          'forge-east',
        ),
      ).toBe(true);
      expect(getSkillDirForMachine(prov.register, 'forge-east')).toBe(
        '/remote/skills/burn-down-github-issues',
      );
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  test('mod git calls ignore inherited GIT_DIR and leave an outer repository config untouched', async () => {
    const root = mkdtempSync(join(tmpdir(), 'prov1-gitdir-'));
    try {
      const cleanEnv = cleanGitEnv();
      const outerRepo = join(root, 'outer');
      const innerRoot = join(root, 'spaces');
      const innerRepo = join(innerRoot, 'nested', 'inner');
      mkdirSync(outerRepo, { recursive: true });
      mkdirSync(innerRepo, { recursive: true });

      execFileSync('git', ['init', '-q'], { cwd: outerRepo, env: cleanEnv });
      execFileSync('git', ['remote', 'add', 'origin', 'https://github.com/acme/outer-other.git'], {
        cwd: outerRepo,
        env: cleanEnv,
      });
      execFileSync('git', ['init', '-q'], { cwd: innerRepo, env: cleanEnv });
      execFileSync('git', ['remote', 'add', 'origin', 'https://github.com/acme/inner-demo.git'], {
        cwd: innerRepo,
        env: cleanEnv,
      });

      const outerConfigPath = join(outerRepo, '.git', 'config');
      const outerConfigBefore = readFileSync(outerConfigPath, 'utf8');

      // Simulate running inside a git hook where GIT_DIR/GIT_WORK_TREE point at the outer repo.
      const pollutedEnv = {
        ...cleanEnv,
        GIT_DIR: join(outerRepo, '.git'),
        GIT_WORK_TREE: outerRepo,
        GIT_INDEX_FILE: join(outerRepo, '.git', 'index'),
        GIT_PREFIX: 'nested/',
      };
      const pollutedExec = (cmd: string, args: readonly string[] = []) => {
        try {
          const out = execFileSync(cmd, [...args], {
            encoding: 'utf8',
            env: pollutedEnv,
            stdio: ['ignore', 'pipe', 'pipe'],
          });
          return Promise.resolve({ code: 0, stdout: out, stderr: '' });
        } catch (err) {
          const e = err as { status?: number; stdout?: string; stderr?: string };
          return Promise.resolve({
            code: e.status ?? 1,
            stdout: String(e.stdout ?? ''),
            stderr: String(e.stderr ?? ''),
          });
        }
      };

      const matched = await findMatchingCheckouts(
        'acme/inner-demo',
        null,
        [innerRoot],
        pollutedExec,
      );
      expect(matched.chosen).toBe(innerRepo);

      const verified = await verifyRemoteCheckoutPath(
        innerRepo,
        'acme/inner-demo',
        null,
        pollutedExec,
      );
      expect(verified).toEqual({ ok: true, folder: innerRepo });

      expect(readFileSync(outerConfigPath, 'utf8')).toBe(outerConfigBefore);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  test('review2 #1: board.ts --dry-run gates pointer sync; if GitHub list lags, board.ts runs only once and stops in lanes-missing', async () => {
    const { deps } = makeMemoryCache();
    let dryRunCalls = 0;
    let realBoardCalls = 0;
    let lanesCalls = 0;
    const sleepCalls: number[] = [];
    const prov = new RepoProvisioning({
      cache: deps,
      now: () => 1_760_000_000_000,
      pointerRetryDelaysMs: [10, 10, 10, 10],
      sleep: (ms) => {
        sleepCalls.push(ms);
        return Promise.resolve();
      },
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
          dryRunCalls += 1;
          return Promise.resolve({
            code: 0,
            stdout:
              'board aurora_burndown_demo  owner acme  repo acme/aurora  scopes project, repo\n  DRY RUN  would create project\n',
            stderr: '',
          });
        }
        if (isBunBoard(args)) {
          realBoardCalls += 1;
          return Promise.resolve({
            code: 0,
            stdout:
              'board aurora_burndown_demo  owner acme  repo acme/aurora  scopes project, repo\n  created: #19 https://github.com/orgs/acme/projects/19\n',
            stderr: '',
          });
        }
        if (isBunLanes(args)) {
          lanesCalls += 1;
          return Promise.resolve({ code: 0, stdout: 'ok\n', stderr: '' });
        }
        if (cmd === 'gh' && isBoardRead(args)) {
          return Promise.resolve(
            boardReadAnswer('https://github.com/orgs/acme/projects/19', 'aurora_burndown_demo', 0),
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
                    nodes: [
                      {
                        title: 'aurora_burndown_demo',
                        url: 'https://github.com/orgs/acme/projects/19',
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
      spaceFolders: [],
      hasConfigOnDefaultBranch: true,
    });
    await prov.chooseFolder(entry.id, '/work/aurora');
    await prov.prepareSetup({
      entry: prov.entries[0] ?? entry,
      machineLabel: 'This machine',
      spaceFolders: [],
    });
    const ok = await prov.runConfirmed({
      current: () => true,
      host: makeFakeHost(),
      registerBoard: () => Promise.resolve(true),
    });
    expect(ok).toBe(false);
    expect(realBoardCalls).toBe(1);
    expect(lanesCalls).toBe(0);
    expect(dryRunCalls).toBe(6);
    expect(sleepCalls).toEqual([10, 10, 10, 10]);
    expect(prov.entries[0]?.phase).toBe('lanes-missing');
    expect(prov.stopByRepo.get(entry.id)?.kind).toBe('board-not-listed-yet');
    expect(prov.stopByRepo.get(entry.id)?.sentence).toBe('GitHub does not list the new board yet.');
    expect(prov.stopByRepo.get(entry.id)?.nextStep).toBe('Press Finish setup in a minute.');
  });

  test('review2 #2: bun scripts run through sh with ~/.bun/bin, ~/.local/bin, Homebrew, and /usr/local/bin on PATH', async () => {
    const root = mkdtempSync(join(tmpdir(), 'prov1-bunpath-'));
    try {
      const fakeHome = join(root, 'home');
      const bunDir = join(fakeHome, '.bun', 'bin');
      const repoDir = join(root, 'repo');
      const skillDir = join(root, 'skill');
      mkdirSync(bunDir, { recursive: true });
      mkdirSync(repoDir, { recursive: true });
      mkdirSync(skillDir, { recursive: true });
      writeFileSync(join(repoDir, 'burn-down-github-issues.config.ts'), '');
      writeFileSync(join(skillDir, 'board.ts'), '');
      writeFileSync(join(skillDir, 'lanes.ts'), '');
      const bunStub = join(bunDir, 'bun');
      writeFileSync(
        bunStub,
        [
          '#!/bin/sh',
          'case "$*" in',
          '  *lanes.ts*) echo "lanes ok" ;;',
          '  *) echo "board aurora_burndown_demo  owner acme  repo acme/aurora  scopes project, repo" ;;',
          'esac',
        ].join('\n'),
      );
      chmodSync(bunStub, 0o755);

      const seenCmds: Array<{ cmd: string; script: string }> = [];
      const minimalEnv = {
        ...cleanGitEnv(),
        HOME: fakeHome,
        PATH: '/usr/bin:/bin',
      };
      const realExec = (cmd: string, args: readonly string[] = []) => {
        seenCmds.push({ cmd, script: args[1] ?? '' });
        try {
          const out = execFileSync(cmd, [...args], {
            encoding: 'utf8',
            env: minimalEnv,
            stdio: ['ignore', 'pipe', 'pipe'],
          });
          return Promise.resolve({ code: 0, stdout: out, stderr: '' });
        } catch (err) {
          const e = err as { status?: number; stdout?: string; stderr?: string };
          return Promise.resolve({
            code: e.status ?? 1,
            stdout: String(e.stdout ?? ''),
            stderr: String(e.stderr ?? ''),
          });
        }
      };

      const dry = await runBoardDryRun({
        machine: null,
        folder: repoDir,
        skillDir,
        repository: 'acme/aurora',
        hasConfigOnDefaultBranch: true,
        run: realExec,
      });
      expect(dry.ok).toBe(true);
      const created = await runBoardCreate({
        machine: null,
        folder: repoDir,
        skillDir,
        repository: 'acme/aurora',
        hasConfigOnDefaultBranch: true,
        run: realExec,
      });
      expect(created.ok).toBe(true);
      const lanes = await runLanesSetup({
        machine: null,
        folder: repoDir,
        skillDir,
        run: realExec,
      });
      expect(lanes.ok).toBe(true);

      const bunScripts = seenCmds.filter((c) => c.script.includes('exec bun'));
      expect(bunScripts.length).toBe(3);
      for (const entry of bunScripts) {
        expect(entry.cmd).toBe('sh');
        expect(entry.script).toContain(
          '$HOME/.bun/bin:$HOME/.local/bin:/opt/homebrew/bin:/usr/local/bin',
        );
      }

      rmSync(bunStub);
      const missing = await runBoardDryRun({
        machine: null,
        folder: repoDir,
        skillDir,
        repository: 'acme/aurora',
        hasConfigOnDefaultBranch: true,
        run: realExec,
      });
      expect(missing.ok).toBe(false);
      if (!missing.ok) expect(missing.stopKind).toBe('no-bun');
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  test('review2 #3: Windows without sh reports no-unix-shell everywhere and still allows adding the repository', async () => {
    const winExec = () => Promise.reject(new Error('cannot start sh: program not found'));
    const checkouts = await findMatchingCheckouts('acme/win-repo', 'win-box', ['C:/work'], winExec);
    expect(checkouts.noUnixShell).toBe(true);
    const skill = await findSkillDir('win-box', null, winExec);
    expect(skill.noUnixShell).toBe(true);
    const verifyCheckout = await verifyRemoteCheckoutPath(
      'C:/work/repo',
      'acme/win-repo',
      'win-box',
      winExec,
    );
    expect(verifyCheckout.ok).toBe(false);
    if (!verifyCheckout.ok) expect(verifyCheckout.stopKind).toBe('no-unix-shell');
    const verifySkill = await verifySkillDirPath('C:/skills/bd', 'win-box', winExec);
    expect(verifySkill.ok).toBe(false);
    if (!verifySkill.ok) expect(verifySkill.stopKind).toBe('no-unix-shell');

    const { deps } = makeMemoryCache();
    const prov = new RepoProvisioning({ cache: deps, exec: winExec });
    const added = await prov.addRepository({
      rawRepository: 'acme/win-repo',
      machine: 'win-box',
      spaceFolders: ['C:/work'],
    });
    expect(added.repository).toBe('acme/win-repo');
    expect(prov.stopByRepo.get(added.id)?.kind).toBe('no-unix-shell');
    expect(prov.stopByRepo.get(added.id)?.sentence).toBe(
      'Board setup needs a machine with a Unix shell.',
    );
    expect(prov.stopByRepo.get(added.id)?.nextStep).toBe('Choose another machine under Read on.');
  });

  test('review2 #4: failed real board.ts (e.g. not connected) keeps lockedAtMs so absent waits for expiry', async () => {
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
          return Promise.reject(new Error('machine not connected'));
        }
        if (cmd === 'gh' && isOwnerSearch(args)) {
          return Promise.resolve(ownerSearchAnswer('acme', []));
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
        return Promise.resolve({
          code: 0,
          stdout: JSON.stringify({
            data: {
              organization: {
                login: 'acme',
                projectsV2: { nodes: [], pageInfo: { hasNextPage: false, endCursor: null } },
                repositories: { nodes: [], pageInfo: { hasNextPage: false, endCursor: null } },
              },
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
      machine: 'forge-east',
      spaceFolders: [],
      hasConfigOnDefaultBranch: true,
    });
    await prov.chooseFolder(entry.id, '/work/aurora');
    await prov.prepareSetup({
      entry: prov.entries[0] ?? entry,
      machineLabel: 'forge-east',
      spaceFolders: [],
    });
    const ok = await prov.runConfirmed({
      current: () => true,
      host: makeFakeHost(),
      registerBoard: () => Promise.resolve(true),
    });
    expect(ok).toBe(false);
    expect(prov.entries[0]?.phase).toBe('creating');
    expect(prov.entries[0]?.lockedAtMs).toBe(now);

    now += 30_000;
    const earlyCheck = await prov.checkBoardsAfterTimeout({
      entry: prov.entries[0] ?? entry,
      current: () => true,
    });
    expect(earlyCheck).toBe('waiting');
    expect(prov.entries[0]?.lockedAtMs).not.toBeNull();
    expect(prov.stopByRepo.get(entry.id)?.kind).toBe('lock-active');
    expect(prov.stopByRepo.get(entry.id)?.nextStep).toContain('2m');
  });

  test('checkout search uses at most two exec calls across many main repos and linked worktrees', async () => {
    const root = mkdtempSync(join(tmpdir(), 'prov1-budget-'));
    try {
      const cleanEnv = cleanGitEnv();
      const makeRepo = (dir: string, remote: string, withCommit = false) => {
        mkdirSync(dir, { recursive: true });
        execFileSync('git', ['init', '-q'], { cwd: dir, env: cleanEnv });
        execFileSync('git', ['remote', 'add', 'origin', remote], { cwd: dir, env: cleanEnv });
        if (withCommit) {
          execFileSync('git', ['config', 'user.email', 'test@example.com'], {
            cwd: dir,
            env: cleanEnv,
          });
          execFileSync('git', ['config', 'user.name', 'Test'], { cwd: dir, env: cleanEnv });
          writeFileSync(join(dir, 'README.md'), '# test\n');
          execFileSync('git', ['add', 'README.md'], { cwd: dir, env: cleanEnv });
          execFileSync('git', ['commit', '-q', '-m', 'init'], { cwd: dir, env: cleanEnv });
        }
      };

      const projectsDir = join(root, 'projects');
      const mainTarget = join(projectsDir, 'team', 'target-main');
      makeRepo(mainTarget, 'https://github.com/acme/target-main.git');
      for (let i = 0; i < 10; i += 1) {
        makeRepo(join(projectsDir, `other-${i}`), `https://github.com/acme/other-${i}.git`);
      }

      // A repo whose main tree lives OUTSIDE projectsDir, with 4 linked worktrees inside projectsDir.
      const externalBase = join(root, 'external-worktree-base');
      makeRepo(externalBase, 'https://github.com/acme/worktree-only.git', true);
      const worktree0 = join(projectsDir, 'wts', 'wt-0');
      mkdirSync(join(projectsDir, 'wts'), { recursive: true });
      for (let i = 0; i < 4; i += 1) {
        execFileSync(
          'git',
          ['worktree', 'add', '-q', '-b', `br-${i}`, join(projectsDir, 'wts', `wt-${i}`)],
          { cwd: externalBase, env: cleanEnv },
        );
      }

      let execCount = 0;
      const countingExec = (cmd: string, args: readonly string[] = []) => {
        execCount += 1;
        try {
          const out = execFileSync(cmd, [...args], {
            encoding: 'utf8',
            env: cleanEnv,
            stdio: ['ignore', 'pipe', 'pipe'],
          });
          return Promise.resolve({ code: 0, stdout: out, stderr: '' });
        } catch (err) {
          const e = err as { status?: number; stdout?: string; stderr?: string };
          return Promise.resolve({
            code: e.status ?? 1,
            stdout: String(e.stdout ?? ''),
            stderr: String(e.stderr ?? ''),
          });
        }
      };

      // Main checkout match finishes in 1 exec call (never scans linked worktrees).
      const mainFound = await findMatchingCheckouts(
        'acme/target-main',
        null,
        [projectsDir],
        countingExec,
      );
      expect(mainFound.chosen).toBe(mainTarget);
      expect(mainFound.timedOut).toBe(false);
      expect(execCount).toBe(1);

      // Worktree-only match runs main scan + worktree scan: at most 2 exec calls total.
      execCount = 0;
      const wtFound = await findMatchingCheckouts(
        'acme/worktree-only',
        null,
        [projectsDir],
        countingExec,
      );
      expect(wtFound.timedOut).toBe(false);
      expect(wtFound.choices.map((c) => c.folder)).toContain(worktree0);
      expect(wtFound.choices.every((c) => !c.isMainWorktree)).toBe(true);
      expect(execCount).toBeLessThanOrEqual(2);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  test('timed-out checkout search reports search timeout instead of no local checkout', async () => {
    const { deps } = makeMemoryCache();
    const timeoutExec = () => Promise.reject(new Error('Command timed out after 8000ms'));
    const prov = new RepoProvisioning({ cache: deps, exec: timeoutExec });

    const entry = await prov.addRepository({
      rawRepository: 'acme/slow-tree',
      machine: null,
      spaceFolders: ['/work/huge'],
      hasConfigOnDefaultBranch: true,
    });
    expect(prov.stopByRepo.get(entry.id)?.kind).toBe('checkout-search-timeout');
    expect(prov.stopByRepo.get(entry.id)?.sentence).toBe('The search took too long.');
    expect(prov.stopByRepo.get(entry.id)?.nextStep).toBe('Choose the folder.');

    const ready = await prov.prepareSetup({
      entry,
      machineLabel: 'This machine',
      spaceFolders: ['/work/huge'],
    });
    expect(ready).toBe(false);
    expect(prov.stopByRepo.get(entry.id)?.kind).toBe('checkout-search-timeout');
    expect(prov.stopByRepo.get(entry.id)?.sentence).toBe('The search took too long.');
    expect(prov.stopByRepo.get(entry.id)?.nextStep).toBe('Choose the folder.');
  });

  test('confirmed setup finishes after window hides or leaving Settings, and keeps repository entry when registerBoard returns false', async () => {
    // Part A: RepoProvisioning keeps the repository entry if registerBoard returns false.
    const { deps } = makeMemoryCache();
    let createdOnServer = false;
    const makeHappyExec =
      (onBoardCreated?: () => void) =>
      (cmd: string, args: readonly string[] = []) => {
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
            stdout: createdOnServer
              ? 'board aurora_burndown_operator  owner acme  repo acme/aurora  scopes project, repo\n  exists: #19 https://github.com/orgs/acme/projects/19\n'
              : "board aurora_burndown_operator  owner acme  repo acme/aurora  scopes project, repo\n  DRY RUN  would create project 'aurora_burndown_operator'\n",
            stderr: '',
          });
        }
        if (isBunBoard(args)) {
          createdOnServer = true;
          onBoardCreated?.();
          return Promise.resolve({
            code: 0,
            stdout: [
              'board aurora_burndown_operator  owner acme  repo acme/aurora  scopes project, repo',
              '  created: #19 https://github.com/orgs/acme/projects/19',
              '  linked to acme/aurora',
            ].join('\n'),
            stderr: '',
          });
        }
        if (isBunLanes(args)) {
          return Promise.resolve({ code: 0, stdout: 'lanes written\n', stderr: '' });
        }
        if (cmd === 'gh' && isBoardRead(args)) {
          return Promise.resolve(
            boardReadAnswer(
              'https://github.com/orgs/acme/projects/19',
              'aurora_burndown_operator',
              0,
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
        return Promise.resolve({
          code: 0,
          stdout: JSON.stringify({
            data: {
              organization: {
                login: 'acme',
                projectsV2: {
                  nodes: [
                    {
                      title: 'aurora_burndown_operator',
                      url: 'https://github.com/orgs/acme/projects/19',
                      closed: false,
                      repositories: { nodes: [{ nameWithOwner: 'acme/aurora' }] },
                    },
                  ],
                  pageInfo: { hasNextPage: false, endCursor: null },
                },
                repositories: { nodes: [], pageInfo: { hasNextPage: false, endCursor: null } },
              },
              viewer: {
                login: 'demo',
                projectsV2: { nodes: [], pageInfo: { hasNextPage: false, endCursor: null } },
                repositories: { nodes: [], pageInfo: { hasNextPage: false, endCursor: null } },
              },
            },
          }),
          stderr: '',
        });
      };

    const prov = new RepoProvisioning({
      cache: deps,
      now: () => 1_760_000_000_000,
      exec: makeHappyExec(),
    });
    const entry = await prov.addRepository({
      rawRepository: 'acme/aurora',
      machine: null,
      spaceFolders: [],
      hasConfigOnDefaultBranch: true,
    });
    await prov.chooseFolder(entry.id, '/work/aurora');
    await prov.prepareSetup({
      entry: prov.entries[0] ?? entry,
      machineLabel: 'This machine',
      spaceFolders: [],
    });

    const savedFalse = await prov.runConfirmed({
      current: () => true,
      host: makeFakeHost(),
      registerBoard: () => Promise.resolve(false),
    });
    expect(savedFalse).toBe(false);
    // Repository entry MUST remain in repositories.json when saving the factory failed.
    const keptReg = await readRepositoryRegister(deps);
    expect(keptReg.entries).toHaveLength(1);
    expect(keptReg.entries[0]?.phase).toBe('lanes-missing');
    expect(keptReg.entries[0]?.lockedAtMs).toBeNull();

    // Part B: FactorySettings.confirmRepositorySetup completes even if the window hides AND user leaves Settings mid-run.
    const origExec = herdrMock.exec;
    const origRead = herdrMock.readTextFile;
    const origWrite = herdrMock.writeTextFile;
    const origWindow = herdrMock.window;
    const disk = new Map<string, string>();
    const pendingTasks: Promise<void>[] = [];
    let settingsRef: InstanceType<typeof FactorySettings> | null = null;
    try {
      createdOnServer = false;
      herdrMock.readTextFile = (path: string) => Promise.resolve(disk.get(path) ?? null);
      herdrMock.writeTextFile = (path: string, text: string, expected: string | null) => {
        const cur = disk.get(path) ?? null;
        if (cur !== expected) return Promise.reject(new Error('CAS conflict'));
        disk.set(path, text);
        return Promise.resolve(null);
      };
      herdrMock.exec = makeHappyExec(() => {
        // Minimize window AND navigate away from Settings right after board.ts finishes.
        herdrMock.window = () => ({ visible: false });
        settingsRef?.visit(false, makeFakeHost());
      }) as typeof herdrMock.exec;

      const live = new LiveFactories();
      const settings = new FactorySettings(live, () => {});
      settingsRef = settings;
      const cx = makeFakeContext();
      const spawnableCx = {
        ...cx,
        spawn: (fn: (asyncCx: unknown) => Promise<void>) => {
          const p = fn({
            notify: () => {},
            sleep: () => Promise.resolve(),
            spawn: () => ({ cancel: () => {} }),
          });
          pendingTasks.push(p);
          return { cancel: () => {} };
        },
      };
      settings.visit(true, {
        spawn: (fn) => {
          pendingTasks.push(
            fn({ spawn: () => ({ cancel: () => {} }), notify: () => {} }) as Promise<void>,
          );
          return { cancel: () => {} };
        },
        notify: () => {},
      });
      await Promise.all(pendingTasks.splice(0));

      const added = await settings.provisioning.addRepository({
        rawRepository: 'acme/aurora',
        machine: null,
        spaceFolders: [],
        hasConfigOnDefaultBranch: true,
      });
      await settings.provisioning.chooseFolder(added.id, '/work/aurora');
      const ready = await settings.provisioning.prepareSetup({
        entry: settings.provisioning.entries[0] ?? added,
        machineLabel: 'This machine',
        spaceFolders: [],
      });
      expect(ready).toBe(true);

      settings.confirmRepositorySetup(spawnableCx as never);
      await Promise.all(pendingTasks.splice(0));

      const savedFactories = [...disk.entries()].find(([k]) => k.endsWith('factories.json'))?.[1];
      expect(savedFactories).toBeDefined();
      const parsedFactories = JSON.parse(savedFactories ?? '{}') as {
        entries: Array<{ name: string; url: string }>;
      };
      expect(parsedFactories.entries).toHaveLength(1);
      expect(parsedFactories.entries[0]?.name).toBe('aurora');
      expect(parsedFactories.entries[0]?.url).toBe('https://github.com/orgs/acme/projects/19');
      const savedRepos = [...disk.entries()].find(([k]) => k.endsWith('repositories.json'))?.[1];
      expect(savedRepos).toBeDefined();
      expect(JSON.parse(savedRepos ?? '{}').entries).toEqual([]);
      expect(settings.provisioning.stopByRepo.get(added.id)?.kind).not.toBe('board-not-listed-yet');

      // When another factory already has the repository's name, FactorySettings adds the operator.
      herdrMock.window = () => ({ visible: true });
      herdrMock.exec = ((cmd: string, args: readonly string[] = []) => {
        const joined = `${cmd} ${args.join(' ')}`;
        if (cmd === 'gh' && isBoardRead(args)) {
          return Promise.resolve(
            boardReadAnswer(
              'https://github.com/orgs/other-org/projects/20',
              'aurora_burndown_alice',
              3,
              {
                repositories: ['other-org/aurora'],
              },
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
                    nodes: [{ login: 'other-org' }],
                    pageInfo: { hasNextPage: false, endCursor: null },
                  },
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
              organization: {
                login: 'other-org',
                projectsV2: {
                  nodes: [
                    {
                      title: 'aurora_burndown_alice',
                      url: 'https://github.com/orgs/other-org/projects/20',
                      closed: false,
                      repositories: { nodes: [{ nameWithOwner: 'other-org/aurora' }] },
                    },
                  ],
                  pageInfo: { hasNextPage: false, endCursor: null },
                },
                repositories: { nodes: [], pageInfo: { hasNextPage: false, endCursor: null } },
              },
              viewer: {
                login: 'demo',
                projectsV2: { nodes: [], pageInfo: { hasNextPage: false, endCursor: null } },
                repositories: { nodes: [], pageInfo: { hasNextPage: false, endCursor: null } },
              },
            },
          }),
          stderr: '',
        });
      }) as typeof herdrMock.exec;
      settings.visit(true, {
        spawn: (fn) => {
          pendingTasks.push(
            fn({ spawn: () => ({ cancel: () => {} }), notify: () => {} }) as Promise<void>,
          );
          return { cancel: () => {} };
        },
        notify: () => {},
      });
      await Promise.all(pendingTasks.splice(0));
      const added2 = await settings.provisioning.addRepository({
        rawRepository: 'other-org/aurora',
        machine: null,
        spaceFolders: [],
        hasConfigOnDefaultBranch: true,
      });
      settings.addExistingRepositoryBoard(
        {
          ...added2,
          boardUrl: 'https://github.com/orgs/other-org/projects/20',
          boardTitle: 'aurora_burndown_alice',
          expectedBoardTitle: 'aurora_burndown_alice',
          expectedBoardOwner: 'other-org',
        },
        spawnableCx as never,
      );
      await Promise.all(pendingTasks.splice(0));
      const updatedFactories = [...disk.entries()].find(([k]) => k.endsWith('factories.json'))?.[1];
      const names = (
        JSON.parse(updatedFactories ?? '{}') as { entries: Array<{ name: string }> }
      ).entries.map((e) => e.name);
      expect(names).toEqual(['aurora', 'aurora (alice)']);
    } finally {
      herdrMock.exec = origExec;
      herdrMock.readTextFile = origRead;
      herdrMock.writeTextFile = origWrite;
      herdrMock.window = origWindow;
    }
  });

  test('failure detail skips echoed gh command line, and choosing or loading a folder clears no-checkout', async () => {
    expect(
      extractFailureDetail(
        'gh project create --owner acme --title acme_burndown_op\nGraphQL: writes blocked by policy\n',
        '',
      ),
    ).toBe('GraphQL: writes blocked by policy');

    const { deps } = makeMemoryCache();
    const prov = new RepoProvisioning({
      cache: deps,
      now: () => 1_760_000_000_000,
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
              "board aurora_burndown_operator  owner acme  repo acme/aurora  scopes project, repo\n  DRY RUN  would create project 'aurora_burndown_operator'\n",
            stderr: '',
          });
        }
        if (isBunBoard(args)) {
          return Promise.resolve({
            code: 1,
            stdout: '',
            stderr:
              'gh project create --owner acme --title aurora_burndown_operator\nHTTP 403: writes disabled in check run\n',
          });
        }
        return Promise.resolve({ code: 0, stdout: '', stderr: '' });
      },
    });

    const entry = await prov.addRepository({
      rawRepository: 'acme/aurora',
      machine: null,
      spaceFolders: [],
      hasConfigOnDefaultBranch: true,
    });
    // Simulate a prior no-checkout stop, then verify loadLocal clears it once a folder is saved.
    prov.stopByRepo.set(
      entry.id,
      describeProvisionStop('no-checkout', { repository: 'acme/aurora' }),
    );
    const onDisk = await readRepositoryRegister(deps);
    await changeRepositoryRegister(
      onDisk,
      { kind: 'set-folder', id: entry.id, folder: '/work/aurora' },
      deps,
    );
    await prov.loadLocal();
    expect(prov.stopByRepo.get(entry.id)).toBeUndefined();

    // Choosing a folder also clears a checkout-search-timeout stop.
    prov.stopByRepo.set(entry.id, describeProvisionStop('checkout-search-timeout'));
    await prov.chooseFolder(entry.id, '/work/aurora-2');
    expect(prov.stopByRepo.get(entry.id)).toBeUndefined();

    // Failed board.ts uses the line after the echoed `gh project create ...` command.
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
    const stopSentence = prov.stopByRepo.get(entry.id)?.sentence ?? '';
    expect(stopSentence).toContain('(HTTP 403: writes disabled in check run)');
    expect(stopSentence).not.toContain('gh project create');
  });
});

describe('board setup reads only the board it needs (no full discovery)', () => {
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

  test('budget: a complete successful setup makes no discovery query, only two reads of the board by owner and number', async () => {
    const { deps } = makeMemoryCache();
    const ghCalls: string[][] = [];
    let createdOnServer = false;
    let lanesRan = false;
    const prov = new RepoProvisioning({
      cache: deps,
      now: () => T0,
      exec: (cmd, args = []) => {
        const joined = `${cmd} ${args.join(' ')}`;
        if (cmd === 'gh') {
          ghCalls.push([...args]);
          return Promise.resolve(
            isBoardRead(args)
              ? boardReadAnswer(
                  'https://github.com/orgs/acme/projects/19',
                  'aurora_burndown_operator',
                  lanesRan ? 3 : 0,
                  { repositories: ['acme/aurora'] },
                )
              : failed,
          );
        }
        if (args[2] === 'scan-main') {
          return Promise.resolve({
            code: 0,
            stdout: '/work/aurora\thttps://github.com/acme/aurora.git\n',
            stderr: '',
          });
        }
        if (isSkillProbe(args)) {
          return Promise.resolve({ code: 0, stdout: '/skills/bd\n', stderr: '' });
        }
        if (cmd === 'sh' && joined.includes('burn-down-github-issues.config.ts')) {
          return Promise.resolve({ code: 0, stdout: '', stderr: '' });
        }
        if (isBunDryRun(args)) {
          return Promise.resolve({
            code: 0,
            stdout: createdOnServer
              ? 'board aurora_burndown_operator  owner acme  repo acme/aurora  scopes project, repo\n  exists: #19 https://github.com/orgs/acme/projects/19\n'
              : "board aurora_burndown_operator  owner acme  repo acme/aurora  scopes project, repo\n  DRY RUN  would create project 'aurora_burndown_operator'\n",
            stderr: '',
          });
        }
        if (isBunBoard(args)) {
          createdOnServer = true;
          return Promise.resolve({
            code: 0,
            stdout:
              'board aurora_burndown_operator  owner acme  repo acme/aurora  scopes project, repo\n  created: #19 https://github.com/orgs/acme/projects/19\n  linked to acme/aurora\n',
            stderr: '',
          });
        }
        if (isBunLanes(args)) {
          lanesRan = true;
          return Promise.resolve({ code: 0, stdout: 'lanes written\n', stderr: '' });
        }
        return Promise.resolve({ code: 0, stdout: '', stderr: '' });
      },
    });

    const entry = await prov.addRepository({
      rawRepository: 'acme/aurora',
      machine: null,
      spaceFolders: ['/work'],
      hasConfigOnDefaultBranch: true,
    });
    expect(
      await prov.prepareSetup({ entry, machineLabel: 'This machine', spaceFolders: ['/work'] }),
    ).toBe(true);
    const registered: string[] = [];
    const ok = await prov.runConfirmed({
      current: () => true,
      host: makeFakeHost(),
      registerBoard: (board) => {
        registered.push(`${board.boardTitle} ${board.url}`);
        return Promise.resolve(true);
      },
    });
    expect(ok).toBe(true);
    expect(lanesRan).toBe(true);
    expect(registered).toEqual([
      'aurora_burndown_operator https://github.com/orgs/acme/projects/19',
    ]);
    expect(ghCalls.filter(isDiscovery)).toHaveLength(0);
    expect(ghCalls.filter(isOwnerSearch)).toHaveLength(0);
    expect(ghCalls).toHaveLength(2);
    for (const args of ghCalls) {
      expect(isBoardRead(args)).toBe(true);
      expect(args.some((a) => a.includes('organization(login:$owner)'))).toBe(true);
      expect(argValue(args, 'owner')).toBe('acme');
      expect(argValue(args, 'number')).toBe('19');
    }

    // A board that already exists is read back once, by its address, and nothing else.
    ghCalls.length = 0;
    const again = await prov.addRepository({
      rawRepository: 'acme/aurora',
      machine: null,
      spaceFolders: ['/work'],
      hasConfigOnDefaultBranch: true,
    });
    expect(
      await prov.prepareSetup({
        entry: again,
        machineLabel: 'This machine',
        spaceFolders: ['/work'],
      }),
    ).toBe(true);
    expect(prov.confirm?.dryRun.exists?.number).toBe(19);
    expect(
      await prov.runConfirmed({
        current: () => true,
        host: makeFakeHost(),
        registerBoard: () => Promise.resolve(true),
      }),
    ).toBe(true);
    expect(ghCalls).toHaveLength(1);
    expect(ghCalls.every(isBoardRead)).toBe(true);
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

  test('a failed read of a known board stops Finish setup before lanes.ts and keeps the address', async () => {
    const { deps } = makeMemoryCache();
    let lanesRan = false;
    const prov = new RepoProvisioning({
      cache: deps,
      now: () => T0,
      exec: (cmd, args = []) => {
        if (isSkillProbe(args)) {
          return Promise.resolve({ code: 0, stdout: '/skills/bd\n', stderr: '' });
        }
        if (isBunLanes(args)) {
          lanesRan = true;
          return Promise.resolve({ code: 0, stdout: '', stderr: '' });
        }
        if (cmd === 'gh') return Promise.resolve({ code: 1, stdout: '', stderr: 'HTTP 502' });
        return Promise.resolve({ code: 0, stdout: '', stderr: '' });
      },
    });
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
        kind: 'release-lock',
        id,
        phase: 'lanes-missing',
        boardUrl: 'https://github.com/orgs/acme/projects/19',
        boardTitle: 'aurora_burndown_demo',
      },
      deps,
    );
    const entry = reg.entries[0];
    if (!entry) throw new Error('Missing entry');
    const ok = await prov.finishSetup({
      entry,
      machineLabel: 'This machine',
      spaceFolders: [],
      current: () => true,
      host: makeFakeHost(),
      registerBoard: () => Promise.resolve(true),
    });
    expect(ok).toBe(false);
    expect(lanesRan).toBe(false);
    expect(prov.stopByRepo.get(id)?.kind).toBe('lanes-missing');
    expect(prov.entries[0]?.phase).toBe('lanes-missing');
    expect(prov.entries[0]?.boardUrl).toBe('https://github.com/orgs/acme/projects/19');
    expect(prov.entries[0]?.lockedAtMs).toBeNull();
  });
});
