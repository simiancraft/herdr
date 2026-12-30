import { h_flex, v_flex } from 'gpui-base';
import type { NativeElement } from 'gpui-kit';
import { div } from 'gpui-kit';
import {
  STATION_METRICS_ROW_H,
  STATION_PRESENCE_NOTE_BODY_H,
  STATION_PRESENCE_NOTE_BODY_LINE_H,
  STATION_PRESENCE_NOTE_GAP_H,
  STATION_PRESENCE_NOTE_H,
  STATION_PRESENCE_NOTE_PAD_Y,
  STATION_PRESENCE_NOTE_TITLE_H,
  STATION_SUMMARY_BLOCK_GAP,
  STATION_SUMMARY_PAD_Y,
  STATION_UNAVAILABLE_GAP_H,
  STATION_UNAVAILABLE_LINE_H,
} from '../../../model/factory/layout.ts';
import type {
  formatPresenceNote,
  formatStationMetricCells,
  summarizeStationMetrics,
} from '../../../model/format/station.ts';
import type { FactoryIndex } from '../../../model/select/snapshot-index.ts';
import type { Factory, Station } from '../../../model/types.ts';
import { scrollArea } from '../../../ui/scroll-area.ts';
import { separator } from '../../../ui/separator.ts';
import type { UiTokens } from '../../../ui/tokens.ts';
import { RULE, SPACE, TEXT_SIZE } from '../../../ui/tokens.ts';
import type { InspectorProps } from '../layout.ts';
import { renderStationExitsSection } from './station-exits.ts';

type PresenceNote = NonNullable<ReturnType<typeof formatPresenceNote>>;
type MetricsSummary = ReturnType<typeof summarizeStationMetrics>;
type MetricCell = ReturnType<typeof formatStationMetricCells>[number];

export interface StationSummarySectionInput {
  readonly props: InspectorProps;
  readonly factory: Factory;
  readonly factoryIndex: FactoryIndex;
  readonly station: Station;
  readonly presenceNote: PresenceNote | null;
  readonly metricsSummary: MetricsSummary | null;
  readonly metricCells: readonly MetricCell[];
  readonly summaryCap: number;
  readonly summaryLayout: {
    readonly mode: 'none' | 'fit' | 'paged-exits' | 'scroll-all';
    readonly visibleExitRows: number;
  };
}

/** Builds the station summary block (presence note, metric cells, and legal exits). */
export function renderStationSummarySection(
  input: StationSummarySectionInput,
): NativeElement | null {
  const {
    props,
    factory,
    factoryIndex,
    station,
    presenceNote,
    metricsSummary,
    metricCells,
    summaryCap,
    summaryLayout,
  } = input;
  const { t } = props;
  const summaryParts: NativeElement[] = [];

  if (presenceNote !== null) {
    summaryParts.push(renderPresenceNote(t, presenceNote));
  }

  const metricsEl = renderMetricsSection(t, metricCells, metricsSummary);
  if (metricsEl !== null) {
    summaryParts.push(metricsEl);
  }

  if (station.exits.length > 0) {
    if (summaryParts.length > 0) {
      summaryParts.push(separator(t).id('station-summary-divider'));
    }
    summaryParts.push(
      renderStationExitsSection({
        props,
        factory,
        factoryIndex,
        station,
        visibleExitRows: summaryLayout.visibleExitRows,
      }),
    );
  }

  if (summaryParts.length === 0) {
    return null;
  }

  if (summaryLayout.mode === 'scroll-all') {
    return scrollArea({
      id: 'station-summary-scroll',
      height: summaryCap,
      padding: { x: SPACE.s16, y: STATION_SUMMARY_PAD_Y },
      gap: STATION_SUMMARY_BLOCK_GAP,
      itemZones: summaryParts,
    });
  }

  return v_flex()
    .id('station-summary-fit')
    .w_full()
    .flex_none()
    .px(SPACE.s16)
    .py(STATION_SUMMARY_PAD_Y)
    .gap(STATION_SUMMARY_BLOCK_GAP)
    .children(summaryParts);
}

function renderPresenceNote(t: UiTokens, presenceNote: PresenceNote): NativeElement {
  return v_flex()
    .id('station-presence-note')
    .w_full()
    .h(STATION_PRESENCE_NOTE_H)
    .flex_none()
    .overflow_hidden()
    .px(SPACE.s8)
    .py(STATION_PRESENCE_NOTE_PAD_Y)
    .gap(STATION_PRESENCE_NOTE_GAP_H)
    .bg(t.cardBg)
    .border_l(RULE.accent)
    .border_color(t.borderStrong)
    .tooltip(`${presenceNote.title}: ${presenceNote.detail}`)
    .child(
      div()
        .id('station-presence-note-title')
        .h(STATION_PRESENCE_NOTE_TITLE_H)
        .flex_none()
        .text_size(TEXT_SIZE.caption)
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
        .text_size(TEXT_SIZE.body)
        .line_height(`${STATION_PRESENCE_NOTE_BODY_LINE_H}px`)
        .text_color(t.text)
        .child(presenceNote.detail),
    );
}

function renderMetricsSection(
  t: UiTokens,
  metricCells: readonly MetricCell[],
  metricsSummary: MetricsSummary | null,
): NativeElement | null {
  if (metricCells.length > 0) {
    return v_flex()
      .id('station-metrics-section')
      .gap(STATION_UNAVAILABLE_GAP_H)
      .child(
        h_flex()
          .id('station-metrics-row')
          .w_full()
          .h(STATION_METRICS_ROW_H)
          .flex_none()
          .gap(SPACE.s6)
          .children(metricCells.map((cell) => renderMetricCell(t, cell))),
      )
      .when(metricsSummary?.unavailableLine !== null, (el) =>
        el.child(renderUnavailableLine(t, metricsSummary?.unavailableLine ?? '')),
      );
  }

  if (metricsSummary !== null && metricsSummary.unavailableLine !== null) {
    return renderUnavailableLine(t, metricsSummary.unavailableLine);
  }

  return null;
}

function renderMetricCell(t: UiTokens, cell: MetricCell): NativeElement {
  return v_flex()
    .id(`station-metric-${cell.id}`)
    .flex_1()
    .min_w(SPACE.s0)
    .h_full()
    .justify_center()
    .px(SPACE.s6)
    .py(SPACE.s4)
    .gap(SPACE.s1)
    .bg(t.cardBg)
    .child(div().text_size(TEXT_SIZE.tag).text_color(t.textDim).truncate().child(cell.label))
    .child(
      div()
        .text_size(TEXT_SIZE.body)
        .font_medium()
        .text_color(t.textMuted)
        .truncate()
        .child(cell.value),
    );
}

function renderUnavailableLine(t: UiTokens, text: string): NativeElement {
  return div()
    .id('station-metrics-unavailable')
    .h(STATION_UNAVAILABLE_LINE_H)
    .flex_none()
    .text_size(TEXT_SIZE.compact)
    .text_color(t.textDim)
    .truncate()
    .child(text);
}
