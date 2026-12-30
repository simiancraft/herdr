/**
 * Station row and compact empty-station strip rendered inside a factory phase block.
 */

import { h_flex } from 'gpui-base';
import type { Color, NativeElement } from 'gpui-kit';
import { div } from 'gpui-kit';
import { EMPTY_STRIP_H, STATION_ROW_H } from '../../../model/factory/layout.ts';
import type { StationViewResult } from '../../../model/factory/station.ts';
import type { FamilySummary } from '../../../model/family.ts';
import { formatOldestPlacement } from '../../../model/format/station.ts';
import type { FactoryIndex } from '../../../model/select/snapshot-index.ts';
import type { Factory, SelectionTarget, Station } from '../../../model/types.ts';
import { emptyState } from '../../../ui/empty.ts';
import type { UiTokens } from '../../../ui/tokens.ts';
import { RULE, SPACE, TEXT_SIZE } from '../../../ui/tokens.ts';
import { withTooltip } from '../../../ui/tooltip.ts';
import type { FactoryViewHandlers } from '../layout.ts';
import { renderInlineCardGlyphs } from './inline-glyphs.ts';

export interface StationRowProps {
  t: UiTokens;
  factory: Factory;
  fIdx: FactoryIndex | undefined;
  station: Station;
  view: StationViewResult | undefined;
  selection: SelectionTarget;
  selectedCardId: string | null;
  family: FamilySummary | null;
  familyCardIds: ReadonlySet<string> | null;
  nowMs: number;
  handlers: FactoryViewHandlers;
}

/** Renders one full station row inside a phase block body. */
export function renderStationRow(props: StationRowProps): NativeElement {
  const { t, factory, station, view, selection, family, nowMs, handlers } = props;
  const cards = view?.cards ?? [];
  const hasFamilyMatch =
    family !== null && view !== undefined && (view.familyCount > 0 || view.hasParent);
  const isSelected = selection.kind === 'station' && selection.stationId === station.id;
  const isUnavailable = station.presence === 'blueprint-only';
  const oldestPlacement = !isUnavailable
    ? formatOldestPlacement(station.oldestPlacedAtMs, cards.length, nowMs)
    : null;

  const rowEl = h_flex()
    .id(`station-${station.id}`)
    .w_full()
    .h(STATION_ROW_H)
    .flex_none()
    .px(SPACE.s10)
    .items_center()
    .justify_between()
    .gap(SPACE.s6)
    .cursor_pointer()
    .when(isSelected, (row) => row.bg(t.cyanFill).border_l(RULE.accent).border_color(t.cyan))
    .when(!isSelected && hasFamilyMatch, (row) =>
      row.border_l(RULE.accent).border_color(t.familyHighlight),
    )
    .when(!(isSelected || hasFamilyMatch), (row) =>
      row.border_l(RULE.accent).border_color(t.transparent),
    )
    .hover((s) => (isSelected ? s.bg(t.cyanFill) : s.bg(t.hoverBg)))
    .on_click((_e, cx) => {
      cx.stop_propagation();
      handlers.onSelectStation(factory.id, station.id, cx);
    })
    .child(renderStationIdentity(t, station, isSelected, isUnavailable))
    .child(renderStationMetrics(props, isUnavailable));

  return withTooltip(
    rowEl,
    oldestPlacement !== null ? `${station.code} · ${station.label} · ${oldestPlacement}` : null,
  );
}

