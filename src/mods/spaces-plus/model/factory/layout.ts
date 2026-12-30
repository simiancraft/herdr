/**
 * Pure vertical height budgets and phase-block partitioning for Factory views.
 * Imports ONLY types from `../family.ts` and `../types.ts` (zero `herdr` or `gpui-kit` imports).
 */

import type { FamilySummary } from '../family.ts';
import type { Card, SelectionTarget, Station } from '../types.ts';

export const STATION_QUEUE_TARGET_H = 160;
export const STATION_QUEUE_ONE_ROW_H = 48;
export const STATION_QUEUE_DETAIL_ROW_H = 66;
export const STATION_QUEUE_TWO_DETAIL_ROWS_H = STATION_QUEUE_DETAIL_ROW_H * 2;
const STATION_QUEUE_SHORT_FLOOR_H = 64;
const STATION_HEADER_H = 65;
export const STATION_SUMMARY_MIN_H = 60;
const STATION_SUMMARY_COMPACT_H = 84;
const STATION_SUMMARY_FEW_EXITS_H = 156;
export const STATION_SUMMARY_MANY_EXITS_MAX_H = 240;
const STATION_SUMMARY_MANY_EXITS_THRESHOLD = 4;
export const STATION_SUMMARY_DIVIDER_H = 1;
const STATION_SEARCH_BAR_H = 77;
const STATION_QUEUE_PADDING_H = 16;

export const STATION_SUMMARY_PAD_Y = 8;
export const STATION_SUMMARY_BLOCK_GAP = 6;
export const STATION_METRICS_ROW_H = 45;
export const STATION_UNAVAILABLE_LINE_H = 19;
export const STATION_UNAVAILABLE_GAP_H = 4;
export const STATION_PRESENCE_NOTE_PAD_Y = 8;
export const STATION_PRESENCE_NOTE_TITLE_H = 18;
export const STATION_PRESENCE_NOTE_GAP_H = 3;
export const STATION_PRESENCE_NOTE_BODY_LINES = 3;
export const STATION_PRESENCE_NOTE_BODY_LINE_H = 19;
export const STATION_PRESENCE_NOTE_BODY_H =
  STATION_PRESENCE_NOTE_BODY_LINES * STATION_PRESENCE_NOTE_BODY_LINE_H;
export const STATION_PRESENCE_NOTE_H =
  STATION_PRESENCE_NOTE_PAD_Y * 2 +
  STATION_PRESENCE_NOTE_TITLE_H +
  STATION_PRESENCE_NOTE_GAP_H +
  STATION_PRESENCE_NOTE_BODY_H;
export const STATION_EXITS_HEADER_H = 22;
export const STATION_EXITS_HEADER_GAP_H = 4;
export const STATION_EXIT_ROW_H = 22;
export const STATION_EXIT_ROW_GAP_H = 2;
const STATION_EXIT_ROW_STRIDE_H = STATION_EXIT_ROW_H + STATION_EXIT_ROW_GAP_H;

interface StationSummaryLayoutInput {
  summaryCap: number;
  hasPresenceNote: boolean;
  hasMetricCells: boolean;
  hasUnavailableLine: boolean;
  exitCount: number;
}

type StationSummaryMode = 'none' | 'fit' | 'paged-exits' | 'scroll-all';

interface StationSummaryLayout {
  readonly mode: StationSummaryMode;
  /** Number of whole exit rows shown (`exitCount` when `'fit'`, fitted whole rows when `'paged-exits'`, `1` when `'scroll-all'` has exits). */
  readonly visibleExitRows: number;
  /** True when exits are paged with range/Prev/Next controls and wheel stepping (`'paged-exits'`, or `'scroll-all'` with `exitCount > 1`). */
  readonly paged: boolean;
  /** Exact natural height of all summary blocks computed from the exported constants (`0` when `'none'`). */
  readonly naturalHeight: number;
}

/**
 * Decides how the Station Inspector summary renders within `summaryCap` (P6 / F2 / F3), using the
 * exact exported block heights that `ui/inspector/station.ts` sets on each element:
 * - `'none'` when `summaryCap <= 0` or no summary content exists.
 * - `'fit'` when all blocks (presence note, side-by-side metrics, and every exit row) fit inside
 *   `summaryCap` (no scroll, no paging, every exit row full and unclipped).
 * - `'paged-exits'` when exits exceed `summaryCap` but metrics + `Legal exits (N)` heading + at
 *   least one whole exit row fit (no scroll container for exits: renders an exact integer count
 *   of whole rows controlled by Previous / Next buttons and single-row wheel steps).
 * - `'scroll-all'` when non-exit overhead plus one exit row exceeds `summaryCap` (e.g. `summaryCap = 60px`
 *   at 870x390 or a presence note + metrics overflowing a 156px cap): the whole summary scrolls so
 *   metrics/note remain reachable above, and when `exitCount > 1` the exits block is still paged
 *   at 1 whole row (`visibleExitRows: 1, paged: true`) so scrolling never rests on cut exit rows.
 */
