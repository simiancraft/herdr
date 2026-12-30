import { h_flex, v_flex } from 'gpui-base';
import type { Context, NativeElement } from 'gpui-kit';
import { div } from 'gpui-kit';
import { factoryTotals, stationView } from '../model/factory.ts';
import type { FamilySummary } from '../model/family.ts';
import { computeFamily } from '../model/family.ts';
import { formatAgeAgo, formatPauseBanner } from '../model/format.ts';
import type { FactoryIndex, SnapshotIndex } from '../model/select.ts';
import { sampleWithPriority } from '../model/select.ts';
import type { Factory, FactoryColumn, Phase, SelectionTarget, Station } from '../model/types.ts';
import { issueGlyphChip } from './parts/badge.ts';
import { hairlineH, sectionEyebrow } from './parts/chrome.ts';
import type { UiTokens } from './theme.ts';

interface FactoryViewHandlers {
  onSelectStation: (factoryId: string, stationId: string, cx: Context) => void;
  onSelectUnclassified: (factoryId: string, cx: Context) => void;
  onSelectIssue: (
    factoryId: string,
    cardId: string,
    fromStationId: string | null,
    cx: Context,
  ) => void;
  onTogglePhase: (phaseId: string, cx: Context) => void;
  onClearFamily: (cx: Context) => void;
}

export interface FactoryCanvasProps {
  t: UiTokens;
  factory: Factory | null;
  index: SnapshotIndex;
  selection: SelectionTarget;
  collapsedPhases: ReadonlySet<string>;
  familyEpicNumber: number | null;
  nowMs: number;
  handlers: FactoryViewHandlers;
}

const MAX_GLYPHS_PER_STATION = 12;

