import { needsDecision, openDecisions, overviewRoles } from './totals.ts';
/**
 * Pure GitHub Projects v2 -> Factory blueprint lane matching and snapshot assembly.
 * Imports ONLY `./parse.ts`, `../types.ts`, `../family.ts`, `../kind.ts`, and types from
 * `../blueprint.data.ts` (zero `herdr` or `gpui-kit` imports).
 */

import type { Blueprint, BlueprintLane } from '../blueprint.data.ts';
import { cardIdentityKey, cardParentKey } from '../family.ts';
import { isRecord } from '../guards.ts';
import { classifyIssueKind } from '../kind.ts';
import type {
  Card,
  CardFlag,
  Factory,
  FactoryColumn,
  Phase,
  Station,
  StationPresence,
} from '../types.ts';
import {
  extractRepoFromUrl,
  normalizeStatusKey,
  parseBoardItem,
  parseBoardPages,
} from './parse.ts';
import { sanitizeBlueprint } from './routes.ts';

interface BuildFactoryOptions {
  sourceLabel?: string;
  id?: string;
}

interface BlueprintLaneIndex {
  byKey: Map<string, BlueprintLane>;
  byExactLabel: Map<string, BlueprintLane>;
  byLabel: Map<string, BlueprintLane>;
  byName: Map<string, BlueprintLane>;
  byStripped: Map<string, BlueprintLane>;
}

interface BuiltStations {
  stations: Station[];
  stationById: Map<string, Station>;
  boardStationByExactStatus: Map<string, string>;
  boardOnlyLabels: string[];
  blueprintOnlyLabels: string[];
}

export function formatBlueprintVersion(blueprint: Blueprint): string {
  const machine = blueprint.source.machine.slice(0, 8);
  const lanes = blueprint.source.lanes.slice(0, 8);
  const digest = blueprint.contentDigest.slice(0, 12);
  return digest.length > 0
    ? `burndown (${machine}/${lanes}#${digest})`
    : `burndown (${machine}/${lanes})`;
}

/** Use the same blueprint and tracker rules as the board, without building cards. */
export function boardCounts(
  pages: readonly unknown[],
  rawBlueprint: Blueprint,
): NonNullable<Factory['summary']> {
  const { boardStatusOptions, rawItems, boardUpdatedAtMs, boardPhases } = parseBoardPages(pages);
  const { stations, boardStationByExactStatus, stationById } = buildStationsFromBlueprint(
    sanitizeBlueprint(rawBlueprint),
    boardStatusOptions,
  );
  const statuses = new Map<string, number>(boardStatusOptions.map((name) => [name, 0]));
  const phases = new Map<string, number>(boardPhases.map((name) => [name, 0]));
  let stationAt: number | null = null;
  let done = 0;
  const repositories = new Set<string>();
  const counts = { open: 0, review: 0, unknown: 0, ...overviewRoles(stations) };
  for (const [index, item] of rawItems.entries()) {
    const { statusName, trackerState, placedAtMs, repository } = parseBoardItem(item, index);
    if (statusName !== null && statuses.has(statusName))
      statuses.set(statusName, (statuses.get(statusName) ?? 0) + 1);
    if (repository) repositories.add(repository.toLowerCase());
    if (placedAtMs !== null && (stationAt === null || placedAtMs > stationAt))
      stationAt = placedAtMs;
    if (
      isRecord(item.phase) &&
      typeof item.phase.name === 'string' &&
      /\bdone$/i.test(item.phase.name.trim())
    )
      done++;
    if (trackerState === 'unknown') counts.unknown++;
    if (trackerState !== 'open') continue;
    counts.open++;
    const phase =
      isRecord(item.phase) && typeof item.phase.name === 'string' ? item.phase.name : 'Unassigned';
    phases.set(phase, (phases.get(phase) ?? 0) + 1);
    const id = statusName === null ? undefined : boardStationByExactStatus.get(statusName);
    const role = id === undefined ? undefined : stationById.get(id)?.role;
    if (needsDecision(role, trackerState)) counts.review++;
    if (role === 'parked' && counts.openParked !== undefined) counts.openParked++;
  }
  return {
    ...counts,
    ...(repositories.size ? { repositories: Array.from(repositories).sort() } : {}),
    phases: Object.fromEntries(phases),
    ...(statuses.size ? { statuses: Object.fromEntries(statuses) } : {}),
    line: { stationAt, boardAt: boardUpdatedAtMs, done, total: rawItems.length },
  };
}

