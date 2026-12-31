import { describe, expect, mock, test } from 'bun:test';
import { createHash } from 'node:crypto';
import type { FactoryLoaderHost } from '../../../../src/mods/simian-space/io/async-host.ts';
import type { CacheDeps, CachedFactory } from '../../../../src/mods/simian-space/io/cache.ts';
import type { CommandDeps } from '../../../../src/mods/simian-space/io/commands.ts';
import type {
  BoardTarget,
  ExecFn,
  FetchBoardOptions,
} from '../../../../src/mods/simian-space/io/github.ts';
import type { HerdrReaderDeps } from '../../../../src/mods/simian-space/io/herdr.ts';
import { BURNDOWN_BLUEPRINT } from '../../../../src/mods/simian-space/model/blueprint.data.ts';
import {
  buildFactorySnapshot,
  formatBlueprintVersion,
} from '../../../../src/mods/simian-space/model/factory/snapshot.ts';
import { buildLiveSnapshot } from '../../../../src/mods/simian-space/model/live/snapshot.ts';
import type { Factory } from '../../../../src/mods/simian-space/model/types.ts';

// Mock Herdr's runtime-only `'herdr'` module before dynamically importing IO modules.
await mock.module('herdr', () => ({
  agents: () => [],
  appHome: () => '/home/me/.config/herdr-app',
  checking: () => false,
  closeOverlay: () => null,
  exec: async () => ({ code: 1, stdout: '', stderr: 'unexpected default exec call' }),
  hc: async () => ({ code: 1, stdout: '', stderr: 'unexpected default hc call' }),
  machines: () => [],
  openOverlay: () => 'overlay-default',
  panes: () => [],
  props: () => ({}),
  readTextFile: async () => null,
  run: () => null,
  spaces: () => [],
  terminals: () => [],
  theme: () => ({}),
  window: () => ({ visible: true }),
  writeTextFile: async () => null,
}));

const {
  assistTerminal,
  closeModOverlay,
  ERROR_TERMINAL_NOT_LISTED,
  ERROR_TERMINAL_NOT_RUNNING,
  ERROR_TERMINAL_STATE_UNRECOGNIZED,
  focusTerminal,
  formatCommandErrorNotice,
  openExternalUrl,
  peekTerminal,
  pinTerminal,
} = await import('../../../../src/mods/simian-space/io/commands.ts');
const {
  isChecking: herdrIsChecking,
  isWindowVisible,
  readHerdrInput,
  readWindowViewportSize,
} = await import('../../../../src/mods/simian-space/io/herdr.ts');

const { fetchBoardPages, parseBoardUrl } = await import(
  '../../../../src/mods/simian-space/io/github.ts'
);
const {
  BOARD_CONFIG_VERSION,
  FACTORY_CACHE_VERSION,
  formatCacheNotice,
  loadCachedFactory,
  MAX_CACHE_BYTES,
  parseBoardConfig,
  saveCachedFactory,
  utf8ByteLength,
} = await import('../../../../src/mods/simian-space/io/cache.ts');

const TEST_HOME = '/home/me/.config/herdr-app';
const BOARD_CONFIG_PATH = `${TEST_HOME}/data/simian-space/board-config.json`;
const FACTORY_CACHE_PATH = `${TEST_HOME}/data/simian-space/factory-cache.json`;

function makePageResponse(
  ownerType: 'org' | 'user',
  options: {
    hasNextPage: boolean;
    endCursor: string | null;
    itemIds: string[];
    totalCount?: number;
    title?: string;
    url?: string;
  },
): Record<string, unknown> {
  const rootKey = ownerType === 'org' ? 'organization' : 'user';
  return {
    data: {
      [rootKey]: {
        projectV2: {
          title: options.title ?? 'Example Board',
          url: options.url ?? 'https://github.com/orgs/example-org/projects/42',
          updatedAt: '2026-12-30T00:00:00Z',
          fields: { nodes: [] },
          items: {
            totalCount: options.totalCount ?? options.itemIds.length,
            pageInfo: {
              hasNextPage: options.hasNextPage,
              endCursor: options.endCursor,
            },
            nodes: options.itemIds.map((id) => ({
              id,
              status: { name: 'Ready', updatedAt: '2026-12-30T00:00:00Z' },
              content: { __typename: 'DraftIssue', title: `Card ${id}`, body: '' },
            })),
          },
        },
      },
    },
  };
}

function makeMemoryCache(
  initialFiles?: Record<string, string>,
  isChecking = false,
): {
  deps: CacheDeps;
  files: Map<string, string>;
  writes: { path: string; text: string; expected: string | null }[];
} {
  const files = new Map<string, string>(Object.entries(initialFiles ?? {}));
  const writes: { path: string; text: string; expected: string | null }[] = [];

  const deps: CacheDeps = {
    appHome: () => TEST_HOME,
    checking: () => isChecking,
    readTextFile: (path: string) => Promise.resolve(files.get(path) ?? null),
    writeTextFile: (path: string, text: string, expected: string | null) => {
      const current = files.get(path) ?? null;
      if (current !== expected) {
        return Promise.reject(new Error(`Optimistic write conflict on ${path}`));
      }
      writes.push({ path, text, expected });
      files.set(path, text);
      return Promise.resolve(null);
    },
  };

  return { deps, files, writes };
}

function makeSampleFactory(): Factory {
  return {
    id: 'factory-example',
    name: 'Example Factory',
    repository: 'example-org/example-repo',
    boardLabel: 'Example Board',
    blueprintVersion: formatBlueprintVersion(BURNDOWN_BLUEPRINT),
    blueprintMismatchNote: null,
    sourceLabel: 'GitHub Projects',
    refreshedAtMs: 1_760_000_000_000,
    boardUpdatedAtMs: 1_759_999_700_000,
    staleError: null,
    lineState: 'unknown',
    pauseReason: null,
    driverLabel: null,
    workforceOccupied: null,
    workforceCapacity: null,
    phases: [
      {
        id: 'phase-inbox',
        label: 'Inbox',
        column: 'carving',
        stationIds: ['station-ready'],
        collapsedByDefault: false,
      },
    ],
    stations: [
      {
        id: 'station-ready',
        code: 'ready',
        label: 'Ready',
        phaseId: 'phase-inbox',
        column: 'carving',
        presence: 'board-and-blueprint',
        role: 'work',
        cardIds: ['item-1', 'item-draft'],
        oldestPlacedAtMs: 1_759_999_000_000,
        exits: [{ toStationId: 'station-done', label: 'ship', condition: 'merged' }],
        metrics: { arrivals: null, departures: null, retries: null, waitingShare: null },
      },
    ],
    cards: [
      {
        id: 'item-1',
        itemType: 'issue',
        repository: 'example-org/example-repo',
        number: 101,
        title: 'Add example fixture',
        kind: 'feature',
        kindSource: 'label',
        stationId: 'station-ready',
        trackerState: 'open',
        discrepancy: null,
        flag: null,
        isParent: false,
        parentRepository: null,
        parentNumber: null,
        childKeys: [],
        childrenReported: 0,
        blockedByKeys: [],
        blockedByTotal: 0,
        waitReason: null,
        placedAtMs: 1_759_999_000_000,
        seatLabel: null,
        bodyId: null,
        worktreePath: null,
        prNumber: 202,
        prUrl: 'https://github.com/example-org/example-repo/pull/202',
        url: 'https://github.com/example-org/example-repo/issues/101',
        latestEvidence: null,
      },
      {
        id: 'item-draft',
        itemType: 'draft',
        repository: null,
        number: null,
        title: 'Draft planning card',
        kind: 'unknown',
        kindSource: null,
        stationId: null,
        trackerState: 'unknown',
        discrepancy: null,
        flag: null,
        isParent: false,
        parentRepository: null,
        parentNumber: null,
        childKeys: [],
        childrenReported: null,
        blockedByKeys: [],
        blockedByTotal: null,
        waitReason: null,
        placedAtMs: null,
        seatLabel: null,
        bodyId: null,
        worktreePath: null,
        prNumber: null,
        prUrl: null,
        url: null,
        latestEvidence: null,
      },
    ],
    unclassifiedCardIds: ['item-draft'],
    decisionCount: 0,
    discrepancyCount: 0,
  };
}

describe('parseBoardUrl', () => {
  test('parses an organization project URL', () => {
    const parsed = parseBoardUrl('https://github.com/orgs/example-org/projects/42');
    expect(parsed).toEqual({
      ownerType: 'org',
      owner: 'example-org',
      number: 42,
      url: 'https://github.com/orgs/example-org/projects/42',
    });
  });

  test('parses a user project URL', () => {
    const parsed = parseBoardUrl('https://github.com/users/demo/projects/7');
    expect(parsed).toEqual({
      ownerType: 'user',
      owner: 'demo',
      number: 7,
      url: 'https://github.com/users/demo/projects/7',
    });
  });

  test('accepts /views/<v>, trailing slash, query params, and fragment, normalizing url', () => {
    const parsed = parseBoardUrl(
      '  https://github.com/orgs/example-org/projects/12/views/2/?pane=issue&itemId=9#top  ',
    );
    expect(parsed).toEqual({
      ownerType: 'org',
      owner: 'example-org',
      number: 12,
      url: 'https://github.com/orgs/example-org/projects/12',
    });

    const userWithView = parseBoardUrl(
      'https://github.com/users/demo-99/projects/3/views/5?filter=open',
    );
    expect(userWithView).toEqual({
      ownerType: 'user',
      owner: 'demo-99',
      number: 3,
      url: 'https://github.com/users/demo-99/projects/3',
    });
  });

  test('rejects non-GitHub hosts, non-HTTPS schemes, invalid numbers, and malformed paths', () => {
    const invalidUrls = [
      '',
      '   ',
      'http://github.com/orgs/example-org/projects/42',
      'ftp://github.com/orgs/example-org/projects/42',
      'github.com/orgs/example-org/projects/42',
      'https://gitlab.com/orgs/example-org/projects/42',
      'https://github.com.example.net/orgs/example-org/projects/42',
      'https://github.com/orgs/example-org/projects/',
      'https://github.com/orgs/example-org/projects/0',
      'https://github.com/orgs/example-org/projects/-3',
      'https://github.com/orgs/example-org/projects/abc',
      'https://github.com/orgs/example-org/projects/42/settings',
      'https://github.com/orgs/example-org/projects/42/views/not-a-num',
      'https://github.com/orgs/bad_owner/projects/42',
      'https://github.com/users/user.bad/projects/42',
      'https://github.com/example-org/example-repo/projects/42',
      'https://github.com/orgs/org;rm-rf/projects/42',
      'https://github.com/orgs/org$(id)/projects/42',
      'https://github.com/orgs/example-org/projects/42|cat',
      'https://github.com/orgs/example-org/projects/42 && echo hi',
    ];

    for (const raw of invalidUrls) {
      expect(parseBoardUrl(raw)).toBeNull();
    }
  });
});

