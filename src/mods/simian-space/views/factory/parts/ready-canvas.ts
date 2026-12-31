import { HEADING_FONT } from '../../../../../lib/simian-herdr-ui/skins/tokens.ts';
/**
 * Hydrated factory canvas composition: header toolbar, pause/family/cache banners,
 * narrow branch tabs, routed or stacked diagram, unclassified tray, and legend footer.
 */

import { h_flex, v_flex } from 'gpui-base';
import type { NativeElement } from 'gpui-kit';
import { div } from 'gpui-kit';
import { estimatePhaseBlockHeight } from '../../../model/factory/layout.ts';
import type { DiagramEdge } from '../../../model/factory/routes.ts';
import { orderedDiagramPhases, selectDiagramEdges } from '../../../model/factory/routes.ts';
import { factoryTotals } from '../../../model/factory/totals.ts';
import { formatFamilyBannerText, isCompactFamilyBanner } from '../../../model/family.ts';
import { formatCountNoun } from '../../../model/format/grammar.ts';
import { formatPauseBanner } from '../../../model/format/station.ts';
import { formatAgeAgo } from '../../../model/format/time.ts';
import type { DiagramBlock } from '../../../model/geometry.ts';
import {
  computeDiagramWidth,
  isNarrowDiagram,
  layoutFactoryDiagram,
} from '../../../model/geometry.ts';
import type { FactoryIndex } from '../../../model/select/snapshot-index.ts';
import type { Card, Factory, Phase, Station } from '../../../model/types.ts';
import { accordion } from '../../../ui/accordion.ts';
import { alert } from '../../../ui/alert.ts';
import { button } from '../../../ui/button.ts';
import type { UiTokens } from '../../../ui/tokens.ts';
import { SPACE, TEXT_SIZE } from '../../../ui/tokens.ts';
import { factoryWorkspaceLayout } from '../layout.ts';
import { renderPhaseBlock } from '../stations/phase-block.ts';
import { renderUnclassifiedTray } from '../stations/unclassified-tray.ts';
import type { FactoryViewProps } from '../types.ts';
import { renderBranchTabs } from './branch-tabs.ts';
import { renderDiagramConnectors } from './connectors.ts';
import { renderFactoryLegendBar } from './legend.ts';
import { previewHeader, previewPhase } from './preview.ts';

/** Renders the complete ready factory workspace across wide routed and narrow stacked widths. */
export function renderReadyFactory(
  props: FactoryViewProps,
  factory: Factory,
  fetchedAtMs: number,
  statusBannerZone: NativeElement | null,
  preview = false,
): NativeElement {
  const { t, index, selection, focusedPhaseId, narrowBranch, family, canvasWidth, handlers } =
    props;
  const fIdx = preview ? undefined : index.factoryIndexById.get(factory.id);
  const unavailable = factory.stations.filter((s) => s.presence === 'blueprint-only');
  const phases = orderedDiagramPhases(factory);
  const phaseById = new Map<string, Phase>(phases.map((phase) => [phase.id, phase]));
  const stationById: ReadonlyMap<string, Station> =
    fIdx?.stationById ?? new Map<string, Station>(factory.stations.map((st) => [st.id, st]));
  const stationsByPhaseId = groupStationsByPhase(phases, stationById);

  const focusStationId =
    selection.kind === 'station'
      ? selection.stationId
      : selection.kind === 'card'
        ? selection.fromStationId
        : null;
  const focusStation = focusStationId !== null ? (stationById.get(focusStationId) ?? null) : null;
  const activeFocusedPhase =
    focusStationId === null && focusedPhaseId !== null
      ? (phaseById.get(focusedPhaseId) ?? null)
      : null;

  const diagramWidth = computeDiagramWidth(canvasWidth);
  const isNarrow = isNarrowDiagram(diagramWidth);
  const diagramZone = buildDiagramZone({
    preview,
    props,
    factory,
    fIdx,
    phases: phases.filter((p) => (stationsByPhaseId.get(p.id)?.length ?? 0) > 0),
    phaseById,
    stationsByPhaseId,
    focusStationId,
    activeFocusedPhase,
    diagramWidth,
    isNarrow,
  });

  const familyCardIds: ReadonlySet<string> | null =
    family !== null ? family.memberIssueIdSet : null;
  const unclassifiedCards: readonly Card[] = fIdx?.unclassifiedCards ?? [];
  const selectedCardId = selection.kind === 'card' ? selection.cardId : null;
  const unclassifiedSelected =
    (selection.kind === 'unclassified' && selection.factoryId === factory.id) ||
    (selection.kind === 'station' &&
      selection.factoryId === factory.id &&
      selection.stationId === 'UNCLASSIFIED');

  return factoryWorkspaceLayout({
    scrollHandle: props.scrollHandle ?? null,
    pauseBannerZone: renderPauseBanner(t, factory),
    statusBannerZone,
    cacheNoticeZone: renderCacheNotice(t, props.cacheNotice ?? null),
    headerZone: flowHeader(
      props,
      factory,
      preview
        ? previewHeader(props, factory)
        : renderReadyHeader(props, factory, fetchedAtMs, focusStation, activeFocusedPhase),
      preview
        ? Math.max(
            0,
            (factory.summary?.line?.total ?? 0) -
              factory.stations.reduce((n, s) => n + (s.previewCount ?? 0), 0),
          )
        : unclassifiedCards.length,
      preview,
    ),
    familyBannerZone: renderFamilyBanner(props, factory, fIdx),
    branchTabsZone:
      isNarrow && (!preview || factory.stations.length > 0)
        ? renderBranchTabs(t, factory, family, narrowBranch, handlers.onSelectBranch)
        : null,
    diagramZone:
      !preview && unavailable.length
        ? v_flex()
            .w_full()
            .gap(SPACE.s8)
            .child(diagramZone)
            .child(unavailableStations(props, factory, unavailable))
        : diagramZone,
    unclassifiedZone:
      unclassifiedCards.length > 0
        ? renderUnclassifiedTray(t, factory, unclassifiedCards, {
            selected: unclassifiedSelected,
            selectedCardId,
            familyCardIds,
            ambiguousNumbers: fIdx?.ambiguousNumbers,
            handlers,
          })
        : null,
    legendZone: preview ? div() : renderFactoryLegendBar(t, factory),
  });
}

