/**
 * One page of a factory's record as GitHub answers it: the query text, the `gh` arguments,
 * and the parser of the answer. Pure, no I/O and no clock. Only numbers, times, states, and
 * the `size: N` label are requested; never a title, an author, or a text.
 */

import { isNonNegativeSafeInt, isPositiveSafeInt, isRecord } from '../guards.ts';

/** Pull requests or issues: each has its own connection and its own cursor. */
export type RecordKind = 'pulls' | 'issues';

/** `first` reads everything oldest first; `update` reads what changed, newest change first. */
export type RecordOrder = 'first' | 'update';

/** What one request asks for: one page of one kind of one repository. */
export interface PageRequest {
  readonly repository: string;
  readonly kind: RecordKind;
  readonly order: RecordOrder;
  readonly after: string | null;
}

/** One pull request or issue as read: `doneMs` is the merge or the close. */
export interface PageItem {
  readonly number: number;
  readonly openedMs: number;
  readonly updatedMs: number;
  readonly doneMs: number | null;
  readonly points: number | null;
}

/** GitHub's remaining GraphQL budget and when it is refilled. */
export interface RateLimit {
  readonly remaining: number;
  readonly resetMs: number;
}

/**
 * A parsed answer: a page, a repository that cannot be read, an exhausted budget, or a
 * malformed or failed answer. `serverMs` is GitHub's clock, from the `Date` header.
 * `retryInMs` is how long after that the budget returns, or `null` when GitHub did not say.
 */
export type RecordPage =
  | {
      readonly kind: 'page';
      readonly items: readonly PageItem[];
      readonly hasNextPage: boolean;
      readonly endCursor: string | null;
      readonly rateLimit: RateLimit | null;
      readonly serverMs: number;
    }
  | { readonly kind: 'rate-limited'; readonly retryInMs: number | null }
  | { readonly kind: 'not-read'; readonly reason: 'missing' | 'renamed' }
  | { readonly kind: 'malformed' }
  | { readonly kind: 'failed' };

/** Items per page, the most GitHub gives. */
export const RECORD_PAGE_SIZE = 100;

/** Below this many remaining points the reading stops until GitHub refills the budget. */
export const LOW_RATE_LIMIT = 500;

/** Builds the GraphQL query for one kind and order. Never `search`, which ends at 1,000. */
export function recordQuery(kind: RecordKind, order: RecordOrder): string {
  const orderBy =
    order === 'first' ? '{field:CREATED_AT,direction:ASC}' : '{field:UPDATED_AT,direction:DESC}';
  const connection = kind === 'pulls' ? 'pullRequests' : 'issues';
  const fields =
    kind === 'pulls'
      ? 'number createdAt updatedAt mergedAt closedAt state'
      : 'number createdAt updatedAt closedAt state labels(first:20){nodes{name}}';
  return [
    'query($owner:String!,$name:String!,$after:String){',
    ' rateLimit{remaining resetAt}',
    ' repository(owner:$owner,name:$name){',
    '  nameWithOwner',
    `  ${connection}(first:${RECORD_PAGE_SIZE},after:$after,orderBy:${orderBy}){`,
    '   pageInfo{hasNextPage endCursor}',
    `   nodes{${fields}}`,
    '  }',
    ' }',
    '}',
  ].join('\n');
}

/** Returns the `gh` arguments for one request, or `null` for a malformed repository name. */
export function recordArgs(request: PageRequest): string[] | null {
  const parts = splitRepository(request.repository);
  if (parts === null) return null;
  const args = [
    'api',
    'graphql',
    // The status and headers carry GitHub's clock and, when refused, when to come back.
    '--include',
    '-f',
    `query=${recordQuery(request.kind, request.order)}`,
    '-f',
    `owner=${parts.owner}`,
    '-f',
    `name=${parts.name}`,
  ];
  if (request.after !== null) args.push('-f', `after=${request.after}`);
  return args;
}

/** Reads the points of a `size: N` label, or `null` when there is none. */
export function sizePoints(labels: readonly string[]): number | null {
  for (const label of labels) {
    const match = /^size:\s*(\d{1,4})$/i.exec(label.trim());
    const digits = match?.[1];
    if (digits !== undefined) return Number(digits);
  }
  return null;
}