describe('fetchBoardPages', () => {
  const orgTarget: BoardTarget = {
    ownerType: 'org',
    owner: 'example-org',
    number: 42,
    url: 'https://github.com/orgs/example-org/projects/42',
  };

  const userTarget: BoardTarget = {
    ownerType: 'user',
    owner: 'demo',
    number: 7,
    url: 'https://github.com/users/demo/projects/7',
  };

  test('paginates across multiple pages and forwards exact -f / -F gh arguments', async () => {
    const calls: { command: string; args: string[]; on: string | null | undefined }[] = [];
    const page1 = makePageResponse('org', {
      hasNextPage: true,
      endCursor: 'cursor-1',
      itemIds: ['item-1', 'item-2'],
      totalCount: 3,
    });
    const page2 = makePageResponse('org', {
      hasNextPage: false,
      endCursor: null,
      itemIds: ['item-3'],
      totalCount: 3,
    });

    const execFn: ExecFn = (command, args = [], opts) => {
      calls.push({ command, args: [...args], on: opts?.on });
      const payload = calls.length === 1 ? page1 : page2;
      return Promise.resolve({ code: 0, stdout: JSON.stringify(payload), stderr: '' });
    };

    const pages = await fetchBoardPages(orgTarget, { execFn, isChecking: () => false });

    expect(pages).toEqual([page1, page2]);
    expect(calls).toHaveLength(2);
    expect(calls[0]?.command).toBe('gh');
    expect(calls[0]?.on).toBeNull();
    // Exact argument array: owner and after MUST use -f (raw string, never -F coercion); n uses -F.
    const queryArg0 = calls[0]?.args[3] ?? '';
    expect(queryArg0.startsWith('query=')).toBe(true);
    expect(calls[0]?.args).toEqual([
      'api',
      'graphql',
      '-f',
      queryArg0,
      '-f',
      'owner=example-org',
      '-F',
      'n=42',
    ]);
    expect(calls[1]?.args).toEqual([
      'api',
      'graphql',
      '-f',
      queryArg0,
      '-f',
      'owner=example-org',
      '-F',
      'n=42',
      '-f',
      'after=cursor-1',
    ]);
  });

  test('selects organization vs user GraphQL query and forwards machine option', async () => {
    const seenQueries: string[] = [];
    const seenMachines: (string | null | undefined)[] = [];
    const seenTimeouts: (number | undefined)[] = [];

    const execFn: ExecFn = (_command, args = [], opts) => {
      const queryArg = args.find((arg) => arg.startsWith('query=')) ?? '';
      seenQueries.push(queryArg);
      seenMachines.push(opts?.on);
      seenTimeouts.push(opts?.timeout);

      const isUser = queryArg.includes('user(login: $owner)');
      const payload = makePageResponse(isUser ? 'user' : 'org', {
        hasNextPage: false,
        endCursor: null,
        itemIds: ['item-a'],
      });
      return Promise.resolve({ code: 0, stdout: JSON.stringify(payload), stderr: '' });
    };

    const orgOptions: FetchBoardOptions = {
      machine: 'laptop',
      timeoutMs: 45_000,
      execFn,
      isChecking: () => false,
    };
    await fetchBoardPages(orgTarget, orgOptions);
    await fetchBoardPages(userTarget, { machine: 'desk', execFn, isChecking: () => false });

    expect(seenQueries[0]).toContain('organization(login: $owner)');
    expect(seenQueries[0]).toContain('ProjectV2SingleSelectField');
    expect(seenQueries[0]).toContain('status: fieldValueByName(name: "Status")');
    expect(seenQueries[0]).toContain('... on Issue');
    expect(seenQueries[0]).toContain('repository {\n            nameWithOwner');
    expect(seenQueries[0]).toContain(
      'parent {\n            number\n            repository {\n              nameWithOwner',
    );
    expect(seenQueries[0]).toContain(
      'blockedBy(first: 10) {\n            totalCount\n            nodes {\n              number\n              state\n              repository {\n                nameWithOwner',
    );
    expect(seenQueries[0]).toContain('... on PullRequest');
    expect(seenQueries[0]).toContain('... on DraftIssue');
    expect(seenQueries[1]).toContain('user(login: $owner)');
    expect(seenMachines).toEqual(['laptop', 'desk']);
    expect(seenTimeouts).toEqual([45_000, 60_000]);
  });

  test('blocks exec completely when checking() is true', async () => {
    let called = false;
    const execFn: ExecFn = () => {
      called = true;
      return Promise.resolve({ code: 0, stdout: '', stderr: '' });
    };

    await expect(fetchBoardPages(orgTarget, { execFn, isChecking: () => true })).rejects.toThrow(
      'Skipped GitHub board fetch during herdr-app check',
    );
    expect(called).toBe(false);
  });

  test('maps missing gh CLI failures to a clear message naming the machine it ran on', async () => {
    const rejectingExec: ExecFn = () => Promise.reject(new Error('spawn gh ENOENT'));
    await expect(
      fetchBoardPages(orgTarget, { execFn: rejectingExec, isChecking: () => false }),
    ).rejects.toThrow('GitHub CLI (gh) is not installed on this machine.');

    const exit127Exec: ExecFn = () =>
      Promise.resolve({
        code: 127,
        stdout: '',
        stderr: 'bash: gh: command not found',
      });
    await expect(
      fetchBoardPages(orgTarget, {
        machine: 'laptop',
        execFn: exit127Exec,
        isChecking: () => false,
      }),
    ).rejects.toThrow('GitHub CLI (gh) is not installed on machine "laptop".');
  });

  test('maps signed-out and auth errors to a clear message naming the machine it ran on', async () => {
    const signedOutExec: ExecFn = async () => ({
      code: 1,
      stdout: '',
      stderr: 'You are not logged into any GitHub hosts. Run gh auth login to authenticate.',
    });
    await expect(
      fetchBoardPages(orgTarget, { execFn: signedOutExec, isChecking: () => false }),
    ).rejects.toThrow(
      'GitHub CLI (gh) is not signed in on this machine. Run "gh auth login" on this machine.',
    );

    const badCredsExec: ExecFn = async () => ({
      code: 1,
      stdout: '',
      stderr: 'gh: HTTP 401: Bad credentials',
    });
    await expect(
      fetchBoardPages(orgTarget, {
        machine: 'desk',
        execFn: badCredsExec,
        isChecking: () => false,
      }),
    ).rejects.toThrow(
      'GitHub CLI (gh) is not signed in on machine "desk". Run "gh auth login" on machine "desk".',
    );
  });

  test('maps missing read:project scope errors to a clear message naming the machine', async () => {
    const scopeExec: ExecFn = async () => ({
      code: 1,
      stdout: JSON.stringify({
        errors: [
          {
            type: 'INSUFFICIENT_SCOPES',
            message: "Your token has not been granted the required scopes: ['read:project']",
          },
        ],
      }),
      stderr: '',
    });
    await expect(
      fetchBoardPages(orgTarget, {
        machine: 'laptop',
        execFn: scopeExec,
        isChecking: () => false,
      }),
    ).rejects.toThrow(
      'GitHub CLI (gh) on machine "laptop" needs the read:project scope. Run "gh auth refresh -s read:project" on machine "laptop".',
    );
  });

  test('throws on GraphQL errors array and missing projectV2', async () => {
    const graphqlErrorExec: ExecFn = async () => ({
      code: 0,
      stdout: JSON.stringify({
        errors: [{ message: 'Could not resolve to a ProjectV2 with the number 999.' }],
      }),
      stderr: '',
    });
    await expect(
      fetchBoardPages(orgTarget, { execFn: graphqlErrorExec, isChecking: () => false }),
    ).rejects.toThrow('Could not resolve to a ProjectV2 with the number 999.');

    const missingProjectExec: ExecFn = async () => ({
      code: 0,
      stdout: JSON.stringify({ data: { organization: { projectV2: null } } }),
      stderr: '',
    });
    await expect(
      fetchBoardPages(orgTarget, { execFn: missingProjectExec, isChecking: () => false }),
    ).rejects.toThrow('missing projectV2');
  });

  test('throws atomically on mid-pagination failure and maxPages truncation', async () => {
    let callCount = 0;
    const midFailExec: ExecFn = () => {
      callCount += 1;
      if (callCount === 1) {
        return Promise.resolve({
          code: 0,
          stdout: JSON.stringify(
            makePageResponse('org', {
              hasNextPage: true,
              endCursor: 'cursor-1',
              itemIds: ['item-1'],
            }),
          ),
          stderr: '',
        });
      }
      return Promise.resolve({
        code: 1,
        stdout: '',
        stderr: 'connection reset by peer',
      });
    };

    await expect(
      fetchBoardPages(orgTarget, { execFn: midFailExec, isChecking: () => false }),
    ).rejects.toThrow('connection reset by peer');

    let pageCounter = 0;
    const endlessExec: ExecFn = () => {
      pageCounter += 1;
      return Promise.resolve({
        code: 0,
        stdout: JSON.stringify(
          makePageResponse('org', {
            hasNextPage: true,
            endCursor: `cursor-${pageCounter}`,
            itemIds: [`item-${pageCounter}`],
          }),
        ),
        stderr: '',
      });
    };

    await expect(
      fetchBoardPages(orgTarget, { execFn: endlessExec, maxPages: 2, isChecking: () => false }),
    ).rejects.toThrow('exceeded the 2-page limit');
  });

  test('rejects totalCount mismatch, non-array nodes, null node, and missing totalCount', async () => {
    // Page 2 has nodes: null
    let e1aCall = 0;
    const nullNodesArrayExec: ExecFn = () => {
      e1aCall += 1;
      if (e1aCall === 1) {
        return Promise.resolve({
          code: 0,
          stdout: JSON.stringify(
            makePageResponse('org', {
              hasNextPage: true,
              endCursor: 'c1',
              itemIds: ['item-1', 'item-2'],
              totalCount: 3,
            }),
          ),
          stderr: '',
        });
      }
      return Promise.resolve({
        code: 0,
        stdout: JSON.stringify({
          data: {
            organization: {
              projectV2: {
                title: 'Example Board',
                url: orgTarget.url,
                items: {
                  totalCount: 3,
                  pageInfo: { hasNextPage: false, endCursor: null },
                  nodes: null,
                },
              },
            },
          },
        }),
        stderr: '',
      });
    };
    await expect(
      fetchBoardPages(orgTarget, { execFn: nullNodesArrayExec, isChecking: () => false }),
    ).rejects.toThrow('items.nodes is not an array');

    // Single page reports totalCount 250 while returning only 2 items
    const shortBoardExec: ExecFn = () =>
      Promise.resolve({
        code: 0,
        stdout: JSON.stringify(
          makePageResponse('org', {
            hasNextPage: false,
            endCursor: null,
            itemIds: ['item-1', 'item-2'],
            totalCount: 250,
          }),
        ),
        stderr: '',
      });
    await expect(
      fetchBoardPages(orgTarget, { execFn: shortBoardExec, isChecking: () => false }),
    ).rejects.toThrow('received 2 items but GitHub reported totalCount 250');

    // Null element inside items.nodes
    const nullNodeEntryExec: ExecFn = () =>
      Promise.resolve({
        code: 0,
        stdout: JSON.stringify({
          data: {
            organization: {
              projectV2: {
                title: 'Example Board',
                url: orgTarget.url,
                items: {
                  totalCount: 2,
                  pageInfo: { hasNextPage: false, endCursor: null },
                  nodes: [{ id: 'item-1' }, null],
                },
              },
            },
          },
        }),
        stderr: '',
      });
    await expect(
      fetchBoardPages(orgTarget, { execFn: nullNodeEntryExec, isChecking: () => false }),
    ).rejects.toThrow('null or malformed item');

    // Missing totalCount
    const missingTotalExec: ExecFn = () =>
      Promise.resolve({
        code: 0,
        stdout: JSON.stringify({
          data: {
            organization: {
              projectV2: {
                title: 'Example Board',
                url: orgTarget.url,
                items: {
                  pageInfo: { hasNextPage: false, endCursor: null },
                  nodes: [{ id: 'item-1' }],
                },
              },
            },
          },
        }),
        stderr: '',
      });
    await expect(
      fetchBoardPages(orgTarget, { execFn: missingTotalExec, isChecking: () => false }),
    ).rejects.toThrow('missing a valid items.totalCount');

    // Negative totalCount must also be rejected
    const negativeTotalExec: ExecFn = () =>
      Promise.resolve({
        code: 0,
        stdout: JSON.stringify(
          makePageResponse('org', {
            hasNextPage: false,
            endCursor: null,
            itemIds: [],
            totalCount: -1,
          }),
        ),
        stderr: '',
      });
    await expect(
      fetchBoardPages(orgTarget, { execFn: negativeTotalExec, isChecking: () => false }),
    ).rejects.toThrow('missing a valid items.totalCount');
  });

  test('pagination guards reject hasNextPage without cursor, missing pageInfo, stuck cursor, non-zero exit with JSON stdout, and enforce exact maxPages boundary', async () => {
    // HasNextPage true with null endCursor must fail
    const noCursorExec: ExecFn = () =>
      Promise.resolve({
        code: 0,
        stdout: JSON.stringify(
          makePageResponse('org', {
            hasNextPage: true,
            endCursor: null,
            itemIds: ['item-1'],
            totalCount: 2,
          }),
        ),
        stderr: '',
      });
    await expect(
      fetchBoardPages(orgTarget, { execFn: noCursorExec, isChecking: () => false }),
    ).rejects.toThrow('hasNextPage without a valid endCursor');

    // Missing pageInfo must fail
    const missingPageInfoExec: ExecFn = () =>
      Promise.resolve({
        code: 0,
        stdout: JSON.stringify({
          data: {
            organization: {
              projectV2: {
                title: 'Example Board',
                url: orgTarget.url,
                items: { totalCount: 1, nodes: [{ id: 'item-1' }] },
              },
            },
          },
        }),
        stderr: '',
      });
    await expect(
      fetchBoardPages(orgTarget, { execFn: missingPageInfoExec, isChecking: () => false }),
    ).rejects.toThrow('missing valid pageInfo');

    // Stuck cursor (same endCursor repeated) must fail
    const stuckCursorExec: ExecFn = () =>
      Promise.resolve({
        code: 0,
        stdout: JSON.stringify(
          makePageResponse('org', {
            hasNextPage: true,
            endCursor: 'same-cursor',
            itemIds: ['item-1'],
            totalCount: 2,
          }),
        ),
        stderr: '',
      });
    await expect(
      fetchBoardPages(orgTarget, { execFn: stuckCursorExec, isChecking: () => false }),
    ).rejects.toThrow('cursor did not advance');

    // Non-zero exit code with valid JSON stdout (and no GraphQL errors array) still fails
    const nonZeroJsonExec: ExecFn = () =>
      Promise.resolve({
        code: 1,
        stdout: JSON.stringify(
          makePageResponse('org', {
            hasNextPage: false,
            endCursor: null,
            itemIds: ['item-1'],
          }),
        ),
        stderr: 'unexpected CLI failure',
      });
    await expect(
      fetchBoardPages(orgTarget, { execFn: nonZeroJsonExec, isChecking: () => false }),
    ).rejects.toThrow('GitHub CLI (gh) failed on this machine: unexpected CLI failure');

    // Exact maxPages boundary succeeds when the maxPages-th page ends the board
    let boundaryCalls = 0;
    const exactBoundaryExec: ExecFn = () => {
      boundaryCalls += 1;
      const isLast = boundaryCalls === 2;
      return Promise.resolve({
        code: 0,
        stdout: JSON.stringify(
          makePageResponse('org', {
            hasNextPage: !isLast,
            endCursor: isLast ? null : 'c1',
            itemIds: [`item-${boundaryCalls}`],
            totalCount: 2,
          }),
        ),
        stderr: '',
      });
    };
    const exactPages = await fetchBoardPages(orgTarget, {
      execFn: exactBoundaryExec,
      maxPages: 2,
      isChecking: () => false,
    });
    expect(exactPages).toHaveLength(2);

    // Exit code 127 without "not found" text still reports gh is not installed on that machine
    const exit127Exec: ExecFn = () =>
      Promise.resolve({ code: 127, stdout: '', stderr: 'exec error' });
    await expect(
      fetchBoardPages(orgTarget, {
        execFn: exit127Exec,
        machine: 'vps',
        isChecking: () => false,
      }),
    ).rejects.toThrow('GitHub CLI (gh) is not installed on machine "vps".');

    // Negative totalCount is rejected as incomplete
    const negTotalExec: ExecFn = () =>
      Promise.resolve({
        code: 0,
        stdout: JSON.stringify(
          makePageResponse('org', {
            hasNextPage: false,
            endCursor: null,
            itemIds: [],
            totalCount: -1,
          }),
        ),
        stderr: '',
      });
    await expect(
      fetchBoardPages(orgTarget, { execFn: negTotalExec, isChecking: () => false }),
    ).rejects.toThrow('missing a valid items.totalCount');
  });
});

