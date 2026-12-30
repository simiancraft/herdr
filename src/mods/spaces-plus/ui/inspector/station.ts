import { h_flex, Input, Scrollbar, v_flex, v_virtual_list } from 'gpui-base';
import type { NativeElement } from 'gpui-kit';
import { div } from 'gpui-kit';
import {
  computeStationExitWindow,
  resolveStationInspectorLayout,
  STATION_EXIT_ROW_GAP_H,
  STATION_EXIT_ROW_H,
  STATION_EXITS_HEADER_GAP_H,
  STATION_EXITS_HEADER_H,
  STATION_METRICS_ROW_H,
  STATION_PRESENCE_NOTE_BODY_H,
  STATION_PRESENCE_NOTE_BODY_LINE_H,
  STATION_PRESENCE_NOTE_GAP_H,
  STATION_PRESENCE_NOTE_H,
  STATION_PRESENCE_NOTE_PAD_Y,
  STATION_PRESENCE_NOTE_TITLE_H,
  STATION_QUEUE_DETAIL_ROW_H,
  STATION_QUEUE_ONE_ROW_H,
  STATION_SUMMARY_BLOCK_GAP,
  STATION_SUMMARY_DIVIDER_H,
  STATION_SUMMARY_PAD_Y,
  STATION_UNAVAILABLE_GAP_H,
  STATION_UNAVAILABLE_LINE_H,
} from '../../model/factory/layout.ts';
import { isReviewReworkExit, resolveStationExitTarget } from '../../model/factory/routes.ts';
import { filterLane } from '../../model/factory/station.ts';
import { formatCardRefLabel } from '../../model/family.ts';
import {
  formatCardNumber,
  formatCardRowTooltip,
  shouldHideQueueCardPrefix,
} from '../../model/format/card.ts';
import { formatCountNoun } from '../../model/format/grammar.ts';
import {
  formatExitCondition,
  formatExitConditionTooltip,
  formatOldestPlacement,
  formatPresenceNote,
  formatStationMetricCells,
  formatStationQueueSummary,
  summarizeStationMetrics,
} from '../../model/format/station.ts';
import { formatAgeLabel } from '../../model/format/time.ts';
import type { FactoryIndex } from '../../model/select/snapshot-index.ts';
import type { Card, Factory, Station } from '../../model/types.ts';
import { INSPECTOR_W } from '../layout.ts';
import { ISSUE_GLYPH_META } from '../meta.ts';
import { hairlineH, sectionEyebrow } from '../parts/chrome.ts';
import type { UiTokens } from '../theme.ts';
import type { InspectorProps } from './layout.ts';
import { inspectorHeader } from './layout.ts';

