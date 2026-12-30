/**
 * Positioned factory phase block combining the collapsible phase header,
 * active station rows, and compact empty-station strip.
 */

import { h_flex, v_flex } from 'gpui-base';
import type { Color, NativeElement } from 'gpui-kit';
import { div } from 'gpui-kit';
import { PHASE_HEADER_H, partitionPhaseStations } from '../../../model/factory/layout.ts';
import type { StationViewResult } from '../../../model/factory/station.ts';
import { stationView } from '../../../model/factory/station.ts';
import type { FamilySummary } from '../../../model/family.ts';
import { formatFamilyBadgeText } from '../../../model/family.ts';
import type { DiagramBox } from '../../../model/geometry.ts';
import { stationGlyphLimit } from '../../../model/geometry.ts';
import type { FactoryIndex } from '../../../model/select/snapshot-index.ts';
import type { Factory, Phase, SelectionTarget, Station } from '../../../model/types.ts';
import { emptyState } from '../../../ui/empty.ts';
import type { UiTokens } from '../../../ui/tokens.ts';
import { RULE, SPACE, TEXT_SIZE } from '../../../ui/tokens.ts';
import type { FactoryViewHandlers } from '../layout.ts';
import { renderEmptyStationStrip, renderStationRow } from './station-card.ts';

export interface PhaseBlockProps {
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

interface PhaseSummary {
  selectedInPhase: boolean;
  phaseTotal: number;
  phaseFamilyTotal: number;
  phaseHasParent: boolean;
  viewByStationId: ReadonlyMap<string, StationViewResult>;
}

interface PhaseColors {
  border: Color;
  title: Color;
  total: Color;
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
  const summary = summarizePhaseStations(props, selectedCardId);
  const deadLetter = isDeadLetterPhase(phase.id);
  const colors = resolvePhaseColors(
    t,
    summary,
    deadLetter,
    isDecisionOrWaitPhase(phase.id),
    allUnavailable,
    focusedPhase,
    family !== null,
  );
  const familyBadgeText =
    family !== null
      ? formatFamilyBadgeText(summary.phaseHasParent, summary.phaseFamilyTotal)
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
    .border(RULE.hairline)
    .border_color(colors.border)
    .child(
      renderPhaseHeader(
        props,
        colors,
        summary.phaseTotal,
        familyBadgeText,
        deadLetter,
        allUnavailable,
        showBody,
      ),
    )
    .when(showBody, (el) =>
      el.child(
        v_flex()
          .w_full()
          .py(SPACE.s4)
          .children(
            fullStations.map((station) =>
              renderStationRow({
                t,
                factory,
                fIdx,
                station,
                view: summary.viewByStationId.get(station.id),
                selection,
                selectedCardId,
                family,
                familyCardIds,
                nowMs,
                handlers,
              }),
            ),
          )
          .when(emptyStations.length > 0, (body) =>
            body.child(
              renderEmptyStationStrip(t, factory.id, emptyStations, handlers.onSelectStation),
            ),
          ),
      ),
    );
}

function isDeadLetterPhase(phaseId: string): boolean {
  return phaseId === 'phase-dead-letters' || phaseId === 'phase-dlq';
}

function isDecisionOrWaitPhase(phaseId: string): boolean {
  return phaseId === 'phase-human' || phaseId === 'phase-waits' || phaseId === 'phase-parked';
}

function summarizePhaseStations(
  props: PhaseBlockProps,
  selectedCardId: string | null,
): PhaseSummary {
  const { factory, fIdx, stations, box, selection, family } = props;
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

  return { selectedInPhase, phaseTotal, phaseFamilyTotal, phaseHasParent, viewByStationId };
}

function resolvePhaseColors(
  t: UiTokens,
  summary: PhaseSummary,
  deadLetter: boolean,
  decisionOrWait: boolean,
  allUnavailable: boolean,
  focusedPhase: boolean,
  familyActive: boolean,
): PhaseColors {
  const hasFamilyInPhase = familyActive && (summary.phaseFamilyTotal > 0 || summary.phaseHasParent);
  const border: Color =
    summary.selectedInPhase || focusedPhase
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

  const title: Color = allUnavailable
    ? t.textDim
    : summary.selectedInPhase || focusedPhase
      ? t.cyan
      : deadLetter
        ? t.discrepancy
        : decisionOrWait
          ? t.decision
          : t.textMuted;

  const total: Color =
    summary.phaseTotal === 0
      ? t.textDim
      : deadLetter
        ? t.discrepancy
        : decisionOrWait
          ? t.decision
          : t.text;

  return { border, title, total };
}

function renderPhaseHeader(
  props: PhaseBlockProps,
  colors: PhaseColors,
  phaseTotal: number,
  familyBadgeText: string | null,
  deadLetter: boolean,
  allUnavailable: boolean,
  showBody: boolean,
): NativeElement {
  const { t, factory, phase, stations, collapsed, focusedPhase, handlers } = props;

  return h_flex()
    .id(`phase-header-${phase.id}`)
    .w_full()
    .h(PHASE_HEADER_H)
    .flex_none()
    .px(SPACE.s10)
    .gap(SPACE.s6)
    .items_center()
    .justify_between()
    .cursor_pointer()
    .when(deadLetter, (el) => el.tooltip('Dead letters'))
    .when(showBody, (el) => el.border_b(RULE.hairline).border_color(t.hairline))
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
        .gap(SPACE.s6)
        .min_w(SPACE.s0)
        .when(!allUnavailable, (el) =>
          el.child(
            div()
              .flex_none()
              .text_size(TEXT_SIZE.caption)
              .text_color(t.textDim)
              .child(collapsed ? '▸' : '▾'),
          ),
        )
        .child(
          div()
            .text_size(TEXT_SIZE.compact)
            .font_semibold()
            .text_color(colors.title)
            .truncate()
            .child(phase.label.toUpperCase()),
        ),
    )
    .child(
      h_flex()
        .items_center()
        .gap(SPACE.s6)
        .flex_none()
        .when(familyBadgeText !== null, (el) =>
          el.child(
            div()
              .px(SPACE.s5)
              .py(SPACE.s1)
              .bg(t.familyFill)
              .border(RULE.hairline)
              .border_color(t.familyHighlight)
              .text_size(TEXT_SIZE.tag)
              .font_semibold()
              .text_color(t.familyHighlight)
              .child(familyBadgeText ?? ''),
          ),
        )
        .when(!allUnavailable, (el) =>
          el.child(renderPhaseFocusButton(t, phase, focusedPhase, handlers.onFocusPhase)),
        )
        .child(
          allUnavailable
            ? emptyState(t, { variant: 'inline', size: 'sm', tone: 'dim', title: 'Unavailable' })
            : div()
                .text_size(TEXT_SIZE.lead)
                .font_semibold()
                .text_color(colors.total)
                .child(String(phaseTotal)),
        ),
    );
}

function renderPhaseFocusButton(
  t: UiTokens,
  phase: Phase,
  focusedPhase: boolean,
  onFocusPhase: FactoryViewHandlers['onFocusPhase'],
): NativeElement {
  return div()
    .id(`phase-focus-${phase.id}`)
    .px(SPACE.s5)
    .py(SPACE.s1)
    .bg(focusedPhase ? t.cyanFill : t.panelBg)
    .border(RULE.hairline)
    .border_color(focusedPhase ? t.cyan : t.hairline)
    .text_size(TEXT_SIZE.mini)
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
      onFocusPhase(phase.id, cx);
    })
    .child('Exits');
}
