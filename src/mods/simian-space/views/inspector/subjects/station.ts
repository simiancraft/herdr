import { v_flex } from 'gpui-base';
import type { NativeElement } from 'gpui-kit';
import { div } from 'gpui-kit';
import { overviewDifference } from '../../../model/factory/activity.ts';
import {
  resolveStationInspectorLayout,
  STATION_QUEUE_DETAIL_ROW_H,
  STATION_QUEUE_ONE_ROW_H,
} from '../../../model/factory/layout.ts';
import { filterLane } from '../../../model/factory/station.ts';
import {
  formatPresenceNote,
  formatStationInspectorSubtitle,
  formatStationMetricCells,
  formatStationQueueSummary,
  summarizeStationMetrics,
} from '../../../model/format/station.ts';
import { INSPECTOR_W } from '../../../model/geometry.ts';
import type { FactoryIndex } from '../../../model/select/snapshot-index.ts';
import type { Card, Factory, Station } from '../../../model/types.ts';
import { emptyState } from '../../../ui/empty.ts';
import { textInput } from '../../../ui/input.ts';
import { sectionEyebrow } from '../../../ui/section.ts';
import type { UiTokens } from '../../../ui/tokens.ts';
import { RULE, SPACE, TEXT_SIZE } from '../../../ui/tokens.ts';
import { virtualList } from '../../../ui/virtual-list.ts';
import { inspectorPinnedQueueLayout } from '../layout.ts';
import { inspectorHeader } from '../parts/inspector-header.ts';
import { renderStationLaneRow } from '../parts/station-lane-row.ts';
import { renderStationSummarySection } from '../parts/station-summary.ts';
import type { InspectorProps } from '../types.ts';

const LANE_ROW_COMPACT_H = STATION_QUEUE_ONE_ROW_H;
const LANE_ROW_DETAIL_H = STATION_QUEUE_DETAIL_ROW_H;
const STATION_QUEUE_SEARCH_H = 76;

export function renderStationInspector(
  props: InspectorProps,
  factory: Factory,
  factoryIndex: FactoryIndex,
  station: Station | null,
  allLaneCards: readonly Card[],
  isUnclassified: boolean,
): NativeElement {
  const { t, laneFilter, laneSearchInput, family, nowMs, handlers } = props;

  const filtered = filterLane(allLaneCards, laneFilter, factoryIndex.cardSearchText);
  const familyIdSet = family !== null ? family.memberIssueIdSet : null;
  const familyMatches = countFamilyMatches(filtered, familyIdSet);
  const zeroFamilyMatches = familyIdSet !== null && familyMatches === 0;
  const queueSummaryText = formatStationQueueSummary({
    shown: filtered.length,
    total: allLaneCards.length,
    familyActive: familyIdSet !== null,
    familyMatches,
  });

  const presenceNote = station ? formatPresenceNote(station.presence) : null;
  const metricsSummary = station ? summarizeStationMetrics(station.metrics) : null;
  const metricCells = station ? formatStationMetricCells(station.metrics) : [];

  // Station queue is the ONLY primary scrolling region (no outer inspector scroll to lose on Back).
  const fromStationId = station?.id ?? null;
  const emptyLaneText =
    station?.presence === 'blueprint-only'
      ? 'Unavailable on this board.'
      : 'No cards match the filter.';

  const note = station
    ? overviewDifference(
        factory,
        station.phaseId,
        factory.stations.reduce(
          (n, st) => (st.phaseId === station.phaseId ? n + st.cardIds.length : n),
          0,
        ),
      )
    : null;
  const rowHeights = filtered.map((card) =>
    card.waitReason !== null || card.discrepancy !== null ? LANE_ROW_DETAIL_H : LANE_ROW_COMPACT_H,
  );
  let totalLaneHeight = 0;
  for (const h of rowHeights) totalLaneHeight += h;

  const {
    summaryCap,
    listHeight: laneListHeight,
    summaryLayout,
  } = resolveStationInspectorLayout({
    canvasHeight: props.canvasHeight - (note ? 56 : 0),
    hasStation: station !== null,
    hasPresenceNote: presenceNote !== null,
    hasMetricCells: metricCells.length > 0,
    hasUnavailableLine: metricsSummary !== null && metricsSummary.unavailableLine !== null,
    exitCount: station?.exits.length ?? 0,
    totalContentHeight: totalLaneHeight,
  });

  const summarySection =
    station !== null && summaryLayout.mode !== 'none'
      ? renderStationSummarySection({
          props,
          factory,
          factoryIndex,
          station,
          presenceNote,
          metricsSummary,
          metricCells,
          summaryCap,
          summaryLayout,
        })
      : null;

  const subtitleEl = renderStationSubtitle(t, factory.name, station, allLaneCards, nowMs);
  const queueListEl = renderStationQueueList({
    t,
    factoryId: factory.id,
    fromStationId,
    filtered,
    rowHeights,
    laneListHeight,
    laneScrollHandle: props.laneScrollHandle ?? null,
    familyIdSet,
    zeroFamilyMatches,
    ambiguousNumbers: factoryIndex.ambiguousNumbers,
    emptyLaneText,
    nowMs,
    onSelectIssue: handlers.onSelectIssue,
  });

  return inspectorPinnedQueueLayout({
    t,
    width: INSPECTOR_W,
    borderLeft: RULE.hairline,
    headerZone: inspectorHeader(
      props,
      isUnclassified ? 'Station: Unclassified' : `${station?.code ?? ''} · ${station?.label ?? ''}`,
      subtitleEl,
    ),
    summaryZone: note
      ? v_flex()
          .w_full()
          .flex_none()
          .child(
            div()
              .w_full()
              .px(SPACE.s16)
              .py(SPACE.s5)
              .text_color(t.textMuted)
              .text_size(TEXT_SIZE.body)
              .whitespace_normal()
              .child(note),
          )
          .when(summarySection !== null, (el) => (summarySection ? el.child(summarySection) : el))
      : summarySection,
    searchZone: renderStationQueueSearch(t, queueSummaryText, laneSearchInput),
    queueZone: queueListEl,
  });
}

