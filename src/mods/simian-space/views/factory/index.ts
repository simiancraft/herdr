import { h_flex, v_flex } from 'gpui-base';
import type { Color, NativeElement } from 'gpui-kit';
import { div } from 'gpui-kit';
import {
  estimateConfigNoticeHeight,
  estimatePhaseBlockHeight,
} from '../../model/factory/layout.ts';
import type { DiagramEdge } from '../../model/factory/routes.ts';
import { orderedDiagramPhases, selectDiagramEdges } from '../../model/factory/routes.ts';
import { factoryTotals, summarizeNarrowBranches } from '../../model/factory/totals.ts';
import { formatFamilyBannerText, isCompactFamilyBanner } from '../../model/family.ts';
import { formatCountNoun } from '../../model/format/grammar.ts';
import { formatPauseBanner } from '../../model/format/station.ts';
import { formatAgeAgo } from '../../model/format/time.ts';
import type { DiagramBlock } from '../../model/geometry.ts';
import {
  computeDiagramWidth,
  isNarrowDiagram,
  layoutFactoryDiagram,
} from '../../model/geometry.ts';
import { FACTORY_KIND_ORDER, ISSUE_KIND_PRESENTATION } from '../../model/presentation.ts';
import type { Card, Factory, Phase, Station } from '../../model/types.ts';
import { actionButton } from '../../ui/action-button.ts';
import { separator } from '../../ui/separator.ts';
import { toggleChip } from '../../ui/toggle-chip.ts';
import { toneColor, type UiTokens } from '../../ui/tokens.ts';
import { renderUnclassifiedTray } from './card.ts';
import { renderBoardConfigForm } from './config.ts';
import { renderDiagramConnectors } from './connectors.ts';
import type { FactoryViewProps } from './layout.ts';
import { factoryStateCardLayout, factoryWorkspaceLayout } from './layout.ts';
import { renderPhaseBlock } from './station.ts';

function renderLegendSwatch(color: Color, label: string): NativeElement {
  return h_flex()
    .items_center()
    .gap(4)
    .child(div().w(7).h(7).rounded(2).flex_none().bg(color))
    .child(div().text_size(11).text_color(color).child(label));
}

function renderFactoryLegend(t: UiTokens): NativeElement {
  return h_flex()
    .flex_wrap()
    .items_center()
    .gap(10)
    .children(
      FACTORY_KIND_ORDER.map((kind) => {
        const meta = ISSUE_KIND_PRESENTATION[kind];
        return h_flex()
          .items_center()
          .gap(3)
          .child(div().text_size(11).text_color(toneColor(t, meta.tone)).child(meta.glyph))
          .child(div().text_size(11).text_color(t.textDim).child(meta.label.toLowerCase()));
      }),
    )
    .child(
      h_flex()
        .items_center()
        .gap(3)
        .child(div().text_size(11).text_color(t.link).child('⑂'))
        .child(div().text_size(11).text_color(t.textDim).child('parent')),
    )
    .child(renderLegendSwatch(t.cardFlag, 'decision or dead letter'))
    .child(renderLegendSwatch(t.discrepancy, 'discrepancy'));
}

export function renderFactoryCanvas(props: FactoryViewProps): NativeElement {
  const configNotice = props.configNotice ?? null;
  const noticeHeight = estimateConfigNoticeHeight(configNotice, props.canvasWidth);
  const effectiveCanvasHeight = Math.max(0, props.canvasHeight - noticeHeight);
  const stateBody = renderFactoryStateBody(props, effectiveCanvasHeight);

  if (configNotice === null || configNotice.trim().length === 0) {
    return stateBody;
  }

  const { t } = props;
  return v_flex()
    .size_full()
    .min_h(0)
    .child(
      div()
        .id('factory-config-notice')
        .w_full()
        .flex_none()
        .px(16)
        .py(8)
        .bg(t.errorFill)
        .border_b(1)
        .border_color(t.error)
        .whitespace_normal()
        .text_size(12)
        .text_color(t.error)
        .child(configNotice),
    )
    .child(v_flex().w_full().flex_1().min_h(0).child(stateBody));
}

