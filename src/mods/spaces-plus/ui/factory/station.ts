import { h_flex, v_flex } from 'gpui-base';
import type { Color, NativeElement } from 'gpui-kit';
import { div } from 'gpui-kit';
import type { StationViewResult } from '../../model/factory.ts';
import { stationView } from '../../model/factory.ts';
import type { FamilySummary } from '../../model/family.ts';
import type { DiagramBox } from '../../model/geometry.ts';
import type { FactoryIndex } from '../../model/select.ts';
import type { Factory, Phase, SelectionTarget, Station } from '../../model/types.ts';
import type { UiTokens } from '../theme.ts';
import { MAX_GLYPHS_PER_STATION, renderInlineCardGlyphs } from './card.ts';
import type { FactoryViewHandlers } from './layout.ts';

const PHASE_HEADER_H = 34;
const STATION_ROW_H = 32;
const EMPTY_STRIP_H = 26;
const PHASE_BODY_PAD_Y = 8;

interface PartitionedPhaseStations {
  allUnavailable: boolean;
  fullStations: Station[];
  emptyStations: Station[];
}

function partitionPhaseStations(
  stations: readonly Station[],
  fIdx: FactoryIndex | undefined,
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
    const cards = fIdx !== undefined ? (fIdx.cardsByStation.get(s.id) ?? []) : null;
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
      return t.text;
  }
}

/**
 * Computes the exact rendered pixel height of a phase block so `layoutFactoryDiagram`
 * never overlaps or clips expanded, collapsed, or unavailable phase blocks.
 */
export function estimatePhaseBlockHeight(
  _phase: Phase,
  stations: readonly Station[],
  fIdx: FactoryIndex | undefined,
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
    fIdx,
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

interface PhaseBlockProps {
  t: UiTokens;
  factory: Factory;
  fIdx: FactoryIndex | undefined;
  phase: Phase;
  stations: readonly Station[];
  box: DiagramBox;
  collapsed: boolean;
  selection: SelectionTarget;
  family: FamilySummary | null;
  familyCardIds: ReadonlySet<string> | null;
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
    selection,
    family,
    familyCardIds,
    handlers,
  } = props;

  const { allUnavailable, fullStations, emptyStations } = partitionPhaseStations(
    stations,
    fIdx,
    selection,
    family,
  );
  const selectedCardId = selection.kind === 'card' ? selection.cardId : null;

  let selectedInPhase = false;
  let phaseTotal = 0;
  let phaseFamilyTotal = 0;
  let phaseHasParent = false;
  const viewByStationId = new Map<string, StationViewResult>();

  for (const st of stations) {
    const view = stationView(factory, st, {
      family,
      selectedCardId,
      limit: MAX_GLYPHS_PER_STATION,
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

  const phaseBorderColor: Color = selectedInPhase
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
    : selectedInPhase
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

  const familyBadgeText = hasFamilyInPhase
    ? phaseHasParent && phaseFamilyTotal > 0
      ? `⑂ parent + ${phaseFamilyTotal}`
      : phaseHasParent
        ? '⑂ parent'
        : `⑂ ${phaseFamilyTotal}`
    : null;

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

              return h_flex()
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
                          .bg(t.discrepancyFill)
                          .border(1)
                          .border_color(t.discrepancy)
                          .text_size(9.5)
                          .font_semibold()
                          .text_color(t.discrepancy)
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
                        .child(
                          renderInlineCardGlyphs(t, factory.id, st.id, shown, remainder, {
                            selectedCardId,
                            familyCardIds,
                            onSelectIssue: handlers.onSelectIssue,
                          }),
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
