/**
 * Pure GitHub Projects v2 -> Factory builder and FactoryLoadState reducer.
 * Imports ONLY `./types.ts`, `./kind.ts`, and types from `./blueprint.data.ts`
 * (zero `herdr` or `gpui-kit` imports) so `bun test` can verify every accounting rule.
 */

import type { Blueprint, BlueprintLane } from './blueprint.data.ts';
import type { FamilySummary } from './family.ts';
import { cardIdentityKey, cardParentKey, cardRefKey } from './family.ts';
import { classifyIssueKind } from './kind.ts';
import type {
  Card,
  CardFlag,
  CardItemType,
  Factory,
  FactoryColumn,
  Phase,
  SelectionTarget,
  Station,
  StationPresence,
} from './types.ts';

interface LoadedFactory {
  factory: Factory;
  fetchedAtMs: number;
}

export type FactoryLoadState =
  | { kind: 'never-loaded' }
  | { kind: 'loading'; previous: LoadedFactory | null }
  | { kind: 'ready'; current: LoadedFactory }
  | { kind: 'stale'; current: LoadedFactory; failure: string }
  | { kind: 'failed'; failure: string };

export interface BuildFactoryOptions {
  sourceLabel?: string;
  id?: string;
}

export function beginFactoryLoad(state: FactoryLoadState): FactoryLoadState {
  switch (state.kind) {
    case 'never-loaded':
    case 'failed':
      return { kind: 'loading', previous: null };
    case 'loading':
      return { kind: 'loading', previous: state.previous };
    case 'ready':
    case 'stale':
      return { kind: 'loading', previous: state.current };
  }
}

export function completeFactoryLoad(factory: Factory, fetchedAtMs: number): FactoryLoadState {
  return {
    kind: 'ready',
    current: { factory, fetchedAtMs },
  };
}

export function failFactoryLoad(state: FactoryLoadState, failure: string): FactoryLoadState {
  switch (state.kind) {
    case 'ready':
    case 'stale':
      return { kind: 'stale', current: state.current, failure };
    case 'loading':
      if (state.previous !== null) {
        return { kind: 'stale', current: state.previous, failure };
      }
      return { kind: 'failed', failure };
    case 'never-loaded':
    case 'failed':
      return { kind: 'failed', failure };
  }
}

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

function asFiniteNumber(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

function asArray(value: unknown): readonly unknown[] {
  return Array.isArray(value) ? value : [];
}

function parseTimestampMs(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return value;
  }
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (trimmed.length === 0) return null;
    const parsed = Date.parse(trimmed);
    return Number.isFinite(parsed) ? parsed : null;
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

// ---------------------------------------------------------------------------
// Status & lane matching helpers
// ---------------------------------------------------------------------------

function normalizeStatusKey(raw: string): string {
  return raw.trim().replace(/\s+/g, ' ').toLowerCase();
}

function stripLeadingEmoji(raw: string): string {
  return raw
    .replace(/^[^\p{L}\p{N}]+/u, '')
    .trim()
    .replace(/\s+/g, ' ')
    .toLowerCase();
}

function slugify(raw: string): string {
  const slug = raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return slug.length > 0 ? slug : 'status';
}

function phaseToColumn(phaseKey: string): FactoryColumn {
  switch (phaseKey) {
    case 'carving':
    case 'waits':
      return 'carving';
    case 'panel':
    case 'human':
    case 'dead-letters':
    case 'board-only':
      return 'decisions';
    case 'appraisal':
    case 'ready':
    case 'work':
    case 'review':
    case 'landing':
    case 'terminal':
      return 'delivery';
    default:
      return 'delivery';
  }
}

interface BlueprintLaneIndex {
  byKey: Map<string, BlueprintLane>;
  byLabel: Map<string, BlueprintLane>;
  byName: Map<string, BlueprintLane>;
  byStripped: Map<string, BlueprintLane>;
}

function indexBlueprintLanes(lanes: readonly BlueprintLane[]): BlueprintLaneIndex {
  const byKey = new Map<string, BlueprintLane>();
  const byLabel = new Map<string, BlueprintLane>();
  const byName = new Map<string, BlueprintLane>();
  const byStripped = new Map<string, BlueprintLane>();

  for (const lane of lanes) {
    byKey.set(lane.key, lane);
    const labelKey = normalizeStatusKey(lane.label);
    if (labelKey.length > 0 && !byLabel.has(labelKey)) {
      byLabel.set(labelKey, lane);
    }
    const nameKey = normalizeStatusKey(lane.name);
    if (nameKey.length > 0 && !byName.has(nameKey)) {
      byName.set(nameKey, lane);
    }
    const strippedName = stripLeadingEmoji(lane.name);
    if (strippedName.length > 0 && !byStripped.has(strippedName)) {
      byStripped.set(strippedName, lane);
    }
    const strippedLabel = stripLeadingEmoji(lane.label);
    if (strippedLabel.length > 0 && !byStripped.has(strippedLabel)) {
      byStripped.set(strippedLabel, lane);
    }
  }

  return { byKey, byLabel, byName, byStripped };
}

function matchBlueprintLane(
  optionName: string,
  index: BlueprintLaneIndex,
  matchedKeys: ReadonlySet<string>,
): BlueprintLane | null {
  const normalized = normalizeStatusKey(optionName);
  if (normalized.length === 0) return null;

  const byLabel = index.byLabel.get(normalized);
  if (byLabel && !matchedKeys.has(byLabel.key)) {
    return byLabel;
  }

  const byName = index.byName.get(normalized);
  if (byName && !matchedKeys.has(byName.key)) {
    return byName;
  }

  const stripped = stripLeadingEmoji(optionName);
  if (stripped.length > 0) {
    const byStripped = index.byStripped.get(stripped);
    if (byStripped && !matchedKeys.has(byStripped.key)) {
      return byStripped;
    }
  }

  return null;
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
    const num = asFiniteNumber(node.number);
    const repo = isRecord(node.repository) ? asNonEmptyString(node.repository.nameWithOwner) : null;
    if (num === null || repo === null) continue;
    const key = cardRefKey(repo, num);
    if (key !== null && !seen.has(key)) {
      seen.add(key);
      keys.push(key);
    }
  }
  const rawTotal = blockedByField.totalCount;
  const total =
    typeof rawTotal === 'number' && Number.isInteger(rawTotal) && rawTotal >= 0 ? rawTotal : null;
  return { keys, total };
}