const LANE_ROW_COMPACT_H = STATION_QUEUE_ONE_ROW_H;
const LANE_ROW_DETAIL_H = STATION_QUEUE_DETAIL_ROW_H;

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
  let familyMatches = 0;
  if (familyIdSet !== null) {
    for (const card of filtered) {
      if (familyIdSet.has(card.id)) familyMatches += 1;
    }
  }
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
    canvasHeight: props.canvasHeight,
    hasStation: station !== null,
    hasPresenceNote: presenceNote !== null,
    hasMetricCells: metricCells.length > 0,
    hasUnavailableLine: metricsSummary !== null && metricsSummary.unavailableLine !== null,
    exitCount: station?.exits.length ?? 0,
    totalContentHeight: totalLaneHeight,
  });

  const summaryParts: NativeElement[] = [];
  if (station && summaryLayout.mode !== 'none') {
    if (presenceNote !== null) {
      summaryParts.push(
        v_flex()
          .id('station-presence-note')
          .w_full()
          .h(STATION_PRESENCE_NOTE_H)
          .flex_none()
          .overflow_hidden()
          .px(8)
          .py(STATION_PRESENCE_NOTE_PAD_Y)
          .gap(STATION_PRESENCE_NOTE_GAP_H)
          .bg(t.cardBg)
          .border_l(2)
          .border_color(t.borderStrong)
          .tooltip(`${presenceNote.title}: ${presenceNote.detail}`)
          .child(
            div()
              .id('station-presence-note-title')
              .h(STATION_PRESENCE_NOTE_TITLE_H)
              .flex_none()
              .text_size(11)
              .font_semibold()
              .text_color(t.textMuted)
              .truncate()
              .child(presenceNote.title),
          )
          .child(
            div()
              .id('station-presence-note-detail')
              .w_full()
              .h(STATION_PRESENCE_NOTE_BODY_H)
              .flex_none()
              .overflow_hidden()
              .text_size(12)
              .line_height(`${STATION_PRESENCE_NOTE_BODY_LINE_H}px`)
              .text_color(t.text)
              .child(presenceNote.detail),
          ),
      );
    }

    if (metricCells.length > 0) {
      summaryParts.push(
        v_flex()
          .id('station-metrics-section')
          .gap(STATION_UNAVAILABLE_GAP_H)
          .child(
            h_flex()
              .id('station-metrics-row')
              .w_full()
              .h(STATION_METRICS_ROW_H)
              .flex_none()
              .gap(6)
              .children(
                metricCells.map((cell) =>
                  v_flex()
                    .id(`station-metric-${cell.id}`)
                    .flex_1()
                    .min_w(0)
                    .h_full()
                    .justify_center()
                    .px(6)
                    .py(4)
                    .gap(1)
                    .bg(t.cardBg)
                    .child(div().text_size(10.5).text_color(t.textDim).truncate().child(cell.label))
                    .child(
                      div()
                        .text_size(12)
                        .font_medium()
                        .text_color(t.textMuted)
                        .truncate()
                        .child(cell.value),
                    ),
                ),
              ),
          )
          .when(metricsSummary?.unavailableLine !== null, (el) =>
            el.child(
              div()
                .id('station-metrics-unavailable')
                .h(STATION_UNAVAILABLE_LINE_H)
                .flex_none()
                .text_size(11.5)
                .text_color(t.textDim)
                .truncate()
                .child(metricsSummary?.unavailableLine ?? ''),
            ),
          ),
      );
    } else if (metricsSummary !== null && metricsSummary.unavailableLine !== null) {
      summaryParts.push(
        div()
          .id('station-metrics-unavailable')
          .h(STATION_UNAVAILABLE_LINE_H)
          .flex_none()
          .text_size(11.5)
          .text_color(t.textDim)
          .truncate()
          .child(metricsSummary.unavailableLine),
      );
    }

    if (station.exits.length > 0) {
      const exitWindow = computeStationExitWindow(
        props.stationExitStart ?? 0,
        summaryLayout.visibleExitRows,
        station.exits.length,
      );
      const visibleExits = station.exits.slice(exitWindow.start, exitWindow.end);
      const exitRows = visibleExits.map((ex, offset) => {
        const absIdx = exitWindow.start + offset;
        const target = resolveStationExitTarget(ex, factoryIndex.stationById);
        const conditionLabel = formatExitCondition(ex.condition);
        const conditionTooltip = formatExitConditionTooltip(ex.condition);
        if (target.kind === 'station') {
          const isRework = isReviewReworkExit(station.phaseId, target.station.phaseId);
          return h_flex()
            .id(`exit-link-${station.id}-${absIdx}`)
            .w_full()
            .h(STATION_EXIT_ROW_H)
            .flex_none()
            .px(4)
            .items_center()
            .justify_between()
            .gap(8)
            .text_size(11.5)
            .cursor_pointer()
            .hover((s) => s.bg(t.hoverBg))
            .on_click((_e, cx) => {
              cx.stop_propagation();
              handlers.onFollowStationExit(factory.id, target.station.id, cx);
            })
            .child(
              isRework
                ? h_flex()
                    .flex_none()
                    .items_center()
                    .gap(5)
                    .child(div().text_color(t.link).child(`-> ${ex.label}`))
                    .child(
                      div()
                        .px(4)
                        .bg(t.cyanFill)
                        .border(1)
                        .border_color(t.cyan)
                        .text_size(9.5)
                        .font_semibold()
                        .text_color(t.cyan)
                        .child('Rework'),
                    )
                : div().flex_none().text_color(t.link).child(`-> ${ex.label}`),
            )
            .child(
              div()
                .min_w(0)
                .text_color(t.textDim)
                .truncate()
                .tooltip(conditionTooltip)
                .child(conditionLabel),
            );
        }
        if (target.kind === 'unavailable') {
          const isRework = isReviewReworkExit(station.phaseId, target.station.phaseId);
          return h_flex()
            .id(`exit-link-${station.id}-${absIdx}`)
            .w_full()
            .h(STATION_EXIT_ROW_H)
            .flex_none()
            .px(4)
            .items_center()
            .justify_between()
            .gap(8)
            .text_size(11.5)
            .child(
              h_flex()
                .flex_none()
                .items_center()
                .gap(5)
                .child(div().text_color(t.textDim).child(`-> ${ex.label}`))
                .when(isRework, (el) =>
                  el.child(
                    div()
                      .px(4)
                      .bg(t.cyanFill)
                      .border(1)
                      .border_color(t.cyan)
                      .text_size(9.5)
                      .font_semibold()
                      .text_color(t.cyan)
                      .child('Rework'),
                  ),
                )
                .child(div().text_size(10).text_color(t.textDim).child('(Unavailable)')),
            )
            .child(
              div()
                .min_w(0)
                .text_color(t.textDim)
                .truncate()
                .tooltip(conditionTooltip)
                .child(conditionLabel),
            );
        }
        return h_flex()
          .id(`exit-link-${station.id}-${absIdx}`)
          .w_full()
          .h(STATION_EXIT_ROW_H)
          .flex_none()
          .px(4)
          .items_center()
          .justify_between()
          .gap(8)
          .text_size(11.5)
          .child(div().flex_none().text_color(t.textMuted).child(`-> ${ex.label}`))
          .child(
            div()
              .min_w(0)
              .text_color(t.textDim)
              .truncate()
              .tooltip(conditionTooltip)
              .child(conditionLabel),
          );
      });

      const exitsHeader = h_flex()
        .id('station-exits-header')
        .w_full()
        .h(STATION_EXITS_HEADER_H)
        .flex_none()
        .items_center()
        .justify_between()
        .gap(8)
        .child(
          div()
            .text_size(11)
            .font_semibold()
            .text_color(t.textDim)
            .child(`LEGAL EXITS (${station.exits.length})`),
        )
        .when(exitWindow.paged, (el) =>
          el.child(
            h_flex()
              .flex_none()
              .items_center()
              .gap(6)
              .child(
                div()
                  .id('station-exits-range')
                  .text_size(11)
                  .text_color(t.textDim)
                  .child(exitWindow.rangeText ?? ''),
              )
              .child(
                div()
                  .id('station-exits-prev')
                  .px(5)
                  .py(1)
                  .bg(t.cardBg)
                  .border(1)
                  .border_color(exitWindow.canPrev ? t.borderStrong : t.hairline)
                  .text_size(10.5)
                  .text_color(exitWindow.canPrev ? t.textMuted : t.textDim)
                  .tooltip('Previous exits')
                  .when(exitWindow.canPrev, (btn) =>
                    btn
                      .cursor_pointer()
                      .hover((s) => s.bg(t.hoverBg).border_color(t.cyan).text_color(t.text))
                      .on_click((_e, cx) => {
                        cx.stop_propagation();
                        handlers.onStepStationExits(
                          -1,
                          'page',
                          exitWindow.count,
                          exitWindow.total,
                          cx,
                        );
                      }),
                  )
                  .when(!exitWindow.canPrev, (btn) => btn.opacity(0.4))
                  .child('Prev'),
              )
              .child(
                div()
                  .id('station-exits-next')
                  .px(5)
                  .py(1)
                  .bg(t.cardBg)
                  .border(1)
                  .border_color(exitWindow.canNext ? t.borderStrong : t.hairline)
                  .text_size(10.5)
                  .text_color(exitWindow.canNext ? t.textMuted : t.textDim)
                  .tooltip('Next exits')
                  .when(exitWindow.canNext, (btn) =>
                    btn
                      .cursor_pointer()
                      .hover((s) => s.bg(t.hoverBg).border_color(t.cyan).text_color(t.text))
                      .on_click((_e, cx) => {
                        cx.stop_propagation();
                        handlers.onStepStationExits(
                          1,
                          'page',
                          exitWindow.count,
                          exitWindow.total,
                          cx,
                        );
                      }),
                  )
                  .when(!exitWindow.canNext, (btn) => btn.opacity(0.4))
                  .child('Next'),
              ),
          ),
        );

      const exitsList = v_flex()
        .id('station-exits-list')
        .w_full()
        .gap(STATION_EXIT_ROW_GAP_H)
        .when(exitWindow.paged, (el) =>
          el.on_scroll_wheel((event, cx) => {
            const dy = event.delta.y;
            if (dy === 0) return;
            cx.stop_propagation();
            handlers.onStepStationExits(
              dy < 0 ? 1 : -1,
              'row',
              exitWindow.count,
              exitWindow.total,
              cx,
            );
          }),
        )
        .children(exitRows);

      if (summaryParts.length > 0) {
        summaryParts.push(
          div()
            .id('station-summary-divider')
            .w_full()
            .h(STATION_SUMMARY_DIVIDER_H)
            .flex_none()
            .bg(t.hairline),
        );
      }
      summaryParts.push(
        v_flex()
          .id('station-exits-section')
          .gap(STATION_EXITS_HEADER_GAP_H)
          .child(exitsHeader)
          .child(exitsList),
      );
    }
  }

  const laneScrollHandle = props.laneScrollHandle ?? null;
  const oldestPlacement =
    station !== null && station.presence !== 'blueprint-only'
      ? formatOldestPlacement(station.oldestPlacedAtMs, allLaneCards.length, nowMs)
      : null;
  const subtitle =
    station?.presence === 'blueprint-only'
      ? `${factory.name} · Unavailable on board`
      : oldestPlacement !== null
        ? `${factory.name} · ${formatCountNoun(allLaneCards.length, 'recorded card', 'recorded cards')} · ${oldestPlacement}`
        : `${factory.name} · ${formatCountNoun(allLaneCards.length, 'recorded card', 'recorded cards')}`;

  return v_flex()
    .w(INSPECTOR_W)
    .h_full()
    .flex_none()
    .bg(t.panelDenseBg)
    .border_l(1)
    .border_color(t.hairline)
    .child(
      inspectorHeader(
        props,
        isUnclassified
          ? 'Station: Unclassified'
          : `${station?.code ?? ''} · ${station?.label ?? ''}`,
        subtitle,
      ),
    )
    .child(hairlineH(t))
    .when(summaryParts.length > 0 && summaryLayout.mode !== 'none', (el) =>
      el
        .child(
          summaryLayout.mode === 'scroll-all'
            ? v_flex()
                .id('station-summary-scroll')
                .w_full()
                .flex_none()
                .h(summaryCap)
                .overflow_y_scrollbar()
                .px(16)
                .py(STATION_SUMMARY_PAD_Y)
                .gap(STATION_SUMMARY_BLOCK_GAP)
                .children(summaryParts)
            : v_flex()
                .id('station-summary-fit')
                .w_full()
                .flex_none()
                .px(16)
                .py(STATION_SUMMARY_PAD_Y)
                .gap(STATION_SUMMARY_BLOCK_GAP)
                .children(summaryParts),
        )
        .child(hairlineH(t)),
    )
    .child(
      v_flex()
        .w_full()
        .h(76)
        .flex_none()
        .justify_center()
        .px(16)
        .gap(6)
        .child(sectionEyebrow(t, 'Station Queue', queueSummaryText))
        .child(
          div()
            .w_full()
            .px(9)
            .py(6)
            .bg(t.cardBg)
            .border(1)
            .border_color(t.borderStrong)
            .text_size(12.5)
            .text_color(t.text)
            .child(Input.new(laneSearchInput)),
        ),
    )
    .child(hairlineH(t))
    .child(
      v_flex()
        .w_full()
        .flex_1()
        .min_h(0)
        .px(16)
        .py(8)
        .child(
          filtered.length > 0 && laneListHeight > 0
            ? v_flex()
                .relative()
                .w_full()
                .h(laneListHeight)
                .child(
                  v_virtual_list(
                    'station-lane-rows',
                    filtered.length,
                    rowHeights,
                    (idx) => filtered[idx]?.id ?? String(idx),
                    (range) =>
                      filtered
                        .slice(range.start, range.end)
                        .map((card, offset) =>
                          renderLaneRow(
                            t,
                            card,
                            rowHeights[range.start + offset] ?? LANE_ROW_COMPACT_H,
                            familyIdSet,
                            zeroFamilyMatches,
                            factoryIndex.ambiguousNumbers,
                            nowMs,
                          ),
                        ),
                  )
                    .size_full()
                    .when(laneScrollHandle !== null, (el) =>
                      laneScrollHandle ? el.track_scroll(laneScrollHandle) : el,
                    )
                    .on_item_click((cardId, cx) => {
                      cx.stop_propagation();
                      handlers.onSelectIssue(factory.id, cardId, fromStationId, cx);
                    }),
                )
                .child(Scrollbar.vertical('station-lane-rows').absolute().inset_0())
            : div().text_size(12.5).text_color(t.textDim).child(emptyLaneText),
        ),
    );
}