function renderFactoryStateBody(props: FactoryViewProps, canvasHeight: number): NativeElement {
  const { t, loadState, boardConfigControls, nowMs, handlers } = props;

  if (boardConfigControls?.editing) {
    return renderBoardConfigForm(t, boardConfigControls, handlers, canvasHeight);
  }

  switch (loadState.kind) {
    case 'never-loaded':
      return boardConfigControls !== null
        ? renderBoardConfigForm(t, boardConfigControls, handlers, canvasHeight)
        : factoryStateCardLayout(
            t,
            renderStateMessage(
              t,
              'No factory board configured',
              'No factory board is set for this workspace.',
            ),
            canvasHeight,
          );

    case 'loading': {
      if (loadState.previous !== null) {
        const statusBanner = h_flex()
          .w_full()
          .px(12)
          .py(6)
          .bg(t.cyanFill)
          .border(1)
          .border_color(t.cyan)
          .items_center()
          .justify_between()
          .child(div().text_size(12).font_medium().text_color(t.cyan).child('Refreshing board…'));
        return renderReadyFactory(
          props,
          loadState.previous.factory,
          loadState.previous.fetchedAtMs,
          statusBanner,
        );
      }
      return factoryStateCardLayout(
        t,
        v_flex()
          .w_full()
          .min_w(0)
          .gap(12)
          .child(
            renderStateMessage(
              t,
              'Loading factory board...',
              'Fetching GitHub Projects v2 board columns and items.',
            ),
          )
          .when(boardConfigControls !== null, (el) =>
            el.child(
              h_flex()
                .w_full()
                .gap(8)
                .child(
                  actionButton(t, {
                    id: 'factory-loading-config',
                    label: 'Board settings',
                    onClick: (cx) => handlers.onOpenBoardConfig(cx),
                  }),
                ),
            ),
          ),
        canvasHeight,
      );
    }

    case 'failed':
      return factoryStateCardLayout(
        t,
        v_flex()
          .w_full()
          .min_w(0)
          .gap(12)
          .child(renderStateMessage(t, 'Could not load factory board', loadState.failure, 'error'))
          .when(boardConfigControls !== null, (el) =>
            el.child(
              h_flex()
                .w_full()
                .gap(8)
                .child(
                  actionButton(t, {
                    id: 'factory-failed-retry',
                    label: 'Retry',
                    active: true,
                    disabled: boardConfigControls?.savingOrLoading === true,
                    onClick: (cx) => handlers.onRefreshBoard(cx),
                  }),
                )
                .child(
                  actionButton(t, {
                    id: 'factory-failed-config',
                    label: 'Board settings',
                    onClick: (cx) => handlers.onOpenBoardConfig(cx),
                  }),
                ),
            ),
          ),
        canvasHeight,
      );

    case 'stale': {
      const snapshotAge = formatAgeAgo(loadState.current.fetchedAtMs, nowMs) ?? 'Unknown';
      const staleBanner = v_flex()
        .w_full()
        .min_w(0)
        .px(12)
        .py(8)
        .gap(6)
        .bg(t.errorFill)
        .border(1)
        .border_color(t.error)
        .child(
          div()
            .w_full()
            .min_w(0)
            .whitespace_normal()
            .text_size(12)
            .font_medium()
            .text_color(t.error)
            .tooltip(loadState.failure)
            .child(`Refresh failed: ${loadState.failure}`),
        )
        .child(
          h_flex()
            .w_full()
            .flex_wrap()
            .items_center()
            .justify_between()
            .gap(8)
            .child(
              div()
                .min_w(0)
                .whitespace_normal()
                .text_size(11.5)
                .text_color(t.textMuted)
                .child(`Showing last complete snapshot (${snapshotAge})`),
            )
            .when(boardConfigControls !== null, (el) =>
              el.child(
                h_flex()
                  .gap(6)
                  .flex_none()
                  .child(
                    div()
                      .id('factory-stale-retry')
                      .px(8)
                      .py(3)
                      .bg(t.panelDenseBg)
                      .border(1)
                      .border_color(t.error)
                      .text_size(11.5)
                      .font_medium()
                      .text_color(t.text)
                      .cursor_pointer()
                      .hover((s) => s.bg(t.hoverBg))
                      .on_click((_e, cx) => {
                        cx.stop_propagation();
                        handlers.onRefreshBoard(cx);
                      })
                      .child('Retry'),
                  )
                  .child(
                    div()
                      .id('factory-stale-config')
                      .px(8)
                      .py(3)
                      .bg(t.panelDenseBg)
                      .border(1)
                      .border_color(t.hairline)
                      .text_size(11.5)
                      .text_color(t.textMuted)
                      .cursor_pointer()
                      .hover((s) => s.bg(t.hoverBg).text_color(t.text))
                      .on_click((_e, cx) => {
                        cx.stop_propagation();
                        handlers.onOpenBoardConfig(cx);
                      })
                      .child('Board settings'),
                  ),
              ),
            ),
        );
      return renderReadyFactory(
        props,
        loadState.current.factory,
        loadState.current.fetchedAtMs,
        staleBanner,
      );
    }

    case 'ready': {
      const { factory, fetchedAtMs } = loadState.current;
      if (factory.stations.length === 0 && factory.cards.length === 0) {
        const refreshedAgo = formatAgeAgo(fetchedAtMs, nowMs) ?? 'Unknown';
        return factoryStateCardLayout(
          t,
          v_flex()
            .w_full()
            .min_w(0)
            .gap(12)
            .child(
              renderStateMessage(
                t,
                'Board is empty',
                `${factory.name} · Refreshed ${refreshedAgo}. No statuses or items were returned by the board.`,
              ),
            )
            .when(boardConfigControls !== null, (el) =>
              el.child(
                h_flex()
                  .w_full()
                  .gap(8)
                  .child(
                    actionButton(t, {
                      id: 'factory-empty-refresh',
                      label: 'Refresh',
                      active: true,
                      disabled: boardConfigControls?.savingOrLoading === true,
                      onClick: (cx) => handlers.onRefreshBoard(cx),
                    }),
                  )
                  .child(
                    actionButton(t, {
                      id: 'factory-empty-config',
                      label: 'Board settings',
                      onClick: (cx) => handlers.onOpenBoardConfig(cx),
                    }),
                  ),
              ),
            ),
          canvasHeight,
        );
      }
      return renderReadyFactory(props, factory, fetchedAtMs, null);
    }
  }
}

