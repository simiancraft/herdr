import { HEADING_FONT } from '../../../../../lib/simian-herdr-ui/skins/tokens.ts';
import { overviewDifference } from '../../../model/factory/activity.ts';
/**
 * Positioned factory phase block combining the collapsible phase header,
 * active station rows, and compact empty-station strip via `accordion`.
 */

import { h_flex, v_flex } from 'gpui-base';
import type { Color, NativeElement } from 'gpui-kit';
import { div, svg } from 'gpui-kit';
import { ICONS } from '../../../model/assets.ts';
import { PHASE_HEADER_H, partitionPhaseStations } from '../../../model/factory/layout.ts';
import type { StationViewResult } from '../../../model/factory/station.ts';
import { stationView } from '../../../model/factory/station.ts';
import type { FamilySummary } from '../../../model/family.ts';
import { formatFamilyBadgeText } from '../../../model/family.ts';
import { formatPeoplePhase } from '../../../model/format/station.ts';
import type { DiagramBox } from '../../../model/geometry.ts';
import { hasShortCounts, stationGlyphLimit } from '../../../model/geometry.ts';
import type { FactoryIndex } from '../../../model/select/snapshot-index.ts';
import type { Factory, Phase, SelectionTarget, Station } from '../../../model/types.ts';
import type { AccordionTone } from '../../../ui/accordion.ts';
import { accordion } from '../../../ui/accordion.ts';
import { badge } from '../../../ui/badge.ts';
import { button } from '../../../ui/button.ts';
import { emptyState } from '../../../ui/empty.ts';
import type { UiTokens } from '../../../ui/tokens.ts';
import { ICON_SIZE, RULE, SPACE, TEXT_SIZE, textWidth } from '../../../ui/tokens.ts';
import type { FactoryViewHandlers } from '../types.ts';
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
  openDecisions: number;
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
    allUnavailable,
    focusedPhase,
    family !== null,
  );
  const familyBadgeText =
    family !== null
      ? formatFamilyBadgeText(summary.phaseHasParent, summary.phaseFamilyTotal)
      : null;
  const shortCounts = hasShortCounts(box.width);
  const showBody = !(collapsed || allUnavailable) && stations.length > 0;

  const trailingZones = buildPhaseTrailingZones(
    props,
    colors,
    summary,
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
              boxWidth: box.width,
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
    tooltip: deadLetter ? 'Dead letters' : shortCounts ? phase.label : undefined,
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

function summarizePhaseStations(
  props: PhaseBlockProps,
  selectedCardId: string | null,
): PhaseSummary {
  const { factory, fIdx, stations, box, selection, family } = props;
  const glyphLimit = stationGlyphLimit(box.width);
  let selectedInPhase = false;
  let phaseTotal = 0;
  let openDecisions = 0;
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
    if (st.role === 'decision')
      openDecisions += view.cards.filter((c) => c.trackerState === 'open').length;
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

  return {
    selectedInPhase,
    openDecisions,
    phaseTotal,
    phaseFamilyTotal,
    phaseHasParent,
    viewByStationId,
  };
}

function resolvePhaseColors(
  t: UiTokens,
  summary: PhaseSummary,
  deadLetter: boolean,
  allUnavailable: boolean,
  focusedPhase: boolean,
  familyActive: boolean,
): PhaseColors {
  const hasFamilyInPhase = familyActive && (summary.phaseFamilyTotal > 0 || summary.phaseHasParent);
  const tone: AccordionTone =
    summary.selectedInPhase || focusedPhase
      ? 'cyan'
      : hasFamilyInPhase
        ? 'gold'
        : allUnavailable
          ? 'muted'
          : deadLetter
            ? 'violet'
            : 'neutral';

  const title: Color = allUnavailable
    ? t.textDim
    : summary.selectedInPhase || focusedPhase
      ? t.cyan
      : deadLetter
        ? t.discrepancy
        : t.textMuted;

  const total: Color = summary.phaseTotal === 0 ? t.textDim : deadLetter ? t.discrepancy : t.text;

  return { tone, title, total };
}

function buildPhaseTrailingZones(
  props: PhaseBlockProps,
  colors: PhaseColors,
  { phaseTotal, openDecisions }: PhaseSummary,
  familyBadgeText: string | null,
  allUnavailable: boolean,
): NativeElement[] {
  const { t, phase } = props;
  const zones: NativeElement[] = [];

  if (familyBadgeText !== null) {
    zones.push(
      badge(t, {
        tone: 'gold',
        variant: 'subtle',
        size: 'tag',
        icon: ICONS.branch,
        label: familyBadgeText,
      }),
    );
  }

  const difference = overviewDifference(props.factory, phase.id, phaseTotal);
  const people = props.stations.some((s) => s.role === 'decision' || s.role === 'parked');
  const deciding = openDecisions > 0;
  const words = people ? formatPeoplePhase(phaseTotal, openDecisions) : String(phaseTotal);
  const total =
    people && hasShortCounts(props.box.width)
      ? formatPeoplePhase(phaseTotal, openDecisions, true)
      : words;
  const countSize = deciding ? TEXT_SIZE.body : TEXT_SIZE.lead;
  if (!allUnavailable) {
    const besideExits =
      textWidth(total, countSize) +
      (difference ? SPACE.s4 + ICON_SIZE.sm : 0) +
      (familyBadgeText === null ? 0 : FAMILY_BADGE_W + textWidth(familyBadgeText, TEXT_SIZE.tag));
    const wordFits =
      HEADER_W + textWidth(phase.label, TEXT_SIZE.compact) + besideExits <= props.box.width;
    zones.push(renderPhaseFocusButton(props, !wordFits));
  }
  const countColor = deciding ? t.decision : people ? t.text : colors.total;
  const count = h_flex()
    .items_center()
    .gap(SPACE.s4)
    .font_family(HEADING_FONT)
    .text_size(countSize)
    .font_semibold()
    .text_color(countColor)
    .child(total);
  const notes = [total === words ? null : words, difference].filter((note) => note !== null);
  if (notes.length > 0) count.tooltip(notes.join('. '));
  // The icon stands behind the number: it says that the tooltip explains it.
  if (difference)
    count.child(svg(ICONS.info).size(ICON_SIZE.sm).flex_none().text_color(countColor));
  zones.push(
    allUnavailable
      ? emptyState(t, { variant: 'inline', size: 'sm', tone: 'dim', title: 'Unavailable' })
      : count,
  );

  return zones;
}

const EXITS_WORD = 'Exits';
/** The button with its word, in the measures of a `mini` button with an icon. */
const EXITS_W =
  2 * (RULE.hairline + SPACE.s5) + ICON_SIZE.xs + SPACE.s4 + textWidth(EXITS_WORD, TEXT_SIZE.mini);
/** What a phase header takes beside its heading and its count: edges, chevron, gaps, and the button. */
const HEADER_W = 2 * (RULE.hairline + SPACE.s10) + ICON_SIZE.sm + 3 * SPACE.s6 + EXITS_W;
/** What the family badge takes beside its text, with the gap behind it. */
const FAMILY_BADGE_W = 2 * (RULE.hairline + SPACE.s5) + ICON_SIZE.sm + SPACE.s3 + SPACE.s6;

function renderPhaseFocusButton(
  { t, phase, focusedPhase, handlers }: PhaseBlockProps,
  iconOnly: boolean,
): NativeElement {
  return button(t, {
    variant: 'compact',
    id: `phase-focus-${phase.id}`,
    icon: ICONS.exits,
    iconOnly,
    label: EXITS_WORD,
    tone: 'panel-dim',
    size: 'mini',
    layout: 'intrinsic',
    selected: focusedPhase,
    stopMouseDown: true,
    tooltip: focusedPhase
      ? 'Clear phase route focus (Esc)'
      : `Show all outgoing routes from ${phase.label}`,
    onClick: (cx) => handlers.onFocusPhase(phase.id, cx),
  });
}