describe('cache', () => {
  test('returns null for corrupt or schema-invalid board config', () => {
    expect(parseBoardConfig(null)).toBeNull();
    expect(parseBoardConfig('{not valid json')).toBeNull();
    expect(parseBoardConfig({ url: 123, machine: null })).toBeNull();
  });

  test('round-trips cached factory snapshot and rejects URL mismatch or corrupt JSON', async () => {
    const { deps, writes } = makeMemoryCache();
    const boardUrl = 'https://github.com/orgs/example-org/projects/42';
    const entry: CachedFactory = {
      url: boardUrl,
      machine: 'desk',
      fetchedAtMs: 1_760_000_000_000,
      factory: makeSampleFactory(),
    };

    await saveCachedFactory(entry, deps);
    expect(writes).toHaveLength(1);
    expect(writes[0]?.path).toBe(FACTORY_CACHE_PATH);
    expect(writes[0]?.expected).toBeNull();

    expect(await loadCachedFactory(boardUrl, 'desk', deps)).toEqual(entry);
    // Trims surrounding whitespace on machine name when matching cache
    expect(await loadCachedFactory(boardUrl, '  desk  ', deps)).toEqual(entry);
    // Rejects URL mismatch
    expect(
      await loadCachedFactory('https://github.com/orgs/example-org/projects/99', 'desk', deps),
    ).toBeNull();
    // Rejects machine mismatch (different machine or local null)
    expect(await loadCachedFactory(boardUrl, null, deps)).toBeNull();
    expect(await loadCachedFactory(boardUrl, 'vps', deps)).toBeNull();

    // Board-only stations with role 'unknown' also round-trip through the cache schema
    const factoryWithUnknownRole = makeSampleFactory();
    factoryWithUnknownRole.stations = [
      ...factoryWithUnknownRole.stations,
      {
        id: 'board:done',
        code: 'B',
        label: 'Done',
        phaseId: 'phase-board-only',
        column: 'decisions',
        presence: 'board-only',
        role: 'unknown',
        cardIds: [],
        oldestPlacedAtMs: null,
        exits: [],
        metrics: { arrivals: null, departures: null, retries: null, waitingShare: null },
      },
    ];
    const unknownEntry: CachedFactory = {
      url: boardUrl,
      machine: 'desk',
      fetchedAtMs: 1_760_000_001_000,
      factory: factoryWithUnknownRole,
    };
    await saveCachedFactory(unknownEntry, deps);
    expect(await loadCachedFactory(boardUrl, 'desk', deps)).toEqual(unknownEntry);

    // Local (machine: null) entry matches null and blank whitespace, and rejects named machines
    const localEntry: CachedFactory = { ...entry, machine: null };
    await saveCachedFactory(localEntry, deps);
    expect(await loadCachedFactory(boardUrl, null, deps)).toEqual(localEntry);
    expect(await loadCachedFactory(boardUrl, '   ', deps)).toEqual(localEntry);
    expect(await loadCachedFactory(boardUrl, 'desk', deps)).toBeNull();

    const corrupt = makeMemoryCache({ [FACTORY_CACHE_PATH]: '{broken' });
    expect(await loadCachedFactory(boardUrl, 'desk', corrupt.deps)).toBeNull();

    const invalidFactory = makeMemoryCache({
      [FACTORY_CACHE_PATH]: JSON.stringify({
        url: boardUrl,
        machine: null,
        fetchedAtMs: 1_760_000_000_000,
        factory: { id: 'incomplete' },
      }),
    });
    expect(await loadCachedFactory(boardUrl, null, invalidFactory.deps)).toBeNull();
  });

  test('cache edge cases overwrite readable corrupt files and reject unreadable prior files on CAS host with filename remedy', async () => {
    const boardUrl = 'https://github.com/orgs/example-org/projects/42';
    const freshEntry: CachedFactory = {
      url: boardUrl,
      machine: 'desk',
      fetchedAtMs: 1_760_000_002_000,
      factory: makeSampleFactory(),
    };

    // 1. Cut/truncated readable JSON on disk counts as no cache and is cleanly overwritten via CAS
    const cutStore = makeMemoryCache({
      [FACTORY_CACHE_PATH]: '{"version":3,"url":"https://github.com/orgs/example-org',
    });
    expect(await loadCachedFactory(boardUrl, 'desk', cutStore.deps)).toBeNull();
    const cutSave = await saveCachedFactory(freshEntry, cutStore.deps);
    expect(cutSave.saved).toBe(true);
    expect(await loadCachedFactory(boardUrl, 'desk', cutStore.deps)).toEqual(freshEntry);

    // 2. Corrupt readable JSON on disk counts as no cache and is cleanly overwritten via CAS
    const corruptStore = makeMemoryCache({ [FACTORY_CACHE_PATH]: 'not-json!!!' });
    expect(await loadCachedFactory(boardUrl, 'desk', corruptStore.deps)).toBeNull();
    const corruptSave = await saveCachedFactory(freshEntry, corruptStore.deps);
    expect(corruptSave.saved).toBe(true);
    expect(await loadCachedFactory(boardUrl, 'desk', corruptStore.deps)).toEqual(freshEntry);

    // 3. Unreadable / oversized (> 1 MiB) prior cache file on an honest compare-and-swap host:
    // readTextFile rejects, writeTextFile(path, text, null) rejects because the file exists,
    // file stays untouched, and notice names factory-cache.json to remove.
    const rawOnDisk = new Map<string, string>([[FACTORY_CACHE_PATH, 'oversized-prior-bytes']]);
    const honestCasUnreadableDeps: CacheDeps = {
      appHome: () => TEST_HOME,
      checking: () => false,
      readTextFile: (path) => {
        if (rawOnDisk.has(path)) {
          return Promise.reject(new Error('file exceeds 1 MiB read limit'));
        }
        return Promise.resolve(null);
      },
      writeTextFile: (path, text, expected) => {
        const current = rawOnDisk.get(path) ?? null;
        if (current !== expected) {
          return Promise.reject(new Error('stale snapshot'));
        }
        rawOnDisk.set(path, text);
        return Promise.resolve(null);
      },
    };

    expect(await loadCachedFactory(boardUrl, 'desk', honestCasUnreadableDeps)).toBeNull();
    const unreadableCacheSave = await saveCachedFactory(freshEntry, honestCasUnreadableDeps);
    expect(unreadableCacheSave).toEqual({
      saved: false,
      reason: 'unreadable-prior',
      message: 'stale snapshot',
    });
    expect(rawOnDisk.get(FACTORY_CACHE_PATH)).toBe('oversized-prior-bytes');
    expect(formatCacheNotice(unreadableCacheSave)).toBe(
      'Cache save failed. Remove data/simian-space/factory-cache.json from your Herdr home to let caching resume. Live refreshes still work.',
    );
  });

  test('never writes cache files when checking() is true', async () => {
    const { deps, writes } = makeMemoryCache({}, true);

    await saveCachedFactory(
      {
        url: 'https://github.com/orgs/example-org/projects/42',
        machine: null,
        fetchedAtMs: 1_760_000_000_000,
        factory: makeSampleFactory(),
      },
      deps,
    );

    expect(writes).toHaveLength(0);
  });

  test('cache schema version rejects missing/mismatched versions and corrupt cards, missing fetchedAtMs, bad field types, or empty config URL', async () => {
    const boardUrl = 'https://github.com/orgs/example-org/projects/42';
    const validEntry = {
      version: FACTORY_CACHE_VERSION,
      url: boardUrl,
      machine: 'desk',
      fetchedAtMs: 1_760_000_000_000,
      factory: makeSampleFactory(),
    };

    // Baseline valid versioned entry loads cleanly
    expect(
      await loadCachedFactory(
        boardUrl,
        'desk',
        makeMemoryCache({ [FACTORY_CACHE_PATH]: JSON.stringify(validEntry) }).deps,
      ),
    ).not.toBeNull();

    // Missing or mismatched cache version is rejected
    for (const badVersion of [undefined, 1, 2, 3, 4, FACTORY_CACHE_VERSION + 1, '4', null]) {
      const payload = { ...validEntry, version: badVersion };
      if (badVersion === undefined) {
        delete (payload as Record<string, unknown>).version;
      }
      expect(
        await loadCachedFactory(
          boardUrl,
          'desk',
          makeMemoryCache({ [FACTORY_CACHE_PATH]: JSON.stringify(payload) }).deps,
        ),
      ).toBeNull();
    }

    // A single corrupt card alongside valid cards rejects the entire cache (never skips silently)
    const corruptCardEntry = {
      ...validEntry,
      factory: {
        ...validEntry.factory,
        cards: [...validEntry.factory.cards, { id: 'bad-card', title: 42 }],
      },
    };
    expect(
      await loadCachedFactory(
        boardUrl,
        'desk',
        makeMemoryCache({ [FACTORY_CACHE_PATH]: JSON.stringify(corruptCardEntry) }).deps,
      ),
    ).toBeNull();

    // A corrupt station alongside valid stations rejects the entire cache
    const corruptStationEntry = {
      ...validEntry,
      factory: {
        ...validEntry.factory,
        stations: [...validEntry.factory.stations, { id: 'bad-st', role: 'bogus' }],
      },
    };
    expect(
      await loadCachedFactory(
        boardUrl,
        'desk',
        makeMemoryCache({ [FACTORY_CACHE_PATH]: JSON.stringify(corruptStationEntry) }).deps,
      ),
    ).toBeNull();

    // Missing or non-finite fetchedAtMs is rejected
    for (const badTime of [undefined, null, '1760000000000']) {
      const payload: Record<string, unknown> = { ...validEntry, fetchedAtMs: badTime };
      if (badTime === undefined) delete payload.fetchedAtMs;
      expect(
        await loadCachedFactory(
          boardUrl,
          'desk',
          makeMemoryCache({ [FACTORY_CACHE_PATH]: JSON.stringify(payload) }).deps,
        ),
      ).toBeNull();
    }

    // Invalid field types on Card and Factory are rejected
    const badCardOverrides: Record<string, unknown>[] = [
      { kind: 'not-a-kind' },
      { itemType: 'unknown-type' },
      { trackerState: 'merged' },
      { flag: 'urgent' },
      { blockedByTotal: -1 },
      { blockedByTotal: 1.5 },
      { isParent: 'yes' },
      { childKeys: [123] },
      { blockedByKeys: 'org/repo#1' },
      { placedAtMs: 'yesterday' },
    ];
    for (const override of badCardOverrides) {
      const badEntry = {
        ...validEntry,
        factory: {
          ...validEntry.factory,
          cards: [{ ...validEntry.factory.cards[0], ...override }],
        },
      };
      expect(
        await loadCachedFactory(
          boardUrl,
          'desk',
          makeMemoryCache({ [FACTORY_CACHE_PATH]: JSON.stringify(badEntry) }).deps,
        ),
      ).toBeNull();
    }

    const badFactoryOverrides: Record<string, unknown>[] = [
      { decisionCount: '3' },
      { lineState: 'broken' },
      { refreshedAtMs: null },
      { unclassifiedCardIds: [42] },
    ];
    for (const override of badFactoryOverrides) {
      const badEntry = {
        ...validEntry,
        factory: { ...validEntry.factory, ...override },
      };
      expect(
        await loadCachedFactory(
          boardUrl,
          'desk',
          makeMemoryCache({ [FACTORY_CACHE_PATH]: JSON.stringify(badEntry) }).deps,
        ),
      ).toBeNull();
    }

    // Empty/whitespace config URL and explicit wrong config version rejected; legacy unversioned config still accepted
    for (const badConfig of [
      { version: BOARD_CONFIG_VERSION, url: '', machine: null },
      { version: BOARD_CONFIG_VERSION, url: '   ', machine: null },
      { version: BOARD_CONFIG_VERSION + 1, url: boardUrl, machine: null },
      { version: BOARD_CONFIG_VERSION, url: boardUrl, machine: '   ' },
    ]) {
      expect(parseBoardConfig(badConfig)).toBeNull();
    }
    expect(parseBoardConfig({ url: boardUrl, machine: null })).toEqual({
      url: boardUrl,
      machine: null,
    });
  });

  test('writes compact JSON, refuses to write past the 1 MiB read limit, and formats a visible on-screen notice', async () => {
    expect(utf8ByteLength('abc')).toBe(3);
    expect(utf8ByteLength('é')).toBe(2);
    expect(utf8ByteLength('◆')).toBe(3);
    expect(utf8ByteLength('🟢')).toBe(4);

    const { deps, writes } = makeMemoryCache();
    const boardUrl = 'https://github.com/orgs/example-org/projects/42';
    const entry: CachedFactory = {
      url: boardUrl,
      machine: null,
      fetchedAtMs: 1_760_000_000_000,
      factory: makeSampleFactory(),
    };

    const saved = await saveCachedFactory(entry, deps);
    expect(saved.saved).toBe(true);
    expect(formatCacheNotice(saved)).toBeNull();
    const rawWritten = writes[0]?.text ?? '';
    // Compact JSON has no pretty-printed indentation newlines
    expect(rawWritten).not.toContain('\n  ');
    expect(JSON.parse(rawWritten).version).toBe(FACTORY_CACHE_VERSION);
    expect(utf8ByteLength(rawWritten)).toBeLessThan(
      utf8ByteLength(JSON.stringify({ version: FACTORY_CACHE_VERSION, ...entry }, null, 2)),
    );

    // Refuses to write when serialized size exceeds the configured limit (and real 1 MiB limit)
    const limited = makeMemoryCache();
    const tooSmallLimit = await saveCachedFactory(entry, { ...limited.deps, maxBytes: 128 });
    expect(limited.writes).toHaveLength(0);
    expect(tooSmallLimit.saved).toBe(false);
    if (!tooSmallLimit.saved && tooSmallLimit.reason === 'too-large') {
      expect(tooSmallLimit.bytes).toBeGreaterThan(128);
      expect(tooSmallLimit.maxBytes).toBe(128);
    }
    const notice = formatCacheNotice(tooSmallLimit);
    expect(notice).not.toBeNull();
    expect(notice).toContain('too large to cache');

    // Real 1 MiB boundary check: > MAX_CACHE_BYTES is refused without calling writeTextFile
    const giant = makeMemoryCache();
    const firstCard = entry.factory.cards[0];
    expect(firstCard).toBeDefined();
    if (!firstCard) return;
    const hugeTitle = 'x'.repeat(MAX_CACHE_BYTES + 100);
    const hugeEntry: CachedFactory = {
      ...entry,
      factory: {
        ...entry.factory,
        cards: [{ ...firstCard, title: hugeTitle }],
      },
    };
    const hugeRes = await saveCachedFactory(hugeEntry, giant.deps);
    expect(giant.writes).toHaveLength(0);
    expect(hugeRes.saved).toBe(false);
    if (!hugeRes.saved) {
      expect(hugeRes.reason).toBe('too-large');
    }

    // Write failure returns structured result and visible notice instead of throwing uncaught
    const failingDeps: CacheDeps = {
      ...makeMemoryCache().deps,
      writeTextFile: () => Promise.reject(new Error('CAS conflict')),
    };
    const failedRes = await saveCachedFactory(entry, failingDeps);
    expect(failedRes).toEqual({
      saved: false,
      reason: 'write-failed',
      message: 'CAS conflict',
    });
    expect(formatCacheNotice({ saved: false, reason: 'checking' })).toBeNull();
    expect(formatCacheNotice(failedRes)).toBe(
      'Could not save the board cache this time. Live refreshes still work.',
    );
  });
});