function renderLaneRow(
  t: UiTokens,
  card: Card,
  rowHeight: number,
  familyIdSet: ReadonlySet<string> | null,
  zeroFamilyMatches: boolean,
  ambiguousNumbers: ReadonlySet<number>,
  nowMs: number,
): NativeElement {
  const meta = ISSUE_GLYPH_META[card.kind];
  const inFamily = familyIdSet?.has(card.id) ?? false;
  const dimMode: 'none' | 'marks' | 'row' =
    familyIdSet === null || inFamily ? 'none' : zeroFamilyMatches ? 'marks' : 'row';
  const dimMarks = dimMode === 'marks';
  const hasDiscrepancy = card.discrepancy !== null;
  const hidePrefix = shouldHideQueueCardPrefix(card);
  const refLabel =
    card.number !== null
      ? formatCardRefLabel(
          card.repository !== null ? `${card.repository}#${card.number}` : `#${card.number}`,
          card.repository,
          ambiguousNumbers,
        )
      : formatCardNumber(card.number, card.itemType);
  const rowTooltip = formatCardRowTooltip(card, refLabel);

  const glyphEl = div().text_size(12).text_color(meta.color(t)).child(meta.glyph);
  if (dimMarks) {
    glyphEl.opacity(0.42);
  }
  const titleLead = h_flex().items_center().gap(6).min_w(0).child(glyphEl);
  if (card.isParent) {
    const mark = div().flex_none().text_size(10).text_color(t.link).child('⑂');
    if (dimMarks) mark.opacity(0.42);
    titleLead.child(mark);
  }
  titleLead
    .when(!hidePrefix, (el) =>
      el.child(
        div().flex_none().text_size(12).font_semibold().text_color(t.textMuted).child(refLabel),
      ),
    )
    .child(div().text_size(13).text_color(t.text).truncate().child(card.title));

  return v_flex()
    .w_full()
    .h(rowHeight)
    .flex_none()
    .pb(6)
    .child(
      v_flex()
        .id(`lane-row-${card.id}`)
        .w_full()
        .flex_1()
        .justify_center()
        .px(9)
        .gap(3)
        .bg(inFamily ? t.familyFill : t.cardBg)
        .when(inFamily, (el) => el.border_l(2).border_color(t.familyHighlight))
        .when(!inFamily && hasDiscrepancy, (el) =>
          el.border_l(2).border_color(dimMarks ? t.hairline : t.discrepancy),
        )
        .when(!(inFamily || hasDiscrepancy) && card.flag !== null, (el) =>
          el.border_l(2).border_color(dimMarks ? t.hairline : t.cardFlag),
        )
        .when(dimMode === 'row', (el) => el.opacity(0.42))
        .cursor_pointer()
        .tooltip(rowTooltip)
        .hover((s) => s.bg(t.hoverBg))
        .child(
          h_flex()
            .w_full()
            .items_center()
            .justify_between()
            .gap(6)
            .child(titleLead)
            .when(card.placedAtMs !== null, (w) =>
              w.child(
                div()
                  .flex_none()
                  .text_size(11)
                  .text_color(t.textDim)
                  .child(`Placed ${formatAgeLabel(card.placedAtMs, nowMs)}`),
              ),
            ),
        )
        .when(card.waitReason !== null || hasDiscrepancy, (w) => {
          const detailEl = div()
            .text_size(11.5)
            .text_color(hasDiscrepancy ? t.discrepancy : t.textDim)
            .truncate()
            .child(card.waitReason ?? '◆ Board discrepancy');
          if (dimMarks) {
            detailEl.opacity(0.42);
          }
          return w.child(detailEl);
        }),
    );
}
