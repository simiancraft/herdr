/**
 * GitHub Projects v2 board IO for Spaces Plus.
 * Parses board URLs and fetches all pages atomically through `gh api graphql`.
 */

import { checking, type ExecResult, exec } from 'herdr';

export interface BoardTarget {
  ownerType: 'org' | 'user';
  owner: string;
  number: number;
  url: string;
}

export type ExecFn = (
  command: string,
  args?: string[],
  options?: { cwd?: string; on?: string | null; timeout?: number },
) => Promise<ExecResult>;

export interface FetchBoardOptions {
  machine?: string | null;
  maxPages?: number;
  timeoutMs?: number;
  execFn?: ExecFn;
  isChecking?: () => boolean;
}

const DEFAULT_MAX_PAGES = 25;
const DEFAULT_TIMEOUT_MS = 60_000;

const ERROR_CHECKING = 'Skipped GitHub board fetch during herdr-app check';
const ERROR_GH_MISSING = 'GitHub CLI (gh) is not installed on the selected machine.';
const ERROR_GH_SIGNED_OUT =
  'GitHub CLI (gh) is not signed in. Run "gh auth login" on the selected machine.';
const ERROR_GH_SCOPE =
  'GitHub CLI (gh) needs the read:project scope. Run "gh auth refresh -s read:project".';

const GITHUB_HTTPS_PREFIX = /^https:\/\/github\.com\/(.*)$/i;
const GITHUB_LOGIN_PATTERN = /^[A-Za-z0-9-]+$/;
const POSITIVE_INT_PATTERN = /^[1-9]\d*$/;

const PROJECT_V2_SELECTION = `projectV2(number: $n) {
  title
  url
  updatedAt
  fields(first: 40) {
    nodes {
      ... on ProjectV2SingleSelectField {
        name
        options {
          id
          name
          color
        }
      }
    }
  }
  items(first: 100, after: $after) {
    totalCount
    pageInfo {
      hasNextPage
      endCursor
    }
    nodes {
      id
      status: fieldValueByName(name: "Status") {
        ... on ProjectV2ItemFieldSingleSelectValue {
          name
          updatedAt
        }
      }
      content {
        __typename
        ... on Issue {
          number
          title
          url
          state
          stateReason
          issueType {
            name
          }
          labels(first: 15) {
            nodes {
              name
            }
          }
          parent {
            number
          }
          subIssuesSummary {
            total
            completed
          }
          blockedBy(first: 10) {
            nodes {
              number
              state
            }
          }
          closedByPullRequestsReferences(first: 3) {
            nodes {
              number
              url
              state
            }
          }
        }
        ... on PullRequest {
          number
          title
          url
          state
          labels(first: 15) {
            nodes {
              name
            }
          }
        }
        ... on DraftIssue {
          title
          body
        }
      }
    }
  }
}`;

const ORG_BOARD_QUERY = `query($owner: String!, $n: Int!, $after: String) {
  organization(login: $owner) {
    ${PROJECT_V2_SELECTION}
  }
}`;

const USER_BOARD_QUERY = `query($owner: String!, $n: Int!, $after: String) {
  user(login: $owner) {
    ${PROJECT_V2_SELECTION}
  }
}`;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function stripQueryAndFragment(pathWithSuffix: string): string {
  const queryIndex = pathWithSuffix.indexOf('?');
  const hashIndex = pathWithSuffix.indexOf('#');
  let end = pathWithSuffix.length;
  if (queryIndex !== -1 && queryIndex < end) end = queryIndex;
  if (hashIndex !== -1 && hashIndex < end) end = hashIndex;
  return pathWithSuffix.slice(0, end);
}

/**
 * Parses and normalizes a GitHub Projects v2 URL for an org or user board.
 * Returns null for non-GitHub hosts, non-HTTPS schemes, or malformed paths.
 */
