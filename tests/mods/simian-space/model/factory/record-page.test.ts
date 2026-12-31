import { describe, expect, test } from 'bun:test';
import {
  LOW_RATE_LIMIT,
  type PageRequest,
  parseRecordPage,
  RECORD_PAGE_SIZE,
  type RecordKind,
  type RecordOrder,
  recordArgs,
  recordQuery,
  sizePoints,
} from '../../../../../src/mods/simian-space/model/factory/record-page.ts';

const PULLS_FIRST: PageRequest = {
  repository: 'acme/widgets',
  kind: 'pulls',
  order: 'first',
  after: null,
};
const ISSUES_UPDATE: PageRequest = {
  repository: 'acme/widgets',
  kind: 'issues',
  order: 'update',
  after: 'Y3Vyc29yOjE=',
};

const SERVER = Date.UTC(2026, 0, 5, 12);

/** What `gh api --include` prints: the status line, the headers, a gap, and the body. */
function included(body: unknown, status = 200, headers: Record<string, string> = {}) {
  const lines = Object.entries({ Date: new Date(SERVER).toUTCString(), ...headers }).map(
    ([key, value]) => `${key}: ${value}`,
  );
  return `HTTP/2.0 ${status} status\n${lines.join('\r\n')}\r\n\r\n${JSON.stringify(body)}`;
}

function answer(
  key: 'pullRequests' | 'issues',
  connection: unknown,
  extra: Record<string, unknown> = {},
) {
  return {
    code: 0,
    stdout: included({
      data: {
        rateLimit: { remaining: 4_900, resetAt: '2026-01-05T13:00:00Z' },
        repository: { nameWithOwner: 'acme/widgets', [key]: connection },
        ...extra,
      },
    }),
  };
}

const pullsPage = (nodes: unknown[], hasNextPage = false, endCursor: string | null = null) =>
  answer('pullRequests', { pageInfo: { hasNextPage, endCursor }, nodes });

describe('record query', () => {
  const kinds: readonly RecordKind[] = ['pulls', 'issues'];
  const orders: readonly RecordOrder[] = ['first', 'update'];

  test('never asks for a title, an author, or a text, and never uses search', () => {
    for (const kind of kinds) {
      for (const order of orders) {
        const query = recordQuery(kind, order);
        expect(query).not.toContain('title');
        expect(query).not.toContain('author');
        expect(query).not.toContain('body');
        expect(query).not.toContain('search');
        expect(query).toContain('rateLimit{remaining resetAt}');
        expect(query).toContain(`first:${RECORD_PAGE_SIZE}`);
      }
    }
  });

  test('reads oldest first for the first reading and newest change first for updates', () => {
    expect(recordQuery('pulls', 'first')).toContain('{field:CREATED_AT,direction:ASC}');
    expect(recordQuery('issues', 'update')).toContain('{field:UPDATED_AT,direction:DESC}');
    expect(recordQuery('pulls', 'first')).toContain('pullRequests(');
    expect(recordQuery('issues', 'first')).toContain('labels(first:20){nodes{name}}');
    expect(recordQuery('pulls', 'first')).not.toContain('labels');
  });

  test('passes owner, name, and cursor as variables', () => {
    expect(recordArgs(PULLS_FIRST)?.slice(0, 3)).toEqual(['api', 'graphql', '--include']);
    expect(recordArgs(PULLS_FIRST)).toContain('owner=acme');
    expect(recordArgs(PULLS_FIRST)).toContain('name=widgets');
    expect(recordArgs(PULLS_FIRST)?.some((arg) => arg.startsWith('after='))).toBe(false);
    expect(recordArgs(ISSUES_UPDATE)).toContain('after=Y3Vyc29yOjE=');
    expect(recordArgs({ ...PULLS_FIRST, repository: 'acme widgets' })).toBeNull();
    expect(recordArgs({ ...PULLS_FIRST, repository: 'acme/$(x)' })).toBeNull();
  });
});

