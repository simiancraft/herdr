import { h_flex, v_flex } from 'gpui-base';
import type { Color, NativeElement } from 'gpui-kit';
import { div } from 'gpui-kit';
import {
  EMPTY_STRIP_H,
  PHASE_HEADER_H,
  partitionPhaseStations,
  STATION_ROW_H,
} from '../../model/factory/layout.ts';
import type { StationViewResult } from '../../model/factory/station.ts';
import { stationView } from '../../model/factory/station.ts';
import type { FamilySummary } from '../../model/family.ts';
import { formatFamilyBadgeText } from '../../model/family.ts';
import { formatOldestPlacement } from '../../model/format/station.ts';
import type { DiagramBox } from '../../model/geometry.ts';
import { stationGlyphLimit } from '../../model/geometry.ts';
import type { FactoryIndex } from '../../model/select/snapshot-index.ts';
import type { Factory, Phase, SelectionTarget, Station } from '../../model/types.ts';
import type { UiTokens } from '../../ui/tokens.ts';
import { renderInlineCardGlyphs } from './card.ts';
import type { FactoryViewHandlers } from './layout.ts';

function isDeadLetterPhase(phaseId: string): boolean {
  return phaseId === 'phase-dead-letters' || phaseId === 'phase-dlq';
}

function isDecisionOrWaitPhase(phaseId: string): boolean {
  return phaseId === 'phase-human' || phaseId === 'phase-waits' || phaseId === 'phase-parked';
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

interface PhaseBlockProps {
  t: UiTokens;
  factory: Factory;
  fIdx: FactoryIndex | undefined;
  phase: Phase;
  stations: readonly Station[];
  box: DiagramBox;
  collapsed: boolean;
  focusedPhase: boolean;
  selection: SelectionTarget;
  family: FamilySummary | null;
  familyCardIds: ReadonlySet<string> | null;
  nowMs: number;
  handlers: FactoryViewHandlers;
}

/** Renders a positioned factory phase block with collapsible stations and compact empty strip. */
export function renderPhaseBlock(props: PhaseBlockProps): NativeElement {
  const {
    t,
    factory,
    fIdx,
    phase,
    stations,
    box,
    collapsed,
    focusedPhase,
    selection,
    family,
    familyCardIds,
    nowMs,
    handlers,
  } = props;

  const { allUnavailable, fullStations, emptyStations } = partitionPhaseStations(
    stations,
    fIdx?.cardsByStation,
    selection,
    family,
  );
  const selectedCardId = selection.kind === 'card' ? selection.cardId : null;
  const glyphLimit = stationGlyphLimit(box.width);

  let selectedInPhase = false;
  let phaseTotal = 0;
  let phaseFamilyTotal = 0;
  let phaseHasParent = false;
  const viewByStationId = new Map<string, StationViewResult>();

  for (const st of stations) {
    const view = stationView(factory, st, {
      family,
      selectedCardId,
      limit: glyphLimit,
      ...(fIdx !== undefined ? { cardsByStation: fIdx.cardsByStation } : {}),
    });
    viewByStationId.set(st.id, view);
    phaseTotal += view.cards.length;
    phaseFamilyTotal += view.familyCount;
    if (view.hasParent) {
      phaseHasParent = true;
    }
    if (
      (selection.kind === 'station' && selection.stationId === st.id) ||
      (selectedCardId !== null && view.cards.some((c) => c.id === selectedCardId))
    ) {
      selectedInPhase = true;
    }
  }

  const deadLetter = isDeadLetterPhase(phase.id);
  const decisionOrWait = isDecisionOrWaitPhase(phase.id);
  const hasFamilyInPhase = family !== null && (phaseFamilyTotal > 0 || phaseHasParent);

  const phaseBorderColor: Color =
    selectedInPhase || focusedPhase
      ? t.cyan
      : hasFamilyInPhase
        ? t.familyHighlight
        : allUnavailable
          ? t.hairline
          : deadLetter
            ? t.discrepancy
            : decisionOrWait
              ? t.decision
              : t.borderStrong;

  const headerTitleColor: Color = allUnavailable
    ? t.textDim
    : selectedInPhase || focusedPhase
      ? t.cyan
      : deadLetter
        ? t.discrepancy
        : decisionOrWait
          ? t.decision
          : t.textMuted;

  const phaseTotalColor: Color =
    phaseTotal === 0
      ? t.textDim
      : deadLetter
        ? t.discrepancy
        : decisionOrWait
          ? t.decision
          : t.text;

  const familyBadgeText =
    family !== null ? formatFamilyBadgeText(phaseHasParent, phaseFamilyTotal) : null;

  const showBody = !(collapsed || allUnavailable) && stations.length > 0;

  return v_flex()
    .absolute()
    .left(box.left)
    .top(box.top)
    .w(box.width)
    .h(box.height)
    .overflow_hidden()
    .bg(t.panelDenseBg)
    .border(1)
    .border_color(phaseBorderColor)
    .child(
      h_flex()
        .id(`phase-header-${phase.id}`)
        .w_full()
        .h(PHASE_HEADER_H)
        .flex_none()
        .px(10)
        .gap(6)
        .items_center()
        .justify_between()
        .cursor_pointer()
        .when(deadLetter, (el) => el.tooltip('Dead letters'))
        .when(showBody, (el) => el.border_b(1).border_color(t.hairline))
        .hover((s) => s.bg(t.hoverBg))
        .on_click((_e, cx) => {
          cx.stop_propagation();
          const firstStation = stations[0];
          if (allUnavailable && firstStation !== undefined) {
            handlers.onSelectStation(factory.id, firstStation.id, cx);
            return;
          }
          handlers.onTogglePhase(phase.id, cx);
        })
        .child(
          h_flex()
            .items_center()
            .gap(6)
            .min_w(0)
            .when(!allUnavailable, (el) =>
              el.child(
                div()
                  .flex_none()
                  .text_size(11)
                  .text_color(t.textDim)
                  .child(collapsed ? '▸' : '▾'),
              ),
            )
            .child(
              div()
                .text_size(11.5)
                .font_semibold()
                .text_color(headerTitleColor)
                .truncate()
                .child(phase.label.toUpperCase()),
            ),
        )
        .child(
          h_flex()
            .items_center()
            .gap(6)
            .flex_none()
            .when(familyBadgeText !== null, (el) =>
              el.child(
                div()
                  .px(5)
                  .py(1)
                  .bg(t.familyFill)
                  .border(1)
                  .border_color(t.familyHighlight)
                  .text_size(10.5)
                  .font_semibold()
                  .text_color(t.familyHighlight)
                  .child(familyBadgeText ?? ''),
              ),
            )
            .when(!allUnavailable, (el) =>
              el.child(
                div()
                  .id(`phase-focus-${phase.id}`)
                  .px(5)
                  .py(1)
                  .bg(focusedPhase ? t.cyanFill : t.panelBg)
                  .border(1)
                  .border_color(focusedPhase ? t.cyan : t.hairline)
                  .text_size(10)
                  .font_medium()
                  .text_color(focusedPhase ? t.cyan : t.textDim)
                  .cursor_pointer()
                  .tooltip(
                    focusedPhase
                      ? 'Clear phase route focus (Esc)'
                      : `Show all outgoing routes from ${phase.label}`,
                  )
                  .hover((s) => s.border_color(t.cyan).text_color(t.cyan).bg(t.cyanFill))
                  .on_mouse_down('left', (_e, cx) => cx.stop_propagation())
                  .on_click((_e, cx) => {
                    cx.stop_propagation();
                    handlers.onFocusPhase(phase.id, cx);
                  })
                  .child('Exits'),
              ),
            )
            .child(
              allUnavailable
                ? div().text_size(11.5).text_color(t.textDim).child('Unavailable')
                : div()
                    .text_size(13)
                    .font_semibold()
                    .text_color(phaseTotalColor)
                    .child(String(phaseTotal)),
            ),
        ),
    )
    .when(showBody, (el) =>
      el.child(
        v_flex()
          .w_full()
          .py(4)
          .children(
            fullStations.map((st) => {
              const view = viewByStationId.get(st.id);
              const cards = view?.cards ?? [];
              const shown = view?.shown ?? [];
              const remainder = view?.remainder ?? 0;
              const discrepancies = view?.discrepancies ?? 0;
              const hasFamilyMatch =
                family !== null && view !== undefined && (view.familyCount > 0 || view.hasParent);
              const isSelected = selection.kind === 'station' && selection.stationId === st.id;
              const isUnavailable = st.presence === 'blueprint-only';
              const isBoardOnly = st.presence === 'board-only';
              const isSubdued = st.role === 'parked' || isUnavailable;
              const oldestPlacement = !isUnavailable
                ? formatOldestPlacement(st.oldestPlacedAtMs, cards.length, nowMs)
                : null;

              const rowEl = h_flex()
                .id(`station-${st.id}`)
                .w_full()
                .h(STATION_ROW_H)
                .flex_none()
                .px(10)
                .items_center()
                .justify_between()
                .gap(6)
                .cursor_pointer()
                .when(isSelected, (row) => row.bg(t.cyanFill).border_l(2).border_color(t.cyan))
                .when(!isSelected && hasFamilyMatch, (row) =>
                  row.border_l(2).border_color(t.familyHighlight),
                )
                .when(!(isSelected || hasFamilyMatch), (row) =>
                  row.border_l(2).border_color(t.transparent),
                )
                .hover((s) => (isSelected ? s.bg(t.cyanFill) : s.bg(t.hoverBg)))
                .on_click((_e, cx) => {
                  cx.stop_propagation();
                  handlers.onSelectStation(factory.id, st.id, cx);
                })
                .child(
                  h_flex()
                    .items_center()
                    .gap(6)
                    .min_w(0)
                    .flex_1()
                    .child(div().flex_none().text_size(10.5).text_color(t.textDim).child(st.code))
                    .child(
                      div()
                        .text_size(12)
                        .text_color(isSelected ? t.cyan : isSubdued ? t.textDim : t.text)
                        .truncate()
                        .child(st.label),
                    )
                    .when(isBoardOnly, (left) =>
                      left.child(
                        div()
                          .flex_none()
                          .px(4)
                          .py(1)
                          .bg(t.cardBg)
                          .border(1)
                          .border_color(t.borderStrong)
                          .text_size(9.5)
                          .font_semibold()
                          .text_color(t.textMuted)
                          .child('board-only'),
                      ),
                    ),
                )
                .child(
                  h_flex()
                    .flex_none()
                    .items_center()
                    .gap(6)
                    .when(isUnavailable, (right) =>
                      right.child(div().text_size(11).text_color(t.textDim).child('Unavailable')),
                    )
                    .when(!isUnavailable && cards.length === 0, (right) =>
                      right.child(div().text_size(11).text_color(t.textDim).child('Empty')),
                    )
                    .when(!isUnavailable && cards.length > 0, (right) =>
                      right
                        .when(shown.length > 0, (g) =>
                          g.child(
                            renderInlineCardGlyphs(t, factory.id, st.id, shown, remainder, {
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
                              .text_size(10.5)
                              .font_semibold()
                              .text_color(t.discrepancy)
                              .child(`◆${discrepancies}`),
                          ),
                        )
                        .child(
                          div()
                            .text_size(12)
                            .font_semibold()
                            .text_color(stationCountColor(t, st))
                            .child(String(cards.length)),
                        ),
                    ),
                );
              if (oldestPlacement !== null) {
                rowEl.tooltip(`${st.code} · ${st.label} · ${oldestPlacement}`);
              }
              return rowEl;
            }),
          )
          .when(emptyStations.length > 0, (body) =>
            body.child(
              h_flex()
                .w_full()
                .h(EMPTY_STRIP_H)
                .flex_none()
                .px(10)
                .gap(6)
                .items_center()
                .overflow_hidden()
                .child(div().flex_none().text_size(11).text_color(t.textDim).child('Empty'))
                .children(
                  emptyStations.map((st) =>
                    div()
                      .id(`station-${st.id}`)
                      .flex_none()
                      .px(5)
                      .py(1)
                      .bg(t.cardBg)
                      .border(1)
                      .border_color(t.hairline)
                      .text_size(10.5)
                      .text_color(t.textDim)
                      .cursor_pointer()
                      .tooltip(`${st.code} · ${st.label} (Empty)`)
                      .hover((s) => s.bg(t.hoverBg).border_color(t.borderStrong).text_color(t.text))
                      .on_click((_e, cx) => {
                        cx.stop_propagation();
                        handlers.onSelectStation(factory.id, st.id, cx);
                      })
                      .child(st.code),
                  ),
                ),
            ),
          ),
      ),
    );
}