export function renderFactoryCanvas(props: FactoryCanvasProps): NativeElement {
  const { t, factory, index, selection, collapsedPhases, familyEpicNumber, nowMs, handlers } =
    props;

  if (!factory) {
    return v_flex()
      .size_full()
      .items_center()
      .justify_center()
      .p(24)
      .child(
        v_flex()
          .w(440)
          .bg(t.panelDenseBg)
          .border(1)
          .border_color(t.hairline)
          .p(20)
          .gap(10)
          .child(
            div()
              .text_size(17)
              .font_semibold()
              .text_color(t.text)
              .child('No factory board configured'),
          )
          .child(
            div()
              .text_size(13)
              .text_color(t.textMuted)
              .child(
                'No factory board configured yet for live mode. Milestone 2 adds GitHub board loading.',
              ),
          )
          .child(hairlineH(t))
          .child(
            div()
              .text_size(11.5)
              .text_color(t.textDim)
              .child(
                'Use the top-bar DEMO toggle or props.demo to preview the synthetic 100-card production line.',
              ),
          ),
      );
  }

  const fIdx = index.factoryIndexById.get(factory.id);
  const family = familyEpicNumber !== null ? computeFamily(factory, familyEpicNumber) : null;
  const familyCardIds =
    family !== null
      ? new Set<string>([
          ...(family.parentIssueId !== null ? [family.parentIssueId] : []),
          ...family.childIssueIds,
        ])
      : null;

  const totals = factoryTotals(factory);
  const phasesByCol = (col: FactoryColumn) => factory.phases.filter((p) => p.column === col);

  const unclassifiedCards = fIdx?.unclassifiedCards ?? [];
  const selectedCardId = selection.kind === 'card' ? selection.cardId : null;
  const { shown: unclassifiedShown, remainder: unclassifiedRemainder } = sampleWithPriority(
    unclassifiedCards,
    MAX_GLYPHS_PER_STATION,
    (card) => familyCardIds?.has(card.id) ?? false,
    { isSelected: (card) => card.id === selectedCardId },
  );

  const unclassifiedSelected =
    selection.kind === 'unclassified' && selection.factoryId === factory.id;

  return (
    v_flex()
      .w_full()
      .flex_1()
      .min_h(0)
      .overflow_y_scrollbar()
      .px(18)
      .py(14)
      .gap(12)
      // Pause banner above diagram (never moves cards into a paused lane)
      .when(factory.lineState === 'paused', (el) =>
        el.child(
          h_flex()
            .w_full()
            .px(12)
            .py(8)
            .bg(t.pausedFill)
            .border(1)
            .border_color(t.paused)
            .items_center()
            .justify_between()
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
            ),
        ),
      )
      // Stale / partial refresh warning
      .when(factory.staleError !== null, (el) =>
        el.child(
          div()
            .w_full()
            .px(12)
            .py(6)
            .bg(t.errorFill)
            .border(1)
            .border_color(t.error)
            .text_size(12)
            .text_color(t.error)
            .child(
              `Partial refresh error (${factory.staleError ?? ''}) · showing last complete snapshot`,
            ),
        ),
      )
      // Reconciliation & Blueprint summary bar
      .child(
        h_flex()
          .w_full()
          .px(12)
          .py(8)
          .bg(t.panelBg)
          .border_b(1)
          .border_color(t.hairline)
          .items_center()
          .justify_between()
          .gap(12)
          .child(
            h_flex()
              .gap(14)
              .items_center()
              .text_size(12)
              .child(
                div()
                  .font_semibold()
                  .text_color(t.text)
                  .child(`${totals.totalCards} cards reconciled`),
              )
              .child(
                div()
                  .text_color(t.textMuted)
                  .child(`${totals.closedCards} closed (${totals.doneCards} in Done)`),
              )
              .when(totals.discrepancyCount > 0, (d) =>
                d.child(
                  div()
                    .text_color(t.discrepancy)
                    .font_medium()
                    .child(`◆ ${totals.discrepancyCount} board discrepancies`),
                ),
              ),
          )
          .child(
            div()
              .text_size(11.5)
              .text_color(t.textDim)
              .truncate()
              .child(factory.blueprintMismatchNote ?? factory.blueprintVersion),
          ),
      )
      // Active Family filter banner
      .when(family !== null, (el) =>
        el.child(
          h_flex()
            .w_full()
            .px(12)
            .py(7)
            .bg(t.familyFill)
            .border(1)
            .border_color(t.familyHighlight)
            .items_center()
            .justify_between()
            .child(
              div()
                .text_size(12.5)
                .font_semibold()
                .text_color(t.familyHighlight)
                .truncate()
                .child(
                  `⑂ Family filter · Parent #${family?.epicNumber ?? ''} (${family?.childIssueIds.length ?? 0} children highlighted; unrelated work dimmed)`,
                ),
            )
            .child(
              div()
                .id('clear-family-filter')
                .px(8)
                .py(3)
                .bg(t.panelDenseBg)
                .border(1)
                .border_color(t.familyHighlight)
                .text_size(11.5)
                .text_color(t.text)
                .cursor_pointer()
                .hover((s) => s.bg(t.hoverBg))
                .on_click((_e, cx) => handlers.onClearFamily(cx))
                .child('Clear family'),
            ),
        ),
      )
      // 3-column production diagram: Carving (left), Main Delivery (center), Human & Recovery (right)
      .child(
        h_flex()
          .w_full()
          .items_start()
          .gap(16)
          .child(
            renderProductionColumn(
              t,
              factory,
              fIdx,
              'Carving & Dependencies',
              phasesByCol('carving'),
              selection,
              collapsedPhases,
              family,
              familyCardIds,
              nowMs,
              handlers,
              1,
            ),
          )
          .child(
            renderProductionColumn(
              t,
              factory,
              fIdx,
              'Main Delivery Path (Top -> Bottom)',
              phasesByCol('delivery'),
              selection,
              collapsedPhases,
              family,
              familyCardIds,
              nowMs,
              handlers,
              1.35,
            ),
          )
          .child(
            renderProductionColumn(
              t,
              factory,
              fIdx,
              'Decisions, Recovery & Holds',
              phasesByCol('decisions'),
              selection,
              collapsedPhases,
              family,
              familyCardIds,
              nowMs,
              handlers,
              1,
            ),
          ),
      )
      // Visible Unclassified tray (bounded to MAX_GLYPHS_PER_STATION chips + remainder)
      .when(unclassifiedCards.length > 0, (el) =>
        el.child(hairlineH(t)).child(
          v_flex()
            .w_full()
            .bg(t.panelBg)
            .border(unclassifiedSelected ? 2 : 1)
            .border_color(unclassifiedSelected ? t.cyan : t.discrepancy)
            .p(10)
            .gap(8)
            .child(
              h_flex()
                .w_full()
                .items_center()
                .justify_between()
                .child(
                  div()
                    .text_size(12)
                    .font_semibold()
                    .text_color(t.discrepancy)
                    .child(
                      `◆ STATION: UNCLASSIFIED · ${unclassifiedCards.length} cards with no status or phase`,
                    ),
                )
                .child(
                  div()
                    .id('select-unclassified-tray')
                    .px(8)
                    .py(2)
                    .border(1)
                    .border_color(unclassifiedSelected ? t.cyan : t.hairline)
                    .text_size(11)
                    .text_color(unclassifiedSelected ? t.cyan : t.textMuted)
                    .cursor_pointer()
                    .hover((s) => s.border_color(t.borderStrong).text_color(t.text))
                    .on_click((_e, cx) => handlers.onSelectUnclassified(factory.id, cx))
                    .child('Inspect tray'),
                ),
            )
            .child(
              h_flex()
                .w_full()
                .flex_wrap()
                .gap(6)
                .children(
                  unclassifiedShown.map((card) => {
                    const inFamily = familyCardIds?.has(card.id) ?? false;
                    return issueGlyphChip(t, card, {
                      highlighted: inFamily,
                      dimmed: familyCardIds !== null && !inFamily,
                      selected: selectedCardId === card.id,
                      onClick: (cx) => handlers.onSelectIssue(factory.id, card.id, null, cx),
                    });
                  }),
                )
                .when(unclassifiedRemainder > 0, (rem) =>
                  rem.child(
                    div()
                      .id('unclassified-more-chip')
                      .px(5)
                      .h(20)
                      .flex()
                      .items_center()
                      .bg(t.panelDenseBg)
                      .border(1)
                      .border_color(t.hairline)
                      .text_size(11)
                      .text_color(t.link)
                      .cursor_pointer()
                      .hover((s) => s.border_color(t.cyan).bg(t.hoverBg))
                      .on_click((_e, cx) => handlers.onSelectUnclassified(factory.id, cx))
                      .child(`+${unclassifiedRemainder}`),
                  ),
                ),
            ),
        ),
      )
  );
}

