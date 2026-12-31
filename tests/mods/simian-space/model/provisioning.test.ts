import { describe, expect, test } from 'bun:test';
import { parseRepositoryAddress } from '../../../../src/mods/simian-space/model/board-url.ts';
import {
  chooseProvisionedFactoryName,
  classifyProvisionFailure,
  describeProvisionStop,
  GH_PROJECT_SCOPE_COMMAND,
  isProvisionLockActive,
  isProvisionLockBroken,
  PROVISION_LOCK_TTL_MS,
  type ProvisionStopKind,
  parseBoardScriptOutput,
  selectPreferredCheckout,
} from '../../../../src/mods/simian-space/model/provisioning.ts';

describe('model/provisioning and repository addresses', () => {
  test('parseRepositoryAddress accepts owner/repo, HTTPS, and SSH URLs while rejecting board URLs and invalid inputs', () => {
    expect(parseRepositoryAddress('example/aurora-core')).toEqual({
      owner: 'example',
      repo: 'aurora-core',
      repository: 'example/aurora-core',
      url: 'https://github.com/example/aurora-core',
    });
    expect(parseRepositoryAddress('https://github.com/example/aurora-core.git')).toEqual({
      owner: 'example',
      repo: 'aurora-core',
      repository: 'example/aurora-core',
      url: 'https://github.com/example/aurora-core',
    });
    expect(parseRepositoryAddress('git@github.com:example/aurora-core.git')).toEqual({
      owner: 'example',
      repo: 'aurora-core',
      repository: 'example/aurora-core',
      url: 'https://github.com/example/aurora-core',
    });
    expect(parseRepositoryAddress('ssh://git@github.com/example/aurora-core')).toEqual({
      owner: 'example',
      repo: 'aurora-core',
      repository: 'example/aurora-core',
      url: 'https://github.com/example/aurora-core',
    });
    expect(parseRepositoryAddress('https://github.com/orgs/example/projects/4')).toBeNull();
    expect(parseRepositoryAddress('https://gitlab.com/example/aurora-core')).toBeNull();
    expect(parseRepositoryAddress('not a repo')).toBeNull();
    expect(parseRepositoryAddress('example/..')).toBeNull();
  });

  test('parseBoardScriptOutput strictly parses the summary header, scopes, exists/created/not-linked lines, and rejects mismatches', () => {
    const dryRunOut = [
      'board harbor_burndown_operator  owner example  repo example/harbor-core  scopes gist, project, repo',
      "  DRY RUN  would create project 'harbor_burndown_operator' under example and link it to example/harbor-core",
    ].join('\n');
    const parsed = parseBoardScriptOutput(dryRunOut, 'example/harbor-core');
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.data).toEqual({
        title: 'harbor_burndown_operator',
        owner: 'example',
        repo: 'example/harbor-core',
        scopes: ['gist', 'project', 'repo'],
        canWriteProject: true,
        operator: 'operator',
        exists: null,
        created: null,
        notLinkedReason: null,
      });
    }

    const existsOut = [
      'board harbor_burndown_operator  owner example  repo example/harbor-core  scopes read:project, repo',
      '  exists: #12 https://github.com/orgs/example/projects/12',
    ].join('\n');
    const parsedExists = parseBoardScriptOutput(existsOut, 'EXAMPLE/harbor-core');
    expect(parsedExists.ok).toBe(true);
    if (parsedExists.ok) {
      expect(parsedExists.data.canWriteProject).toBe(false);
      expect(parsedExists.data.exists).toEqual({
        number: 12,
        url: 'https://github.com/orgs/example/projects/12',
      });
    }

    const createdUnlinkedOut = [
      'board harbor_burndown_operator  owner example  repo example/harbor-core  scopes project, repo',
      '  created: #14 https://github.com/orgs/example/projects/14',
      '  not linked to example/harbor-core: GraphQL insufficient permissions',
    ].join('\n');
    const parsedCreated = parseBoardScriptOutput(createdUnlinkedOut, 'example/harbor-core');
    expect(parsedCreated.ok).toBe(true);
    if (parsedCreated.ok) {
      expect(parsedCreated.data.created).toEqual({
        number: 14,
        url: 'https://github.com/orgs/example/projects/14',
      });
      expect(parsedCreated.data.notLinkedReason).toBe('GraphQL insufficient permissions');
    }

    // Wrong repository or unparseable format fails strictly.
    expect(parseBoardScriptOutput(dryRunOut, 'example/other-repo').ok).toBe(false);
    expect(
      parseBoardScriptOutput('unexpected output from another version', 'example/harbor-core').ok,
    ).toBe(false);
  });

  test('selectPreferredCheckout prefers main working tree over linked worktrees and returns choices when ambiguous', () => {
    expect(
      selectPreferredCheckout([
        { folder: '/work/wt-1', isMainWorktree: false },
        { folder: '/work/main', isMainWorktree: true },
        { folder: '/work/wt-2', isMainWorktree: false },
      ]),
    ).toEqual({
      chosen: '/work/main',
      choices: [{ folder: '/work/main', isMainWorktree: true }],
    });

    expect(
      selectPreferredCheckout([
        { folder: '/work/main-a', isMainWorktree: true },
        { folder: '/work/main-b', isMainWorktree: true },
      ]),
    ).toEqual({
      chosen: null,
      choices: [
        { folder: '/work/main-a', isMainWorktree: true },
        { folder: '/work/main-b', isMainWorktree: true },
      ],
    });
  });

  test('lock expiry transitions from active to broken at PROVISION_LOCK_TTL_MS', () => {
    const start = 1_760_000_000_000;
    expect(isProvisionLockActive({ lockedAtMs: start }, start + PROVISION_LOCK_TTL_MS - 1)).toBe(
      true,
    );
    expect(isProvisionLockBroken({ lockedAtMs: start }, start + PROVISION_LOCK_TTL_MS - 1)).toBe(
      false,
    );
    expect(isProvisionLockActive({ lockedAtMs: start }, start + PROVISION_LOCK_TTL_MS)).toBe(false);
    expect(isProvisionLockBroken({ lockedAtMs: start }, start + PROVISION_LOCK_TTL_MS)).toBe(true);
  });

  test('classifyProvisionFailure and describeProvisionStop produce distinct sentences for every stop case', () => {
    expect(
      classifyProvisionFailure({
        stderr: 'burn-down-github-issues.config.ts not found',
        stdout: '',
        errorMessage: '',
        timedOut: false,
        hasConfigOnDefaultBranch: false,
      }),
    ).toBe('no-config');
    expect(
      classifyProvisionFailure({
        stderr: 'burn-down-github-issues.config.ts not found',
        stdout: '',
        errorMessage: '',
        timedOut: false,
        hasConfigOnDefaultBranch: true,
      }),
    ).toBe('checkout-behind');
    expect(
      classifyProvisionFailure({
        stderr: "the token lacks the 'project' scope",
        stdout: '',
        errorMessage: '',
        timedOut: false,
        hasConfigOnDefaultBranch: true,
      }),
    ).toBe('missing-scope');
    expect(
      classifyProvisionFailure({
        stderr: 'You are not logged into any GitHub hosts. Run gh auth login',
        stdout: '',
        errorMessage: '',
        timedOut: false,
        hasConfigOnDefaultBranch: true,
      }),
    ).toBe('gh-signed-out');
    expect(
      classifyProvisionFailure({
        stderr: '',
        stdout: '',
        errorMessage: 'spawn bun ENOENT',
        timedOut: false,
        hasConfigOnDefaultBranch: true,
      }),
    ).toBe('no-bun');
    expect(
      classifyProvisionFailure({
        stderr: '',
        stdout: '',
        errorMessage: 'machine is unreachable',
        timedOut: false,
        hasConfigOnDefaultBranch: true,
      }),
    ).toBe('machine-unavailable');
    expect(
      classifyProvisionFailure({
        stderr: '',
        stdout: '',
        errorMessage: 'process timed out after 45000ms',
        timedOut: false,
        hasConfigOnDefaultBranch: true,
      }),
    ).toBe('timeout');

    const allKinds: readonly ProvisionStopKind[] = [
      'no-config',
      'checkout-behind',
      'missing-scope',
      'gh-signed-out',
      'no-bun',
      'no-skill',
      'no-checkout',
      'multiple-checkouts',
      'machine-unavailable',
      'skill-format-mismatch',
      'lanes-missing',
      'board-has-cards',
      'timeout',
      'unlinked-warning',
      'unknown',
    ];
    const seen = new Set<string>();
    for (const kind of allKinds) {
      const notice = describeProvisionStop(kind, {
        repository: 'example/aurora',
        machineLabel: 'node-b',
        cardCount: 4,
      });
      expect(notice.sentence.length).toBeGreaterThan(10);
      expect(notice.nextStep.length).toBeGreaterThan(10);
      expect(seen.has(notice.sentence)).toBe(false);
      seen.add(notice.sentence);
    }
    expect(describeProvisionStop('missing-scope').command).toBe(GH_PROJECT_SCOPE_COMMAND);
    expect(describeProvisionStop('checkout-behind').sentence).toContain(
      'This checkout does not have the file yet, update it',
    );
    expect(describeProvisionStop('board-has-cards', { cardCount: 3 }).sentence).toContain(
      '3 cards',
    );
  });

  test('chooseProvisionedFactoryName uses the repository name and adds the operator when that name is taken', () => {
    expect(
      chooseProvisionedFactoryName({
        repository: 'acme/star-harbor',
        boardTitle: 'star-harbor_burndown_alice',
        existingNames: [],
      }),
    ).toBe('star-harbor');

    expect(
      chooseProvisionedFactoryName({
        repository: 'acme/star-harbor',
        boardTitle: 'star-harbor_burndown_alice',
        existingNames: ['Star-Harbor'],
      }),
    ).toBe('star-harbor (alice)');
  });
});
