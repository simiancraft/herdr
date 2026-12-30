/**
 * Pure GitHub Projects v2 GraphQL page and item parser with completeness checks.
 * Imports ONLY `../family.ts` and types from `../types.ts` (zero `herdr` or `gpui-kit` imports).
 */

import { cardRefKey } from '../family.ts';
import type { CardItemType } from '../types.ts';

// ---------------------------------------------------------------------------
// Unknown-input type guards (no `any`, no `!`)
// ---------------------------------------------------------------------------

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function asString(value: unknown): string | null {
  return typeof value === 'string' ? value : null;
}

function asNonEmptyString(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

const MAX_VALID_EPOCH_MS = 8_640_000_000_000_000;

function asPositiveSafeInt(value: unknown): number | null {
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0 ? value : null;
}

function asNonNegativeSafeInt(value: unknown): number | null {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? value : null;
}

function asArray(value: unknown): readonly unknown[] {
  return Array.isArray(value) ? value : [];
}

function parseTimestampMs(value: unknown): number | null {
  if (typeof value === 'number') {
    return Number.isFinite(value) && value >= 0 && value <= MAX_VALID_EPOCH_MS ? value : null;
  }
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (trimmed.length === 0) return null;
    const parsed = Date.parse(trimmed);
    return Number.isFinite(parsed) && parsed >= 0 && parsed <= MAX_VALID_EPOCH_MS ? parsed : null;
  }
  return null;
}

function extractProjectV2(page: unknown): Record<string, unknown> | null {
  if (!isRecord(page)) return null;

  if (isRecord(page.projectV2)) {
    return page.projectV2;
  }

  const root = isRecord(page.data) ? page.data : page;
  if (isRecord(root.projectV2)) {
    return root.projectV2;
  }

  if (isRecord(root.organization) && isRecord(root.organization.projectV2)) {
    return root.organization.projectV2;
  }

  if (isRecord(root.user) && isRecord(root.user.projectV2)) {
    return root.user.projectV2;
  }

  return null;
}

export function normalizeStatusKey(raw: string): string {
  return raw.trim().replace(/\s+/g, ' ').toLowerCase();
}

// ---------------------------------------------------------------------------
// GraphQL content parsing helpers
// ---------------------------------------------------------------------------

function parseTrackerState(raw: unknown, isPullRequest: boolean): 'open' | 'closed' | 'unknown' {
  const str = asNonEmptyString(raw);
  if (str === null) return 'unknown';
  const upper = str.toUpperCase();
  if (upper === 'OPEN') return 'open';
  if (upper === 'CLOSED') return 'closed';
  if (isPullRequest && upper === 'MERGED') return 'closed';
  return 'unknown';
}

function extractLabelNames(labelsField: unknown): string[] {
  if (!isRecord(labelsField)) return [];
  const names: string[] = [];
  for (const node of asArray(labelsField.nodes)) {
    if (!isRecord(node)) continue;
    const name = asNonEmptyString(node.name);
    if (name !== null) {
      names.push(name);
    }
  }
  return names;
}

function extractBlockedBy(blockedByField: unknown): {
  keys: string[];
  total: number | null;
} {
  if (!isRecord(blockedByField)) return { keys: [], total: null };
  const seen = new Set<string>();
  const keys: string[] = [];
  for (const node of asArray(blockedByField.nodes)) {
    if (!isRecord(node)) continue;
    const num = asPositiveSafeInt(node.number);
    const repo = isRecord(node.repository) ? asNonEmptyString(node.repository.nameWithOwner) : null;
    if (num === null || repo === null) continue;
    const key = cardRefKey(repo, num);
    if (key !== null && !seen.has(key)) {
      seen.add(key);
      keys.push(key);
    }
  }
  const total = asNonNegativeSafeInt(blockedByField.totalCount);
  return { keys, total };
}

function extractLinkedPr(prRefsField: unknown): { prNumber: number | null; prUrl: string | null } {
  if (!isRecord(prRefsField)) {
    return { prNumber: null, prUrl: null };
  }
  for (const node of asArray(prRefsField.nodes)) {
    if (!isRecord(node)) continue;
    const num = asPositiveSafeInt(node.number);
    if (num !== null) {
      return { prNumber: num, prUrl: asNonEmptyString(node.url) };
    }
  }
  return { prNumber: null, prUrl: null };
}

