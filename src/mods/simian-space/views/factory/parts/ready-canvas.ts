/**
 * Hydrated factory canvas composition: header toolbar, pause/family/cache banners,
 * narrow branch tabs, routed or stacked diagram, unclassified tray, and legend footer.
 */

import { h_flex } from 'gpui-base';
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
import type { UiTokens } from '../../../ui/tokens.ts';
import { RULE, SPACE, TEXT_SIZE } from '../../../ui/tokens.ts';
import type { FactoryViewProps } from '../layout.ts';
import { factoryWorkspaceLayout } from '../layout.ts';
import { renderPhaseBlock } from '../stations/phase-block.ts';
import { renderUnclassifiedTray } from '../stations/unclassified-tray.ts';
import { renderBranchTabs } from './branch-tabs.ts';
import { renderDiagramConnectors } from './connectors.ts';
import { renderFactoryLegendBar } from './legend.ts';

/** Renders the complete ready factory workspace across wide routed and narrow stacked widths. */
export function renderReadyFactory(
  props: FactoryViewProps,
  factory: Factory,
  fetchedAtMs: number,
  statusBannerZone: NativeElement | null,
): NativeElement {
  const { t, index, selection, focusedPhaseId, narrowBranch, family, canvasWidth, handlers } =
    props;
  const fIdx = index.factoryIndexById.get(factory.id);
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
    headerZone: renderReadyHeader(props, factory, fetchedAtMs, focusStation, activeFocusedPhase),
    familyBannerZone: renderFamilyBanner(props, factory, fIdx),
    branchTabsZone: isNarrow
      ? renderBranchTabs(t, factory, family, narrowBranch, handlers.onSelectBranch)
      : null,
    diagramZone,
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
    legendZone: renderFactoryLegendBar(t, factory),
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
      if (station !== undefined) {
        ordered.push(station);
      }
    }
    byPhase.set(phase.id, ordered);
  }
  return byPhase;
}

interface DiagramBuildInput {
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
      renderPhaseBlock({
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
  return h_flex()
    .w_full()
    .px(SPACE.s12)
    .py(SPACE.s8)
    .bg(t.pausedFill)
    .border(RULE.hairline)
    .border_color(t.paused)
    .items_center()
    .justify_between()
    .gap(SPACE.s10)
    .child(
      div()
        .text_size(TEXT_SIZE.bodyLg)
        .font_semibold()
        .text_color(t.paused)
        .child(formatPauseBanner(factory.pauseReason)),
    )
    .child(
      div()
        .text_size(TEXT_SIZE.compact)
        .text_color(t.textMuted)
        .child('Recorded station placements preserved'),
    );
}

function renderReadyHeader(
  props: FactoryViewProps,
  factory: Factory,
  fetchedAtMs: number,
  focusStation: Station | null,
  activeFocusedPhase: Phase | null,
): NativeElement {
  const { t, nowMs, handlers } = props;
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
        .when(totals.unclassifiedCount > 0, (el) =>
          el.child(
            div()
              .id('top-unclassified-jump')
              .text_size(TEXT_SIZE.body)
              .font_medium()
              .text_color(t.discrepancy)
              .cursor_pointer()
              .hover((s) => s.text_color(t.text))
              .on_click((_e, cx) => {
                cx.stop_propagation();
                handlers.onSelectUnclassified(factory.id, cx);
              })
              .child(`${totals.unclassifiedCount} unclassified`),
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
    .when(props.boardConfigControls !== null, (el) => {
      const loading = props.boardConfigControls?.savingOrLoading === true;
      return el
        .child(
          div()
            .id('factory-header-refresh')
            .px(SPACE.s8)
            .py(SPACE.s3)
            .bg(t.panelBg)
            .border(RULE.hairline)
            .border_color(t.hairline)
            .text_size(TEXT_SIZE.caption)
            .text_color(loading ? t.textDim : t.textMuted)
            .when(!loading, (btn) =>
              btn
                .cursor_pointer()
                .hover((s) => s.border_color(t.borderStrong).bg(t.hoverBg).text_color(t.text))
                .on_click((_e, cx) => {
                  cx.stop_propagation();
                  handlers.onRefreshBoard(cx);
                }),
            )
            .child(loading ? 'Refreshing...' : 'Refresh'),
        )
        .child(
          div()
            .id('factory-header-config')
            .px(SPACE.s8)
            .py(SPACE.s3)
            .bg(t.panelBg)
            .border(RULE.hairline)
            .border_color(t.hairline)
            .text_size(TEXT_SIZE.caption)
            .text_color(t.textMuted)
            .cursor_pointer()
            .hover((s) => s.border_color(t.borderStrong).bg(t.hoverBg).text_color(t.text))
            .on_click((_e, cx) => {
              cx.stop_propagation();
              handlers.onOpenBoardConfig(cx);
            })
            .child('Board'),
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

  return h_flex()
    .w_full()
    .px(SPACE.s12)
    .py(SPACE.s7)
    .bg(t.familyFill)
    .border(RULE.hairline)
    .border_color(t.familyHighlight)
    .items_center()
    .justify_between()
    .gap(SPACE.s10)
    .child(
      div()
        .min_w(SPACE.s0)
        .text_size(TEXT_SIZE.bodyLg)
        .font_semibold()
        .text_color(t.familyHighlight)
        .truncate()
        .when(compactFamilyBanner, (el) => el.tooltip(fullFamilyBannerText))
        .child(familyBannerText),
    )
    .child(
      div()
        .id('clear-family-filter')
        .flex_none()
        .px(SPACE.s8)
        .py(SPACE.s3)
        .bg(t.panelDenseBg)
        .border(RULE.hairline)
        .border_color(t.familyHighlight)
        .text_size(TEXT_SIZE.compact)
        .text_color(t.text)
        .cursor_pointer()
        .hover((s) => s.bg(t.hoverBg))
        .on_click((_e, cx) => {
          cx.stop_propagation();
          handlers.onClearFamily(cx);
        })
        .child('Clear family'),
    );
}

function renderCacheNotice(t: UiTokens, cacheNoticeText: string | null): NativeElement | null {
  if (cacheNoticeText === null) return null;
  return div()
    .id('factory-cache-notice')
    .w_full()
    .min_w(SPACE.s0)
    .px(SPACE.s12)
    .py(SPACE.s6)
    .bg(t.pausedFill)
    .border(RULE.hairline)
    .border_color(t.paused)
    .whitespace_normal()
    .text_size(TEXT_SIZE.body)
    .text_color(t.textMuted)
    .child(cacheNoticeText);
}
