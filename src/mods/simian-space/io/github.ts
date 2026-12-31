/**
 * GitHub Projects v2 board IO for Simian Space.
 * Parses board URLs and fetches all pages atomically through `gh api graphql`.
 */

import { checking, type ExecResult, exec } from 'herdr';
import type { BoardTarget } from '../model/board-url.ts';
import { parseBoardUrl } from '../model/board-url.ts';
import { isRecord } from '../model/guards.ts';

export type { BoardTarget };
export { parseBoardUrl };

export type ExecFn = (
  command: string,
  args?: string[],
  options?: { cwd?: string; on?: string | null; timeout?: number },
) => Promise<ExecResult>;

export interface FetchBoardOptions {
  machine?: string | null;
  maxPages?: number;
  timeoutMs?: number;
  summary?: boolean;
  deadlineMs?: number;
  current?: () => boolean;
  execFn?: ExecFn;
  isChecking?: () => boolean;
}

const DEFAULT_MAX_PAGES = 25;
const DEFAULT_TIMEOUT_MS = 60_000;

const ERROR_CHECKING = 'Skipped GitHub board fetch during herdr-app check';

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
      type
      phase: fieldValueByName(name: "Phase") { ... on ProjectV2ItemFieldSingleSelectValue { name } }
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
          repository {
            nameWithOwner
          }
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
            repository {
              nameWithOwner
            }
          }
          subIssuesSummary {
            total
            completed
          }
          blockedBy(first: 10) {
            totalCount
            nodes {
              number
              state
              repository {
                nameWithOwner
              }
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
          repository {
            nameWithOwner
          }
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

const SUMMARY_SELECTION = `projectV2(number: $n) {
  title
  updatedAt
  fields(first: 40) {
    nodes { ... on ProjectV2SingleSelectField { name options { name } } }
  }
  items(first: 100, after: $after) {
    totalCount
    pageInfo { hasNextPage endCursor }
    nodes {
      id
      phase: fieldValueByName(name: "Phase") { ... on ProjectV2ItemFieldSingleSelectValue { name } }
      status: fieldValueByName(name: "Status") {
        ... on ProjectV2ItemFieldSingleSelectValue { name updatedAt }
      }
      content {
        __typename
        ... on Issue { state repository { nameWithOwner } }
        ... on PullRequest { state repository { nameWithOwner } }
      }
    }
  }
}`;

interface PageCursor {
  hasNextPage: boolean;
  endCursor: string | null;
  totalCount: number;
  nodes: readonly Record<string, unknown>[];
}

/**
 * Fetches every page of a GitHub Projects v2 board atomically via `gh api graphql`.
 * Throws if `checking()` is active, on any CLI/GraphQL failure, on non-array/null `nodes`,
 * on a mismatch between unique items read and the final page's `totalCount`, or if pagination
 * exceeds `maxPages`. Note: `totalCount` proves read cardinality against GitHub's final-page
 * total, though it cannot detect an equal-count concurrent reorder during pagination.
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
  const scope = target.ownerType === 'org' ? 'organization' : 'user';
  const query = `query($owner: String!, $n: Int!, $after: String) {
  ${scope}(login: $owner) {
    ${options?.summary ? SUMMARY_SELECTION : PROJECT_V2_SELECTION}
  }
}`;

  const pages: unknown[] = [];
  const seenItemIds = new Set<string>();
  let unkeyedItemCount = 0;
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

    if (options?.current && !options.current()) throw new Error('Board read cancelled.');
    const remaining =
      options?.deadlineMs === undefined
        ? timeout
        : Math.min(timeout, options.deadlineMs - Date.now());
    if (remaining <= 0) throw new Error('Board read timed out.');
    let result: ExecResult;
    try {
      result = await execFn('gh', args, { on: machine, timeout: remaining });
    } catch (error) {
      throw mapExecRejection(error, machine);
    }

    if (options?.deadlineMs !== undefined && Date.now() >= options.deadlineMs)
      throw new Error('Board read timed out.');
    const parsedJson = result.stdout.trim().length > 0 ? tryParseJson(result.stdout) : null;

    if (result.code !== 0) {
      if (parsedJson?.ok) {
        const graphqlError = extractGraphqlErrors(parsedJson.value, machine);
        if (graphqlError !== null) throw graphqlError;
      }

      const combinedOutput = [result.stderr.trim(), result.stdout.trim()]
        .filter((part) => part.length > 0)
        .join('\n');
      const classified = classifyCliFailure(combinedOutput, machine, result.code);
      if (classified !== null) throw classified;

      const detail = combinedOutput.length > 0 ? combinedOutput : `exit code ${result.code}`;
      throw new Error(`GitHub CLI (gh) failed on ${formatHostLabel(machine)}: ${detail}`);
    }

    if (parsedJson === null || !parsedJson.ok) {
      throw new Error(`GitHub CLI (gh) on ${formatHostLabel(machine)} returned invalid JSON.`);
    }

    const cursor = validateBoardPage(parsedJson.value, target, machine);
    for (const node of cursor.nodes) {
      const id = typeof node.id === 'string' && node.id.trim().length > 0 ? node.id.trim() : null;
      if (id !== null) {
        seenItemIds.add(id);
      } else {
        unkeyedItemCount += 1;
      }
    }
    pages.push(parsedJson.value);

    if (!cursor.hasNextPage) {
      const uniqueReadCount = seenItemIds.size + unkeyedItemCount;
      if (uniqueReadCount !== cursor.totalCount) {
        throw new Error(
          `Incomplete board read: received ${uniqueReadCount} items but GitHub reported totalCount ${cursor.totalCount}.`,
        );
      }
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

function formatHostLabel(machine: string | null): string {
  const trimmed = machine?.trim() ?? '';
  return trimmed.length > 0 ? `machine "${trimmed}"` : 'this machine';
}

function classifyCliFailure(text: string, machine: string | null, exitCode?: number): Error | null {
  const host = formatHostLabel(machine);
  if (/read:project|INSUFFICIENT_SCOPES/i.test(text)) {
    return new Error(
      `GitHub CLI (gh) on ${host} needs the read:project scope. Run "gh auth refresh -s read:project" on ${host}.`,
    );
  }
  if (/not logged into|\b401\b|authentication|bad credentials|gh auth login/i.test(text)) {
    return new Error(
      `GitHub CLI (gh) is not signed in on ${host}. Run "gh auth login" on ${host}.`,
    );
  }
  if (
    exitCode === 127 ||
    /enoent|command not found/i.test(text) ||
    (/\bnot found\b/i.test(text) && !/\b404\b|projectv2|could not resolve/i.test(text))
  ) {
    return new Error(`GitHub CLI (gh) is not installed on ${host}.`);
  }
  return null;
}

function mapExecRejection(error: unknown, machine: string | null): Error {
  const message = error instanceof Error ? error.message : String(error);
  const classified = classifyCliFailure(message, machine);
  if (classified !== null) return classified;
  return new Error(`Failed to execute GitHub CLI (gh) on ${formatHostLabel(machine)}: ${message}`);
}

function tryParseJson(text: string): { ok: true; value: unknown } | { ok: false } {
  try {
    return { ok: true, value: JSON.parse(text) as unknown };
  } catch {
    return { ok: false };
  }
}

function extractGraphqlErrors(payload: unknown, machine: string | null): Error | null {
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
  const classified = classifyCliFailure(combined, machine);
  if (classified !== null) return classified;

  const firstMessage = messages[0] ?? 'Unknown GraphQL error';
  return new Error(`GitHub GraphQL error: ${firstMessage}`);
}

function validateBoardPage(
  payload: unknown,
  target: BoardTarget,
  machine: string | null,
): PageCursor {
  const graphqlError = extractGraphqlErrors(payload, machine);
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

  if (
    typeof items.totalCount !== 'number' ||
    !Number.isInteger(items.totalCount) ||
    items.totalCount < 0
  ) {
    throw new Error(
      `Incomplete board read: page is missing a valid items.totalCount for ${target.url}.`,
    );
  }

  if (!Array.isArray(items.nodes)) {
    throw new Error(`Incomplete board read: page items.nodes is not an array for ${target.url}.`);
  }

  const nodes: Record<string, unknown>[] = [];
  for (const node of items.nodes) {
    if (!isRecord(node)) {
      throw new Error(
        `Incomplete board read: page items.nodes contains a null or malformed item for ${target.url}.`,
      );
    }
    nodes.push(node);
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
    totalCount: items.totalCount,
    nodes,
  };
}