describe('io/commands overlay failure ordering', () => {
  test('peekTerminal, assistTerminal, and focusTerminal run the command first and close the overlay only on success', () => {
    const events: string[] = [];
    const liveT7 = () => [{ address: 't7', state: 'live' }];
    const okDeps: CommandDeps = {
      terminals: liveT7,
      run: (cmd, args) => {
        events.push(`run:${cmd}:${String((args as { terminal?: string } | undefined)?.terminal)}`);
        return null;
      },
      openOverlay: (opts) => {
        events.push(`openOverlay:${opts.key ?? ''}:${String(opts.width)}x${String(opts.height)}`);
        return 'win-1';
      },
      closeOverlay: (id) => {
        events.push(`closeOverlay:${id}`);
        return null;
      },
    };

    expect(peekTerminal({ address: 't7' }, 'ov-1', okDeps)).toEqual({ data: true, error: null });
    expect(events).toEqual(['run:terminal.peek:t7', 'closeOverlay:ov-1']);

    events.length = 0;
    expect(assistTerminal({ address: 't7' }, 'ov-2', { width: 1600, height: 960 }, okDeps)).toEqual(
      { data: true, error: null },
    );
    expect(events).toEqual(['openOverlay:simian-space-assist-t7:780x520', 'closeOverlay:ov-2']);

    // Compact 650x535 viewport caps Assist overlay to viewport minus margins
    events.length = 0;
    expect(assistTerminal({ address: 't7' }, 'ov-2b', { width: 650, height: 535 }, okDeps)).toEqual(
      { data: true, error: null },
    );
    expect(events).toEqual(['openOverlay:simian-space-assist-t7:602x487', 'closeOverlay:ov-2b']);

    // Narrow pane / unknown viewport passes 0.9 window share instead of undersized or overflowing pixels
    events.length = 0;
    expect(assistTerminal({ address: 't7' }, 'ov-2c', { width: 400, height: 900 }, okDeps)).toEqual(
      { data: true, error: null },
    );
    expect(events).toEqual(['openOverlay:simian-space-assist-t7:0.9x520', 'closeOverlay:ov-2c']);

    events.length = 0;
    expect(assistTerminal({ address: 't7' }, 'ov-2d', null, okDeps)).toEqual({
      data: true,
      error: null,
    });
    expect(events).toEqual(['openOverlay:simian-space-assist-t7:0.9x0.9', 'closeOverlay:ov-2d']);

    // When host window viewport_size is known, narrow pane and null pane both size from the window (780x520)
    const wideWinDeps: CommandDeps = {
      ...okDeps,
      readWindowViewport: () => ({ width: 1600, height: 960 }),
    };
    events.length = 0;
    expect(
      assistTerminal({ address: 't7' }, 'ov-2e', { width: 400, height: 900 }, wideWinDeps),
    ).toEqual({ data: true, error: null });
    expect(events).toEqual(['openOverlay:simian-space-assist-t7:780x520', 'closeOverlay:ov-2e']);

    events.length = 0;
    expect(assistTerminal({ address: 't7' }, 'ov-2f', null, wideWinDeps)).toEqual({
      data: true,
      error: null,
    });
    expect(events).toEqual(['openOverlay:simian-space-assist-t7:780x520', 'closeOverlay:ov-2f']);

    // Checked reader readWindowViewportSize accepts finite positive sizes and rejects all bad inputs
    expect(readWindowViewportSize({ viewport_size: () => ({ width: 1600, height: 960 }) })).toEqual(
      { width: 1600, height: 960 },
    );
    expect(readWindowViewportSize(undefined)).toBeNull();
    expect(readWindowViewportSize(null)).toBeNull();
    expect(readWindowViewportSize('not-an-object')).toBeNull();
    expect(readWindowViewportSize({})).toBeNull();
    expect(readWindowViewportSize({ viewport_size: 123 })).toBeNull();
    expect(
      readWindowViewportSize({
        viewport_size: () => {
          throw new Error('no window');
        },
      }),
    ).toBeNull();
    expect(readWindowViewportSize({ viewport_size: () => null })).toBeNull();
    expect(readWindowViewportSize({ viewport_size: () => '1600x960' })).toBeNull();
    expect(readWindowViewportSize({ viewport_size: () => ({ width: 0, height: 960 }) })).toBeNull();
    expect(
      readWindowViewportSize({ viewport_size: () => ({ width: 1600, height: 0 }) }),
    ).toBeNull();
    expect(
      readWindowViewportSize({ viewport_size: () => ({ width: -10, height: 960 }) }),
    ).toBeNull();
    expect(
      readWindowViewportSize({ viewport_size: () => ({ width: 1600, height: -5 }) }),
    ).toBeNull();
    expect(
      readWindowViewportSize({ viewport_size: () => ({ width: Number.NaN, height: 960 }) }),
    ).toBeNull();
    expect(
      readWindowViewportSize({
        viewport_size: () => ({ width: 1600, height: Number.POSITIVE_INFINITY }),
      }),
    ).toBeNull();
    expect(
      readWindowViewportSize({ viewport_size: () => ({ width: '1600', height: 960 }) }),
    ).toBeNull();

    events.length = 0;
    expect(focusTerminal({ address: 't7', paneId: 'pane-1' }, 'ov-3', okDeps)).toEqual({
      data: true,
      error: null,
    });
    expect(events).toEqual(['run:agent.focus:t7', 'closeOverlay:ov-3']);

    // Docked mode (overlayId null) never calls closeOverlay
    events.length = 0;
    expect(peekTerminal({ address: 't7' }, null, okDeps)).toEqual({ data: true, error: null });
    expect(events).toEqual(['run:terminal.peek:t7']);

    // Failure path: when run() or openOverlay() throws, closeOverlay is NEVER called so the overlay and selection remain
    const closedOnFailure: string[] = [];
    const failDeps: CommandDeps = {
      terminals: liveT7,
      run: () => {
        throw new Error('terminal gone');
      },
      openOverlay: () => {
        throw new Error('overlay refused');
      },
      closeOverlay: (id) => {
        closedOnFailure.push(id);
        return null;
      },
    };

    expect(peekTerminal({ address: 't7' }, 'ov-stay', failDeps)).toEqual({
      data: null,
      error: 'terminal gone',
    });
    expect(assistTerminal({ address: 't7' }, 'ov-stay', null, failDeps)).toEqual({
      data: null,
      error: 'overlay refused',
    });
    expect(focusTerminal({ address: 't7', paneId: 'pane-1' }, 'ov-stay', failDeps)).toEqual({
      data: null,
      error: 'terminal gone',
    });
    expect(closedOnFailure).toEqual([]);
  });

  test('pre-check distinguishes finished, unrecognized/missing state, and not-listed with exact standalone sentences, precheckFailure tag, and zero calls across all four actions', () => {
    const calls: string[] = [];
    let terminalReads = 0;
    let agentReads = 0;
    const makeCheckedDeps = (
      terminalEntries: readonly unknown[],
      agentEntries: readonly unknown[] = [],
    ): CommandDeps => ({
      terminals: () => {
        terminalReads += 1;
        return terminalEntries;
      },
      agents: () => {
        agentReads += 1;
        return agentEntries;
      },
      run: (cmd, args) => {
        calls.push(`run:${cmd}:${JSON.stringify(args)}`);
        return null;
      },
      openOverlay: (opts) => {
        calls.push(`openOverlay:${opts.key ?? ''}`);
        return 'win-x';
      },
      closeOverlay: (id) => {
        calls.push(`closeOverlay:${id}`);
        return null;
      },
    });

    expect(ERROR_TERMINAL_NOT_RUNNING).toBe('This terminal is no longer running.');
    expect(ERROR_TERMINAL_STATE_UNRECOGNIZED).toBe('Terminal state unrecognized. Nothing ran.');
    expect(ERROR_TERMINAL_NOT_LISTED).toBe('Herdr no longer lists this terminal.');

    // 1. Absent from BOTH terminals() and agents() -> 'not-listed'
    const notListedDeps = makeCheckedDeps(
      [{ address: 'other/t1', state: 'live' }],
      [{ address: 'other/t1', status: 'working' }],
    );
    const expectedNotListed = {
      data: null,
      error: 'Herdr no longer lists this terminal.',
      standalone: true,
      precheckFailure: 'not-listed' as const,
    };

    const peekNotListed = peekTerminal({ address: 't7' }, 'ov-1', notListedDeps);
    const assistNotListed = assistTerminal({ address: 't7' }, 'ov-2', null, notListedDeps);
    const focusPaneNotListed = focusTerminal(
      { address: 't7', paneId: 'p1' },
      'ov-3',
      notListedDeps,
    );
    const focusPanelessNotListed = focusTerminal(
      { address: 't7', paneId: null },
      'ov-4',
      notListedDeps,
    );
    const pinNotListed = pinTerminal({ address: 't7', pinned: false }, notListedDeps);

    expect(peekNotListed).toEqual(expectedNotListed);
    expect(assistNotListed).toEqual(expectedNotListed);
    expect(focusPaneNotListed).toEqual(expectedNotListed);
    expect(focusPanelessNotListed).toEqual(expectedNotListed);
    expect(pinNotListed).toEqual(expectedNotListed);
    expect(calls).toEqual([]);
    expect(terminalReads).toBe(5);
    expect(agentReads).toBe(5);

    // Standalone notices render verbatim without an action prefix; raw throws keep the prefix
    expect(formatCommandErrorNotice('Peek', peekNotListed)).toBe(
      'Herdr no longer lists this terminal.',
    );
    expect(formatCommandErrorNotice('Peek', { error: 'host error' })).toBe(
      'Peek failed: host error',
    );
    expect(formatCommandErrorNotice('Peek', { error: null })).toBeNull();

    // 2. Listed as 'finished' in terminals() EVEN THOUGH agents() still has it -> 'finished'
    terminalReads = 0;
    agentReads = 0;
    const finishedDeps = makeCheckedDeps(
      [{ address: 'vps/t7', state: 'finished' }],
      [{ address: 'vps/t7', status: 'working' }],
    );
    const expectedFinished = {
      data: null,
      error: 'This terminal is no longer running.',
      standalone: true,
      precheckFailure: 'finished' as const,
    };
    expect(peekTerminal({ address: 'vps/t7' }, 'ov-5', finishedDeps)).toEqual(expectedFinished);
    expect(assistTerminal({ address: 'vps/t7' }, 'ov-6', null, finishedDeps)).toEqual(
      expectedFinished,
    );
    expect(focusTerminal({ address: 'vps/t7', paneId: 'p1' }, 'ov-7', finishedDeps)).toEqual(
      expectedFinished,
    );
    expect(pinTerminal({ address: 'vps/t7', pinned: true }, finishedDeps)).toEqual(
      expectedFinished,
    );
    expect(formatCommandErrorNotice('Focus', expectedFinished)).toBe(
      'This terminal is no longer running.',
    );
    expect(calls).toEqual([]);
    expect(terminalReads).toBe(4);
    expect(agentReads).toBe(0);

    // 3. Listed with an unrecognized state ('suspended') OR missing state key -> 'unrecognized-state'
    const expectedUnrecognized = {
      data: null,
      error: 'Terminal state unrecognized. Nothing ran.',
      standalone: true,
      precheckFailure: 'unrecognized-state' as const,
    };
    for (const entry of [
      { address: 't4', state: 'suspended', status: 'working' },
      { address: 't4', status: 'working' },
    ]) {
      terminalReads = 0;
      agentReads = 0;
      const unrecDeps = makeCheckedDeps([entry], [{ address: 't4', status: 'working' }]);
      expect(peekTerminal({ address: 't4' }, 'ov-u1', unrecDeps)).toEqual(expectedUnrecognized);
      expect(assistTerminal({ address: 't4' }, 'ov-u2', null, unrecDeps)).toEqual(
        expectedUnrecognized,
      );
      expect(focusTerminal({ address: 't4', paneId: 'p1' }, 'ov-u3', unrecDeps)).toEqual(
        expectedUnrecognized,
      );
      expect(pinTerminal({ address: 't4', pinned: false }, unrecDeps)).toEqual(
        expectedUnrecognized,
      );
      expect(formatCommandErrorNotice('Assist', expectedUnrecognized)).toBe(
        'Terminal state unrecognized. Nothing ran.',
      );
      expect(calls).toEqual([]);
      expect(terminalReads).toBe(4);
      expect(agentReads).toBe(0);
    }

    // Fallback body present in agents() only (absent from terminals()): command runs normally
    terminalReads = 0;
    agentReads = 0;
    const fallbackDeps = makeCheckedDeps([], [{ address: 't-fb', status: 'working' }]);
    expect(peekTerminal({ address: 't-fb' }, 'ov-fb-1', fallbackDeps)).toEqual({
      data: true,
      error: null,
    });
    expect(assistTerminal({ address: 't-fb' }, 'ov-fb-2', null, fallbackDeps)).toEqual({
      data: true,
      error: null,
    });
    expect(focusTerminal({ address: 't-fb', paneId: 'p1' }, 'ov-fb-3', fallbackDeps)).toEqual({
      data: true,
      error: null,
    });
    expect(pinTerminal({ address: 't-fb', pinned: false }, fallbackDeps)).toEqual({
      data: true,
      error: null,
    });
    expect(terminalReads).toBe(4);
    expect(agentReads).toBe(4);
    expect(calls).toEqual([
      'run:terminal.peek:{"terminal":"t-fb"}',
      'closeOverlay:ov-fb-1',
      'openOverlay:simian-space-assist-t-fb',
      'closeOverlay:ov-fb-2',
      'run:agent.focus:{"terminal":"t-fb"}',
      'closeOverlay:ov-fb-3',
      'run:terminal.pin:{"terminal":"t-fb","pinned":true}',
    ]);

    // Present live target in terminals(): reads terminals once per call, skips agents(), proceeds normally
    calls.length = 0;
    terminalReads = 0;
    agentReads = 0;
    const presentDeps = makeCheckedDeps([{ address: 'vps/t7', state: 'live' }], []);
    expect(peekTerminal({ address: 'vps/t7' }, 'ov-8', presentDeps)).toEqual({
      data: true,
      error: null,
    });
    expect(assistTerminal({ address: 'vps/t7' }, 'ov-9', null, presentDeps)).toEqual({
      data: true,
      error: null,
    });
    expect(focusTerminal({ address: 'vps/t7', paneId: 'p1' }, 'ov-10', presentDeps)).toEqual({
      data: true,
      error: null,
    });
    expect(pinTerminal({ address: 'vps/t7', pinned: false }, presentDeps)).toEqual({
      data: true,
      error: null,
    });
    expect(terminalReads).toBe(4);
    expect(agentReads).toBe(0);
    expect(calls).toEqual([
      'run:terminal.peek:{"terminal":"vps/t7"}',
      'closeOverlay:ov-8',
      'openOverlay:simian-space-assist-vps/t7',
      'closeOverlay:ov-9',
      'run:agent.focus:{"terminal":"vps/t7"}',
      'closeOverlay:ov-10',
      'run:terminal.pin:{"terminal":"vps/t7","pinned":true}',
    ]);
  });

  test('closeModOverlay, focusTerminal paneless fallback, pinTerminal, and openExternalUrl enforce guards and report errors', () => {
    const calls: string[] = [];
    const liveT9 = () => [{ address: 't9', state: 'live' }];
    const deps: CommandDeps = {
      terminals: liveT9,
      run: (cmd, args) => {
        calls.push(`${cmd}:${JSON.stringify(args)}`);
        return null;
      },
      closeOverlay: (id) => {
        calls.push(`close:${id}`);
        return null;
      },
    };

    // closeModOverlay: null/empty is a no-op returning data: false; non-empty closes; throws return error
    expect(closeModOverlay(null, deps)).toEqual({ data: false, error: null });
    expect(closeModOverlay('', deps)).toEqual({ data: false, error: null });
    expect(closeModOverlay('ov-9', deps)).toEqual({ data: true, error: null });
    expect(calls).toEqual(['close:ov-9']);
    expect(
      closeModOverlay('ov-err', {
        closeOverlay: () => {
          throw new Error('close failed');
        },
      }),
    ).toEqual({ data: null, error: 'close failed' });

    // focusTerminal paneless fallback invokes terminal.peek
    calls.length = 0;
    expect(focusTerminal({ address: 't9', paneId: null }, 'ov-10', deps)).toEqual({
      data: true,
      error: null,
    });
    expect(calls).toEqual(['terminal.peek:{"terminal":"t9"}', 'close:ov-10']);

    // pinTerminal refuses null pinned state, toggles boolean pinned state, and captures throws
    calls.length = 0;
    expect(pinTerminal({ address: 't9', pinned: null }, deps)).toEqual({
      data: null,
      error: 'Pinned state unavailable for this terminal',
    });
    expect(pinTerminal({ address: 't9', pinned: false }, deps)).toEqual({
      data: true,
      error: null,
    });
    expect(pinTerminal({ address: 't9', pinned: true }, deps)).toEqual({
      data: true,
      error: null,
    });
    expect(calls).toEqual([
      'terminal.pin:{"terminal":"t9","pinned":true}',
      'terminal.pin:{"terminal":"t9","pinned":false}',
    ]);
    expect(
      pinTerminal(
        { address: 't9', pinned: false },
        {
          terminals: liveT9,
          run: () => {
            throw new Error('pin denied');
          },
        },
      ),
    ).toEqual({ data: null, error: 'pin denied' });

    // openExternalUrl accepts http(s), rejects non-http(s), and catches opener errors
    const opened: string[] = [];
    const okCx = {
      open_url: (url: string) => {
        opened.push(url);
      },
    };
    expect(openExternalUrl('javascript:alert(1)', okCx)).toEqual({
      data: null,
      error: 'URL must start with http:// or https://',
    });
    expect(openExternalUrl('file:///etc/passwd', okCx)).toEqual({
      data: null,
      error: 'URL must start with http:// or https://',
    });
    expect(openExternalUrl('https://github.com/example-org/example-repo/issues/1', okCx)).toEqual({
      data: true,
      error: null,
    });
    expect(opened).toEqual(['https://github.com/example-org/example-repo/issues/1']);
    expect(
      openExternalUrl('https://github.com/example-org/example-repo/issues/1', {
        open_url: () => {
          throw new Error('no browser');
        },
      }),
    ).toEqual({ data: null, error: 'no browser' });
  });
});