describe('size label', () => {
  test('reads the first size: N label and nothing else', () => {
    expect(sizePoints(['bug', 'size: 3'])).toBe(3);
    expect(sizePoints(['Size:5'])).toBe(5);
    expect(sizePoints(['size: big', 'oversize: 2'])).toBeNull();
    expect(sizePoints([])).toBeNull();
  });
});

describe('page parser', () => {
  test('reads numbers, times, merges, and the budget', () => {
    const page = parseRecordPage(
      pullsPage(
        [
          {
            number: 4,
            createdAt: '2026-01-02T10:00:00Z',
            updatedAt: '2026-01-03T10:00:00Z',
            mergedAt: '2026-01-03T09:00:00Z',
            closedAt: '2026-01-03T09:00:00Z',
            state: 'MERGED',
          },
          {
            number: 5,
            createdAt: '2026-01-02T11:00:00Z',
            updatedAt: '2026-01-02T12:00:00Z',
            mergedAt: null,
            closedAt: '2026-01-02T12:00:00Z',
            state: 'CLOSED',
          },
        ],
        true,
        'c2',
      ),
      PULLS_FIRST,
    );
    expect(page).toEqual({
      kind: 'page',
      items: [
        {
          number: 4,
          openedMs: Date.parse('2026-01-02T10:00:00Z'),
          updatedMs: Date.parse('2026-01-03T10:00:00Z'),
          doneMs: Date.parse('2026-01-03T09:00:00Z'),
          points: null,
        },
        {
          number: 5,
          openedMs: Date.parse('2026-01-02T11:00:00Z'),
          updatedMs: Date.parse('2026-01-02T12:00:00Z'),
          doneMs: null,
          points: null,
        },
      ],
      serverMs: SERVER,
      hasNextPage: true,
      endCursor: 'c2',
      rateLimit: { remaining: 4_900, resetMs: Date.parse('2026-01-05T13:00:00Z') },
    });
  });

  test('reads an issue as closed only while it is closed, with its size', () => {
    const page = parseRecordPage(
      answer('issues', {
        pageInfo: { hasNextPage: false, endCursor: null },
        nodes: [
          {
            number: 7,
            createdAt: '2026-01-01T00:00:00Z',
            updatedAt: '2026-01-02T00:00:00Z',
            closedAt: '2026-01-02T00:00:00Z',
            state: 'CLOSED',
            labels: { nodes: [{ name: 'size: 2' }] },
          },
          {
            number: 8,
            createdAt: '2026-01-01T00:00:00Z',
            updatedAt: '2026-01-03T00:00:00Z',
            closedAt: '2026-01-02T00:00:00Z',
            state: 'OPEN',
            labels: { nodes: [] },
          },
        ],
      }),
      ISSUES_UPDATE,
    );
    expect(page.kind).toBe('page');
    if (page.kind !== 'page') return;
    expect(page.items.map((item) => [item.number, item.doneMs, item.points])).toEqual([
      [7, Date.parse('2026-01-02T00:00:00Z'), 2],
      [8, null, null],
    ]);
  });

  test('turns a missing or renamed repository into not read, never an empty page', () => {
    expect(
      parseRecordPage(
        {
          code: 1,
          stdout: JSON.stringify({
            data: { repository: null },
            errors: [{ type: 'NOT_FOUND', message: 'Could not resolve' }],
          }),
        },
        PULLS_FIRST,
      ),
    ).toEqual({ kind: 'not-read', reason: 'missing' });
    const renamed = pullsPage([]);
    renamed.stdout = renamed.stdout.replace('"acme/widgets"', '"acme/gadgets"');
    expect(parseRecordPage(renamed, PULLS_FIRST)).toEqual({ kind: 'not-read', reason: 'renamed' });
  });

  test('turns a forbidden repository into not read, and other refusals into a failure', () => {
    const refused = (path: readonly string[]) => ({
      code: 1,
      stdout: JSON.stringify({
        data: { repository: null },
        errors: [{ type: 'FORBIDDEN', path, message: 'Resource protected' }],
      }),
    });
    expect(parseRecordPage(refused(['repository']), PULLS_FIRST)).toEqual({
      kind: 'not-read',
      reason: 'missing',
    });
    expect(parseRecordPage(refused(['rateLimit']), PULLS_FIRST)).toEqual({ kind: 'failed' });
  });

  test('refuses a malformed page whole', () => {
    const node = {
      number: 1,
      createdAt: '2026-01-01T00:00:00Z',
      updatedAt: '2026-01-01T00:00:00Z',
      mergedAt: null,
      closedAt: null,
      state: 'OPEN',
    };
    const cases = [
      { code: 0, stdout: 'not json' },
      { code: 0, stdout: JSON.stringify({ data: {} }) },
      pullsPage([{ ...node, number: 0 }]),
      pullsPage([{ ...node, createdAt: 'yesterday' }]),
      pullsPage([{ ...node, state: 'MERGED' }]),
      pullsPage([node, node]),
      pullsPage([node], true, null),
      answer('pullRequests', { pageInfo: {}, nodes: [] }),
      answer('pullRequests', { pageInfo: { hasNextPage: false } }),
      answer(
        'pullRequests',
        { pageInfo: { hasNextPage: false }, nodes: [] },
        { rateLimit: { remaining: -1, resetAt: '2026-01-05T13:00:00Z' } },
      ),
    ];
    for (const result of cases) {
      expect(parseRecordPage(result, PULLS_FIRST)).toEqual({ kind: 'malformed' });
    }
    expect(parseRecordPage({ code: 0, stdout: '' }, PULLS_FIRST)).toEqual({ kind: 'malformed' });
  });

  test('counts other errors and failed runs as failed', () => {
    expect(
      parseRecordPage(
        { code: 1, stdout: included({ errors: [{ type: 'INTERNAL' }] }) },
        PULLS_FIRST,
      ),
    ).toEqual({ kind: 'failed' });
    expect(parseRecordPage({ code: 1, stdout: '' }, PULLS_FIRST)).toEqual({ kind: 'failed' });
    const refused = included({ message: 'Resource not accessible' }, 403);
    expect(parseRecordPage({ code: 1, stdout: refused }, PULLS_FIRST)).toEqual({ kind: 'failed' });
  });

  test('reads a spent GraphQL budget and the wait from the headers', () => {
    const stdout = included(
      { errors: [{ type: 'RATE_LIMITED', message: 'API rate limit exceeded for user ID 1.' }] },
      200,
      { 'X-Ratelimit-Remaining': '0', 'X-Ratelimit-Reset': String(SERVER / 1000 + 1_800) },
    );
    expect(parseRecordPage({ code: 1, stdout }, PULLS_FIRST)).toEqual({
      kind: 'rate-limited',
      retryInMs: 1_800_000,
    });
  });

  test('reads a refusal with status 403 or 429 that names the rate limit', () => {
    const body = {
      documentation_url: 'https://docs.github.com/graphql',
      message: 'You have exceeded a secondary rate limit. Please wait a few minutes.',
    };
    const waiting = included(body, 403, { 'Retry-After': '60' });
    expect(parseRecordPage({ code: 1, stdout: waiting }, PULLS_FIRST)).toEqual({
      kind: 'rate-limited',
      retryInMs: 60_000,
    });
    const silent = included({ message: 'API rate limit exceeded' }, 429);
    expect(parseRecordPage({ code: 1, stdout: silent }, PULLS_FIRST)).toEqual({
      kind: 'rate-limited',
      retryInMs: null,
    });
  });

  test("refuses a page without GitHub's clock", () => {
    const result = pullsPage([]);
    result.stdout = result.stdout.replace(/Date: [^\r]*\r\n\r\n/, 'X-Other: 1\r\n\r\n');
    expect(parseRecordPage(result, PULLS_FIRST)).toEqual({ kind: 'malformed' });
  });

  test('keeps the budget so the caller can pause below the limit', () => {
    const low = pullsPage([]);
    low.stdout = low.stdout.replace('4900', String(LOW_RATE_LIMIT - 1));
    const page = parseRecordPage(low, PULLS_FIRST);
    expect(page.kind === 'page' ? page.rateLimit?.remaining : null).toBe(LOW_RATE_LIMIT - 1);
  });
});