/**
 * Parses one answer of `gh api graphql`. A repository GitHub does not find, does not let the
 * sign-in read, or finds under another name, is `not-read`; an answer whose shape is wrong is `malformed`; any other
 * failure is `failed`. A page is accepted whole or not at all.
 */
export function parseRecordPage(
  result: { readonly code: number; readonly stdout: string },
  request: PageRequest,
): RecordPage {
  const answer = splitAnswer(result.stdout);
  const raw = parseJson(answer.body);
  const serverMs = parseTime(answer.headers.get('date'));
  if (isRateLimited(answer.status, raw)) {
    return { kind: 'rate-limited', retryInMs: retryIn(answer.headers, serverMs) };
  }
  if (isRecord(raw) && Array.isArray(raw.errors) && raw.errors.length > 0) {
    const missing = raw.errors.some(isUnreadableRepository);
    return missing ? { kind: 'not-read', reason: 'missing' } : { kind: 'failed' };
  }
  if (result.code !== 0) return { kind: 'failed' };
  if (!(isRecord(raw) && isRecord(raw.data)) || serverMs === null) return { kind: 'malformed' };
  const repository = raw.data.repository;
  if (repository === null) return { kind: 'not-read', reason: 'missing' };
  if (!isRecord(repository) || typeof repository.nameWithOwner !== 'string') {
    return { kind: 'malformed' };
  }
  if (repository.nameWithOwner.toLowerCase() !== request.repository.toLowerCase()) {
    return { kind: 'not-read', reason: 'renamed' };
  }
  const connection = repository[request.kind === 'pulls' ? 'pullRequests' : 'issues'];
  if (!(isRecord(connection) && Array.isArray(connection.nodes))) return { kind: 'malformed' };
  const pageInfo = connection.pageInfo;
  if (!isRecord(pageInfo) || typeof pageInfo.hasNextPage !== 'boolean') {
    return { kind: 'malformed' };
  }
  const endCursor =
    typeof pageInfo.endCursor === 'string' && pageInfo.endCursor.length > 0
      ? pageInfo.endCursor
      : null;
  if (pageInfo.hasNextPage && (endCursor === null || endCursor === request.after)) {
    return { kind: 'malformed' };
  }
  const rateLimit = parseRateLimit(raw.data.rateLimit);
  if (rateLimit === undefined) return { kind: 'malformed' };
  const items: PageItem[] = [];
  const seen = new Set<number>();
  for (const node of connection.nodes) {
    const item = parseItem(node, request.kind);
    if (item === null || seen.has(item.number)) return { kind: 'malformed' };
    seen.add(item.number);
    items.push(item);
  }
  const { hasNextPage } = pageInfo;
  return { kind: 'page', items, hasNextPage, endCursor, rateLimit, serverMs };
}

/** NOT_FOUND, or FORBIDDEN on the repository itself (for example an organization's sign-on). */
function isUnreadableRepository(error: unknown): boolean {
  if (!isRecord(error)) return false;
  if (error.type === 'NOT_FOUND') return true;
  return error.type === 'FORBIDDEN' && Array.isArray(error.path) && error.path[0] === 'repository';
}

/** Splits `gh api --include` output into status, headers, and body. */
function splitAnswer(stdout: string): {
  readonly status: number | null;
  readonly headers: ReadonlyMap<string, string>;
  readonly body: string;
} {
  const headers = new Map<string, string>();
  if (!stdout.startsWith('HTTP/')) return { status: null, headers, body: stdout };
  const gap = /\r?\n\r?\n/.exec(stdout);
  const head = gap === null ? stdout : stdout.slice(0, gap.index);
  const body = gap === null ? '' : stdout.slice(gap.index + gap[0].length);
  const [first = '', ...lines] = head.split(/\r?\n/);
  for (const line of lines) {
    const colon = line.indexOf(':');
    if (colon > 0) {
      headers.set(line.slice(0, colon).trim().toLowerCase(), line.slice(colon + 1).trim());
    }
  }
  const status = Number(first.split(' ')[1]);
  return { status: Number.isInteger(status) ? status : null, headers, body };
}