describe('io/herdr reader', () => {
  test('isChecking, isWindowVisible, and readHerdrInput normalize and validate Herdr store rows via injected fakes', () => {
    expect(herdrIsChecking({ checking: () => true })).toBe(true);
    expect(herdrIsChecking({ checking: () => false })).toBe(false);

    // isWindowVisible is false ONLY when window().visible === false
    expect(isWindowVisible({ window: () => ({ visible: true }) as never })).toBe(true);
    expect(isWindowVisible({ window: () => null })).toBe(true);
    expect(isWindowVisible({ window: () => ({ visible: false }) as never })).toBe(false);

    const fakeDeps: HerdrReaderDeps = {
      machines: () => [
        { name: '  ', layout: 'ready' } as never,
        { name: ' vps ', layout: 'unavailable' } as never,
      ],
      spaces: () => [
        {
          id: 'sp-1',
          name: 'Alpha',
          named: true,
          folder: '/work/alpha',
          machine: '  ',
          branch: ' main ',
          active: true,
        } as never,
        {
          id: 'vps/sp-2',
          name: 'Remote',
          named: false,
          folder: '',
          machine: 'vps',
          branch: '',
          active: false,
        } as never,
      ],
      agents: () => [
        {
          address: 't1',
          pane: ' p1 ',
          space: ' sp-1 ',
          space_name: ' Alpha ',
          tab: ' tab-1 ',
          status: 'working',
          since: 1_760_000_000_000,
          app: ' claude ',
          program: { name: 'claude' },
          title: ' Runner ',
          pane_name: ' Lead ',
          pinned: true,
          focused: true,
        } as never,
        // Unrecognized non-empty status word stays preserved as 'unknown'
        {
          address: 't-unknown',
          pane: ' p2 ',
          space: ' sp-1 ',
          space_name: ' Alpha ',
          tab: ' tab-2 ',
          status: 'paused',
          since: 1_760_000_001_000,
          app: ' custom ',
          program: { name: 'custom' },
          title: ' Paused ',
          pane_name: null,
          pinned: false,
          focused: false,
        } as never,
        // Empty status is skipped (not an agent)
        {
          address: 't-empty',
          pane: null,
          space: null,
          space_name: null,
          tab: null,
          status: '   ',
          since: Number.NaN,
          app: null,
          program: null,
          title: null,
          pane_name: null,
          pinned: false,
          focused: false,
        } as never,
      ],
      panes: () => [
        {
          pane: 'p1',
          terminal: ' t1 ',
          tab: 'tab-1',
          title: '  ',
          name: ' Lead ',
          cwd: '/work/alpha',
          branch: ' feat/x ',
          focused: true,
        } as never,
      ],
      terminals: () => [
        {
          address: 't1',
          state: 'live',
          status: 'working',
          status_ms: 1_760_000_000_000,
          name: 'Lead',
          cwd: '/work/alpha',
        } as never,
        null as never,
      ],
    };

    const input = readHerdrInput(fakeDeps);
    expect(input.machines).toEqual([
      { name: null, layout: 'ready' },
      { name: 'vps', layout: 'unavailable' },
    ]);
    expect(input.spaces).toEqual([
      {
        id: 'sp-1',
        name: 'Alpha',
        named: true,
        folder: '/work/alpha',
        machine: null,
        branch: 'main',
        active: true,
      },
      {
        id: 'vps/sp-2',
        name: 'Remote',
        named: false,
        folder: null,
        machine: 'vps',
        branch: null,
        active: false,
      },
    ]);
    expect(input.agents).toEqual([
      {
        address: 't1',
        pane: 'p1',
        space: 'sp-1',
        tab: 'tab-1',
        status: 'working',
        sinceMs: 1_760_000_000_000,
        app: 'claude',
        programName: 'claude',
        title: 'Runner',
        paneName: 'Lead',
        pinned: true,
        focused: true,
      },
      {
        address: 't-unknown',
        pane: 'p2',
        space: 'sp-1',
        tab: 'tab-2',
        status: 'unknown',
        sinceMs: 1_760_000_001_000,
        app: 'custom',
        programName: 'custom',
        title: 'Paused',
        paneName: null,
        pinned: false,
        focused: false,
      },
    ]);
    expect(input.panes).toEqual([
      {
        pane: 'p1',
        terminal: 't1',
        tab: 'tab-1',
        title: null,
        name: 'Lead',
        cwd: '/work/alpha',
        branch: 'feat/x',
        focused: true,
      },
    ]);
    expect(input.terminals).toHaveLength(1);
    expect(input.terminals[0]?.address).toBe('t1');
  });

  test('readHerdrInput and command pre-check agree on missing status, padded addresses, and skip non-string addresses without throwing', () => {
    const rawAgents: readonly unknown[] = [
      // Case A: missing or undefined status key -> skipped by reader and refused by pre-check
      { address: 't-no-status' },
      { address: 't-undef-status', status: undefined },
      // Case B: padded address -> trimmed by both reader and pre-check
      {
        address: '  t9  ',
        pane: 'p9',
        space: 'sp-1',
        space_name: 'Alpha',
        tab: 'tab-1',
        status: 'working',
        since: 1_760_000_000_000,
        app: 'claude',
        program: { name: 'claude' },
        title: 'Fallback',
        pane_name: null,
        pinned: false,
        focused: false,
      },
      // Non-string or blank address -> skipped cleanly without throwing in buildLiveSnapshot
      { address: 7, status: 'working' },
      { address: null, status: 'working' },
      { address: '   ', status: 'working' },
      null,
    ];

    const input = readHerdrInput({
      machines: () => [{ name: null, layout: 'ready' } as never],
      spaces: () => [
        {
          id: 'sp-1',
          name: 'Alpha',
          named: true,
          folder: '/work/alpha',
          machine: null,
          branch: null,
          active: true,
        } as never,
      ],
      agents: () => rawAgents as never,
      panes: () => [],
      terminals: () => [],
    });

    expect(input.agents).toHaveLength(1);
    expect(input.agents[0]?.address).toBe('t9');

    // buildLiveSnapshot handles the parsed input without throwing and builds the trimmed fallback body
    const snap = buildLiveSnapshot(input, 1_760_000_010_000);
    expect(snap.bodies.map((b) => b.address)).toEqual(['t9']);

    const calls: string[] = [];
    const cmdDeps: CommandDeps = {
      terminals: () => [],
      agents: () => rawAgents,
      run: (cmd, args) => {
        calls.push(`${cmd}:${JSON.stringify(args)}`);
        return null;
      },
      closeOverlay: (id) => {
        calls.push(`close:${id}`);
        return null;
      },
    };

    // Missing/undefined status rows are refused as not-listed, matching readHerdrInput
    expect(peekTerminal({ address: 't-no-status' }, 'ov-1', cmdDeps)).toEqual({
      data: null,
      error: ERROR_TERMINAL_NOT_LISTED,
      standalone: true,
      precheckFailure: 'not-listed',
    });
    expect(peekTerminal({ address: 't-undef-status' }, 'ov-2', cmdDeps)).toEqual({
      data: null,
      error: ERROR_TERMINAL_NOT_LISTED,
      standalone: true,
      precheckFailure: 'not-listed',
    });
    expect(calls).toEqual([]);

    // Padded "  t9  " row matches trimmed body address 't9' in pre-check too
    expect(peekTerminal({ address: 't9' }, 'ov-3', cmdDeps)).toEqual({
      data: true,
      error: null,
    });
    expect(calls).toEqual(['terminal.peek:{"terminal":"t9"}', 'close:ov-3']);
  });
});

const { RegisteredBoards } = await import(
  '../../../../src/mods/simian-space/io/registered-boards.ts'
);