export function parseBoardUrl(rawUrl: string): BoardTarget | null {
  const trimmed = rawUrl.trim();
  if (trimmed.length === 0 || /\s/.test(trimmed)) return null;

  const prefixMatch = GITHUB_HTTPS_PREFIX.exec(trimmed);
  if (prefixMatch === null) return null;

  const rest = prefixMatch[1];
  if (rest === undefined) return null;

  const pathWithoutSuffix = stripQueryAndFragment(rest);
  const path = pathWithoutSuffix.endsWith('/') ? pathWithoutSuffix.slice(0, -1) : pathWithoutSuffix;
  if (path.length === 0) return null;

  const segments = path.split('/');
  if (segments.length !== 4 && segments.length !== 6) return null;

  const scope = segments[0];
  const owner = segments[1];
  const projectsLiteral = segments[2];
  const numberSegment = segments[3];

  if (
    scope === undefined ||
    owner === undefined ||
    projectsLiteral === undefined ||
    numberSegment === undefined
  ) {
    return null;
  }

  let ownerType: 'org' | 'user';
  if (scope === 'orgs') {
    ownerType = 'org';
  } else if (scope === 'users') {
    ownerType = 'user';
  } else {
    return null;
  }

  if (projectsLiteral !== 'projects') return null;
  if (!GITHUB_LOGIN_PATTERN.test(owner)) return null;
  if (!POSITIVE_INT_PATTERN.test(numberSegment)) return null;

  if (segments.length === 6) {
    const viewsLiteral = segments[4];
    const viewNumber = segments[5];
    if (viewsLiteral !== 'views' || viewNumber === undefined) return null;
    if (!POSITIVE_INT_PATTERN.test(viewNumber)) return null;
  }

  const parsedNumber = Number.parseInt(numberSegment, 10);
  if (!Number.isSafeInteger(parsedNumber) || parsedNumber <= 0) return null;

  return {
    ownerType,
    owner,
    number: parsedNumber,
    url: `https://github.com/${scope}/${owner}/projects/${parsedNumber}`,
  };
}

function classifyCliFailure(text: string, exitCode?: number): Error | null {
  if (/read:project|INSUFFICIENT_SCOPES/i.test(text)) {
    return new Error(ERROR_GH_SCOPE);
  }
  if (/not logged into|\b401\b|authentication|bad credentials|gh auth login/i.test(text)) {
    return new Error(ERROR_GH_SIGNED_OUT);
  }
  if (
    exitCode === 127 ||
    /enoent|command not found/i.test(text) ||
    (/\bnot found\b/i.test(text) && !/\b404\b|projectv2|could not resolve/i.test(text))
  ) {
    return new Error(ERROR_GH_MISSING);
  }
  return null;
}

function mapExecRejection(error: unknown): Error {
  const message = error instanceof Error ? error.message : String(error);
  const classified = classifyCliFailure(message);
  if (classified !== null) return classified;
  return new Error(`Failed to execute GitHub CLI (gh): ${message}`);
}

function tryParseJson(text: string): { ok: true; value: unknown } | { ok: false } {
  try {
    return { ok: true, value: JSON.parse(text) as unknown };
  } catch {
    return { ok: false };
  }
}

function extractGraphqlErrors(payload: unknown): Error | null {
  if (!isRecord(payload)) return null;
  const errors = payload.errors;
  if (!Array.isArray(errors) || errors.length === 0) return null;

  const messages: string[] = [];
  const types: string[] = [];
  for (const entry of errors) {
    if (isRecord(entry)) {
      if (typeof entry.type === 'string' && entry.type.trim().length > 0) {
        types.push(entry.type.trim());
      }
      if (typeof entry.message === 'string' && entry.message.trim().length > 0) {
        messages.push(entry.message.trim());
      }
    }
  }

  const combined = [...types, ...messages].join(' ');
  const classified = classifyCliFailure(combined);
  if (classified !== null) return classified;

  const firstMessage = messages[0] ?? 'Unknown GraphQL error';
  return new Error(`GitHub GraphQL error: ${firstMessage}`);
}

interface PageCursor {
  hasNextPage: boolean;
  endCursor: string | null;
}