function extractLinkedPr(prRefsField: unknown): { prNumber: number | null; prUrl: string | null } {
  if (!isRecord(prRefsField)) {
    return { prNumber: null, prUrl: null };
  }
  for (const node of asArray(prRefsField.nodes)) {
    if (!isRecord(node)) continue;
    const num = asFiniteNumber(node.number);
    if (num !== null) {
      return { prNumber: num, prUrl: asNonEmptyString(node.url) };
    }
  }
  return { prNumber: null, prUrl: null };
}

function extractRepoFromUrl(url: string): string | null {
  const match = /^https?:\/\/[^/]+\/([^/]+\/[^/]+)\/(?:issues|pull)\/\d+/i.exec(url);
  return match?.[1] ?? null;
}

function extractBoardOwner(url: string): string | null {
  const match = /^https?:\/\/[^/]+\/(?:orgs|users)\/([^/]+)\/projects\/(\d+)/i.exec(url);
  if (match?.[1] && match[2]) {
    return `${match[1]}/projects/${match[2]}`;
  }
  return null;
}

function deriveFactoryId(boardUrl: string, boardTitle: string): string {
  const ownerProj = extractBoardOwner(boardUrl);
  if (ownerProj !== null) {
    return `factory:${ownerProj}`;
  }
  return `factory:${slugify(boardTitle)}`;
}

function deriveRepository(cards: readonly Card[], boardUrl: string, boardTitle: string): string {
  const repos = new Set<string>();
  for (const card of cards) {
    const repo = card.repository ?? (card.url !== null ? extractRepoFromUrl(card.url) : null);
    if (repo !== null) {
      repos.add(repo);
    }
  }
  if (repos.size === 1) {
    const [only] = repos;
    if (only) return only;
  }
  const ownerMatch = /^https?:\/\/[^/]+\/(?:orgs|users)\/([^/]+)\/projects\/\d+/i.exec(boardUrl);
  if (ownerMatch?.[1]) {
    return repos.size > 1 ? `${ownerMatch[1]} (${repos.size} repos)` : ownerMatch[1];
  }
  return boardTitle;
}

function formatBlueprintVersion(blueprint: Blueprint): string {
  const machine = blueprint.source.machine.slice(0, 8);
  const lanes = blueprint.source.lanes.slice(0, 8);
  return `burndown (${machine}/${lanes})`;
}

// ---------------------------------------------------------------------------
// Main pure builder
// ---------------------------------------------------------------------------

