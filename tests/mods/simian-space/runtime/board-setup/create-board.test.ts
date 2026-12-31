import { describe, expect, test } from 'bun:test';
import {
  isBunBoard,
  isBunDryRun,
  isOwnerSearch,
  isSkillProbe,
  makeFakeHost,
  makeMemoryCache,
  ownerSearchAnswer,
} from '../../board-setup-standin.ts';
import { installKitStandin } from '../../kit-standin.ts';

await installKitStandin();

const { changeRepositoryRegister, readRepositoryRegister } = await import(
  '../../../../../src/mods/simian-space/io/repository-register.ts'
);
const { PROVISION_LOCK_TTL_MS } = await import(
  '../../../../../src/mods/simian-space/model/provisioning.ts'
);
const { RepoProvisioning } = await import(
  '../../../../../src/mods/simian-space/runtime/repo-provisioning.ts'
);

describe('board setup keeps an unfinished creation locked (fakes only)', () => {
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
      machineLabel: 'This machine',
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
      machineLabel: 'forge-east',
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
});
