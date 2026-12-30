/**
 * Pure GitHub Projects v2 -> Factory snapshot builder.
 * Imports ONLY `../types.ts`, `../family.ts`, `../kind.ts`, and types from `../blueprint.data.ts`
 * (zero `herdr` or `gpui-kit` imports) so `bun test` can verify every accounting rule.
 */

import type { Blueprint, BlueprintLane } from '../blueprint.data.ts';
import { cardIdentityKey, cardParentKey, cardRefKey } from '../family.ts';
import { classifyIssueKind } from '../kind.ts';
import type {
  Card,
  CardFlag,
  CardItemType,
  Factory,
  FactoryColumn,
  Phase,
  Station,
  StationPresence,
} from '../types.ts';

export interface BuildFactoryOptions {
  sourceLabel?: string;
  id?: string;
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