export function extractRepoFromUrl(url: string): string | null {
  const match = /^https?:\/\/[^/]+\/([^/]+\/[^/]+)\/(?:issues|pull)\/\d+/i.exec(url);
  return match?.[1] ?? null;
}

// ---------------------------------------------------------------------------
// Board pages and raw item parsing
// ---------------------------------------------------------------------------

interface ParsedBoardPages {
  boardTitle: string;
  boardUrl: string;
  boardUpdatedAtMs: number | null;
  boardStatusOptions: string[];
  rawItems: Record<string, unknown>[];
}

export function parseBoardPages(pages: readonly unknown[]): ParsedBoardPages {
  if (!Array.isArray(pages) || pages.length === 0) {
    throw new Error('Incomplete board read: no pages received.');
  }

  let boardTitle = 'GitHub Project';
  let hasBoardTitle = false;
  let boardUrl = '';
  let boardUpdatedAtMs: number | null = null;
  let lastTotalCount: number | null = null;

  const boardStatusOptions: string[] = [];
  const seenOptionNames = new Set<string>();
  const rawItems: Record<string, unknown>[] = [];
  const seenItemIds = new Set<string>();

  for (let pageIdx = 0; pageIdx < pages.length; pageIdx += 1) {
    const page = pages[pageIdx];
    const projectV2 = extractProjectV2(page);
    if (!projectV2) {
      throw new Error(`Incomplete board read: page ${pageIdx + 1} is missing projectV2 data.`);
    }

    if (!hasBoardTitle) {
      const title = asNonEmptyString(projectV2.title);
      if (title !== null) {
        boardTitle = title;
        hasBoardTitle = true;
      }
    }

    if (boardUrl.length === 0) {
      const url = asNonEmptyString(projectV2.url);
      if (url !== null) {
        boardUrl = url;
      }
    }

    if (boardUpdatedAtMs === null) {
      boardUpdatedAtMs = parseTimestampMs(projectV2.updatedAt);
    }

    if (isRecord(projectV2.fields)) {
      for (const fieldNode of asArray(projectV2.fields.nodes)) {
        if (!isRecord(fieldNode)) continue;
        if (asNonEmptyString(fieldNode.name) !== 'Status') continue;
        for (const opt of asArray(fieldNode.options)) {
          if (!isRecord(opt)) continue;
          const optName = asNonEmptyString(opt.name);
          if (optName === null) continue;
          if (!seenOptionNames.has(optName)) {
            seenOptionNames.add(optName);
            boardStatusOptions.push(optName);
          }
        }
      }
    }

    if (!isRecord(projectV2.items)) {
      throw new Error(`Incomplete board read: page ${pageIdx + 1} is missing items.`);
    }
    const pageTotal = asNonNegativeSafeInt(projectV2.items.totalCount);
    if (pageTotal === null) {
      throw new Error(
        `Incomplete board read: page ${pageIdx + 1} is missing a valid items.totalCount.`,
      );
    }
    lastTotalCount = pageTotal;

    if (!Array.isArray(projectV2.items.nodes)) {
      throw new Error(`Incomplete board read: page ${pageIdx + 1} items.nodes is not an array.`);
    }
    for (const itemNode of projectV2.items.nodes) {
      if (!isRecord(itemNode)) {
        throw new Error(
          `Incomplete board read: page ${pageIdx + 1} contains a null or malformed item.`,
        );
      }
      const itemId = asNonEmptyString(itemNode.id);
      if (itemId !== null) {
        if (seenItemIds.has(itemId)) continue;
        seenItemIds.add(itemId);
      }
      rawItems.push(itemNode);
    }
  }

  // Note: comparing unique cards read against the final page's totalCount catches short reads
  // and dropped nodes, though it cannot detect an equal-count concurrent reorder during pagination.
  if (lastTotalCount === null || rawItems.length !== lastTotalCount) {
    throw new Error(
      `Incomplete board read: received ${rawItems.length} cards, expected totalCount ${String(lastTotalCount)}.`,
    );
  }

  return {
    boardTitle,
    boardUrl,
    boardUpdatedAtMs,
    boardStatusOptions,
    rawItems,
  };
}

interface ParsedBoardItem {
  itemId: string;
  statusName: string | null;
  placedAtMs: number | null;
  itemType: CardItemType;
  repository: string | null;
  number: number | null;
  title: string;
  url: string | null;
  trackerState: 'open' | 'closed' | 'unknown';
  issueType: string | null;
  labels: string[];
  parentRepository: string | null;
  parentNumber: number | null;
  childrenReported: number | null;
  blockedByKeys: string[];
  blockedByTotal: number | null;
  prNumber: number | null;
  prUrl: string | null;
}