function renderProductionColumn(
  t: UiTokens,
  factory: Factory,
  fIdx: FactoryIndex | undefined,
  heading: string,
  phases: readonly Phase[],
  selection: SelectionTarget,
  collapsedPhases: ReadonlySet<string>,
  family: FamilySummary | null,
  familyCardIds: ReadonlySet<string> | null,
  nowMs: number,
  handlers: FactoryViewHandlers,
  flexWeight: number,
): NativeElement {
  return v_flex()
    .flex_1()
    .min_w(flexWeight > 1.1 ? 300 : 220)
    .gap(12)
    .child(sectionEyebrow(t, heading))
    .children(
      phases.map((phase) =>
        renderPhaseBlock(
          t,
          factory,
          fIdx,
          phase,
          selection,
          collapsedPhases.has(phase.id),
          family,
          familyCardIds,
          nowMs,
          handlers,
        ),
      ),
    );
}

function renderPhaseBlock(
  t: UiTokens,
  factory: Factory,
  fIdx: FactoryIndex | undefined,
  phase: Phase,
  selection: SelectionTarget,
  collapsed: boolean,
  family: FamilySummary | null,
  familyCardIds: ReadonlySet<string> | null,
  nowMs: number,
  handlers: FactoryViewHandlers,
): NativeElement {
  const stations: Station[] = [];
  for (const id of phase.stationIds) {
    const st = fIdx?.stationById.get(id);
    if (st !== undefined) {
      stations.push(st);
    }
  }

  let phaseTotal = 0;
  for (const st of stations) {
    phaseTotal += st.cardIds.length;
  }

  return v_flex()
    .w_full()
    .bg(t.panelBg)
    .border_t(1)
    .border_color(t.hairline)
    .px(8)
    .py(7)
    .gap(7)
    .child(
      h_flex()
        .id(`phase-toggle-${phase.id}`)
        .w_full()
        .items_center()
        .justify_between()
        .cursor_pointer()
        .hover((s) => s.text_color(t.text))
        .on_click((_e, cx) => handlers.onTogglePhase(phase.id, cx))
        .child(
          h_flex()
            .items_center()
            .gap(6)
            .child(
              div()
                .text_size(11)
                .text_color(t.textDim)
                .child(collapsed ? '▸' : '▾'),
            )
            .child(div().text_size(12).font_semibold().text_color(t.textMuted).child(phase.label)),
        )
        .child(div().text_size(11.5).font_semibold().text_color(t.text).child(String(phaseTotal))),
    )
    .when(!collapsed, (el) =>
      el.children(
        stations.map((st) =>
          renderStationCard(
            t,
            factory,
            fIdx,
            st,
            selection,
            family,
            familyCardIds,
            nowMs,
            handlers,
          ),
        ),
      ),
    );
}