export function computeStationSummaryLayout(
  input: StationSummaryLayoutInput,
): StationSummaryLayout {
  const cap = Math.max(0, Math.floor(input.summaryCap));
  const exits = Math.max(0, Math.floor(input.exitCount));
  const hasTopContent = input.hasPresenceNote || input.hasMetricCells || input.hasUnavailableLine;
  if (cap === 0 || !(hasTopContent || exits > 0)) {
    return { mode: 'none', visibleExitRows: 0, paged: false, naturalHeight: 0 };
  }

  let topBlocks = 0;
  let topHeight = 0;
  if (input.hasPresenceNote) {
    topHeight += STATION_PRESENCE_NOTE_H;
    topBlocks += 1;
  }
  if (input.hasMetricCells) {
    topHeight += STATION_METRICS_ROW_H;
    topBlocks += 1;
    if (input.hasUnavailableLine) {
      topHeight += STATION_UNAVAILABLE_GAP_H + STATION_UNAVAILABLE_LINE_H;
    }
  } else if (input.hasUnavailableLine) {
    topHeight += STATION_UNAVAILABLE_LINE_H;
    topBlocks += 1;
  }
  if (topBlocks > 1) {
    topHeight += (topBlocks - 1) * STATION_SUMMARY_BLOCK_GAP;
  }

  const dividerOverhead =
    exits > 0 && hasTopContent ? STATION_SUMMARY_DIVIDER_H + STATION_SUMMARY_BLOCK_GAP * 2 : 0;
  const exitsHeaderOverhead = exits > 0 ? STATION_EXITS_HEADER_H + STATION_EXITS_HEADER_GAP_H : 0;
  const nonExitOverhead =
    STATION_SUMMARY_PAD_Y * 2 + topHeight + dividerOverhead + exitsHeaderOverhead;
  const exitsNeeded = exits > 0 ? exits * STATION_EXIT_ROW_STRIDE_H - STATION_EXIT_ROW_GAP_H : 0;
  const naturalHeight = nonExitOverhead + exitsNeeded;

  if (naturalHeight <= cap) {
    return { mode: 'fit', visibleExitRows: exits, paged: false, naturalHeight };
  }

  const exitsRoom = cap - nonExitOverhead;
  if (exits > 0 && exitsRoom >= STATION_EXIT_ROW_H) {
    const fullRows = Math.floor((exitsRoom + STATION_EXIT_ROW_GAP_H) / STATION_EXIT_ROW_STRIDE_H);
    return { mode: 'paged-exits', visibleExitRows: fullRows, paged: true, naturalHeight };
  }

  return {
    mode: 'scroll-all',
    visibleExitRows: exits > 0 ? 1 : 0,
    paged: exits > 1,
    naturalHeight,
  };
}

export type StationExitStepKind = 'row' | 'page';

interface StationExitWindow {
  /** Clamped 0-based start index of the first visible exit row. */
  readonly start: number;
  /** Exclusive end index (`start + count`). */
  readonly end: number;
  /** Number of rows shown in this window (`end - start`). */
  readonly count: number;
  /** Total number of exits on the station. */
  readonly total: number;
  /** True when `total > count` (range label and Previous / Next controls shown). */
  readonly paged: boolean;
  /** 1-based `'a to b of N'` range label when paged, else `null`. */
  readonly rangeText: string | null;
  /** True when Previous can step backward (`start > 0`). */
  readonly canPrev: boolean;
  /** True when Next can step forward (`end < total`). */
  readonly canNext: boolean;
}

/**
 * Pure window calculation for paged Station Inspector exits (F2).
 * Clamps `requestedStart` into `[0, max(0, total - visibleCount)]` when the exit count or
 * visible row count changes, returns the `[start, end)` slice, `'a to b of N'` range text,
 * and live state of Previous / Next controls.
 */