function groupStationsByPhase(
  phases: readonly Phase[],
  stationById: ReadonlyMap<string, Station>,
): ReadonlyMap<string, readonly Station[]> {
  const byPhase = new Map<string, readonly Station[]>();
  for (const phase of phases) {
    const ordered: Station[] = [];
    for (const stationId of phase.stationIds) {
      const station = stationById.get(stationId);
      if (station !== undefined && station.presence !== 'blueprint-only') {
        ordered.push(station);
      }
    }
    byPhase.set(phase.id, ordered);
  }
  return byPhase;
}

interface DiagramBuildInput {
  preview: boolean;
  props: FactoryViewProps;
  factory: Factory;
  fIdx: FactoryIndex | undefined;
  phases: readonly Phase[];
  phaseById: ReadonlyMap<string, Phase>;
  stationsByPhaseId: ReadonlyMap<string, readonly Station[]>;
  focusStationId: string | null;
  activeFocusedPhase: Phase | null;
  diagramWidth: number;
  isNarrow: boolean;
}

function buildDiagramZone(input: DiagramBuildInput): NativeElement {
  const {
    props,
    factory,
    fIdx,
    phases,
    phaseById,
    stationsByPhaseId,
    focusStationId,
    activeFocusedPhase,
    diagramWidth,
    isNarrow,
  } = input;
  const { t, selection, collapsedPhases, narrowBranch, family, nowMs, handlers } = props;

  const edges = selectDiagramEdges(
    factory,
    focusStationId !== null
      ? { focusStationId }
      : activeFocusedPhase !== null
        ? { focusPhaseId: activeFocusedPhase.id }
        : undefined,
  );
  const edgeByKey = new Map<string, DiagramEdge>(edges.map((e) => [`${e.from}->${e.to}`, e]));
  const blocks: DiagramBlock[] = phases.map((phase) => {
    const stations = stationsByPhaseId.get(phase.id) ?? [];
    return {
      id: phase.id,
      column: phase.column,
      height: estimatePhaseBlockHeight(stations, fIdx?.cardsByStation, {
        collapsed: collapsedPhases.has(phase.id),
        selection,
        family,
      }),
    };
  });

  const diagram = layoutFactoryDiagram(
    blocks,
    diagramWidth,
    edges,
    isNarrow ? narrowBranch : undefined,
  );
  const connectorLayers = renderDiagramConnectors(
    t,
    diagram.routes,
    edgeByKey,
    phaseById,
    focusStationId !== null || activeFocusedPhase !== null,
  );
  const familyCardIds: ReadonlySet<string> | null =
    family !== null ? family.memberIssueIdSet : null;

  const visiblePhaseBlocks: NativeElement[] = [];
  for (const phase of phases) {
    const box = diagram.boxes.get(phase.id);
    if (box === undefined) continue;
    const stations = stationsByPhaseId.get(phase.id) ?? [];
    visiblePhaseBlocks.push(
      input.preview
        ? previewPhase(t, phase, stations, box, collapsedPhases.has(phase.id))
        : renderPhaseBlock({
            t,
            factory,
            fIdx,
            phase,
            stations,
            box,
            collapsed: collapsedPhases.has(phase.id),
            focusedPhase: activeFocusedPhase?.id === phase.id,
            selection,
            family,
            familyCardIds,
            nowMs,
            handlers,
          }),
    );
  }

  return div()
    .relative()
    .w(diagram.width)
    .h(diagram.height)
    .flex_none()
    .children([...connectorLayers, ...visiblePhaseBlocks]);
}

