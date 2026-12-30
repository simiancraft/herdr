/**
 * Positioned factory phase block combining the collapsible phase header,
 * active station rows, and compact empty-station strip via `accordion`.
 */

import { v_flex } from 'gpui-base';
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
import type { AccordionTone } from '../../../ui/accordion.ts';
import { accordion } from '../../../ui/accordion.ts';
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
  tone: AccordionTone;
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

  const trailingZones = buildPhaseTrailingZones(
    props,
    colors,
    summary.phaseTotal,
    familyBadgeText,
    allUnavailable,
  );
  const contentZone = showBody
    ? v_flex()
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
        )
    : null;

  return accordion(t, {
    headerId: `phase-header-${phase.id}`,
    expanded: showBody,
    tone: colors.tone,
    surface: 'dense',
    indicator: allUnavailable ? 'none' : 'chevron',
    frame: box,
    headerHeight: PHASE_HEADER_H,
    tooltip: deadLetter ? 'Dead letters' : undefined,
    headerZone: div()
      .text_size(TEXT_SIZE.compact)
      .font_semibold()
      .text_color(colors.title)
      .truncate()
      .child(phase.label.toUpperCase()),
    trailingZones,
    contentZone,
    onToggle: (cx) => {
      const firstStation = stations[0];
      if (allUnavailable && firstStation !== undefined) {
        handlers.onSelectStation(factory.id, firstStation.id, cx);
        return;
      }
      handlers.onTogglePhase(phase.id, cx);
    },
  });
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
  const tone: AccordionTone =
    summary.selectedInPhase || focusedPhase
      ? 'cyan'
      : hasFamilyInPhase
        ? 'family'
        : allUnavailable
          ? 'muted'
          : deadLetter
            ? 'discrepancy'
            : decisionOrWait
              ? 'decision'
              : 'neutral';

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

  return { tone, title, total };
}

function buildPhaseTrailingZones(
  props: PhaseBlockProps,
  colors: PhaseColors,
  phaseTotal: number,
  familyBadgeText: string | null,
  allUnavailable: boolean,
): NativeElement[] {
  const { t, phase, focusedPhase, handlers } = props;
  const zones: NativeElement[] = [];

  if (familyBadgeText !== null) {
    zones.push(
      div()
        .px(SPACE.s5)
        .py(SPACE.s1)
        .bg(t.familyFill)
        .border(RULE.hairline)
        .border_color(t.familyHighlight)
        .text_size(TEXT_SIZE.tag)
        .font_semibold()
        .text_color(t.familyHighlight)
        .child(familyBadgeText),
    );
  }

  if (!allUnavailable) {
    zones.push(renderPhaseFocusButton(t, phase, focusedPhase, handlers.onFocusPhase));
  }

  zones.push(
    allUnavailable
      ? emptyState(t, { variant: 'inline', size: 'sm', tone: 'dim', title: 'Unavailable' })
      : div()
          .text_size(TEXT_SIZE.lead)
          .font_semibold()
          .text_color(colors.total)
          .child(String(phaseTotal)),
  );

  return zones;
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