export function computeStationExitWindow(
  requestedStart: number,
  visibleCount: number,
  total: number,
): StationExitWindow {
  const safeTotal = Math.max(0, Math.floor(total));
  if (safeTotal === 0) {
    return {
      start: 0,
      end: 0,
      count: 0,
      total: 0,
      paged: false,
      rangeText: null,
      canPrev: false,
      canNext: false,
    };
  }
  const safeVisible = Math.min(safeTotal, Math.max(1, Math.floor(visibleCount)));
  const maxStart = Math.max(0, safeTotal - safeVisible);
  const start = Math.min(maxStart, Math.max(0, Math.floor(requestedStart)));
  const end = start + safeVisible;
  const paged = safeTotal > safeVisible;
  return {
    start,
    end,
    count: safeVisible,
    total: safeTotal,
    paged,
    rangeText: paged ? `${start + 1} to ${end} of ${safeTotal}` : null,
    canPrev: paged && start > 0,
    canNext: paged && end < safeTotal,
  };
}

/**
 * Steps `stationExitStart` backward (`direction: -1`) or forward (`direction: 1`) by either
 * one row (`kind: 'row'`, wheel) or one page (`kind: 'page'`, `visibleCount` rows for
 * Previous / Next controls), clamped to `[0, max(0, total - visibleCount)]` so the last page stays full.
 */
export function stepStationExitStart(
  currentStart: number,
  direction: -1 | 1,
  kind: StationExitStepKind,
  visibleCount: number,
  total: number,
): number {
  const safeTotal = Math.max(0, Math.floor(total));
  if (safeTotal === 0) return 0;
  const safeVisible = Math.min(safeTotal, Math.max(1, Math.floor(visibleCount)));
  const maxStart = Math.max(0, safeTotal - safeVisible);
  const clampedCurrent = Math.min(maxStart, Math.max(0, Math.floor(currentStart)));
  const stride = kind === 'page' ? safeVisible : 1;
  return Math.min(maxStart, Math.max(0, clampedCurrent + direction * stride));
}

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

interface StationInspectorLayoutInput {
  canvasHeight: number;
  hasStation: boolean;
  hasPresenceNote: boolean;
  hasMetricCells: boolean;
  hasUnavailableLine: boolean;
  exitCount: number;
  totalContentHeight: number;
}

interface StationInspectorLayoutResult {
  readonly fixedHeight: number;
  readonly summaryCap: number;
  readonly availableHeight: number;
  readonly listHeight: number;
  readonly summaryLayout: StationSummaryLayout;
}

/**
 * Resolves the Station Inspector summary cap, queue height, and summary layout together (F3):
 * when a station's summary falls into `'scroll-all'` with no exit overflow of its own (`!paged`)
 * and fits at its natural height while leaving at least `STATION_QUEUE_TWO_DETAIL_ROWS_H` (132px,
 * two full 66px detail rows) for the queue, raises `summaryCap` to `naturalHeight` so the summary
 * renders in `'fit'` mode with zero summary scroll; otherwise keeps the base cap and fallback.
 */
export function resolveStationInspectorLayout(
  input: StationInspectorLayoutInput,
): StationInspectorLayoutResult {
  const baseQueue = computeStationQueueHeight({
    canvasHeight: input.canvasHeight,
    hasStation: input.hasStation,
    hasPresenceNote: input.hasPresenceNote,
    exitCount: input.exitCount,
    totalContentHeight: input.totalContentHeight,
  });
  const baseSummary = computeStationSummaryLayout({
    summaryCap: baseQueue.summaryCap,
    hasPresenceNote: input.hasPresenceNote,
    hasMetricCells: input.hasMetricCells,
    hasUnavailableLine: input.hasUnavailableLine,
    exitCount: input.exitCount,
  });

  if (baseSummary.mode === 'scroll-all' && !baseSummary.paged) {
    const room = Math.floor(input.canvasHeight) - baseQueue.fixedHeight;
    const raisedQueueRoom = room - baseSummary.naturalHeight - STATION_SUMMARY_DIVIDER_H;
    if (raisedQueueRoom >= STATION_QUEUE_TWO_DETAIL_ROWS_H) {
      const raisedCap = baseSummary.naturalHeight;
      const listHeight = Math.min(
        raisedQueueRoom,
        Math.max(STATION_QUEUE_SHORT_FLOOR_H, input.totalContentHeight),
      );
      return {
        fixedHeight: baseQueue.fixedHeight,
        summaryCap: raisedCap,
        availableHeight: raisedQueueRoom,
        listHeight,
        summaryLayout: computeStationSummaryLayout({
          summaryCap: raisedCap,
          hasPresenceNote: input.hasPresenceNote,
          hasMetricCells: input.hasMetricCells,
          hasUnavailableLine: input.hasUnavailableLine,
          exitCount: input.exitCount,
        }),
      };
    }
  }

  return {
    ...baseQueue,
    summaryLayout: baseSummary,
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
