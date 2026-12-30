/**
 * Pure vertical height budgets and phase-block partitioning for Factory views.
 * Imports ONLY types from `../family.ts` and `../types.ts` (zero `herdr` or `gpui-kit` imports).
 */

import type { FamilySummary } from '../family.ts';
import type { Card, SelectionTarget, Station } from '../types.ts';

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
 *   presence note or 1-3 exits, 84px compact; shrinks BEFORE the queue down to a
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

/**
 * Estimates the vertical height (including padding and bottom border) of the full-width
 * wrapped settings-notice strip at `canvasWidth`, so every Factory state body (including
 * `boardConfigCardLayout` at 650x340) deducts it cleanly and keeps actions reachable.
 */
export function estimateConfigNoticeHeight(notice: string | null, canvasWidth: number): number {
  if (notice === null) return 0;
  const trimmed = notice.trim();
  if (trimmed.length === 0) return 0;
  const usableWidth = Math.max(180, Math.floor(canvasWidth) - 32);
  const charsPerLine = Math.max(24, Math.floor(usableWidth / 7));
  const lines = Math.max(1, Math.ceil(trimmed.length / charsPerLine));
  return 16 + lines * 18 + 5;
}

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