/** Renders the compact strip of empty station chips at the bottom of a phase block. */
export function renderEmptyStationStrip(
  t: UiTokens,
  factoryId: string,
  emptyStations: readonly Station[],
  onSelectStation: FactoryViewHandlers['onSelectStation'],
): NativeElement {
  return h_flex()
    .w_full()
    .h(EMPTY_STRIP_H)
    .flex_none()
    .px(SPACE.s10)
    .gap(SPACE.s6)
    .items_center()
    .overflow_hidden()
    .child(div().flex_none().text_size(TEXT_SIZE.caption).text_color(t.textDim).child('Empty'))
    .children(
      emptyStations.map((st) =>
        div()
          .id(`station-${st.id}`)
          .flex_none()
          .px(SPACE.s5)
          .py(SPACE.s1)
          .bg(t.cardBg)
          .border(RULE.hairline)
          .border_color(t.hairline)
          .text_size(TEXT_SIZE.tag)
          .text_color(t.textDim)
          .cursor_pointer()
          .tooltip(`${st.code} · ${st.label} (Empty)`)
          .hover((s) => s.bg(t.hoverBg).border_color(t.borderStrong).text_color(t.text))
          .on_click((_e, cx) => {
            cx.stop_propagation();
            onSelectStation(factoryId, st.id, cx);
          })
          .child(st.code),
      ),
    );
}

function stationCountColor(t: UiTokens, station: Station): Color {
  switch (station.role) {
    case 'decision':
      return t.decision;
    case 'dlq':
      return t.error;
    case 'parked':
      return t.textDim;
    case 'work':
    case 'done':
    case 'unknown':
      return t.text;
  }
}

function renderStationIdentity(
  t: UiTokens,
  station: Station,
  isSelected: boolean,
  isUnavailable: boolean,
): NativeElement {
  const isBoardOnly = station.presence === 'board-only';
  const isSubdued = station.role === 'parked' || isUnavailable;

  return h_flex()
    .items_center()
    .gap(SPACE.s6)
    .min_w(SPACE.s0)
    .flex_1()
    .child(div().flex_none().text_size(TEXT_SIZE.tag).text_color(t.textDim).child(station.code))
    .child(
      div()
        .text_size(TEXT_SIZE.body)
        .text_color(isSelected ? t.cyan : isSubdued ? t.textDim : t.text)
        .truncate()
        .child(station.label),
    )
    .when(isBoardOnly, (left) =>
      left.child(
        div()
          .flex_none()
          .px(SPACE.s4)
          .py(SPACE.s1)
          .bg(t.cardBg)
          .border(RULE.hairline)
          .border_color(t.borderStrong)
          .text_size(TEXT_SIZE.micro)
          .font_semibold()
          .text_color(t.textMuted)
          .child('board-only'),
      ),
    );
}

function renderStationMetrics(props: StationRowProps, isUnavailable: boolean): NativeElement {
  const { t, factory, fIdx, station, view, selectedCardId, familyCardIds, handlers } = props;
  const cards = view?.cards ?? [];
  const shown = view?.shown ?? [];
  const remainder = view?.remainder ?? 0;
  const discrepancies = view?.discrepancies ?? 0;

  return h_flex()
    .flex_none()
    .items_center()
    .gap(SPACE.s6)
    .when(isUnavailable, (right) =>
      right.child(
        emptyState(t, { variant: 'inline', size: 'xs', tone: 'dim', title: 'Unavailable' }),
      ),
    )
    .when(!isUnavailable && cards.length === 0, (right) =>
      right.child(emptyState(t, { variant: 'inline', size: 'xs', tone: 'dim', title: 'Empty' })),
    )
    .when(!isUnavailable && cards.length > 0, (right) =>
      right
        .when(shown.length > 0, (g) =>
          g.child(
            renderInlineCardGlyphs(t, factory.id, station.id, shown, remainder, {
              selectedCardId,
              familyCardIds,
              ambiguousNumbers: fIdx?.ambiguousNumbers,
              onSelectIssue: handlers.onSelectIssue,
            }),
          ),
        )
        .when(discrepancies > 0, (d) =>
          d.child(
            div()
              .text_size(TEXT_SIZE.tag)
              .font_semibold()
              .text_color(t.discrepancy)
              .child(`◆${discrepancies}`),
          ),
        )
        .child(
          div()
            .text_size(TEXT_SIZE.body)
            .font_semibold()
            .text_color(stationCountColor(t, station))
            .child(String(cards.length)),
        ),
    );
}