function renderStationCard(
  t: UiTokens,
  factory: Factory,
  fIdx: FactoryIndex | undefined,
  station: Station,
  selection: SelectionTarget,
  family: FamilySummary | null,
  familyCardIds: ReadonlySet<string> | null,
  nowMs: number,
  handlers: FactoryViewHandlers,
): NativeElement {
  const selectedCardId = selection.kind === 'card' ? selection.cardId : null;
  const view = stationView(factory, station, {
    family,
    selectedCardId,
    limit: MAX_GLYPHS_PER_STATION,
    ...(fIdx !== undefined ? { cardsByStation: fIdx.cardsByStation } : {}),
  });

  const selected = selection.kind === 'station' && selection.stationId === station.id;
  const empty = view.cards.length === 0;
  const unavailable = station.presence === 'blueprint-only';
  const boardOnly = station.presence === 'board-only';
  const parked = station.role === 'parked';

  const familyMatchBadge =
    family !== null && (view.familyCount > 0 || view.hasParent)
      ? view.hasParent && view.familyCount > 0
        ? `parent + ${view.familyCount}/${view.cards.length}`
        : view.hasParent
          ? 'parent'
          : `${view.familyCount} of ${view.cards.length}`
      : null;

  const borderColor = selected
    ? t.cyan
    : familyMatchBadge !== null
      ? t.familyHighlight
      : parked
        ? t.hairline
        : station.role === 'decision' && !empty
          ? t.decision
          : station.role === 'dlq' && !empty
            ? t.error
            : t.hairline;

  const countColor =
    unavailable || parked
      ? t.textDim
      : station.role === 'decision' && !empty
        ? t.decision
        : station.role === 'dlq' && !empty
          ? t.error
          : t.text;

  const placedAgo = formatAgeAgo(station.oldestPlacedAtMs, nowMs);

  return v_flex()
    .id(`station-${station.id}`)
    .w_full()
    .p(8)
    .gap(6)
    .bg(unavailable ? t.canvasBg : empty || parked ? t.panelBg : t.cardBg)
    .border(selected ? 2 : 1)
    .border_color(borderColor)
    .when(empty && !unavailable && !selected, (el) => el.opacity(0.62))
    .when(unavailable, (el) => el.opacity(0.48))
    .when(parked && !empty && !unavailable && !selected && familyMatchBadge === null, (el) =>
      el.opacity(0.75),
    )
    .cursor_pointer()
    .hover((s) => s.border_color(selected ? t.cyan : t.borderStrong).bg(t.hoverBg))
    .on_click((_e, cx) => handlers.onSelectStation(factory.id, station.id, cx))
    .child(
      h_flex()
        .w_full()
        .items_center()
        .justify_between()
        .gap(6)
        .child(
          h_flex()
            .items_center()
            .gap(6)
            .min_w(0)
            .child(div().text_size(10.5).text_color(t.textDim).child(station.code))
            .child(
              div()
                .text_size(12.5)
                .font_semibold()
                .text_color(unavailable || parked ? t.textDim : t.text)
                .truncate()
                .child(station.label),
            )
            .when(boardOnly, (b) =>
              b.child(
                div()
                  .flex_none()
                  .px(4)
                  .py(1)
                  .border(1)
                  .border_color(t.hairline)
                  .text_size(10)
                  .text_color(t.textMuted)
                  .child('board-only'),
              ),
            ),
        )
        .child(
          h_flex()
            .items_center()
            .gap(6)
            .flex_none()
            .when(familyMatchBadge !== null, (b) =>
              b.child(
                div()
                  .px(5)
                  .py(1)
                  .bg(t.familyFill)
                  .border(1)
                  .border_color(t.familyHighlight)
                  .text_size(10.5)
                  .font_semibold()
                  .text_color(t.familyHighlight)
                  .child(familyMatchBadge ?? ''),
              ),
            )
            .child(
              div()
                .text_size(unavailable ? 11 : 13)
                .font_semibold()
                .text_color(countColor)
                .child(unavailable ? 'Unavailable' : String(view.cards.length)),
            ),
        ),
    )
    .when(unavailable, (el) =>
      el.child(
        div().text_size(11).text_color(t.textDim).child('Unavailable on this board version'),
      ),
    )
    .when(!unavailable && empty, (el) =>
      el.child(div().text_size(11).text_color(t.textDim).child('Empty')),
    )
    .when(!(unavailable || empty), (el) =>
      el.child(
        h_flex()
          .w_full()
          .flex_wrap()
          .gap(4)
          .children(
            view.shown.map((card) => {
              const inFamily = familyCardIds?.has(card.id) ?? false;
              return issueGlyphChip(t, card, {
                highlighted: inFamily,
                dimmed: familyCardIds !== null && !inFamily,
                selected: selectedCardId === card.id,
                onClick: (cx) => handlers.onSelectIssue(factory.id, card.id, station.id, cx),
              });
            }),
          )
          .when(view.remainder > 0, (rem) =>
            rem.child(
              div()
                .px(5)
                .h(20)
                .flex()
                .items_center()
                .bg(t.panelDenseBg)
                .border(1)
                .border_color(t.hairline)
                .text_size(11)
                .text_color(t.textMuted)
                .child(`+${view.remainder}`),
            ),
          ),
      ),
    )
    .when(!unavailable && (placedAgo !== null || view.discrepancies > 0), (el) =>
      el.child(
        h_flex()
          .w_full()
          .justify_between()
          .text_size(10.5)
          .child(
            div()
              .text_color(t.textDim)
              .child(placedAgo !== null ? `placed ${placedAgo}` : ''),
          )
          .when(view.discrepancies > 0, (d) =>
            d.child(
              div()
                .text_color(t.discrepancy)
                .child(
                  `◆ ${view.discrepancies} ${view.discrepancies === 1 ? 'discrepancy' : 'discrepancies'}`,
                ),
            ),
          ),
      ),
    );
}