function renderPauseBanner(t: UiTokens, factory: Factory): NativeElement | null {
  if (factory.lineState !== 'paused') return null;
  return alert(t, {
    tone: 'slate',
    variant: 'card',
    titleZone: div()
      .text_size(TEXT_SIZE.bodyLg)
      .font_semibold()
      .text_color(t.paused)
      .child(formatPauseBanner(factory.pauseReason)),
    actionZone: div()
      .text_size(TEXT_SIZE.compact)
      .text_color(t.textMuted)
      .child('Recorded station placements preserved'),
  });
}

function renderReadyHeader(
  props: FactoryViewProps,
  factory: Factory,
  fetchedAtMs: number,
  focusStation: Station | null,
  activeFocusedPhase: Phase | null,
): NativeElement {
  const { t, nowMs } = props;
  const totals = factoryTotals(factory);
  const refreshedAge = formatAgeAgo(fetchedAtMs, nowMs) ?? 'Unknown';
  const boardUpdatedAge = formatAgeAgo(factory.boardUpdatedAtMs, nowMs) ?? 'Unknown';

  return h_flex()
    .w_full()
    .flex_wrap()
    .items_center()
    .justify_between()
    .gap(SPACE.s10)
    .pb(SPACE.s4)
    .child(
      h_flex()
        .flex_wrap()
        .items_center()
        .gap(SPACE.s12)
        .child(
          div()
            .font_family(HEADING_FONT)
            .text_size(TEXT_SIZE.title)
            .font_semibold()
            .text_color(t.text)
            .child('Production flow'),
        )
        .child(
          div()
            .text_size(TEXT_SIZE.body)
            .font_medium()
            .text_color(t.cyanMuted)
            .child(formatCountNoun(totals.totalCards, 'card', 'cards')),
        )
        .when(totals.boardOnlyCards > 0, (el) =>
          el.child(
            div()
              .text_size(TEXT_SIZE.body)
              .font_medium()
              .text_color(t.textMuted)
              .tooltip(
                'Cards in board-only statuses outside the blueprint; no role or discrepancy checks applied.',
              )
              .child(`${totals.boardOnlyCards} in board-only statuses`),
          ),
        )
        .when(totals.discrepancyCount > 0, (el) =>
          el.child(
            div()
              .text_size(TEXT_SIZE.body)
              .font_medium()
              .text_color(t.discrepancy)
              .child(formatCountNoun(totals.discrepancyCount, 'discrepancy', 'discrepancies')),
          ),
        )
        .child(
          div()
            .text_size(TEXT_SIZE.compact)
            .text_color(t.textDim)
            .child(`Refreshed ${refreshedAge}`),
        )
        .child(
          div()
            .text_size(TEXT_SIZE.compact)
            .text_color(t.textDim)
            .child(`Board updated ${boardUpdatedAge}`),
        ),
    )
    .child(renderHeaderToolbar(props, focusStation, activeFocusedPhase));
}

function renderHeaderToolbar(
  props: FactoryViewProps,
  focusStation: Station | null,
  activeFocusedPhase: Phase | null,
): NativeElement {
  const { t, handlers } = props;
  return h_flex()
    .flex_wrap()
    .items_center()
    .gap(SPACE.s8)
    .child(
      div()
        .text_size(TEXT_SIZE.compact)
        .text_color(focusStation !== null || activeFocusedPhase !== null ? t.cyanMuted : t.textDim)
        .child(
          focusStation !== null
            ? `Exits from ${focusStation.code} · ${focusStation.label}`
            : activeFocusedPhase !== null
              ? `Exits from ${activeFocusedPhase.label} phase`
              : 'Selected routes · Inspect a station for all exits',
        ),
    )
    .when(props.boardConfigControls !== null || props.registered === true, (el) => {
      const loading = props.boardConfigControls?.savingOrLoading === true;
      return el
        .child(
          button(t, {
            variant: 'compact',
            id: 'factory-header-refresh',
            label: loading ? 'Refreshing...' : 'Refresh',
            tone: 'quiet',
            size: 'sm',
            disabled: loading,
            onClick: (cx) => handlers.onRefreshBoard(cx),
          }),
        )
        .when(!props.registered, (zone) =>
          zone.child(
            button(t, {
              variant: 'compact',
              id: 'factory-header-config',
              label: 'Board',
              tone: 'quiet',
              size: 'sm',
              onClick: (cx) => handlers.onOpenBoardConfig(cx),
            }),
          ),
        );
    });
}