describe('factory cache version 5, blueprintVersion check, and derived cache-shape digest guard', () => {
  const BOARD_URL = 'https://github.com/orgs/example-org/projects/42';
  const FIXED_NOW = 1_760_000_000_000;

  function makeFixedBoardPage() {
    const labelOf = (key: string): string => {
      const found = BURNDOWN_BLUEPRINT.lanes.find((l) => l.key === key);
      if (!found) throw new Error(`Missing lane ${key}`);
      return found.label;
    };
    const mkIssue = (
      id: string,
      num: number,
      statusName: string | null,
      opts: { state?: string; parentNumber?: number; updatedAt?: string } = {},
    ) => ({
      id,
      type: 'ISSUE',
      status:
        statusName !== null
          ? { name: statusName, updatedAt: opts.updatedAt ?? '2026-10-09T12:00:00Z' }
          : null,
      content: {
        __typename: 'Issue',
        number: num,
        title: `feat: fixture card ${num}`,
        url: `https://github.com/example-org/example-repo/issues/${num}`,
        repository: { nameWithOwner: 'example-org/example-repo' },
        state: opts.state ?? 'OPEN',
        stateReason: null,
        issueType: { name: 'Feature' },
        labels: { nodes: [] },
        parent:
          opts.parentNumber !== undefined
            ? {
                number: opts.parentNumber,
                repository: { nameWithOwner: 'example-org/example-repo' },
              }
            : null,
        subIssuesSummary: { total: 0, completed: 0 },
        blockedBy: { totalCount: 0, nodes: [] },
        closedByPullRequestsReferences: { nodes: [] },
      },
    });

    // Omit A3 so blueprint-only presence is also covered alongside board-and-blueprint and board-only
    const statusOptions = [
      ...BURNDOWN_BLUEPRINT.lanes.filter((l) => l.key !== 'A3').map((l) => l.label),
      'QA Staging',
    ];

    return {
      data: {
        organization: {
          projectV2: {
            title: 'Canonical Fixture Board',
            url: BOARD_URL,
            updatedAt: '2026-10-10T10:00:00Z',
            fields: {
              nodes: [
                {
                  name: 'Status',
                  options: statusOptions.map((name, i) => ({ id: `opt-${i}`, name })),
                },
              ],
            },
            items: {
              totalCount: 9,
              pageInfo: { hasNextPage: false, endCursor: null },
              nodes: [
                mkIssue('PVTI_1', 1, labelOf('A1')),
                mkIssue('PVTI_2', 2, labelOf('W1'), { parentNumber: 1 }),
                mkIssue('PVTI_3', 3, labelOf('P1')),
                mkIssue('PVTI_4', 4, labelOf('H1')),
                mkIssue('PVTI_5', 5, labelOf('H3'), { state: 'CLOSED' }),
                mkIssue('PVTI_6', 6, labelOf('Q1')),
                mkIssue('PVTI_7', 7, labelOf('T1'), { state: 'CLOSED' }),
                mkIssue('PVTI_8', 8, 'QA Staging'),
                mkIssue('PVTI_9', 9, null),
              ],
            },
          },
        },
      },
    };
  }

  test('FACTORY_CACHE_VERSION is 5 and a version 3 entry with old Panel decision role and "Dead letters" heading is refused and triggers fresh load', async () => {
    expect(FACTORY_CACHE_VERSION).toBe(5);
    const freshFactory = buildFactorySnapshot(
      [makeFixedBoardPage()],
      BURNDOWN_BLUEPRINT,
      FIXED_NOW,
    );
    const legacyV3Factory: Factory = {
      ...freshFactory,
      decisionCount: 6,
      phases: freshFactory.phases.map((p) =>
        p.id === 'phase-dead-letters' ? { ...p, label: 'Dead letters' } : p,
      ),
      stations: freshFactory.stations.map((s) => (s.id === 'P1' ? { ...s, role: 'decision' } : s)),
    };
    const v3Payload = JSON.stringify({
      version: 3,
      url: BOARD_URL,
      machine: null,
      fetchedAtMs: FIXED_NOW - 60_000,
      factory: legacyV3Factory,
    });
    const regCachePath = `${TEST_HOME}/data/simian-space/factory-cache-f-1.json`;
    const mem = makeMemoryCache({
      [FACTORY_CACHE_PATH]: v3Payload,
      [regCachePath]: v3Payload,
    });

    // Direct cache read refuses the v3 entry
    expect(await loadCachedFactory(BOARD_URL, null, mem.deps)).toBeNull();
    expect(
      await loadCachedFactory(BOARD_URL, null, { ...mem.deps, registrationId: 'f-1' }),
    ).toBeNull();

    // RegisteredBoards refuses the v3 cache and fetches fresh pages instead of rendering stale headings/roles
    let fetchCalls = 0;
    const boards = new RegisteredBoards({
      now: () => FIXED_NOW,
      visible: () => true,
      cache: mem.deps,
      exec: () => {
        fetchCalls += 1;
        return Promise.resolve({
          code: 0,
          stdout: JSON.stringify(makeFixedBoardPage()),
          stderr: '',
        });
      },
    });
    boards.update([{ id: 'f-1', name: 'Board 1', url: BOARD_URL, machine: null }]);
    boards.select('f-1');
    await boards.tick();
    expect(boards.snapshot().detail).toBeNull();
    await boards.tick();

    expect(fetchCalls).toBe(1);
    const loaded = boards.snapshot().detail;
    expect(loaded).not.toBeNull();
    expect(loaded?.phases.find((p) => p.id === 'phase-dead-letters')?.label).toBe('Recovery');
    expect(loaded?.stations.find((s) => s.id === 'P1')?.role).toBe('work');
    expect(loaded?.decisionCount).toBe(1);
    const rewritten = JSON.parse(mem.files.get(regCachePath) ?? '{}') as { version?: number };
    expect(rewritten.version).toBe(FACTORY_CACHE_VERSION);
  });

  test('loadCachedFactory refuses a version 5 cache entry whose blueprintVersion does not match the current blueprint digest', async () => {
    const freshFactory = buildFactorySnapshot(
      [makeFixedBoardPage()],
      BURNDOWN_BLUEPRINT,
      FIXED_NOW,
    );
    const currentVersion = formatBlueprintVersion(BURNDOWN_BLUEPRINT);
    expect(freshFactory.blueprintVersion).toBe(currentVersion);
    expect(currentVersion).toContain(BURNDOWN_BLUEPRINT.contentDigest.slice(0, 12));

    // Matching version 5 entry loads
    const matching = makeMemoryCache({
      [FACTORY_CACHE_PATH]: JSON.stringify({
        version: FACTORY_CACHE_VERSION,
        url: BOARD_URL,
        machine: null,
        fetchedAtMs: FIXED_NOW,
        factory: freshFactory,
      }),
    });
    expect(await loadCachedFactory(BOARD_URL, null, matching.deps)).not.toBeNull();

    // Old pre-digest blueprintVersion or altered content digest is refused even at version 5
    for (const staleBlueprintVersion of [
      'burndown (0c6ff6f6/1f221aa4)',
      'burndown (0c6ff6f6/1f221aa4#000000000000)',
    ]) {
      const mismatched = makeMemoryCache({
        [FACTORY_CACHE_PATH]: JSON.stringify({
          version: FACTORY_CACHE_VERSION,
          url: BOARD_URL,
          machine: null,
          fetchedAtMs: FIXED_NOW,
          factory: { ...freshFactory, blueprintVersion: staleBlueprintVersion },
        }),
      });
      expect(await loadCachedFactory(BOARD_URL, null, mismatched.deps)).toBeNull();
    }
  });

  test('derived factory cache-shape digest guard fails whenever cached output changes without raising FACTORY_CACHE_VERSION', async () => {
    const RECORDED_CACHE_SHAPE = {
      cacheVersion: 5,
      digest: 'd4fbad16bcc47ab995258bb140304bceb6983f2b7f782a81c1c44283eaeaab3e',
    } as const;

    const factory = buildFactorySnapshot([makeFixedBoardPage()], BURNDOWN_BLUEPRINT, FIXED_NOW);
    const mem = makeMemoryCache();
    const saveResult = await saveCachedFactory(
      { url: BOARD_URL, machine: null, fetchedAtMs: FIXED_NOW, factory },
      mem.deps,
    );
    expect(saveResult.saved).toBe(true);

    const writtenRaw = mem.files.get(FACTORY_CACHE_PATH) ?? '';
    const parsed = JSON.parse(writtenRaw) as Record<string, unknown>;
    expect(parsed.version).toBe(FACTORY_CACHE_VERSION);
    const { version: _ignoredVersion, ...cachedBody } = parsed;
    const actualDigest = createHash('sha256').update(JSON.stringify(cachedBody)).digest('hex');

    if (actualDigest !== RECORDED_CACHE_SHAPE.digest) {
      throw new Error(
        `Cached factory snapshot digest changed (${actualDigest} !== ${RECORDED_CACHE_SHAPE.digest}) while FACTORY_CACHE_VERSION is ${FACTORY_CACHE_VERSION}. Raise FACTORY_CACHE_VERSION in src/mods/simian-space/io/cache.ts and record the new { cacheVersion, digest } pair in tests/mods/simian-space/io.test.ts.`,
      );
    }
    expect(FACTORY_CACHE_VERSION).toBe(RECORDED_CACHE_SHAPE.cacheVersion);
  });
});

const { readRegister, changeRegister, preferredReader } = await import(
  '../../../../src/mods/simian-space/io/factory-register.ts'
);
describe('local factory register', () => {
  const config = { url: 'https://github.com/orgs/example-org/projects/42', machine: null };
  test('import once, isolate snapshots, preserve identity and originals, and remember an empty list', async () => {
    const { deps, files } = makeMemoryCache({
      [BOARD_CONFIG_PATH]: JSON.stringify({ version: BOARD_CONFIG_VERSION, ...config }),
    });
    const cached = { ...config, factory: makeSampleFactory(), fetchedAtMs: 1760000000000 };
    await saveCachedFactory(cached, deps);
    const originals = new Map(files);
    const initial = await readRegister(deps);
    const first = initial.entries[0];
    if (!first) throw new Error('Missing import');
    expect(first.name).toBe(cached.factory.name);
    expect(
      await loadCachedFactory(config.url, null, { ...deps, registrationId: first.id }),
    ).toEqual(cached);
    const renamed = await changeRegister(
      initial,
      { kind: 'rename', id: first.id, name: ' Ember Kiln ' },
      deps,
    );
    expect(renamed.entries).toEqual([{ ...first, name: 'Ember Kiln' }]);
    await expect(changeRegister(initial, { kind: 'remove', id: first.id }, deps)).rejects.toThrow();
    expect(await readRegister(deps)).toEqual(renamed);
    const added = await changeRegister(
      renamed,
      {
        kind: 'add',
        name: 'Tidal Archive',
        config: { ...config, url: 'https://github.com/users/demo/projects/7/views/1' },
      },
      deps,
    );
    const other = added.entries[1];
    if (!other) throw new Error('Missing second factory');
    expect(other.url).toBe('https://github.com/users/demo/projects/7');
    expect(
      await loadCachedFactory(config.url, null, { ...deps, registrationId: other.id }),
    ).toBeNull();
    const remaining = await changeRegister(added, { kind: 'remove', id: first.id }, deps);
    await changeRegister(remaining, { kind: 'remove', id: other.id }, deps);
    expect((await readRegister(deps)).entries).toEqual([]);
    for (const [key, value] of originals) expect(files.get(key)).toBe(value);
  });
  test('reject equivalent addresses, invalid names, oversized writes, and unsafe cache keys', async () => {
    const { deps } = makeMemoryCache();
    const initial = await readRegister(deps);
    const add = { kind: 'add', name: 'Aurora Loom', config } as const;
    const saved = await changeRegister(initial, add, deps);
    await expect(
      changeRegister(
        saved,
        {
          ...add,
          config: { ...config, url: `${config.url.replace('example', 'Example')}/views/2` },
        },
        deps,
      ),
    ).rejects.toThrow('already registered');
    await expect(changeRegister(initial, { ...add, name: '  ' }, deps)).rejects.toThrow();
    await expect(changeRegister(initial, add, { ...deps, maxBytes: 10 })).rejects.toThrow();
    await expect(
      loadCachedFactory(config.url, null, { ...deps, registrationId: '../other' }),
    ).rejects.toThrow();
    expect(await readRegister(deps)).toEqual(saved);
  });
  test('damaged files never trigger a rewrite or a fallback registration', async () => {
    for (const path of [BOARD_CONFIG_PATH, `${TEST_HOME}/data/simian-space/factories.json`]) {
      const { deps, writes } = makeMemoryCache({
        [BOARD_CONFIG_PATH]: JSON.stringify(config),
        [path]: '{broken',
      });
      await expect(readRegister(deps)).rejects.toThrow();
      expect(writes).toHaveLength(0);
    }
  });
});

