import { describe, expect, test } from 'bun:test';
import {
  boardReadAnswer,
  isBoardRead,
  isBunBoard,
  isBunDryRun,
  isBunLanes,
  isSkillProbe,
  makeFakeHost,
  makeMemoryCache,
} from '../../board-setup-standin.ts';
import { installKitStandin } from '../../kit-standin.ts';

await installKitStandin();

const { changeRepositoryRegister, readRepositoryRegister } = await import(
  '../../../../../src/mods/simian-space/io/repository-register.ts'
);
const { setUpLanes } = await import(
  '../../../../../src/mods/simian-space/runtime/board-setup/set-up-lanes.ts'
);
const { RepoProvisioning } = await import(
  '../../../../../src/mods/simian-space/runtime/repo-provisioning.ts'
);

describe('board setup writes lanes only on the empty board it created (fakes only)', () => {
  const T0 = 1_760_000_000_000;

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
      machineLabel: 'This machine',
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
    expect(realBoardCalls).toBe(1);
    expect(lanesCalls).toBe(0);
    expect(dryRunCalls).toBe(6);
    expect(sleepCalls).toEqual([10, 10, 10, 10]);
    expect(prov.entries[0]?.phase).toBe('lanes-missing');
    expect(prov.stopByRepo.get(entry.id)?.kind).toBe('board-not-listed-yet');
    expect(prov.stopByRepo.get(entry.id)?.sentence).toBe('GitHub does not list the new board yet.');
    expect(prov.stopByRepo.get(entry.id)?.nextStep).toBe('Press Finish setup in a minute.');
  });

  test('a setup that nobody waits for any more does not claim that GitHub lacks the board', async () => {
    let waited = false;
    let lanesRan = false;
    const url = 'https://github.com/orgs/acme/projects/19';
    const result = await setUpLanes(
      {
        repository: 'acme/aurora',
        machine: null,
        machineLabel: 'This machine',
        folder: '/work/aurora',
        skillDir: '/skills/bd',
        hasConfigOnDefaultBranch: true,
        boardUrl: url,
        boardTitle: 'aurora_burndown_demo',
        expectedBoardTitle: 'aurora_burndown_demo',
        expectedBoardOwner: 'acme',
        current: () => !waited,
      },
      {
        run: (_cmd, args = []) => {
          if (isBunLanes(args)) lanesRan = true;
          if (isBoardRead(args)) {
            return Promise.resolve(boardReadAnswer(url, 'aurora_burndown_demo', 0));
          }
          return Promise.resolve({
            code: 0,
            stdout: isBunDryRun(args)
              ? "board aurora_burndown_demo  owner acme  repo acme/aurora  scopes project, repo\n  DRY RUN  would create project 'aurora_burndown_demo'\n"
              : '',
            stderr: '',
          });
        },
        whileChecking: (work) => work(),
        sleep: () => {
          waited = true;
          return Promise.resolve();
        },
        retryDelaysMs: [10, 10],
      },
    );
    expect(waited).toBe(true);
    expect(lanesRan).toBe(false);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.stop.kind).toBe('lanes-missing');
      expect(result.known?.boardUrl).toBe(url);
    }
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
