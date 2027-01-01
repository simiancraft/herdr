import { describe, expect, test } from 'bun:test';
import {
  argValue,
  boardReadAnswer,
  isBoardRead,
  isBunBoard,
  isBunDryRun,
  isBunLanes,
  isDiscovery,
  isOwnerSearch,
  isSkillProbe,
  makeFakeHost,
  makeMemoryCache,
} from '../board-setup-standin.ts';
import { herdrMock, installKitStandin, makeFakeContext } from '../kit-standin.ts';

await installKitStandin();

const { changeRepositoryRegister, readRepositoryRegister } = await import(
  '../../../../src/mods/simian-space/io/repository-register.ts'
);
const { describeProvisionStop, extractFailureDetail } = await import(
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

describe('RepoProvisioning runs a whole board setup (fakes only)', () => {
  const T0 = 1_760_000_000_000;
  const failed = { code: 1, stdout: '', stderr: 'unexpected call' };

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
      machineLabel: 'This machine',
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
      machineLabel: 'This machine',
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
      machineLabel: 'This machine',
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
        machineLabel: 'This machine',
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
        machineLabel: 'This machine',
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
      machineLabel: 'This machine',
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

  test('the screen names what it could not read, and nothing is written over an unreadable file', async () => {
    const { files, deps } = makeMemoryCache();
    const path = '/app-home/data/simian-space/repositories.json';
    const entry = {
      id: 'r-1',
      repository: 'acme/aurora',
      machine: null,
      folder: '/a',
      phase: 'added',
    };
    const odd = (n: number) => ({
      ...entry,
      id: `r-${n}`,
      repository: `acme/odd-${n}`,
      phase: 'x',
    });
    const add = {
      rawRepository: 'acme/corona',
      machine: null,
      machineLabel: 'This machine',
      spaceFolders: [],
    };
    const prov = new RepoProvisioning({ cache: deps, exec: () => Promise.resolve(failed) });
    files.set(path, JSON.stringify({ version: 1, skillDirs: [3], entries: [entry, odd(2)] }));
    await prov.loadLocal();
    expect(prov.entries).toHaveLength(1);
    expect(prov.fileWarning).toContain('data/simian-space/repositories.json');
    expect(prov.fileWarning).toContain('skill folder 1 (not an entry)');
    expect(prov.fileWarning).toContain('acme/odd-2 (unknown phase "x")');
    await prov.addRepository(add);
    expect(JSON.parse(files.get(path) ?? '').entries[1]).toEqual(odd(2));
    expect(prov.fileWarning).toContain('acme/odd-2');

    files.set(path, JSON.stringify({ version: 1, entries: [2, 3, 4, 5, 6].map(odd) }));
    await prov.loadLocal();
    expect(prov.fileWarning).toContain('2 more');

    files.set(path, JSON.stringify({ version: 1, entries: [entry] }));
    await prov.loadLocal();
    expect(prov.fileWarning).toBeNull();

    files.set(path, '{"version":');
    await expect(prov.loadLocal()).rejects.toThrow();
    expect(prov.entries).toHaveLength(1);
    expect(prov.fileWarning).toContain('from the last time');
    prov.reset();
    await expect(prov.addRepository(add)).rejects.toThrow();
    expect(prov.fileWarning).toContain('No repositories are shown');
    expect(files.get(path)).toBe('{"version":');
  });
});