function renderFamilyBanner(
  props: FactoryViewProps,
  factory: Factory,
  fIdx: FactoryIndex | undefined,
): NativeElement | null {
  const { t, family, canvasWidth, handlers } = props;
  if (family === null) return null;

  const compactFamilyBanner = isCompactFamilyBanner(canvasWidth);
  const fullFamilyBannerText = formatFamilyBannerText(
    family,
    factory.repository,
    fIdx?.ambiguousNumbers,
    false,
  );
  const familyBannerText = compactFamilyBanner
    ? formatFamilyBannerText(family, factory.repository, fIdx?.ambiguousNumbers, true)
    : fullFamilyBannerText;

  return alert(t, {
    tone: 'gold',
    variant: 'card',
    titleZone: div()
      .min_w(SPACE.s0)
      .text_size(TEXT_SIZE.bodyLg)
      .font_semibold()
      .text_color(t.familyHighlight)
      .truncate()
      .when(compactFamilyBanner, (el) => el.tooltip(fullFamilyBannerText))
      .child(familyBannerText),
    actionZone: button(t, {
      variant: 'compact',
      id: 'clear-family-filter',
      label: 'Clear family',
      tone: 'gold',
      size: 'md',
      onClick: (cx) => handlers.onClearFamily(cx),
    }),
  });
}

function renderCacheNotice(t: UiTokens, cacheNoticeText: string | null): NativeElement | null {
  if (cacheNoticeText === null) return null;
  return alert(t, {
    id: 'factory-cache-notice',
    tone: 'slate',
    variant: 'card',
    contentZone: div()
      .w_full()
      .min_w(SPACE.s0)
      .whitespace_normal()
      .text_size(TEXT_SIZE.body)
      .text_color(t.textMuted)
      .child(cacheNoticeText),
  });
}

function flowHeader(
  props: FactoryViewProps,
  factory: Factory,
  header: NativeElement,
  missing: number,
  preview: boolean,
) {
  const { t, handlers } = props;
  // Keep the same header and unmatched-card space when the read finishes.
  const phases = Object.entries(factory.summary?.phases ?? {});
  if (factory.summary)
    header.min_h(props.canvasWidth >= 940 ? 32 : props.canvasWidth >= 620 ? 62 : 96);
  const group = v_flex().w_full().gap(SPACE.s5).child(header);
  if (phases.length > 0)
    group.child(
      div()
        .text_size(TEXT_SIZE.body)
        .text_color(t.textMuted)
        .whitespace_normal()
        .child(`Open by phase · ${phases.map(([name, n]) => `${name} ${n}`).join(' · ')}`),
    );
  group.child(
    div()
      .text_size(TEXT_SIZE.body)
      .text_color(t.textMuted)
      .whitespace_normal()
      .child('Overview uses phase. Stations use board status.'),
  );
  if (missing)
    group.child(
      alert(t, {
        variant: 'strip',
        tone: 'amber',
        titleZone: div()
          .text_color(t.text)
          .text_size(TEXT_SIZE.body)
          .whitespace_normal()
          .child(
            missing === 1
              ? '1 card has no matching station'
              : `${missing} cards have no matching station`,
          ),
        actionZone: button(t, {
          id: 'top-unclassified-jump',
          disabled: preview,
          label: 'Inspect',
          variant: 'compact',
          onClick: (cx) => handlers.onSelectUnclassified(factory.id, cx),
        }),
      }),
    );
  return group;
}

function unavailableStations(
  props: FactoryViewProps,
  factory: Factory,
  stations: readonly Station[],
) {
  const { t } = props;
  const expanded = props.unavailableFor === factory.id;
  const rows = h_flex().w_full().p(SPACE.s8).gap(SPACE.s6).flex_wrap();
  if (expanded)
    for (const station of stations)
      rows.child(
        button(t, {
          id: `station-${station.id}`,
          variant: 'compact',
          label: `${station.code} · ${station.label}`,
          tooltip: 'Unavailable on this board',
          onClick: (cx) => props.handlers.onSelectStation(factory.id, station.id, cx),
        }),
      );
  return accordion(t, {
    headerId: 'unavailable-stations',
    expanded,
    tone: 'muted',
    onToggle: (cx) => props.toggleUnavailable?.(factory.id, cx),
    headerZone: div().text_color(t.textMuted).child(`Unavailable stations (${stations.length})`),
    contentZone: expanded ? rows : null,
  });
}