interface StationQueueListInput {
  readonly t: UiTokens;
  readonly factoryId: string;
  readonly fromStationId: string | null;
  readonly filtered: readonly Card[];
  readonly rowHeights: readonly number[];
  readonly laneListHeight: number;
  readonly laneScrollHandle: InspectorProps['laneScrollHandle'];
  readonly familyIdSet: ReadonlySet<string> | null;
  readonly zeroFamilyMatches: boolean;
  readonly ambiguousNumbers: ReadonlySet<number>;
  readonly emptyLaneText: string;
  readonly nowMs: number;
  readonly onSelectIssue: InspectorProps['handlers']['onSelectIssue'];
}

function renderStationQueueList(input: StationQueueListInput): NativeElement {
  const {
    t,
    factoryId,
    fromStationId,
    filtered,
    rowHeights,
    laneListHeight,
    laneScrollHandle,
    familyIdSet,
    zeroFamilyMatches,
    ambiguousNumbers,
    emptyLaneText,
    nowMs,
    onSelectIssue,
  } = input;

  const buildEmptyZone = (): NativeElement =>
    emptyState(t, {
      variant: 'inline',
      tone: 'dim',
      size: 'body-lg',
      title: emptyLaneText,
    });

  return v_flex()
    .w_full()
    .flex_1()
    .min_h(SPACE.s0)
    .px(SPACE.s16)
    .py(SPACE.s8)
    .child(
      laneListHeight > 0
        ? virtualList({
            id: 'station-lane-rows',
            items: filtered,
            itemSizes: rowHeights,
            height: laneListHeight,
            handle: laneScrollHandle ?? null,
            getKey: (card) => card.id,
            onItemClick: (cardId, cx) => onSelectIssue(factoryId, cardId, fromStationId, cx),
            emptyZone: filtered.length === 0 ? buildEmptyZone() : null,
            renderItem: (card, index) =>
              renderStationLaneRow({
                t,
                card,
                rowHeight: rowHeights[index] ?? LANE_ROW_COMPACT_H,
                familyIdSet,
                zeroFamilyMatches,
                ambiguousNumbers,
                nowMs,
              }),
          })
        : buildEmptyZone(),
    );
}

function renderStationSubtitle(
  t: UiTokens,
  boardName: string,
  station: Station | null,
  cards: readonly Card[],
  nowMs: number,
): NativeElement {
  const subtitleInfo = formatStationInspectorSubtitle({
    boardName,
    cardCount: cards.length,
    oldestPlacedAtMs:
      station?.oldestPlacedAtMs ??
      cards.reduce<number | null>(
        (age, c) => (c.placedAtMs === null ? age : Math.min(age ?? c.placedAtMs, c.placedAtMs)),
        null,
      ),
    nowMs,
    unavailable: station?.presence === 'blueprint-only',
  });
  return div()
    .id('station-inspector-subtitle')
    .text_size(TEXT_SIZE.body)
    .text_color(t.textDim)
    .truncate()
    .tooltip(subtitleInfo.tooltip)
    .child(subtitleInfo.text);
}

function renderStationQueueSearch(
  t: UiTokens,
  queueSummaryText: string,
  laneSearchInput: InspectorProps['laneSearchInput'],
): NativeElement {
  return v_flex()
    .w_full()
    .h(STATION_QUEUE_SEARCH_H)
    .flex_none()
    .justify_center()
    .px(SPACE.s16)
    .gap(SPACE.s6)
    .child(sectionEyebrow(t, 'Station Queue', queueSummaryText))
    .child(textInput(t, { state: laneSearchInput, size: 'sm', variant: 'plain' }));
}

function countFamilyMatches(
  cards: readonly Card[],
  familyIdSet: ReadonlySet<string> | null,
): number {
  if (familyIdSet === null) return 0;
  let count = 0;
  for (const card of cards) {
    if (familyIdSet.has(card.id)) count += 1;
  }
  return count;
}