/** Reuse the board's exact status order and mapping without inventing cards. */
export function previewFactory(factory: Factory, blueprint: Blueprint): Factory {
  const counts = factory.summary?.statuses;
  if (!counts) return factory;
  const { stations, stationById, boardStationByExactStatus } = buildStationsFromBlueprint(
    blueprint,
    Object.keys(counts),
  );
  for (const [label, count] of Object.entries(counts)) {
    const id = boardStationByExactStatus.get(label);
    const station = id === undefined ? undefined : stationById.get(id);
    if (station) station.previewCount = count;
  }
  return { ...factory, stations, phases: buildFactoryPhases(blueprint, stations) };
}

export function buildFactorySnapshot(
  pages: readonly unknown[],
  rawBlueprint: Blueprint,
  fetchedAtMs: number,
  options?: BuildFactoryOptions,
): Factory {
  const blueprint = sanitizeBlueprint(rawBlueprint);
  const { boardTitle, boardUrl, boardUpdatedAtMs, boardStatusOptions, rawItems } =
    parseBoardPages(pages);

  const { stations, stationById, boardStationByExactStatus, boardOnlyLabels, blueprintOnlyLabels } =
    buildStationsFromBlueprint(blueprint, boardStatusOptions);

  const { cards, unclassifiedCardIds } = placeItemsIntoCards(
    rawItems,
    boardStationByExactStatus,
    stationById,
  );
  linkParentChildCards(cards);

  const phases = buildFactoryPhases(blueprint, stations);
  const { decisionCount, discrepancyCount, blueprintMismatchNote } = summarizeFactoryTotals(
    stations,
    cards,
    blueprintOnlyLabels,
    boardOnlyLabels,
  );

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
// Pipeline helpers
// ---------------------------------------------------------------------------

function matchOptionsToBlueprintLanes(
  boardStatusOptions: readonly string[],
  laneIndex: BlueprintLaneIndex,
): { laneByOptionIndex: Map<number, BlueprintLane>; matchedLaneKeys: Set<string> } {
  const matchedLaneKeys = new Set<string>();
  const laneByOptionIndex = new Map<number, BlueprintLane>();

  // Exact-label pass: an option spelled identically to a blueprint lane label claims that lane
  // before any normalized or emoji-stripped match can take it.
  for (let i = 0; i < boardStatusOptions.length; i += 1) {
    const optionName = boardStatusOptions[i];
    if (optionName === undefined) continue;
    const exactLane = laneIndex.byExactLabel.get(optionName);
    if (exactLane !== undefined && !matchedLaneKeys.has(exactLane.key)) {
      matchedLaneKeys.add(exactLane.key);
      laneByOptionIndex.set(i, exactLane);
    }
  }

  // Normalized / emoji-stripped pass for remaining unmatched options.
  for (let i = 0; i < boardStatusOptions.length; i += 1) {
    if (laneByOptionIndex.has(i)) continue;
    const optionName = boardStatusOptions[i];
    if (optionName === undefined) continue;
    const matchedLane = matchBlueprintLane(optionName, laneIndex, matchedLaneKeys);
    if (matchedLane !== null) {
      matchedLaneKeys.add(matchedLane.key);
      laneByOptionIndex.set(i, matchedLane);
    }
  }

  return { laneByOptionIndex, matchedLaneKeys };
}

function buildStationsFromBlueprint(
  blueprint: Blueprint,
  boardStatusOptions: readonly string[],
): BuiltStations {
  const laneIndex = indexBlueprintLanes(blueprint.lanes);
  const { laneByOptionIndex, matchedLaneKeys } = matchOptionsToBlueprintLanes(
    boardStatusOptions,
    laneIndex,
  );
  const usedStationIds = new Set<string>();
  const stations: Station[] = [];
  const stationById = new Map<string, Station>();
  const boardStationByExactStatus = new Map<string, string>();
  const boardOnlyLabels: string[] = [];
  const blueprintOnlyLabels: string[] = [];

  for (let i = 0; i < boardStatusOptions.length; i += 1) {
    const optionName = boardStatusOptions[i];
    if (optionName === undefined) continue;
    const matchedLane = laneByOptionIndex.get(i) ?? null;
    const station =
      matchedLane !== null
        ? buildMatchedStation(matchedLane, blueprint, laneIndex, usedStationIds)
        : buildBoardOnlyStation(optionName, usedStationIds, boardOnlyLabels);

    stations.push(station);
    stationById.set(station.id, station);
    // Cards are placed strictly by their exact board Status option name.
    // Normalized/stripped names are used only above to match options to blueprint lanes.
    if (!boardStationByExactStatus.has(optionName)) {
      boardStationByExactStatus.set(optionName, station.id);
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

  return {
    stations,
    stationById,
    boardStationByExactStatus,
    boardOnlyLabels,
    blueprintOnlyLabels,
  };
}

function buildMatchedStation(
  matchedLane: BlueprintLane,
  blueprint: Blueprint,
  laneIndex: BlueprintLaneIndex,
  usedStationIds: Set<string>,
): Station {
  usedStationIds.add(matchedLane.key);
  const exits = blueprint.edges
    .filter((edge) => edge.from === matchedLane.key)
    .map((edge) => ({
      toStationId: edge.to,
      label: laneIndex.byKey.get(edge.to)?.name ?? edge.to,
      condition:
        edge.guard !== null && edge.guard.length > 0 ? `${edge.event} (${edge.guard})` : edge.event,
    }));

  return {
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
}

function buildBoardOnlyStation(
  optionName: string,
  usedStationIds: Set<string>,
  boardOnlyLabels: string[],
): Station {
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
  return {
    id: candidateId,
    code: 'B',
    label: optionName,
    phaseId: 'phase-board-only',
    column: 'decisions',
    presence,
    role: 'unknown',
    cardIds: [],
    oldestPlacedAtMs: null,
    exits: [],
    metrics: { arrivals: null, departures: null, retries: null, waitingShare: null },
  };
}

function placeItemsIntoCards(
  rawItems: readonly Record<string, unknown>[],
  boardStationByExactStatus: ReadonlyMap<string, string>,
  stationById: ReadonlyMap<string, Station>,
): { cards: Card[]; unclassifiedCardIds: string[] } {
  const cards: Card[] = [];
  const unclassifiedCardIds: string[] = [];

  for (let idx = 0; idx < rawItems.length; idx += 1) {
    const item = rawItems[idx];
    if (!item) continue;

    const parsed = parseBoardItem(item, idx);
    let stationId: string | null =
      parsed.statusName !== null
        ? (boardStationByExactStatus.get(parsed.statusName) ?? null)
        : null;

    const kindResult = classifyIssueKind({
      issueType: parsed.issueType,
      labels: parsed.labels,
      title: parsed.title,
    });

    const targetStation = stationId !== null ? stationById.get(stationId) : undefined;
    let discrepancy: string | null = null;

    if (targetStation !== undefined) {
      targetStation.cardIds.push(parsed.itemId);
      if (
        parsed.placedAtMs !== null &&
        (targetStation.oldestPlacedAtMs === null ||
          parsed.placedAtMs < targetStation.oldestPlacedAtMs)
      ) {
        targetStation.oldestPlacedAtMs = parsed.placedAtMs;
      }

      if (targetStation.role !== 'unknown') {
        if (parsed.trackerState === 'closed' && targetStation.role !== 'done') {
          discrepancy = 'Closed in tracker while recorded outside Done';
        } else if (parsed.trackerState === 'open' && targetStation.role === 'done') {
          discrepancy = 'Open in tracker while recorded in Done';
        }
      }
    } else {
      stationId = null;
      unclassifiedCardIds.push(parsed.itemId);
    }

    const flag: CardFlag | null =
      discrepancy !== null
        ? 'discrepancy'
        : needsDecision(targetStation?.role, parsed.trackerState)
          ? 'decision'
          : targetStation?.role === 'dlq'
            ? 'dead-letter'
            : null;

    cards.push({
      id: parsed.itemId,
      itemType: parsed.itemType,
      repository: parsed.repository,
      number: parsed.number,
      title: parsed.title,
      kind: kindResult.kind,
      kindSource: kindResult.kindSource,
      stationId,
      ...(stationId === null ? { boardStatus: parsed.statusName } : {}),
      trackerState: parsed.trackerState,
      discrepancy,
      flag,
      isParent: false,
      parentRepository: parsed.parentRepository,
      parentNumber: parsed.parentNumber,
      childKeys: [],
      childrenReported: parsed.childrenReported,
      blockedByKeys: parsed.blockedByKeys,
      blockedByTotal: parsed.blockedByTotal,
      waitReason: null,
      placedAtMs: parsed.placedAtMs,
      seatLabel: null,
      bodyId: null,
      worktreePath: null,
      prNumber: parsed.prNumber,
      prUrl: parsed.prUrl,
      url: parsed.url,
      latestEvidence: null,
    });
  }

  return { cards, unclassifiedCardIds };
}

function linkParentChildCards(cards: readonly Card[]): void {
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
}

function buildFactoryPhases(blueprint: Blueprint, stations: readonly Station[]): Phase[] {
  const phases: Phase[] = [];
  const coveredPhaseIds = new Set<string>();

  for (const bpPhase of blueprint.phases) {
    const phaseId = `phase-${bpPhase.key}`;
    coveredPhaseIds.add(phaseId);
    const stationIds = stations.filter((s) => s.phaseId === phaseId).map((s) => s.id);
    phases.push({
      id: phaseId,
      label: bpPhase.key === 'dead-letters' ? 'Recovery' : bpPhase.label,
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

  return phases;
}

function summarizeFactoryTotals(
  stations: readonly Station[],
  cards: readonly Card[],
  blueprintOnlyLabels: readonly string[],
  boardOnlyLabels: readonly string[],
): {
  decisionCount: number;
  discrepancyCount: number;
  blueprintMismatchNote: string | null;
} {
  const decisionCount = openDecisions(stations, cards);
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

  return { decisionCount, discrepancyCount, blueprintMismatchNote };
}

// ---------------------------------------------------------------------------
// Status & lane matching helpers
// ---------------------------------------------------------------------------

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

function indexBlueprintLanes(lanes: readonly BlueprintLane[]): BlueprintLaneIndex {
  const byKey = new Map<string, BlueprintLane>();
  const byExactLabel = new Map<string, BlueprintLane>();
  const byLabel = new Map<string, BlueprintLane>();
  const byName = new Map<string, BlueprintLane>();
  const byStripped = new Map<string, BlueprintLane>();

  for (const lane of lanes) {
    byKey.set(lane.key, lane);
    const exactLabel = lane.label.trim();
    if (exactLabel.length > 0 && !byExactLabel.has(exactLabel)) {
      byExactLabel.set(exactLabel, lane);
    }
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

  return { byKey, byExactLabel, byLabel, byName, byStripped };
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