describe('registered board reads', () => {
  const entries = [1, 2, 3].map((n) => ({
    id: `f-${n}`,
    name: `Factory ${n}`,
    url: `https://github.com/orgs/example-org/projects/${n}`,
    machine: null,
  }));
  const result = {
    code: 0,
    stdout: JSON.stringify(
      makePageResponse('org', { itemIds: ['one'], hasNextPage: false, endCursor: null }),
    ),
    stderr: '',
  };
  test('space overview starts, retain cached counts on failure, and recover without blocking another board', async () => {
    let now = 1000000;
    let visible = false;
    const { deps } = makeMemoryCache();
    const first = entries[0];
    if (!first) throw new Error('Missing factory');
    await saveCachedFactory(
      { url: first.url, machine: null, factory: makeSampleFactory(), fetchedAtMs: 1 },
      { ...deps, registrationId: first.id },
    );
    const reads: string[] = [];
    const boards = new RegisteredBoards({
      now: () => now,
      visible: () => visible,
      cache: deps,
      exec: (_cmd, args = []) => {
        reads.push(args.find((s) => s.startsWith('n=')) ?? '');
        expect(args.join(' ')).not.toContain('blockedBy');
        return Promise.resolve(
          reads.length === 1 ? { code: 1, stdout: '', stderr: 'unavailable' } : result,
        );
      },
    });
    boards.update(entries);
    expect(await boards.tick()).toBe(false);
    visible = true;
    for (const _ of entries) await boards.tick();
    expect(reads).toEqual([]);
    const prior = boards.snapshot().rows[0]?.counts;
    expect(prior).toBeTruthy();
    await boards.tick();
    expect(boards.snapshot().rows[0]?.failure).toBeTruthy();
    expect(boards.snapshot().rows[0]?.counts).toEqual(prior);

    await boards.tick();
    expect(boards.snapshot().rows[1]?.counts).toEqual({
      open: 0,
      review: 0,
      unknown: 1,
      phases: {},
      line: { boardAt: 1798588800000, stationAt: 1798588800000, done: 0, total: 1 },
    });
    now += 15000;
    await boards.tick();
    now += 4999;
    expect(await boards.tick()).toBe(false);
    now += 1;
    await boards.tick();
    expect(reads).toEqual(['n=1', 'n=2', 'n=3', 'n=1']);
    expect(await boards.tick()).toBe(false);
    const restored = new RegisteredBoards({ now: () => now, visible: () => true, cache: deps });
    restored.update(entries);
    for (const _ of entries) await restored.tick();
    expect(restored.snapshot().rows.map((r) => r.counts)).toEqual(
      boards.snapshot().rows.map((r) => r.counts),
    );
    expect(boards.snapshot().rows[0]?.failure).toBeNull();
  });
  test('retry after 20 seconds, 60 seconds, and five minutes, or immediately on request', async () => {
    let now = 1000000;
    let calls = 0;
    const boards = new RegisteredBoards({
      now: () => now,
      visible: () => true,
      cache: makeMemoryCache().deps,
      exec: async () => (++calls === 5 ? result : { code: 1, stdout: '', stderr: 'unavailable' }),
    });
    boards.update(entries.slice(0, 1));
    await boards.tick();
    await boards.tick();
    for (const delay of [20000, 60000, 300000]) {
      now += delay - 1;
      expect(boards.retryDue(now)).toBe(false);
      expect(await boards.tick()).toBe(false);
      now++;
      expect(boards.retryDue(now)).toBe(true);
      expect(await boards.tick()).toBe(true);
    }
    boards.retry('f-1');
    expect(await boards.tick()).toBe(true);
    expect(boards.snapshot().rows[0]).toMatchObject({ failure: null, fromCache: false });
    expect(boards.retryDue(now + 300000)).toBe(false);
  });
  test('prioritize selection, never overlap, discard a deleted board in flight, and restore cached detail when unavailable', async () => {
    const { deps } = makeMemoryCache();
    const queries: string[] = [];
    const boards = new RegisteredBoards({
      visible: () => true,
      cache: deps,
      exec: (_cmd, args = []) => {
        queries.push(args.join(' '));
        return Promise.resolve(result);
      },
    });
    boards.update(entries);
    boards.select('f-2');
    await boards.tick();
    const pending = boards.tick();
    expect(await boards.tick()).toBe(false);
    boards.update(entries.filter((e) => e.id !== 'f-2'));
    expect(await pending).toBe(false);
    expect(boards.snapshot().detail).toBeNull();
    boards.select('f-3');
    await boards.tick();
    await boards.tick();
    expect(queries).toHaveLength(2);
    expect(queries[1]).toContain('blockedBy');
    expect(boards.snapshot().detail?.id).toBe('f-3');
    const restored = new RegisteredBoards({
      visible: () => true,
      cache: deps,
      exec: () => Promise.reject(new Error('unavailable')),
    });
    restored.update(entries);
    restored.select('f-3');
    await restored.tick();
    await restored.tick();
    expect(restored.snapshot().detail?.id).toBe('f-3');
    expect(restored.snapshot().rows[2]?.failure).toBeTruthy();
  });
  test('give every board a turn before repeating the oldest one', async () => {
    const list = Array.from({ length: 30 }, (_, i) => ({
      id: `f-${i}`,
      name: `Board ${i}`,
      url: `https://github.com/orgs/example-org/projects/${i + 1}`,
      machine: null,
    }));
    let now = 0;
    const reads: string[] = [];
    const boards = new RegisteredBoards({
      now: () => now,
      visible: () => true,
      cache: makeMemoryCache().deps,
      exec: (_cmd, args = []) => {
        reads.push(args.find((s) => s.startsWith('n=')) ?? '');
        return Promise.resolve(result);
      },
    });
    boards.update(list);
    for (const _ of list) await boards.tick();
    for (const _ of list) {
      await boards.tick();
      now += 15000;
    }
    expect(reads).toEqual(list.map((_, i) => `n=${i + 1}`));
  });
  test('stop before the next page on cancellation or deadline', async () => {
    const target = parseBoardUrl(entries[0]?.url ?? '');
    if (!target) throw new Error('Missing target');
    let calls = 0;
    const execFn: ExecFn = () => {
      calls++;
      return Promise.resolve({
        ...result,
        stdout: JSON.stringify(
          makePageResponse('org', {
            itemIds: ['one'],
            hasNextPage: true,
            endCursor: 'next',
            totalCount: 2,
          }),
        ),
      });
    };
    await expect(fetchBoardPages(target, { execFn, current: () => calls === 0 })).rejects.toThrow(
      'cancelled',
    );
    await expect(fetchBoardPages(target, { execFn, deadlineMs: 1 })).rejects.toThrow('timed out');
    expect(calls).toBe(1);
  });

  const FOUR_MIN_59_S = 4 * 60_000 + 59_000;
  const FIVE_MIN = 5 * 60_000;

  test('paces a fresh board reading to five minutes (none at 4:59, one at 5:00) and reads at once on Refresh', async () => {
    const start = 1_000_000;
    let now = start;
    let reads = 0;
    const boards = new RegisteredBoards({
      now: () => now,
      visible: () => true,
      cache: makeMemoryCache().deps,
      exec: () => {
        reads += 1;
        return Promise.resolve(result);
      },
    });
    boards.update(entries.slice(0, 1));
    await boards.tick();
    expect(reads).toBe(0);
    expect(await boards.tick()).toBe(true);
    expect(reads).toBe(1);

    now = start + FOUR_MIN_59_S;
    expect(await boards.tick()).toBe(false);
    now = start + FIVE_MIN - 1;
    expect(await boards.tick()).toBe(false);
    expect(reads).toBe(1);

    now = start + FIVE_MIN;
    expect(await boards.tick()).toBe(true);
    expect(reads).toBe(2);

    // Refresh in overview reads at once without waiting five minutes or 15 seconds.
    now += 1_000;
    boards.retry('f-1');
    expect(await boards.tick()).toBe(true);
    expect(reads).toBe(3);

    // Refresh while selected also reads at once, and otherwise waits five minutes.
    boards.select('f-1');
    await boards.tick();
    expect(await boards.tick()).toBe(true);
    expect(reads).toBe(4);
    const selectedReadAt = now;
    now = selectedReadAt + FOUR_MIN_59_S;
    expect(await boards.tick()).toBe(false);
    expect(reads).toBe(4);
    boards.retry();
    expect(await boards.tick()).toBe(true);
    expect(reads).toBe(5);
  });

  test('paces a checked() board reading to five minutes (none at 4:59, one at 5:00)', async () => {
    const start = 2_000_000;
    let now = start;
    let reads = 0;
    const boards = new RegisteredBoards({
      now: () => now,
      visible: () => true,
      cache: makeMemoryCache().deps,
      exec: () => {
        reads += 1;
        return Promise.resolve(result);
      },
    });
    boards.update(entries.slice(0, 1));
    await boards.checked('f-1', [
      makePageResponse('org', { itemIds: ['one'], hasNextPage: false, endCursor: null }),
    ]);
    expect(reads).toBe(0);

    now = start + FOUR_MIN_59_S;
    expect(await boards.tick()).toBe(false);
    now = start + FIVE_MIN - 1;
    expect(await boards.tick()).toBe(false);
    expect(reads).toBe(0);

    now = start + FIVE_MIN;
    expect(await boards.tick()).toBe(true);
    expect(reads).toBe(1);
  });

  test('paces a restored summary to five minutes (none at 4:59, one at 5:00) and reads at once on Refresh', async () => {
    const start = 3_000_000;
    const { deps } = makeMemoryCache();
    const writer = new RegisteredBoards({
      now: () => start,
      visible: () => true,
      cache: deps,
      exec: () => Promise.resolve(result),
    });
    writer.update(entries.slice(0, 1));
    await writer.tick();
    await writer.tick();

    // Summary restored through restoreSummaries().
    let now = start;
    let reads = 0;
    const restored = new RegisteredBoards({
      now: () => now,
      visible: () => true,
      cache: deps,
      exec: () => {
        reads += 1;
        return Promise.resolve(result);
      },
    });
    restored.update(entries.slice(0, 1));
    expect(await restored.restoreSummaries()).toBe(true);
    expect(reads).toBe(0);

    now = start + FOUR_MIN_59_S;
    expect(await restored.tick()).toBe(false);
    now = start + FIVE_MIN - 1;
    expect(await restored.tick()).toBe(false);
    expect(reads).toBe(0);

    now = start + FIVE_MIN;
    expect(await restored.tick()).toBe(true);
    expect(reads).toBe(1);

    // Summary restored through tick() also waits five minutes unless Refresh is pressed.
    let nowTick = start;
    let readsTick = 0;
    const restoredByTick = new RegisteredBoards({
      now: () => nowTick,
      visible: () => true,
      cache: deps,
      exec: () => {
        readsTick += 1;
        return Promise.resolve(result);
      },
    });
    restoredByTick.update(entries.slice(0, 1));
    expect(await restoredByTick.tick()).toBe(true);
    expect(readsTick).toBe(0);
    nowTick = start + FOUR_MIN_59_S;
    expect(await restoredByTick.tick()).toBe(false);
    expect(readsTick).toBe(0);
    restoredByTick.retry('f-1');
    expect(await restoredByTick.tick()).toBe(true);
    expect(readsTick).toBe(1);
  });

  test('paces a restored snapshot to five minutes (none at 4:59, one at 5:00) and reads at once on Refresh', async () => {
    const start = 4_000_000;
    const first = entries[0];
    if (!first) throw new Error('Missing factory');
    const { deps } = makeMemoryCache();
    await saveCachedFactory(
      { url: first.url, machine: null, factory: makeSampleFactory(), fetchedAtMs: start },
      { ...deps, registrationId: first.id },
    );

    let now = start;
    let reads = 0;
    const restored = new RegisteredBoards({
      now: () => now,
      visible: () => true,
      cache: deps,
      exec: () => {
        reads += 1;
        return Promise.resolve(result);
      },
    });
    restored.update([first]);
    expect(await restored.tick()).toBe(true);
    expect(reads).toBe(0);
    expect(restored.snapshot().rows[0]?.fromCache).toBe(true);

    now = start + FOUR_MIN_59_S;
    expect(await restored.tick()).toBe(false);
    now = start + FIVE_MIN - 1;
    expect(await restored.tick()).toBe(false);
    expect(reads).toBe(0);

    now = start + FIVE_MIN;
    expect(await restored.tick()).toBe(true);
    expect(reads).toBe(1);

    // Refresh on a freshly restored snapshot reads at once before five minutes elapse.
    let nowRefresh = start;
    let readsRefresh = 0;
    const restoredForRefresh = new RegisteredBoards({
      now: () => nowRefresh,
      visible: () => true,
      cache: deps,
      exec: () => {
        readsRefresh += 1;
        return Promise.resolve(result);
      },
    });
    restoredForRefresh.update([first]);
    expect(await restoredForRefresh.tick()).toBe(true);
    expect(readsRefresh).toBe(0);
    nowRefresh = start + 30_000;
    restoredForRefresh.retry(first.id);
    expect(await restoredForRefresh.tick()).toBe(true);
    expect(readsRefresh).toBe(1);
  });
});

const { readRepositoryActivity } = await import(
  '../../../../src/mods/simian-space/io/repository-activity.ts'
);