export function buildFactorySnapshot(
  pages: readonly unknown[],
  blueprint: Blueprint,
  fetchedAtMs: number,
  options?: BuildFactoryOptions,
): Factory {
  if (pages.length === 0) {
    throw new Error('Incomplete board read: no pages received.');
  }

  let boardTitle = 'GitHub Project';
  let hasBoardTitle = false;
  let boardUrl = '';
  let boardUpdatedAtMs: number | null = null;
  let lastTotalCount: number | null = null;

  const boardStatusOptions: string[] = [];
  const seenOptionKeys = new Set<string>();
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
          const key = normalizeStatusKey(optName);
          if (!seenOptionKeys.has(key)) {
            seenOptionKeys.add(key);
            boardStatusOptions.push(optName);
          }
        }
      }
    }

    if (!isRecord(projectV2.items)) {
      throw new Error(`Incomplete board read: page ${pageIdx + 1} is missing items.`);
    }
    const pageTotal = projectV2.items.totalCount;
    if (typeof pageTotal !== 'number' || !Number.isInteger(pageTotal) || pageTotal < 0) {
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

  // 1. Build stations in board Status option order first, then append blueprint-only lanes.
  const laneIndex = indexBlueprintLanes(blueprint.lanes);
  const matchedLaneKeys = new Set<string>();
  const usedStationIds = new Set<string>();
  const stations: Station[] = [];
  const stationById = new Map<string, Station>();
  const boardStationLookup = new Map<string, string>();
  const boardStationStrippedLookup = new Map<string, string>();
  const boardOnlyLabels: string[] = [];
  const blueprintOnlyLabels: string[] = [];

  for (const optionName of boardStatusOptions) {
    const matchedLane = matchBlueprintLane(optionName, laneIndex, matchedLaneKeys);
    let station: Station;

    if (matchedLane !== null) {
      matchedLaneKeys.add(matchedLane.key);
      usedStationIds.add(matchedLane.key);
      const exits = blueprint.edges
        .filter((edge) => edge.from === matchedLane.key)
        .map((edge) => ({
          toStationId: edge.to,
          label: laneIndex.byKey.get(edge.to)?.name ?? edge.to,
          condition:
            edge.guard !== null && edge.guard.length > 0
              ? `${edge.event} (${edge.guard})`
              : edge.event,
        }));

      station = {
        id: matchedLane.key,
        code: matchedLane.key,
        label: matchedLane.name,
        phaseId: `phase-${matchedLane.phase}`,
        column: phaseToColumn(matchedLane.phase),
        presence: 'board-and-blueprint',
        role: matchedLane.role,
        cardIds: [],
        oldestPlacedAtMs: null,
        exits,
        metrics: { arrivals: null, departures: null, retries: null, waitingShare: null },
      };
    } else {
      const baseSlug = slugify(optionName);
      let candidateId = `board:${baseSlug}`;
      let suffix = 2;
      while (usedStationIds.has(candidateId)) {
        candidateId = `board:${baseSlug}-${suffix}`;
        suffix += 1;
      }
      usedStationIds.add(candidateId);
      boardOnlyLabels.push(optionName);

      const presence: StationPresence = 'board-only';
      station = {
        id: candidateId,
        code: 'B',
        label: optionName,
        phaseId: 'phase-board-only',
        column: 'decisions',
        presence,
        role: 'work',
        cardIds: [],
        oldestPlacedAtMs: null,
        exits: [],
        metrics: { arrivals: null, departures: null, retries: null, waitingShare: null },
      };
    }

    stations.push(station);
    stationById.set(station.id, station);

    const normalizedOption = normalizeStatusKey(optionName);
    if (normalizedOption.length > 0 && !boardStationLookup.has(normalizedOption)) {
      boardStationLookup.set(normalizedOption, station.id);
    }
    const normalizedLabel = normalizeStatusKey(station.label);
    if (normalizedLabel.length > 0 && !boardStationLookup.has(normalizedLabel)) {
      boardStationLookup.set(normalizedLabel, station.id);
    }
    const strippedOption = stripLeadingEmoji(optionName);
    if (strippedOption.length > 0 && !boardStationStrippedLookup.has(strippedOption)) {
      boardStationStrippedLookup.set(strippedOption, station.id);
    }
  }

  for (const lane of blueprint.lanes) {
    if (matchedLaneKeys.has(lane.key)) continue;
    blueprintOnlyLabels.push(lane.name);
    const station: Station = {
      id: lane.key,
      code: lane.key,
      label: lane.name,
      phaseId: `phase-${lane.phase}`,
      column: phaseToColumn(lane.phase),
      presence: 'blueprint-only',
      role: lane.role,
      cardIds: [],
      oldestPlacedAtMs: null,
      exits: [],
      metrics: { arrivals: null, departures: null, retries: null, waitingShare: null },
    };
    stations.push(station);
    stationById.set(station.id, station);
  }

  // 2. Parse all items, place each into exactly one board station or unclassifiedCardIds.
  const cards: Card[] = [];
  const unclassifiedCardIds: string[] = [];

  for (let idx = 0; idx < rawItems.length; idx += 1) {
    const item = rawItems[idx];
    if (!item) continue;

    const itemId = asNonEmptyString(item.id) ?? `item-${idx + 1}`;
    const statusObj = isRecord(item.status)
      ? item.status
      : isRecord(item.fieldValueByName)
        ? item.fieldValueByName
        : null;
    const statusName = statusObj ? asNonEmptyString(statusObj.name) : null;
    const placedAtMs = statusObj ? parseTimestampMs(statusObj.updatedAt) : null;

    let stationId: string | null = null;
    if (statusName !== null) {
      const normalized = normalizeStatusKey(statusName);
      const exactMatch = boardStationLookup.get(normalized);
      if (exactMatch !== undefined) {
        stationId = exactMatch;
      } else {
        const stripped = stripLeadingEmoji(statusName);
        if (stripped.length > 0) {
          stationId = boardStationStrippedLookup.get(stripped) ?? null;
        }
      }
    }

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
      number = asFiniteNumber(content.number);
      title =
        asNonEmptyString(content.title) ??
        (number !== null ? `Issue #${number}` : 'Untitled issue');
      url = asNonEmptyString(content.url);
      repository =
        (isRecord(content.repository)
          ? asNonEmptyString(content.repository.nameWithOwner)
          : null) ?? (url !== null ? extractRepoFromUrl(url) : null);
      trackerState = parseTrackerState(content.state, false);
      issueType = isRecord(content.issueType) ? asNonEmptyString(content.issueType.name) : null;
      labels = extractLabelNames(content.labels);
      if (isRecord(content.parent)) {
        const reportedParentNum = asFiniteNumber(content.parent.number);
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
        ? asFiniteNumber(content.subIssuesSummary.total)
        : null;
      const blockedBy = extractBlockedBy(content.blockedBy);
      blockedByKeys = blockedBy.keys;
      blockedByTotal = blockedBy.total;
      const linkedPr = extractLinkedPr(content.closedByPullRequestsReferences);
      prNumber = linkedPr.prNumber;
      prUrl = linkedPr.prUrl;
    } else if (content !== null && typename === 'PullRequest') {
      itemType = 'pull-request';
      number = asFiniteNumber(content.number);
      title =
        asNonEmptyString(content.title) ??
        (number !== null ? `PR #${number}` : 'Untitled pull request');
      url = asNonEmptyString(content.url);
      repository =
        (isRecord(content.repository)
          ? asNonEmptyString(content.repository.nameWithOwner)
          : null) ?? (url !== null ? extractRepoFromUrl(url) : null);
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

    const kindResult = classifyIssueKind({ issueType, labels, title });

    const targetStation = stationId !== null ? stationById.get(stationId) : undefined;
    let discrepancy: string | null = null;

    if (targetStation !== undefined) {
      targetStation.cardIds.push(itemId);
      if (placedAtMs !== null) {
        if (
          targetStation.oldestPlacedAtMs === null ||
          placedAtMs < targetStation.oldestPlacedAtMs
        ) {
          targetStation.oldestPlacedAtMs = placedAtMs;
        }
      }

      if (trackerState === 'closed' && targetStation.role !== 'done') {
        discrepancy = 'Closed in tracker while recorded outside Done';
      } else if (trackerState === 'open' && targetStation.role === 'done') {
        discrepancy = 'Open in tracker while recorded in Done';
      }
    } else {
      stationId = null;
      unclassifiedCardIds.push(itemId);
    }

    const flag: CardFlag | null =
      discrepancy !== null
        ? 'discrepancy'
        : targetStation?.role === 'decision'
          ? 'decision'
          : targetStation?.role === 'dlq'
            ? 'dead-letter'
            : null;

    cards.push({
      id: itemId,
      itemType,
      repository,
      number,
      title,
      kind: kindResult.kind,
      kindSource: kindResult.kindSource,
      stationId,
      trackerState,
      discrepancy,
      flag,
      isParent: false,
      parentRepository,
      parentNumber,
      childKeys: [],
      childrenReported,
      blockedByKeys,
      blockedByTotal,
      waitReason: null,
      placedAtMs,
      seatLabel: null,
      bodyId: null,
      worktreePath: null,
      prNumber,
      prUrl,
      url,
      latestEvidence: null,
    });
  }

  // 3. Link childKeys on parent cards strictly by repository+number identity.
  const childrenByParent = new Map<string, string[]>();
  const childSetByParent = new Map<string, Set<string>>();
  for (const card of cards) {
    const parentKey = cardParentKey(card);
    const childKey = cardIdentityKey(card);
    if (parentKey === null || childKey === null || childKey === parentKey) continue;
    let list = childrenByParent.get(parentKey);
    let seen = childSetByParent.get(parentKey);
    if (!(list && seen)) {
      list = [];
      seen = new Set<string>();
      childrenByParent.set(parentKey, list);
      childSetByParent.set(parentKey, seen);
    }
    if (!seen.has(childKey)) {
      seen.add(childKey);
      list.push(childKey);
    }
  }

  for (const card of cards) {
    const selfKey = cardIdentityKey(card);
    if (selfKey !== null) {
      const linked = childrenByParent.get(selfKey);
      if (linked) {
        card.childKeys = [...linked];
      }
    }
    card.isParent =
      card.childKeys.length > 0 || (card.childrenReported !== null && card.childrenReported > 0);
  }

  // 4. Build phases in blueprint phase order (+ phase-board-only if any board-only stations exist).
  const phases: Phase[] = [];
  const coveredPhaseIds = new Set<string>();

  for (const bpPhase of blueprint.phases) {
    const phaseId = `phase-${bpPhase.key}`;
    coveredPhaseIds.add(phaseId);
    const stationIds = stations.filter((s) => s.phaseId === phaseId).map((s) => s.id);
    phases.push({
      id: phaseId,
      label: bpPhase.label,
      column: phaseToColumn(bpPhase.key),
      stationIds,
      collapsedByDefault: bpPhase.key === 'terminal',
    });
  }

  const boardOnlyStationIds = stations
    .filter((s) => s.phaseId === 'phase-board-only')
    .map((s) => s.id);
  if (boardOnlyStationIds.length > 0) {
    coveredPhaseIds.add('phase-board-only');
    phases.push({
      id: 'phase-board-only',
      label: 'Board-only statuses',
      column: 'decisions',
      stationIds: boardOnlyStationIds,
      collapsedByDefault: false,
    });
  }

  // Defensive: ensure any station with a phase not listed in blueprint.phases still has a phase group.
  for (const station of stations) {
    if (coveredPhaseIds.has(station.phaseId)) continue;
    coveredPhaseIds.add(station.phaseId);
    phases.push({
      id: station.phaseId,
      label: station.phaseId.replace(/^phase-/, ''),
      column: station.column,
      stationIds: stations.filter((s) => s.phaseId === station.phaseId).map((s) => s.id),
      collapsedByDefault: false,
    });
  }

  // 5. Totals & mismatch note.
  let decisionCount = 0;
  for (const station of stations) {
    if (station.role === 'decision') {
      decisionCount += station.cardIds.length;
    }
  }

  let discrepancyCount = 0;
  for (const card of cards) {
    if (card.discrepancy !== null) {
      discrepancyCount += 1;
    }
  }

  let blueprintMismatchNote: string | null = null;
  if (blueprintOnlyLabels.length > 0 && boardOnlyLabels.length > 0) {
    blueprintMismatchNote =
      `Board lacks blueprint lane(s): ${blueprintOnlyLabels.join(', ')}; ` +
      `board-only status(es): ${boardOnlyLabels.join(', ')}`;
  } else if (blueprintOnlyLabels.length > 0) {
    blueprintMismatchNote = `Board lacks blueprint lane(s): ${blueprintOnlyLabels.join(', ')}`;
  } else if (boardOnlyLabels.length > 0) {
    blueprintMismatchNote = `Board has extra status(es) not in blueprint: ${boardOnlyLabels.join(', ')}`;
  }

  return {
    id: options?.id ?? deriveFactoryId(boardUrl, boardTitle),
    name: boardTitle,
    repository: deriveRepository(cards, boardUrl, boardTitle),
    boardLabel: boardUrl.length > 0 ? boardUrl : boardTitle,
    blueprintVersion: formatBlueprintVersion(blueprint),
    blueprintMismatchNote,
    sourceLabel: options?.sourceLabel ?? 'GitHub Projects v2',
    refreshedAtMs: fetchedAtMs,
    boardUpdatedAtMs,
    staleError: null,
    lineState: 'unknown',
    pauseReason: null,
    driverLabel: null,
    workforceOccupied: null,
    workforceCapacity: null,
    phases,
    stations,
    cards,
    unclassifiedCardIds,
    decisionCount,
    discrepancyCount,
  };
}

// ---------------------------------------------------------------------------
// Pure UI-support helpers
// ---------------------------------------------------------------------------

export interface StationViewResult {
  cards: readonly Card[];
  shown: readonly Card[];
  remainder: number;
  familyCount: number;
  hasParent: boolean;
  discrepancies: number;
}

export interface StationViewOptions {
  family?: FamilySummary | null;
  selectedCardId?: string | null;
  limit: number;
  cardsByStation?: ReadonlyMap<string, readonly Card[]>;
}

export function stationView(
  factory: Factory,
  station: Station,
  options: StationViewOptions,
): StationViewResult {
  let cards: readonly Card[];
  if (options.cardsByStation !== undefined) {
    cards = options.cardsByStation.get(station.id) ?? [];
  } else if (station.cardIds.length === 0) {
    cards = [];
  } else {
    const cardById = new Map<string, Card>();
    for (const card of factory.cards) {
      cardById.set(card.id, card);
    }
    const resolved: Card[] = [];
    for (const id of station.cardIds) {
      const card = cardById.get(id);
      if (card !== undefined) {
        resolved.push(card);
      }
    }
    cards = resolved;
  }

  const family = options.family ?? null;
  const parentIssueId = family?.parentIssueId ?? null;
  const familyChildIds = family !== null ? new Set<string>(family.childIssueIds) : null;

  let familyCount = 0;
  let hasParent = false;
  let discrepancies = 0;

  for (const card of cards) {
    if (card.discrepancy !== null) {
      discrepancies += 1;
    }
    if (family !== null) {
      if (parentIssueId !== null && card.id === parentIssueId) {
        hasParent = true;
      } else if (familyChildIds?.has(card.id)) {
        familyCount += 1;
      }
    }
  }

  const maxShown = Math.max(0, Math.floor(options.limit));
  const selectedId = options.selectedCardId ?? null;
  const shown: Card[] = [];
  const pickedIds = new Set<string>();

  // 1. Selected card first so it never disappears into `+remainder`.
  if (selectedId !== null && maxShown > 0) {
    for (const card of cards) {
      if (card.id === selectedId) {
        shown.push(card);
        pickedIds.add(card.id);
        break;
      }
    }
  }

  // 2. Highlighted family cards (parent epic + children) before unrelated cards.
  if (family !== null && shown.length < maxShown) {
    for (const card of cards) {
      if (shown.length >= maxShown) break;
      if (pickedIds.has(card.id)) continue;
      const isParentCard = parentIssueId !== null && card.id === parentIssueId;
      const isChildCard = familyChildIds?.has(card.id) ?? false;
      if (isParentCard || isChildCard) {
        shown.push(card);
        pickedIds.add(card.id);
      }
    }
  }

  // 3. Fill remaining slots up to `limit` in station order.
  if (shown.length < maxShown) {
    for (const card of cards) {
      if (shown.length >= maxShown) break;
      if (pickedIds.has(card.id)) continue;
      shown.push(card);
      pickedIds.add(card.id);
    }
  }

  return {
    cards,
    shown,
    remainder: Math.max(0, cards.length - shown.length),
    familyCount,
    hasParent,
    discrepancies,
  };
}

export function filterLane(
  cards: readonly Card[],
  query: string,
  searchTextById?: ReadonlyMap<string, string>,
): Card[] {
  const normalized = query.trim().toLowerCase();
  if (normalized.length === 0) {
    return [...cards];
  }

  const out: Card[] = [];
  for (const card of cards) {
    const precomputed = searchTextById?.get(card.id);
    if (precomputed !== undefined) {
      if (precomputed.includes(normalized)) {
        out.push(card);
      }
      continue;
    }

    const numText =
      card.number !== null ? `#${card.number}` : card.itemType === 'draft' ? 'draft' : '';
    if (
      (numText.length > 0 && numText.includes(normalized)) ||
      card.title.toLowerCase().includes(normalized) ||
      (card.waitReason?.toLowerCase().includes(normalized) ?? false)
    ) {
      out.push(card);
    }
  }
  return out;
}

export const STATION_QUEUE_TARGET_H = 160;
export const STATION_QUEUE_ONE_ROW_H = 48;
const STATION_QUEUE_SHORT_FLOOR_H = 64;
const STATION_HEADER_H = 65;
export const STATION_SUMMARY_MIN_H = 60;
const STATION_SUMMARY_COMPACT_H = 84;
const STATION_SUMMARY_FEW_EXITS_H = 156;
export const STATION_SUMMARY_MANY_EXITS_MAX_H = 240;
const STATION_SUMMARY_MANY_EXITS_THRESHOLD = 4;
const STATION_SUMMARY_DIVIDER_H = 1;
const STATION_SEARCH_BAR_H = 77;
const STATION_QUEUE_PADDING_H = 16;

interface StationQueueHeightInput {
  canvasHeight: number;
  hasStation: boolean;
  hasPresenceNote: boolean;
  exitCount: number;
  totalContentHeight: number;
}

interface StationQueueHeightResult {
  fixedHeight: number;
  summaryCap: number;
  availableHeight: number;
  listHeight: number;
}

/**
 * Pure vertical budget for the single-scroll Station Inspector queue.
 * - Fixed chrome: title header (65), search bar (77), queue padding (16) = 158px.
 * - Summary strip (when `hasStation`): up to 240px for many exits (>= 4), 156px for
 *   presence note or 1–3 exits, 84px compact; shrinks BEFORE the queue down to a
 *   60px scrollable minimum so the queue keeps its 160px target (~3 rows) whenever
 *   possible (~130px summary at 870x535, 240px at 1600x960).
 * - At very short heights (e.g. 870x390), the summary holds its 60px scrollable floor
 *   and the queue shrinks below its 160px target to fit. Summary drops to 0 only for
 *   Unclassified (`!hasStation`) or when remaining room is less than 60 + 1 + 48 px
 *   (minimum summary + divider + one compact queue row).
 */
export function computeStationQueueHeight(
  input: StationQueueHeightInput,
): StationQueueHeightResult {
  const safeCanvasH = Math.max(0, Math.floor(input.canvasHeight));
  const fixedHeight = STATION_HEADER_H + STATION_SEARCH_BAR_H + STATION_QUEUE_PADDING_H;
  const room = Math.max(0, safeCanvasH - fixedHeight);

  let desiredSummary = 0;
  if (input.hasStation) {
    if (input.exitCount >= STATION_SUMMARY_MANY_EXITS_THRESHOLD) {
      desiredSummary = STATION_SUMMARY_MANY_EXITS_MAX_H;
    } else if (input.hasPresenceNote || input.exitCount > 0) {
      desiredSummary = STATION_SUMMARY_FEW_EXITS_H;
    } else {
      desiredSummary = STATION_SUMMARY_COMPACT_H;
    }
  }

  const minSummaryRoom =
    STATION_SUMMARY_MIN_H + STATION_SUMMARY_DIVIDER_H + STATION_QUEUE_ONE_ROW_H;
  const maxSummaryPreservingTarget = Math.max(
    0,
    room - STATION_SUMMARY_DIVIDER_H - STATION_QUEUE_TARGET_H,
  );
  const summaryCap =
    desiredSummary > 0 && room >= minSummaryRoom
      ? Math.min(desiredSummary, Math.max(STATION_SUMMARY_MIN_H, maxSummaryPreservingTarget))
      : 0;
  const dividerH = summaryCap > 0 ? STATION_SUMMARY_DIVIDER_H : 0;
  const availableHeight = Math.max(0, room - summaryCap - dividerH);
  const listHeight =
    availableHeight === 0
      ? 0
      : Math.min(
          availableHeight,
          Math.max(
            Math.min(STATION_QUEUE_SHORT_FLOOR_H, availableHeight),
            input.totalContentHeight,
          ),
        );

  return {
    fixedHeight,
    summaryCap,
    availableHeight,
    listHeight,
  };
}

export const BOARD_CONFIG_HEADER_H = 46;
export const BOARD_CONFIG_FOOTER_H = 52;
const BOARD_CONFIG_CHROME_EXTRAS_H = 4; // 2px outer border + 2x 1px hairline dividers
export const BOARD_CONFIG_NATURAL_BODY_H = 264;

export interface BoardConfigLayoutBudget {
  outerPadY: number;
  headerHeight: number;
  bodyHeight: number;
  footerHeight: number;
  cardHeight: number;
}

/**
 * Pure vertical budget for the Board settings card so it stays strictly bounded
 * between the top bar and bottom dock at every window height (including 870x390
 * and 650x340): header and footer actions stay pinned while the body scrolls
 * inside a definite pixel height (`bodyHeight`).
 */
export function computeBoardConfigLayout(canvasHeight: number): BoardConfigLayoutBudget {
  const safeCanvasH = Math.max(0, Math.floor(canvasHeight));
  const outerPadY = safeCanvasH < 360 ? 10 : 20;
  const maxCardHeight = Math.max(0, safeCanvasH - outerPadY * 2);
  const fixedChrome = BOARD_CONFIG_HEADER_H + BOARD_CONFIG_FOOTER_H + BOARD_CONFIG_CHROME_EXTRAS_H;
  const availableBody = Math.max(0, maxCardHeight - fixedChrome);
  const bodyHeight = Math.min(BOARD_CONFIG_NATURAL_BODY_H, availableBody);
  const cardHeight = Math.min(maxCardHeight, fixedChrome + bodyHeight);
  return {
    outerPadY,
    headerHeight: BOARD_CONFIG_HEADER_H,
    bodyHeight,
    footerHeight: BOARD_CONFIG_FOOTER_H,
    cardHeight,
  };
}

/**
 * Finds the zero-based row index of `anchorCardId` within the currently filtered
 * lane cards, or returns `-1` when the anchor is null or filtered out.
 */
export function findLaneAnchorIndex(
  cards: readonly Card[],
  query: string,
  anchorCardId: string | null,
  searchTextById?: ReadonlyMap<string, string>,
): number {
  if (anchorCardId === null) return -1;
  const filtered = filterLane(cards, query, searchTextById);
  return filtered.findIndex((card) => card.id === anchorCardId);
}

export interface FactoryTotals {
  totalCards: number;
  placedCards: number;
  unclassifiedCount: number;
  closedCards: number;
  doneCards: number;
  decisionCount: number;
  discrepancyCount: number;
}

export function factoryTotals(factory: Factory): FactoryTotals {
  let placedCards = 0;
  let doneCards = 0;
  let decisionCount = 0;

  for (const station of factory.stations) {
    const count = station.cardIds.length;
    placedCards += count;
    if (station.role === 'done') {
      doneCards += count;
    } else if (station.role === 'decision') {
      decisionCount += count;
    }
  }

  let closedCards = 0;
  let discrepancyCount = 0;
  for (const card of factory.cards) {
    if (card.trackerState === 'closed') {
      closedCards += 1;
    }
    if (card.discrepancy !== null) {
      discrepancyCount += 1;
    }
  }

  return {
    totalCards: factory.cards.length,
    placedCards,
    unclassifiedCount: factory.unclassifiedCardIds.length,
    closedCards,
    doneCards,
    decisionCount,
    discrepancyCount,
  };
}

export function defaultCollapsedPhases(factory: Factory): Set<string> {
  const collapsed = new Set<string>();
  for (const phase of factory.phases) {
    if (phase.collapsedByDefault) {
      collapsed.add(phase.id);
    }
  }
  return collapsed;
}

/**
 * Returns every decision station (`role === 'decision'`) in board/blueprint order,
 * strictly excluding Parked (`role === 'parked'`) and non-decision lanes.
 */
export function decisionStations(factory: Factory): Station[] {
  return factory.stations.filter((station) => station.role === 'decision');
}

interface PhaseRoute {
  fromPhase: string;
  toPhase: string;
  edgeCount: number;
  events: string[];
}

export interface PhaseRoutesSummary {
  routes: PhaseRoute[];
  toReconcile: PhaseRoute[];
  fromReconcile: PhaseRoute[];
}

const RECONCILE_STATE = 'ticket.reconcile';

export function phaseRoutes(blueprint: Blueprint): PhaseRoutesSummary {
  const phaseByLaneKey = new Map<string, string>();
  const phaseByCompoundState = new Map<string, string>();

  for (const lane of blueprint.lanes) {
    phaseByLaneKey.set(lane.key, lane.phase);
    const lastDot = lane.state.lastIndexOf('.');
    if (lastDot > 0) {
      const parentState = lane.state.slice(0, lastDot);
      if (!phaseByCompoundState.has(parentState)) {
        phaseByCompoundState.set(parentState, lane.phase);
      }
    }
  }

  const resolvePhaseOrReconcile = (node: string): string | null => {
    if (node === RECONCILE_STATE) return RECONCILE_STATE;
    return phaseByLaneKey.get(node) ?? phaseByCompoundState.get(node) ?? null;
  };

  interface RouteBucket {
    route: PhaseRoute;
    eventSet: Set<string>;
  }

  const addEdge = (
    buckets: Map<string, RouteBucket>,
    fromPhase: string,
    toPhase: string,
    event: string,
  ): void => {
    const key = `${fromPhase}->${toPhase}`;
    let bucket = buckets.get(key);
    if (!bucket) {
      bucket = {
        route: { fromPhase, toPhase, edgeCount: 0, events: [] },
        eventSet: new Set<string>(),
      };
      buckets.set(key, bucket);
    }
    bucket.route.edgeCount += 1;
    if (!bucket.eventSet.has(event)) {
      bucket.eventSet.add(event);
      bucket.route.events.push(event);
    }
  };

  const interPhaseBuckets = new Map<string, RouteBucket>();
  const toReconcileBuckets = new Map<string, RouteBucket>();
  const fromReconcileBuckets = new Map<string, RouteBucket>();

  for (const edge of blueprint.edges) {
    const fromNode = resolvePhaseOrReconcile(edge.from);
    const toNode = resolvePhaseOrReconcile(edge.to);
    if (fromNode === null || toNode === null) continue;
    if (fromNode === toNode) continue;

    if (fromNode === RECONCILE_STATE) {
      addEdge(fromReconcileBuckets, fromNode, toNode, edge.event);
    } else if (toNode === RECONCILE_STATE) {
      addEdge(toReconcileBuckets, fromNode, toNode, edge.event);
    } else {
      addEdge(interPhaseBuckets, fromNode, toNode, edge.event);
    }
  }

  return {
    routes: [...interPhaseBuckets.values()].map((b) => b.route),
    toReconcile: [...toReconcileBuckets.values()].map((b) => b.route),
    fromReconcile: [...fromReconcileBuckets.values()].map((b) => b.route),
  };
}

// ---------------------------------------------------------------------------
// Deterministic factory diagram phase ordering & route selection
// ---------------------------------------------------------------------------

export interface DiagramEdge {
  from: string;
  to: string;
  stationPairs: number;
  subdued: boolean;
}

export interface SelectDiagramEdgesOptions {
  focusPhaseId?: string | null;
  focusStationId?: string | null;
}

const RIGHT_COLUMN_ORDER: Readonly<Record<string, number>> = {
  'phase-human': 0,
  'phase-panel': 1,
  'phase-dead-letters': 2,
};

/**
 * Returns factory phases in diagram reading order:
 * - Carving and Delivery preserve blueprint workflow order.
 * - Decisions column places Human above Panel above Dead letters to minimize crossings,
 *   followed by any additional decision or board-only phases in their existing order.
 */
export function orderedDiagramPhases(factory: Factory): Phase[] {
  const carving: Phase[] = [];
  const delivery: Phase[] = [];
  const decisions: Phase[] = [];

  for (const phase of factory.phases) {
    if (phase.column === 'carving') carving.push(phase);
    else if (phase.column === 'delivery') delivery.push(phase);
    else decisions.push(phase);
  }

  decisions.sort((a, b) => {
    const rankA = RIGHT_COLUMN_ORDER[a.id] ?? 100;
    const rankB = RIGHT_COLUMN_ORDER[b.id] ?? 100;
    return rankA - rankB;
  });

  return [...carving, ...delivery, ...decisions];
}

interface PhasePairAggregate {
  from: string;
  to: string;
  stationPairs: number;
  allUnavailable: boolean;
}

function collectInterPhaseStationPairs(
  stations: readonly Station[],
  stationById: ReadonlyMap<string, Station>,
): Map<string, PhasePairAggregate> {
  const seenPairs = new Set<string>();
  const buckets = new Map<string, PhasePairAggregate>();

  for (const source of stations) {
    for (const exit of source.exits) {
      const target = stationById.get(exit.toStationId);
      if (target === undefined) continue; // Ignore internal routing steps (e.g. ticket.reconcile)
      if (source.id === target.id) continue; // Ignore self-loops
      if (source.phaseId === target.phaseId) continue; // Ignore intra-phase transitions

      const pairKey = `${source.id}->${target.id}`;
      if (seenPairs.has(pairKey)) continue;
      seenPairs.add(pairKey);

      const unavailable =
        source.presence === 'blueprint-only' || target.presence === 'blueprint-only';
      const phaseKey = `${source.phaseId}->${target.phaseId}`;
      const existing = buckets.get(phaseKey);
      if (existing === undefined) {
        buckets.set(phaseKey, {
          from: source.phaseId,
          to: target.phaseId,
          stationPairs: 1,
          allUnavailable: unavailable,
        });
      } else {
        existing.stationPairs += 1;
        existing.allUnavailable = existing.allUnavailable && unavailable;
      }
    }
  }

  return buckets;
}

/**
 * Deterministic diagram arrow selector per `docs/spaces-plus.md` ("Which arrows appear"):
 * - Station focus: every distinct outgoing inter-phase destination from that station alone.
 * - Phase focus: every distinct outgoing inter-phase destination from all stations in that phase.
 * - Overview: consecutive directly-connected delivery pairs (never bridging gaps), plus for each
 *   side phase at most one entry from delivery and one return to delivery chosen independently
 *   by max distinct directed station pairs, breaking ties by earliest delivery phase.
 */
export function selectDiagramEdges(
  factory: Factory,
  options?: SelectDiagramEdgesOptions,
): DiagramEdge[] {
  const stationById = new Map<string, Station>();
  for (const station of factory.stations) {
    stationById.set(station.id, station);
  }

  const focusStationId = options?.focusStationId ?? null;
  if (focusStationId !== null) {
    const station = stationById.get(focusStationId);
    if (station === undefined) return [];
    const buckets = collectInterPhaseStationPairs([station], stationById);
    return [...buckets.values()].map((b) => ({
      from: b.from,
      to: b.to,
      stationPairs: b.stationPairs,
      subdued: b.allUnavailable,
    }));
  }

  const focusPhaseId = options?.focusPhaseId ?? null;
  if (focusPhaseId !== null) {
    const phaseStations = factory.stations.filter((s) => s.phaseId === focusPhaseId);
    const buckets = collectInterPhaseStationPairs(phaseStations, stationById);
    return [...buckets.values()].map((b) => ({
      from: b.from,
      to: b.to,
      stationPairs: b.stationPairs,
      subdued: b.allUnavailable,
    }));
  }

  const buckets = collectInterPhaseStationPairs(factory.stations, stationById);
  const phases = orderedDiagramPhases(factory);
  const deliveryPhases = phases.filter((p) => p.column === 'delivery');
  const sidePhases = phases.filter((p) => p.column !== 'delivery');

  const edges: DiagramEdge[] = [];

  // Rule 2: Consecutive delivery phases in workflow order; never bridge a gap.
  for (let i = 0; i < deliveryPhases.length - 1; i += 1) {
    const current = deliveryPhases[i];
    const next = deliveryPhases[i + 1];
    if (current === undefined || next === undefined) continue;
    const agg = buckets.get(`${current.id}->${next.id}`);
    if (agg !== undefined) {
      edges.push({
        from: agg.from,
        to: agg.to,
        stationPairs: agg.stationPairs,
        subdued: agg.allUnavailable,
      });
    }
  }

  // Rule 3: For each side phase, pick at most one entry from delivery and one return to delivery.
  for (const side of sidePhases) {
    let bestIn: PhasePairAggregate | null = null;
    let bestOut: PhasePairAggregate | null = null;

    for (const del of deliveryPhases) {
      const incoming = buckets.get(`${del.id}->${side.id}`);
      if (
        incoming !== undefined &&
        (bestIn === null || incoming.stationPairs > bestIn.stationPairs)
      ) {
        bestIn = incoming;
      }

      const outgoing = buckets.get(`${side.id}->${del.id}`);
      if (
        outgoing !== undefined &&
        (bestOut === null || outgoing.stationPairs > bestOut.stationPairs)
      ) {
        bestOut = outgoing;
      }
    }

    if (bestIn !== null) {
      edges.push({
        from: bestIn.from,
        to: bestIn.to,
        stationPairs: bestIn.stationPairs,
        subdued: bestIn.allUnavailable,
      });
    }
    if (bestOut !== null) {
      edges.push({
        from: bestOut.from,
        to: bestOut.to,
        stationPairs: bestOut.stationPairs,
        subdued: bestOut.allUnavailable,
      });
    }
  }

  return edges;
}

// ---------------------------------------------------------------------------
// Pure phase block partitioning & height budget (shared by geometry and UI)
// ---------------------------------------------------------------------------

export const PHASE_HEADER_H = 34;
export const STATION_ROW_H = 32;
export const EMPTY_STRIP_H = 26;
export const PHASE_BODY_PAD_Y = 8;

interface PartitionedPhaseStations {
  allUnavailable: boolean;
  fullStations: Station[];
  emptyStations: Station[];
}

export function partitionPhaseStations(
  stations: readonly Station[],
  cardsByStation: ReadonlyMap<string, readonly Card[]> | undefined,
  selection: SelectionTarget,
  family: FamilySummary | null,
): PartitionedPhaseStations {
  const allUnavailable =
    stations.length > 0 && stations.every((s) => s.presence === 'blueprint-only');
  if (allUnavailable) {
    return { allUnavailable: true, fullStations: [], emptyStations: [] };
  }

  const selectedCardId = selection.kind === 'card' ? selection.cardId : null;
  const familyChildIds = family !== null ? new Set<string>(family.childIssueIds) : null;
  const parentIssueId = family?.parentIssueId ?? null;
  const parentStationId = family?.parentStationId ?? null;

  const fullStations: Station[] = [];
  const emptyStations: Station[] = [];

  for (const s of stations) {
    const cards = cardsByStation !== undefined ? (cardsByStation.get(s.id) ?? []) : null;
    const cardCount = cards !== null ? cards.length : s.cardIds.length;
    const selected = selection.kind === 'station' && selection.stationId === s.id;
    const containsSelectedCard =
      selectedCardId !== null &&
      (cards !== null
        ? cards.some((c) => c.id === selectedCardId)
        : s.cardIds.includes(selectedCardId));
    const hasFamilyMatch =
      family !== null &&
      ((parentStationId !== null && parentStationId === s.id) ||
        (parentIssueId !== null && s.cardIds.includes(parentIssueId)) ||
        (familyChildIds !== null && s.cardIds.some((id) => familyChildIds.has(id))));

    if (
      cardCount > 0 ||
      selected ||
      containsSelectedCard ||
      hasFamilyMatch ||
      s.presence === 'board-only' ||
      s.presence === 'blueprint-only'
    ) {
      fullStations.push(s);
    } else {
      emptyStations.push(s);
    }
  }

  return { allUnavailable: false, fullStations, emptyStations };
}

/**
 * Computes the exact rendered pixel height of a phase block so `layoutFactoryDiagram`
 * matches what `ui/factory/station.ts` draws and never overlaps or clips a block.
 */
export function estimatePhaseBlockHeight(
  stations: readonly Station[],
  cardsByStation: ReadonlyMap<string, readonly Card[]> | undefined,
  opts: {
    collapsed: boolean;
    selection: SelectionTarget;
    family: FamilySummary | null;
  },
): number {
  const headerPlusBorder = PHASE_HEADER_H + 2;
  if (opts.collapsed || stations.length === 0) {
    return headerPlusBorder;
  }
  const { allUnavailable, fullStations, emptyStations } = partitionPhaseStations(
    stations,
    cardsByStation,
    opts.selection,
    opts.family,
  );
  if (allUnavailable) {
    return headerPlusBorder;
  }
  return (
    headerPlusBorder +
    PHASE_BODY_PAD_Y +
    fullStations.length * STATION_ROW_H +
    (emptyStations.length > 0 ? EMPTY_STRIP_H : 0)
  );
}

export type ResolvedExitTarget =
  | { kind: 'station'; station: Station }
  | { kind: 'unavailable'; station: Station }
  | { kind: 'routing-step'; targetId: string };

/**
 * Classifies a station's legal exit for the inspector:
 * - `'station'`: a concrete station present on this board (clickable navigation target).
 * - `'unavailable'`: a blueprint-only station absent on this board (non-clickable, labeled Unavailable).
 * - `'routing-step'`: an internal statechart step such as `ticket.reconcile` (non-clickable).
 */
export function resolveStationExitTarget(
  exit: Station['exits'][number],
  stationById: ReadonlyMap<string, Station>,
): ResolvedExitTarget {
  const target = stationById.get(exit.toStationId);
  if (target === undefined) {
    return { kind: 'routing-step', targetId: exit.toStationId };
  }
  if (target.presence === 'blueprint-only') {
    return { kind: 'unavailable', station: target };
  }
  return { kind: 'station', station: target };
}

// ---------------------------------------------------------------------------
// Live factory refresh policy & active snapshot extraction
// ---------------------------------------------------------------------------

export const FACTORY_REFRESH_INTERVAL_MS = 5 * 60 * 1000;

/** Extracts the last complete Factory snapshot available in a FactoryLoadState, if any. */
export function activeLoadedFactory(state: FactoryLoadState): Factory | null {
  switch (state.kind) {
    case 'ready':
    case 'stale':
      return state.current.factory;
    case 'loading':
      return state.previous?.factory ?? null;
    case 'never-loaded':
    case 'failed':
      return null;
  }
}

/**
 * Decides whether a scheduled tick should start a live board refresh:
 * - Never without config, in demo mode, during herdr-app check, while hidden, or while in flight.
 * - Immediately on first open (`lastAttemptAtMs === null`), then at most every 5 minutes.
 */
export function shouldAutoRefreshFactory(opts: {
  hasConfig: boolean;
  demoMode: boolean;
  isChecking: boolean;
  isVisible: boolean;
  inFlight: boolean;
  lastAttemptAtMs: number | null;
  nowMs: number;
}): boolean {
  if (!opts.hasConfig || opts.demoMode || opts.isChecking || !opts.isVisible || opts.inFlight) {
    return false;
  }
  if (opts.lastAttemptAtMs === null) {
    return true;
  }
  return opts.nowMs - opts.lastAttemptAtMs >= FACTORY_REFRESH_INTERVAL_MS;
}

/** Decides whether a user-initiated or post-save refresh may start right now. */
export function canStartManualFactoryRefresh(opts: {
  hasConfig: boolean;
  demoMode: boolean;
  isChecking: boolean;
  inFlight: boolean;
}): boolean {
  return opts.hasConfig && !opts.demoMode && !opts.isChecking && !opts.inFlight;
}

interface NarrowDecisionsBranchBreakdown {
  readonly decisions: number;
  readonly parked: number;
  readonly deadLetters: number;
  readonly other: number;
  readonly total: number;
  readonly label: string;
  readonly tooltip: string;
}

export interface NarrowBranchTabsSummary {
  readonly delivery: { readonly count: number; readonly label: string };
  readonly carving: { readonly count: number; readonly label: string };
  readonly decisions: NarrowDecisionsBranchBreakdown;
}

/**
 * Derives the three narrow-view factory branch tab labels and counts directly from station roles.
 * The third branch combines decisions, parked, dead letters (recovery), and any board-only/other
 * stations routed to that column; its label names every non-zero group counted in its total and
 * its tooltip breaks down every component (including zeroes and singular nouns) so the sum always matches.
 */
export function summarizeNarrowBranches(factory: Factory): NarrowBranchTabsSummary {
  const stationById = new Map<string, Station>(factory.stations.map((s) => [s.id, s]));
  const phases = orderedDiagramPhases(factory);

  let deliveryCount = 0;
  let carvingCount = 0;
  let decisions = 0;
  let parked = 0;
  let deadLetters = 0;
  let other = 0;

  for (const phase of phases) {
    for (const stationId of phase.stationIds) {
      const station = stationById.get(stationId);
      if (station === undefined) continue;
      const count = station.cardIds.length;
      if (phase.column === 'delivery') {
        deliveryCount += count;
      } else if (phase.column === 'carving') {
        carvingCount += count;
      } else if (station.role === 'decision') {
        decisions += count;
      } else if (station.role === 'parked') {
        parked += count;
      } else if (station.role === 'dlq') {
        deadLetters += count;
      } else {
        other += count;
      }
    }
  }

  const total = decisions + parked + deadLetters + other;
  const decisionsLabel =
    other > 0
      ? `Decisions, parked, recovery + other (${total})`
      : `Decisions, parked + recovery (${total})`;

  const tooltipParts = [
    `${decisions} ${decisions === 1 ? 'decision' : 'decisions'}`,
    `${parked} parked`,
    `${deadLetters} ${deadLetters === 1 ? 'dead letter' : 'dead letters'}`,
  ];
  if (other > 0) {
    tooltipParts.push(`${other} other`);
  }

  return {
    delivery: { count: deliveryCount, label: `Delivery (${deliveryCount})` },
    carving: { count: carvingCount, label: `Carving (${carvingCount})` },
    decisions: {
      decisions,
      parked,
      deadLetters,
      other,
      total,
      label: decisionsLabel,
      tooltip: tooltipParts.join(' · '),
    },
  };
}