/**
 * GitHub refuses an exhausted budget as a `RATE_LIMITED` GraphQL error (status 200), or with
 * status 403 or 429 and a message that names the rate limit.
 */
function isRateLimited(status: number | null, raw: unknown): boolean {
  if (!isRecord(raw)) return false;
  const errors: readonly unknown[] = Array.isArray(raw.errors) ? raw.errors : [];
  const typed = errors.some(
    (error) => isRecord(error) && (error.type === 'RATE_LIMITED' || error.type === 'RATE_LIMIT'),
  );
  if (typed) return true;
  const messages = [raw, ...errors].map((entry) =>
    isRecord(entry) && typeof entry.message === 'string' ? entry.message : '',
  );
  const refused = status === 403 || status === 429;
  const wanted = refused ? /rate limit/i : /secondary rate limit/i;
  return messages.some((message) => wanted.test(message));
}

/** Reads `retry-after`, or the reset time of a spent budget, as a wait from GitHub's clock. */
function retryIn(headers: ReadonlyMap<string, string>, serverMs: number | null): number | null {
  const after = Number(headers.get('retry-after') ?? Number.NaN);
  if (Number.isFinite(after) && after > 0) return after * 1000;
  const reset = Number(headers.get('x-ratelimit-reset') ?? Number.NaN);
  if (headers.get('x-ratelimit-remaining') !== '0' || serverMs === null) return null;
  return Number.isFinite(reset) && reset * 1000 > serverMs ? reset * 1000 - serverMs : null;
}

function splitRepository(repository: string): { owner: string; name: string } | null {
  const match = /^([A-Za-z0-9-]{1,39})\/([A-Za-z0-9._-]{1,100})$/.exec(repository);
  const owner = match?.[1];
  const name = match?.[2];
  if (owner === undefined || name === undefined) return null;
  return { owner, name };
}

function parseJson(text: string): unknown {
  if (text.trim().length === 0) return null;
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return null;
  }
}

function parseTime(value: unknown): number | null {
  if (typeof value !== 'string') return null;
  const ms = Date.parse(value);
  return Number.isFinite(ms) && ms >= 0 ? ms : null;
}

/** `null` when GitHub sent no budget, `undefined` when it sent a malformed one. */
function parseRateLimit(raw: unknown): RateLimit | null | undefined {
  if (raw === null || raw === undefined) return null;
  if (!(isRecord(raw) && isNonNegativeSafeInt(raw.remaining))) return undefined;
  const resetMs = parseTime(raw.resetAt);
  if (resetMs === null) return undefined;
  return { remaining: raw.remaining, resetMs };
}

function parseItem(node: unknown, kind: RecordKind): PageItem | null {
  if (!(isRecord(node) && isPositiveSafeInt(node.number))) return null;
  const openedMs = parseTime(node.createdAt);
  const updatedMs = parseTime(node.updatedAt);
  if (openedMs === null || updatedMs === null || typeof node.state !== 'string') return null;
  if (kind === 'pulls') {
    if (node.state !== 'MERGED') {
      return { number: node.number, openedMs, updatedMs, doneMs: null, points: null };
    }
    const mergedMs = parseTime(node.mergedAt);
    if (mergedMs === null) return null;
    return { number: node.number, openedMs, updatedMs, doneMs: mergedMs, points: null };
  }
  const labels = node.labels;
  if (!(isRecord(labels) && Array.isArray(labels.nodes))) return null;
  const names: string[] = [];
  for (const label of labels.nodes) {
    if (!isRecord(label) || typeof label.name !== 'string') return null;
    names.push(label.name);
  }
  const points = sizePoints(names);
  if (node.state !== 'CLOSED') {
    return { number: node.number, openedMs, updatedMs, doneMs: null, points };
  }
  const closedMs = parseTime(node.closedAt);
  if (closedMs === null) return null;
  return { number: node.number, openedMs, updatedMs, doneMs: closedMs, points };
}
