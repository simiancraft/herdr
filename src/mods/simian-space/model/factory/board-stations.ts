/** The stations of a factory: the statuses of its board, matched with the lanes of its blueprint. */

import type { Blueprint, BlueprintLane } from '../blueprint.data.ts';
import type { FactoryColumn, Station, StationPresence } from '../types.ts';
import { normalizeStatusKey } from './parse.ts';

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

export function buildStationsFromBlueprint(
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

export function slugify(raw: string): string {
  const slug = raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return slug.length > 0 ? slug : 'status';
}

export function phaseToColumn(phaseKey: string): FactoryColumn {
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

function stripLeadingEmoji(raw: string): string {
  return raw
    .replace(/^[^\p{L}\p{N}]+/u, '')
    .trim()
    .replace(/\s+/g, ' ')
    .toLowerCase();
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
