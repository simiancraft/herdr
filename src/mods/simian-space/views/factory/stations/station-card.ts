/**
 * Station row and compact empty-station strip rendered inside a factory phase block.
 */

import { h_flex } from 'gpui-base';
import type { Color, NativeElement } from 'gpui-kit';
import { div } from 'gpui-kit';
import { ICONS } from '../../../model/assets.ts';
import { EMPTY_STRIP_H, STATION_ROW_H } from '../../../model/factory/layout.ts';
import type { StationViewResult } from '../../../model/factory/station.ts';
import { stationCountLabel } from '../../../model/factory/totals.ts';
import type { FamilySummary } from '../../../model/family.ts';
import { formatCountNoun } from '../../../model/format/grammar.ts';
import { formatOldestPlacement } from '../../../model/format/station.ts';
import { hasGlyphRest, hasShortCounts } from '../../../model/geometry.ts';
import type { FactoryIndex } from '../../../model/select/snapshot-index.ts';
import type { Factory, SelectionTarget, Station } from '../../../model/types.ts';
import { badge } from '../../../ui/badge.ts';
import { button } from '../../../ui/button.ts';
import { card } from '../../../ui/card.ts';
import { emptyState } from '../../../ui/empty.ts';
import { iconWord } from '../../../ui/icon-word.ts';
import type { UiTokens } from '../../../ui/tokens.ts';
import { ICON_SIZE, SPACE, TEXT_SIZE } from '../../../ui/tokens.ts';
import type { FactoryViewHandlers } from '../types.ts';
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
  /** Width of the phase box: a narrow one drops words first, then drawings. */
  boxWidth: number;
  handlers: FactoryViewHandlers;
}

/** Renders one full station row inside a phase block body using `card`. */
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

  return card(t, {
    id: `station-${station.id}`,
    layout: 'row',
    surface: 'transparent',
    tone: isSelected ? 'cyan' : hasFamilyMatch ? 'gold' : 'transparent',
    accentBar: true,
    height: STATION_ROW_H,
    padding: 'compact',
    gap: 'sm',
    selected: isSelected,
    tooltip:
      oldestPlacement !== null
        ? `${station.code} · ${station.label} · ${oldestPlacement}`
        : undefined,
    headerZone: renderStationIdentity(t, station, isSelected, isUnavailable),
    contentZone: renderStationMetrics(props, isUnavailable),
    onClick: (cx) => handlers.onSelectStation(factory.id, station.id, cx),
  });
}

/** Renders the compact strip of empty station chips at the bottom of a phase block. */
export function renderEmptyStationStrip(
  t: UiTokens,
  factoryId: string,
  emptyStations: readonly Station[],
  onSelectStation: FactoryViewHandlers['onSelectStation'] | null,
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
        button(t, {
          variant: 'compact',
          id: `station-${st.id}`,
          label: st.code,
          tone: 'muted',
          size: 'tag',
          tooltip: `${st.code} · ${st.label} (Empty)`,
          onClick: onSelectStation ? (cx) => onSelectStation(factoryId, st.id, cx) : undefined,
        }),
      ),
    );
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
        badge(t, {
          tone: 'muted',
          variant: 'subtle',
          size: 'micro-pill',
          borderTone: 'strong',
          flexNone: true,
          label: 'board-only',
        }),
      ),
    );
}

function renderStationMetrics(props: StationRowProps, isUnavailable: boolean): NativeElement {
  const { t, factory, fIdx, station, view, selectedCardId, familyCardIds, boxWidth, handlers } =
    props;
  const cards = view?.cards ?? [];
  const split =
    (station.role === 'decision' || station.role === 'parked') &&
    cards.some((c) => c.trackerState !== 'open');
  const shown = split ? [] : (view?.shown ?? []);
  const remainder = hasGlyphRest(boxWidth) ? (view?.remainder ?? 0) : 0;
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
            iconWord({
              icon: ICONS.info,
              word: String(discrepancies),
              color: t.discrepancy,
              size: ICON_SIZE.xs,
              gap: SPACE.s2,
            })
              .flex_none()
              .text_size(TEXT_SIZE.tag)
              .font_semibold()
              .tooltip(
                `${formatCountNoun(discrepancies, 'board discrepancy', 'board discrepancies')}`,
              ),
          ),
        )
        .child(
          div()
            .text_size(TEXT_SIZE.body)
            .font_semibold()
            .text_color(
              station.role === 'decision' && !cards.some((c) => c.trackerState === 'open')
                ? t.text
                : stationCountColor(t, station),
            )
            .child(
              split
                ? stationCountLabel(station, cards, hasShortCounts(boxWidth))
                : String(cards.length),
            ),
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