function renderStateMessage(
  t: UiTokens,
  title: string,
  detail: string,
  tone: 'neutral' | 'error' = 'neutral',
): NativeElement {
  return v_flex()
    .w_full()
    .min_w(0)
    .gap(8)
    .child(
      div()
        .text_size(17)
        .font_semibold()
        .text_color(tone === 'error' ? t.error : t.text)
        .child(title),
    )
    .child(
      div()
        .w_full()
        .min_w(0)
        .whitespace_normal()
        .text_size(13)
        .text_color(t.textMuted)
        .child(detail),
    );
}

function renderReadyFactory(
  props: FactoryViewProps,
  factory: Factory,
  fetchedAtMs: number,
  statusBannerZone: NativeElement | null,
): NativeElement {
  const {
    t,
    index,
    selection,
    collapsedPhases,
    focusedPhaseId,
    narrowBranch,
    family,
    canvasWidth,
    nowMs,
    handlers,
  } = props;

  const fIdx = index.factoryIndexById.get(factory.id);
  const totals = factoryTotals(factory);
  const phases = orderedDiagramPhases(factory);
  const phaseById = new Map<string, Phase>(phases.map((phase) => [phase.id, phase]));

  const stationById: ReadonlyMap<string, Station> =
    fIdx?.stationById ?? new Map<string, Station>(factory.stations.map((st) => [st.id, st]));

  const stationsByPhaseId = new Map<string, readonly Station[]>();
  for (const phase of phases) {
    const ordered: Station[] = [];
    for (const stationId of phase.stationIds) {
      const station = stationById.get(stationId);
      if (station !== undefined) {
        ordered.push(station);
      }
    }
    stationsByPhaseId.set(phase.id, ordered);
  }

  const familyCardIds: ReadonlySet<string> | null =
    family !== null ? family.memberIssueIdSet : null;

  const unclassifiedCards: readonly Card[] = fIdx?.unclassifiedCards ?? [];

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

  const diagramWidth = computeDiagramWidth(canvasWidth);
  const isNarrow = isNarrowDiagram(diagramWidth);
  const diagram = layoutFactoryDiagram(
    blocks,
    diagramWidth,
    edges,
    isNarrow ? narrowBranch : undefined,
  );

  const pauseBannerZone: NativeElement | null =
    factory.lineState === 'paused'
      ? h_flex()
          .w_full()
          .px(12)
          .py(8)
          .bg(t.pausedFill)
          .border(1)
          .border_color(t.paused)
          .items_center()
          .justify_between()
          .gap(10)
          .child(
            div()
              .text_size(12.5)
              .font_semibold()
              .text_color(t.paused)
              .child(formatPauseBanner(factory.pauseReason)),
          )
          .child(
            div()
              .text_size(11.5)
              .text_color(t.textMuted)
              .child('Recorded station placements preserved'),
          )
      : null;

  const refreshedAge = formatAgeAgo(fetchedAtMs, nowMs) ?? 'Unknown';
  const boardUpdatedAge = formatAgeAgo(factory.boardUpdatedAtMs, nowMs) ?? 'Unknown';

  const headerZone = h_flex()
    .w_full()
    .flex_wrap()
    .items_center()
    .justify_between()
    .gap(10)
    .pb(4)
    .child(
      h_flex()
        .flex_wrap()
        .items_center()
        .gap(12)
        .child(div().text_size(17).font_semibold().text_color(t.text).child('Production flow'))
        .child(
          div()
            .text_size(12)
            .font_medium()
            .text_color(t.cyanMuted)
            .child(formatCountNoun(totals.totalCards, 'card', 'cards')),
        )
        .when(totals.boardOnlyCards > 0, (el) =>
          el.child(
            div()
              .text_size(12)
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
              .text_size(12)
              .font_medium()
              .text_color(t.discrepancy)
              .child(formatCountNoun(totals.discrepancyCount, 'discrepancy', 'discrepancies')),
          ),
        )
        .when(totals.unclassifiedCount > 0, (el) =>
          el.child(
            div()
              .id('top-unclassified-jump')
              .text_size(12)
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
        .child(div().text_size(11.5).text_color(t.textDim).child(`Refreshed ${refreshedAge}`))
        .child(
          div().text_size(11.5).text_color(t.textDim).child(`Board updated ${boardUpdatedAge}`),
        ),
    )
    .child(
      h_flex()
        .flex_wrap()
        .items_center()
        .gap(8)
        .child(
          div()
            .text_size(11.5)
            .text_color(
              focusStation !== null || activeFocusedPhase !== null ? t.cyanMuted : t.textDim,
            )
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
                .px(8)
                .py(3)
                .bg(t.panelBg)
                .border(1)
                .border_color(t.hairline)
                .text_size(11)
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
                .px(8)
                .py(3)
                .bg(t.panelBg)
                .border(1)
                .border_color(t.hairline)
                .text_size(11)
                .text_color(t.textMuted)
                .cursor_pointer()
                .hover((s) => s.border_color(t.borderStrong).bg(t.hoverBg).text_color(t.text))
                .on_click((_e, cx) => {
                  cx.stop_propagation();
                  handlers.onOpenBoardConfig(cx);
                })
                .child('Board'),
            );
        }),
    );

  const compactFamilyBanner = isCompactFamilyBanner(canvasWidth);
  const fullFamilyBannerText =
    family !== null
      ? formatFamilyBannerText(family, factory.repository, fIdx?.ambiguousNumbers, false)
      : '';
  const familyBannerText =
    family !== null
      ? compactFamilyBanner
        ? formatFamilyBannerText(family, factory.repository, fIdx?.ambiguousNumbers, true)
        : fullFamilyBannerText
      : '';

  const familyBannerZone: NativeElement | null =
    family !== null
      ? h_flex()
          .w_full()
          .px(12)
          .py(7)
          .bg(t.familyFill)
          .border(1)
          .border_color(t.familyHighlight)
          .items_center()
          .justify_between()
          .gap(10)
          .child(
            div()
              .min_w(0)
              .text_size(12.5)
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
              .px(8)
              .py(3)
              .bg(t.panelDenseBg)
              .border(1)
              .border_color(t.familyHighlight)
              .text_size(11.5)
              .text_color(t.text)
              .cursor_pointer()
              .hover((s) => s.bg(t.hoverBg))
              .on_click((_e, cx) => {
                cx.stop_propagation();
                handlers.onClearFamily(cx);
              })
              .child('Clear family'),
          )
      : null;

  let branchTabsZone: NativeElement | null = null;
  if (isNarrow) {
    const branchSummary = summarizeNarrowBranches(factory, family);
    const branchBadge = (id: string, text: string | null) =>
      text !== null
        ? {
            id,
            text,
            color: t.familyHighlight,
            fill: t.familyFill,
            border: t.familyHighlight,
          }
        : null;

    branchTabsZone = h_flex()
      .w_full()
      .flex_wrap()
      .items_center()
      .gap(8)
      .child(
        toggleChip(t, {
          id: 'branch-tab-delivery',
          label: branchSummary.delivery.label,
          tooltip: branchSummary.delivery.tooltip,
          badge: branchBadge('branch-tab-delivery-family', branchSummary.delivery.familyBadge),
          active: narrowBranch === 'delivery',
          compact: true,
          onClick: (cx) => handlers.onSelectBranch('delivery', cx),
        }),
      )
      .child(
        toggleChip(t, {
          id: 'branch-tab-carving',
          label: branchSummary.carving.label,
          badge: branchBadge('branch-tab-carving-family', branchSummary.carving.familyBadge),
          active: narrowBranch === 'carving',
          compact: true,
          onClick: (cx) => handlers.onSelectBranch('carving', cx),
        }),
      )
      .child(
        toggleChip(t, {
          id: 'branch-tab-decisions',
          label: branchSummary.decisions.label,
          tooltip: branchSummary.decisions.tooltip,
          badge: branchBadge('branch-tab-decisions-family', branchSummary.decisions.familyBadge),
          active: narrowBranch === 'decisions',
          compact: true,
          onClick: (cx) => handlers.onSelectBranch('decisions', cx),
        }),
      );
  }

  const connectorLayers = renderDiagramConnectors(
    t,
    diagram.routes,
    edgeByKey,
    phaseById,
    focusStationId !== null || activeFocusedPhase !== null,
  );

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

  const diagramZone = div()
    .relative()
    .w(diagram.width)
    .h(diagram.height)
    .flex_none()
    .children([...connectorLayers, ...visiblePhaseBlocks]);

  const selectedCardId = selection.kind === 'card' ? selection.cardId : null;
  const unclassifiedSelected =
    (selection.kind === 'unclassified' && selection.factoryId === factory.id) ||
    (selection.kind === 'station' &&
      selection.factoryId === factory.id &&
      selection.stationId === 'UNCLASSIFIED');

  const unclassifiedZone =
    unclassifiedCards.length > 0
      ? renderUnclassifiedTray(t, factory, unclassifiedCards, {
          selected: unclassifiedSelected,
          selectedCardId,
          familyCardIds,
          ambiguousNumbers: fIdx?.ambiguousNumbers,
          handlers,
        })
      : null;

  const legendZone = v_flex()
    .w_full()
    .gap(8)
    .pt(4)
    .child(separator(t))
    .child(
      h_flex()
        .w_full()
        .flex_wrap()
        .items_center()
        .justify_between()
        .gap(10)
        .child(renderFactoryLegend(t))
        .child(
          div()
            .text_size(11)
            .text_color(factory.blueprintMismatchNote !== null ? t.decision : t.textDim)
            .truncate()
            .child(factory.blueprintMismatchNote ?? factory.blueprintVersion),
        ),
    );

  const cacheNoticeText = props.cacheNotice ?? null;
  const cacheNoticeZone: NativeElement | null =
    cacheNoticeText !== null
      ? div()
          .id('factory-cache-notice')
          .w_full()
          .min_w(0)
          .px(12)
          .py(6)
          .bg(t.pausedFill)
          .border(1)
          .border_color(t.paused)
          .whitespace_normal()
          .text_size(12)
          .text_color(t.textMuted)
          .child(cacheNoticeText)
      : null;

  return factoryWorkspaceLayout({
    scrollHandle: props.scrollHandle ?? null,
    pauseBannerZone,
    statusBannerZone,
    cacheNoticeZone,
    headerZone,
    familyBannerZone,
    branchTabsZone,
    diagramZone,
    unclassifiedZone,
    legendZone,
  });
}
