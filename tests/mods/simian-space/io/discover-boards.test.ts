import { describe, expect, test } from 'bun:test';
import { installKitStandin } from '../kit-standin.ts';

await installKitStandin();

const { discoverBoards } = await import('../../../../src/mods/simian-space/io/discover-boards.ts');

describe('io/discover-boards (fakes only)', () => {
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
});