function validateBoardPage(payload: unknown, target: BoardTarget): PageCursor {
  const graphqlError = extractGraphqlErrors(payload);
  if (graphqlError !== null) throw graphqlError;

  if (!isRecord(payload)) {
    throw new Error('GitHub GraphQL response was not a JSON object.');
  }

  const data = payload.data;
  if (!isRecord(data)) {
    throw new Error(`GitHub GraphQL response is missing data for ${target.url}.`);
  }

  const rootKey = target.ownerType === 'org' ? 'organization' : 'user';
  const ownerNode = data[rootKey];
  if (!isRecord(ownerNode)) {
    throw new Error(
      `GitHub GraphQL response is missing ${rootKey} "${target.owner}" for ${target.url}.`,
    );
  }

  const projectV2 = ownerNode.projectV2;
  if (!isRecord(projectV2)) {
    throw new Error(`GitHub GraphQL response is missing projectV2 for ${target.url}.`);
  }

  const items = projectV2.items;
  if (!isRecord(items)) {
    throw new Error(`GitHub GraphQL response is missing items for ${target.url}.`);
  }

  const pageInfo = items.pageInfo;
  if (!isRecord(pageInfo) || typeof pageInfo.hasNextPage !== 'boolean') {
    throw new Error(`GitHub GraphQL response is missing valid pageInfo for ${target.url}.`);
  }

  const endCursor =
    typeof pageInfo.endCursor === 'string' && pageInfo.endCursor.length > 0
      ? pageInfo.endCursor
      : null;

  return {
    hasNextPage: pageInfo.hasNextPage,
    endCursor,
  };
}

/**
 * Fetches every page of a GitHub Projects v2 board atomically via `gh api graphql`.
 * Throws if `checking()` is active, on any CLI/GraphQL failure, or if pagination exceeds `maxPages`.
 */
export async function fetchBoardPages(
  target: BoardTarget,
  options?: FetchBoardOptions,
): Promise<unknown[]> {
  const isChecking = options?.isChecking ?? checking;
  if (isChecking()) {
    throw new Error(ERROR_CHECKING);
  }

  const maxPages = options?.maxPages ?? DEFAULT_MAX_PAGES;
  if (!Number.isInteger(maxPages) || maxPages < 1) {
    throw new Error('maxPages must be a positive integer.');
  }

  const execFn = options?.execFn ?? exec;
  const machine = options?.machine ?? null;
  const timeout = options?.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const query = target.ownerType === 'org' ? ORG_BOARD_QUERY : USER_BOARD_QUERY;

  const pages: unknown[] = [];
  let after: string | null = null;

  for (let pageIndex = 0; pageIndex < maxPages; pageIndex += 1) {
    const args: string[] = [
      'api',
      'graphql',
      '-f',
      `query=${query}`,
      '-f',
      `owner=${target.owner}`,
      '-F',
      `n=${target.number}`,
    ];
    if (after !== null) {
      args.push('-f', `after=${after}`);
    }

    let result: ExecResult;
    try {
      result = await execFn('gh', args, { on: machine, timeout });
    } catch (error) {
      throw mapExecRejection(error);
    }

    const parsedJson = result.stdout.trim().length > 0 ? tryParseJson(result.stdout) : null;

    if (result.code !== 0) {
      if (parsedJson?.ok) {
        const graphqlError = extractGraphqlErrors(parsedJson.value);
        if (graphqlError !== null) throw graphqlError;
      }

      const combinedOutput = [result.stderr.trim(), result.stdout.trim()]
        .filter((part) => part.length > 0)
        .join('\n');
      const classified = classifyCliFailure(combinedOutput, result.code);
      if (classified !== null) throw classified;

      const detail = combinedOutput.length > 0 ? combinedOutput : `exit code ${result.code}`;
      throw new Error(`GitHub CLI (gh) failed: ${detail}`);
    }

    if (parsedJson === null || !parsedJson.ok) {
      throw new Error('GitHub CLI (gh) returned invalid JSON.');
    }

    const cursor = validateBoardPage(parsedJson.value, target);
    pages.push(parsedJson.value);

    if (!cursor.hasNextPage) {
      return pages;
    }

    if (cursor.endCursor === null) {
      throw new Error('GitHub pagination reported hasNextPage without a valid endCursor.');
    }
    if (cursor.endCursor === after) {
      throw new Error('GitHub pagination cursor did not advance.');
    }
    after = cursor.endCursor;
  }

  throw new Error(
    `GitHub board fetch exceeded the ${maxPages}-page limit before reaching the end of the board.`,
  );
}