export function parseBoardItem(
  item: Record<string, unknown>,
  fallbackIndex: number,
): ParsedBoardItem {
  const itemId = asNonEmptyString(item.id) ?? `item-${fallbackIndex + 1}`;
  const statusObj = isRecord(item.status)
    ? item.status
    : isRecord(item.fieldValueByName)
      ? item.fieldValueByName
      : null;
  const statusName = statusObj ? asNonEmptyString(statusObj.name) : null;
  const placedAtMs = statusObj ? parseTimestampMs(statusObj.updatedAt) : null;

  const content = isRecord(item.content) ? item.content : null;
  const typename = content ? asString(content.__typename) : null;
  const rawItemType = asNonEmptyString(item.type)?.toUpperCase() ?? null;

  let itemType: CardItemType = 'redacted';
  let repository: string | null = null;
  let number: number | null = null;
  let title = 'Not visible to this account';
  let url: string | null = null;
  let trackerState: 'open' | 'closed' | 'unknown' = 'unknown';
  let issueType: string | null = null;
  let labels: string[] = [];
  let parentRepository: string | null = null;
  let parentNumber: number | null = null;
  let childrenReported: number | null = null;
  let blockedByKeys: string[] = [];
  let blockedByTotal: number | null = null;
  let prNumber: number | null = null;
  let prUrl: string | null = null;

  if (content !== null && typename === 'Issue') {
    itemType = 'issue';
    number = asPositiveSafeInt(content.number);
    title =
      asNonEmptyString(content.title) ?? (number !== null ? `Issue #${number}` : 'Untitled issue');
    url = asNonEmptyString(content.url);
    repository =
      (isRecord(content.repository) ? asNonEmptyString(content.repository.nameWithOwner) : null) ??
      (url !== null ? extractRepoFromUrl(url) : null);
    trackerState = parseTrackerState(content.state, false);
    issueType = isRecord(content.issueType) ? asNonEmptyString(content.issueType.name) : null;
    labels = extractLabelNames(content.labels);
    if (isRecord(content.parent)) {
      const reportedParentNum = asPositiveSafeInt(content.parent.number);
      const reportedParentRepo = isRecord(content.parent.repository)
        ? asNonEmptyString(content.parent.repository.nameWithOwner)
        : null;
      // Never assume a parent with no reported repository belongs to the child's repository.
      if (reportedParentNum !== null && reportedParentRepo !== null) {
        parentNumber = reportedParentNum;
        parentRepository = reportedParentRepo;
      }
    }
    childrenReported = isRecord(content.subIssuesSummary)
      ? asNonNegativeSafeInt(content.subIssuesSummary.total)
      : null;
    const blockedBy = extractBlockedBy(content.blockedBy);
    blockedByKeys = blockedBy.keys;
    blockedByTotal = blockedBy.total;
    const linkedPr = extractLinkedPr(content.closedByPullRequestsReferences);
    prNumber = linkedPr.prNumber;
    prUrl = linkedPr.prUrl;
  } else if (content !== null && typename === 'PullRequest') {
    itemType = 'pull-request';
    number = asPositiveSafeInt(content.number);
    title =
      asNonEmptyString(content.title) ??
      (number !== null ? `PR #${number}` : 'Untitled pull request');
    url = asNonEmptyString(content.url);
    repository =
      (isRecord(content.repository) ? asNonEmptyString(content.repository.nameWithOwner) : null) ??
      (url !== null ? extractRepoFromUrl(url) : null);
    trackerState = parseTrackerState(content.state, true);
    labels = extractLabelNames(content.labels);
  } else if (content !== null && (typename === 'DraftIssue' || rawItemType === 'DRAFT_ISSUE')) {
    itemType = 'draft';
    title = asNonEmptyString(content.title) ?? 'Draft item';
  } else {
    // Null content or REDACTED item: never invent "Draft"; mark plainly as not visible.
    itemType = 'redacted';
    title = 'Not visible to this account';
  }

  return {
    itemId,
    statusName,
    placedAtMs,
    itemType,
    repository,
    number,
    title,
    url,
    trackerState,
    issueType,
    labels,
    parentRepository,
    parentNumber,
    childrenReported,
    blockedByKeys,
    blockedByTotal,
    prNumber,
    prUrl,
  };
}