describe('repository activity', () => {
  const now = new Date(2026, 10, 2, 10).getTime();
  const scope = 'example-org/demo';
  const source = { now, machine: 'desk', current: () => true };
  function page(nodes: unknown[], issueCount = nodes.length, cursor: string | null = null) {
    return {
      code: 0,
      stderr: '',
      stdout: JSON.stringify({
        data: {
          search: {
            nodes,
            issueCount,
            pageInfo: { hasNextPage: cursor !== null, endCursor: cursor },
          },
        },
      }),
    };
  }
  test('use local dates, paginate stable IDs, and keep merged PRs and closed issues separate', async () => {
    let calls = 0;
    const history = await readRepositoryActivity([scope, scope.toUpperCase()], {
      ...source,
      run: (_cmd, args = [], opts) => {
        expect(opts?.on).toBe('desk');
        const query = args.find((arg) => arg.startsWith('queryText=')) ?? '';
        expect(query.split('repo:')).toHaveLength(2);
        expect(query).toContain(new Date(2026, 9, 20).toISOString().slice(0, 19));
        calls++;
        if (query.includes('is:issue'))
          return Promise.resolve(
            page([{ id: 'a', closedAt: new Date(2026, 10, 2, 0, 0).toISOString() }]),
          );
        if (args.includes('after=next'))
          return Promise.resolve(
            page([{ id: 'c', mergedAt: new Date(2026, 10, 1, 23, 59).toISOString() }], 2),
          );
        return Promise.resolve(
          page([{ id: 'b', mergedAt: new Date(2026, 9, 20).toISOString() }], 2, 'next'),
        );
      },
    });
    expect(calls).toBe(3);
    expect(history.merged).toHaveLength(14);
    expect(history.merged[0]).toBe(1);
    expect(history.merged.slice(-2)).toEqual([1, 0]);
    expect(history.closed.slice(-2)).toEqual([0, 1]);
    expect(history.latest).toBe(new Date(2026, 10, 2).getTime());
  });
  test('keep each moment of the same pages newest first, and drop only the list when a node lacks details', async () => {
    const node = (id: string, at: Date, n: number, merged: boolean) => ({
      id,
      [merged ? 'mergedAt' : 'closedAt']: at.toISOString(),
      number: n,
      title: `Title\u0007 ${n}`,
      url: `https://github.com/example-org/demo/${merged ? 'pull' : 'issues'}/${n}`,
      repository: { nameWithOwner: 'example-org/demo' },
    });
    let calls = 0;
    const history = await readRepositoryActivity([scope], {
      ...source,
      run: (_cmd, args = []) => {
        calls++;
        expect(args.find((arg) => arg.startsWith('query='))).toContain('nameWithOwner');
        const query = args.find((arg) => arg.startsWith('queryText=')) ?? '';
        return Promise.resolve(
          query.includes('is:issue')
            ? page([node('i1', new Date(2026, 10, 2, 8), 7, false)])
            : page([node('p1', new Date(2026, 10, 1, 9), 5, true)]),
        );
      },
    });
    expect(calls).toBe(2);
    expect(history.moments?.olderLeftOut).toBe(false);
    expect(history.moments?.items.map((m) => [m.kind, m.number, m.title, m.url])).toEqual([
      ['closed-issue', 7, 'Title 7', 'https://github.com/example-org/demo/issues/7'],
      ['merged-pull-request', 5, 'Title 5', 'https://github.com/example-org/demo/pull/5'],
    ]);
    const bare = await readRepositoryActivity([scope], {
      ...source,
      run: (_cmd, args = []) =>
        Promise.resolve(
          args.some((arg) => arg.includes('is:issue'))
            ? page([])
            : page([{ id: 'p2', mergedAt: new Date(2026, 10, 1).toISOString() }]),
        ),
    });
    expect(bare.merged[12]).toBe(1);
    expect(bare.moments).toBeUndefined();
  });
  test('reject unscoped or partial searches, truncated counts, duplicates, and missing timestamps', async () => {
    const item = { id: 'a', mergedAt: new Date(now).toISOString() };
    for (const response of [
      page([], 1001),
      page([item], 2),
      page([item, item]),
      page([null]),
      page([{ id: 'b' }]),
      { code: 0, stderr: '', stdout: '{"errors":[{}]}' },
    ]) {
      await expect(
        readRepositoryActivity([scope], { ...source, run: () => Promise.resolve(response) }),
      ).rejects.toThrow();
    }
    for (const names of [[], ['owner/demo is:issue']])
      await expect(
        readRepositoryActivity(names, { ...source, run: () => Promise.resolve(page([])) }),
      ).rejects.toThrow();
  });
  test('finish board reads first, serialize searches, retry only after fifteen minutes, and never replace board counts with a search error', async () => {
    let time = now;
    const reads: string[] = [];
    const boards = new RegisteredBoards({
      visible: () => true,
      now: () => time,
      cache: makeMemoryCache().deps,
      exec: (_cmd, args = []) => {
        const query = args.find((s) => s.startsWith('queryText='));
        if (query) {
          reads.push('search');
          return Promise.resolve(time === now ? page([]) : page([], 1001));
        }
        reads.push('board');
        const payload = makePageResponse('org', {
          hasNextPage: false,
          endCursor: null,
          itemIds: ['one'],
        });
        const data = JSON.stringify(payload).replace(
          '"__typename":"DraftIssue"',
          '"__typename":"Issue","state":"OPEN","repository":{"nameWithOwner":"example-org/demo"}',
        );
        return Promise.resolve({ code: 0, stderr: '', stdout: data });
      },
    });
    boards.update(
      [1, 2].map((n) => ({
        id: `f-${n}`,
        name: `Board ${n}`,
        url: `https://github.com/orgs/example-org/projects/${n}`,
        machine: null,
      })),
    );
    for (let i = 0; i < 4; i++) await boards.tick();
    expect(reads).toEqual(['board', 'board']);
    const pending = boards.tick();
    expect(await boards.tick()).toBe(false);
    await pending;
    await boards.tick();
    expect(reads).toEqual(['board', 'board', 'search', 'search', 'search', 'search']);
    expect(boards.snapshot().rows[0]?.history?.merged).toHaveLength(14);
    time += 899999;
    await boards.tick();
    expect(await boards.tick()).toBe(false);
    time++;
    await boards.tick();
    const row = boards.snapshot().rows[0];
    expect(row?.history).toBeNull();
    expect(row?.failure).toBeNull();
    expect(row?.counts?.open).toBe(1);
  });
});
const { discoverBoards } = await import('../../../../src/mods/simian-space/io/discover-boards.ts');
describe('factory discovery and register edits', () => {
  test('list personal and organization projects with cursors, preselect only owned lines, and stop on exit', async () => {
    const calls: string[] = [];
    const { boards } = await discoverBoards(
      'reader',
      () => true,
      (cmd, args = [], options) => {
        expect(cmd).toBe('gh');
        expect(options?.on).toBe('reader');
        expect(args.slice(0, 2)).toEqual(['api', 'graphql']);
        const query = args.join(' ');
        expect(query).not.toContain('mutation');
        expect(query.match(/{/g)?.length).toBe(query.match(/}/g)?.length);
        calls.push(query);
        const org = args.includes('org=sample');
        const membership = query.includes('organizations(');
        const page = org && !args.includes('projectCursor=next');
        const nodes = membership
          ? [{ login: 'sample' }]
          : org
            ? [
                {
                  title: page ? 'Moon_burndown_another' : 'Day_burndown_reader',
                  url: `https://github.com/orgs/sample/projects/${page ? 8 : 9}`,
                  repositories: {
                    nodes: [{ nameWithOwner: page ? 'sample/moon' : 'sample/day' }],
                  },
                },
              ]
            : [
                { title: 'Atlas', url: 'https://github.com/users/demo/projects/3' },
                {
                  title: 'Retired',
                  url: 'https://github.com/users/demo/projects/4',
                  closed: true,
                },
              ];
        return Promise.resolve({
          code: 0,
          stderr: '',
          stdout: JSON.stringify({
            data: {
              [org ? 'organization' : 'viewer']: {
                login: org ? 'sample' : 'Reader',
                [membership ? 'organizations' : 'projectsV2']: {
                  nodes,
                  pageInfo: { hasNextPage: page, endCursor: page ? 'next' : null },
                },
              },
            },
          }),
        });
      },
    );
    expect(calls).toHaveLength(4);
    expect(boards.map((b) => [b.name, b.checked, b.otherOperator])).toEqual([
      ['Day_burndown_reader', true, null],
      ['Moon_burndown_another', false, 'another'],
      ['Atlas', false, null],
    ]);
    expect(
      await discoverBoards(
        null,
        () => false,
        () => {
          return Promise.reject(new Error('Unexpected read'));
        },
      ),
    ).toEqual({ boards: [], pendingRepos: [], warnings: [] });
  });
  test('skip denied organizations and retain readable projects on either side', async () => {
    const result = await discoverBoards(
      null,
      () => true,
      (_cmd, args = []) => {
        const owner = args.find((a) => a.startsWith('org='))?.slice(4);
        if (owner?.startsWith('denied'))
          return Promise.resolve({ code: 1, stdout: '', stderr: 'access denied' });
        const orgs = args.join(' ').includes('organizations(');
        const nodes = orgs
          ? ['denied-one', 'sample', 'denied-two'].map((login) => ({ login }))
          : [
              {
                title: owner ?? 'personal',
                url: owner
                  ? 'https://github.com/orgs/sample/projects/1'
                  : 'https://github.com/users/demo/projects/2',
              },
            ];
        return Promise.resolve({
          code: 0,
          stderr: '',
          stdout: JSON.stringify({
            data: {
              [owner ? 'organization' : 'viewer']: {
                login: owner ?? 'demo',
                [orgs ? 'organizations' : 'projectsV2']: {
                  nodes,
                  pageInfo: { hasNextPage: false },
                },
              },
            },
          }),
        });
      },
    );
    expect(result.boards.map((b) => b.owner)).toEqual(['demo', 'sample']);
    expect(result.warnings).toEqual([
      '2 organizations could not be read (denied-one, denied-two).',
    ]);
    await expect(
      discoverBoards(
        null,
        () => true,
        () => Promise.resolve({ code: 1, stdout: '', stderr: 'denied' }),
      ),
    ).rejects.toThrow('GitHub login');
  });
  test('prefer the common reader and break ties by first use', () => {
    const entries = [null, 'reader', 'reader'].map((machine, i) => ({
      machine,
      id: String(i),
      url: '',
      name: 'Sample',
    }));
    expect(preferredReader(entries)).toBe('reader');
    expect(preferredReader(entries.slice(0, 2))).toBeNull();
    expect(preferredReader([])).toBeNull();
  });
  test('batch once, pause, change reader, remove, and undo in place without changing identity', async () => {
    const { deps } = makeMemoryCache();
    const boards = ['Alpine', 'Ripple'].map((name, i) => ({
      name,
      url: `https://github.com/orgs/sample/projects/${i + 1}`,
      machine: null,
    }));
    const initial = await readRegister(deps);
    const saved = await changeRegister(initial, { kind: 'batch', boards }, deps);
    const id = saved.entries[0]?.id ?? '';
    const paused = await changeRegister(saved, { kind: 'pause', id, paused: true }, deps);
    expect((await readRegister(deps)).entries[0]?.paused).toBe(true);
    const moved = await changeRegister(paused, { kind: 'machine', id, machine: 'reader' }, deps);
    const entry = moved.entries[0];
    if (!entry) throw new Error('Missing registration');
    const removed = await changeRegister(moved, { kind: 'remove', id }, deps);
    expect(removed.entries).toHaveLength(1);
    const restored = await changeRegister(removed, { kind: 'restore', index: 0, entry }, deps);
    expect(restored.entries).toEqual(moved.entries);
    expect(restored.entries[0]).toMatchObject({ id, machine: 'reader', paused: true });
    await expect(changeRegister(restored, { kind: 'batch', boards }, deps)).rejects.toThrow(
      'already registered',
    );
    expect(await readRegister(deps)).toEqual(restored);
  });
});

const { readIssue } = await import('../../../../src/mods/simian-space/io/issue.ts');
const { IssueReader } = await import('../../../../src/mods/simian-space/runtime/issue-reader.ts');
describe('issue inspector', () => {
  const issue = {
    title: 'Inspect the airlock',
    body: '**Readout**',
    state: 'OPEN',
    labels: { nodes: [{ name: 'Assembly' }] },
    comments: { nodes: [{ body: 'Ready', author: null }] },
    closedByPullRequestsReferences: {
      nodes: [
        {
          number: 7,
          title: 'Test the gasket',
          state: 'OPEN',
          commits: {
            nodes: [
              {
                commit: {
                  statusCheckRollup: {
                    state: 'SUCCESS',
                    contexts: {
                      nodes: [
                        { name: 'Unit', conclusion: 'SUCCESS' },
                        { context: 'Integration', state: 'PENDING' },
                        { name: 'Package', conclusion: 'FAILURE' },
                        { name: 'Missing' },
                        { name: 'Other', status: 'NEW' },
                      ],
                    },
                  },
                },
              },
            ],
          },
        },
      ],
    },
  };
  test('read only the selected issue through the registered machine, retaining accessible fields on partial errors', async () => {
    const run: ExecFn = (cmd, args = [], options) => {
      expect(cmd).toBe('gh');
      expect(options?.on).toBe('reader');
      expect(args).toContain('number=17');
      expect(args).toContain('repo=demo');
      expect(args).toContain('owner=sample');
      expect(args.join(' ')).not.toContain('mutation');
      const query = args[3] ?? '';
      expect(query.match(/{/g)?.length).toBe(query.match(/}/g)?.length);
      return Promise.resolve({
        code: 1,
        stderr: 'restricted',
        stdout: JSON.stringify({ errors: [{}], data: { repository: { issue } } }),
      });
    };
    const result = await readIssue('sample/demo', 17, 'reader', run);
    expect(result.partial).toBe(true);
    expect(result.labels).toEqual(['Assembly']);
    expect(result.comments[0]?.body).toBe('Ready');
    expect(result.pulls[0]?.failures).toBe(1);
    expect(result.pulls[0]?.checks).toEqual([
      { name: 'Package', status: 'FAILURE', outcome: 'failed' },
      { name: 'Unit', status: 'SUCCESS', outcome: 'passed' },
      { name: 'Integration', status: 'PENDING', outcome: 'pending' },
      { name: 'Missing', status: 'Unknown', outcome: 'unknown' },
      { name: 'Other', status: 'Unknown', outcome: 'unknown' },
    ]);
    await expect(readIssue('../invalid/address', 17, null, run)).rejects.toThrow();
    await expect(readIssue('sample/demo', 0, null, run)).rejects.toThrow();
  });
  test('drop stale reads and never request a draft or append a body to a cached card', async () => {
    const tasks: Promise<void>[] = [];
    const host: FactoryLoaderHost = {
      spawn: (run) => {
        tasks.push(run(host));
        return { cancel: () => {} };
      },
      notify: () => {},
    };
    const factory = buildFactorySnapshot(
      [
        {
          projectV2: {
            items: {
              nodes: [
                {
                  id: 'sample',
                  content: {
                    __typename: 'Issue',
                    state: 'OPEN',
                    number: 17,
                    title: 'Airlock',
                    repository: { nameWithOwner: 'sample/demo' },
                  },
                },
              ],
              totalCount: 1,
            },
          },
        },
      ],
      BURNDOWN_BLUEPRINT,
      Date.now(),
    );
    const card = factory.cards[0];
    if (!card) throw new Error('Missing card');
    const before = JSON.stringify(factory);
    let calls = 0;
    const reader = new IssueReader((repository, number, machine) => {
      calls++;
      return readIssue(repository, number, machine, () =>
        Promise.resolve({
          code: 0,
          stderr: '',
          stdout: JSON.stringify({ data: { repository: { issue } } }),
        }),
      );
    });
    reader.open('factory', { ...card, itemType: 'draft' }, null, host);
    expect(calls).toBe(0);
    reader.open('factory', card, null, host);
    reader.clear();
    await Promise.all(tasks);
    expect(reader.reading).toBeNull();
    reader.open('factory', card, null, host);
    await Promise.all(tasks);
    expect(reader.reading?.kind).toBe('ready');
    expect(JSON.stringify(factory)).toBe(before);
  });
});
