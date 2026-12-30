import { h_flex, v_flex } from 'gpui-base';
import type { NativeElement } from 'gpui-kit';
import { div } from 'gpui-kit';
import { planetVisual } from '../../marks/body.ts';
import { contextMeter } from '../../marks/context-meter.ts';
import { statusBadge } from '../../marks/status-badge.ts';
import {
  formatPlanetCardTask,
  planetCardPresentation,
  shouldReservePlanetModelSlot,
} from '../../model/format/agent.ts';
import { formatCountNoun } from '../../model/format/grammar.ts';
import { formatAgeLabel, formatShortAge } from '../../model/format/time.ts';
import { computeSystemPeerLayout } from '../../model/geometry.ts';
import { areAllHostsUnavailable, isHostUnavailable } from '../../model/select/availability.ts';
import { sampleBodiesWithCap } from '../../model/select/sample.ts';
import type { ScanEmphasisLevel } from '../../model/select/scan.ts';
import { scanEmphasis } from '../../model/select/scan.ts';
import { hasWaitingInSubtree, summarizeHelpersBelow } from '../../model/select/subtree.ts';
import type { Body, ScanMode } from '../../model/types.ts';
import { sectionEyebrow } from '../../ui/eyebrow.ts';
import { separator } from '../../ui/separator.ts';
import { tailLine } from '../../ui/tail-line.ts';
import type { UiTokens } from '../../ui/tokens.ts';
import { renderShuttleLink, renderSystemDemoDock } from '../demo/dock.ts';
import type { UniverseCanvasProps, UniverseViewHandlers } from './layout.ts';

const MAX_SYSTEM_PEERS = 12;
const PLATE_HEADER_COMPACT_H = 42;
const PLATE_HEADER_WIDE_H = 44;
const SCAN_EMPHASIS_OPACITY: Record<ScanEmphasisLevel, number> = {
  normal: 1,
  unknown: 0.55,
  low: 0.5,
  quiet: 0.34,
};

export function renderSystemScale(props: UniverseCanvasProps): NativeElement {
  const { t, snapshot, index, systemId, selection, scan, reducedMotion, nowMs, handlers } = props;
  const sys = systemId !== null ? index.systemById.get(systemId) : undefined;
  if (!sys) {
    return v_flex()
      .size_full()
      .items_center()
      .justify_center()
      .child(
        div().text_size(14).text_color(t.textMuted).child('Select a system to inspect its agents.'),
      );
  }

  const peers = index.peersBySystem.get(sys.id) ?? [];
  const width = props.canvasWidth;
  const height = props.canvasHeight;
  const peerIds = new Set(peers.map((p) => p.id));
  const sysExchanges = snapshot.exchanges.filter((e) => e.systemId === sys.id);
  const sysWorkstations = snapshot.workstations.filter((ws) =>
    ws.bodyIds.some((bid) => peerIds.has(bid)),
  );
  const assignedPeers = peers.filter((p) => p.cardNumber !== null && p.factoryId !== null);

  const selectedBodyId = selection.kind === 'body' ? selection.bodyId : null;
  const showAllPeers = props.expandedLists.has('system-peers');

  const { shown: visiblePeers, remainder: hiddenPeers } = showAllPeers
    ? { shown: peers, remainder: 0 }
    : sampleBodiesWithCap(peers, MAX_SYSTEM_PEERS, selectedBodyId, index);

  const shuttleByPeerIdx = new Map<number, (typeof sysExchanges)[number]>();
  for (let idx = 0; idx < visiblePeers.length - 1; idx += 1) {
    const peer = visiblePeers[idx];
    const nextPeer = visiblePeers[idx + 1];
    if (!(peer && nextPeer)) continue;
    const shuttleBetween = sysExchanges.find(
      (ex) =>
        (ex.fromId === peer.id && ex.toId === nextPeer.id) ||
        (ex.fromId === nextPeer.id && ex.toId === peer.id),
    );
    if (shuttleBetween !== undefined) {
      shuttleByPeerIdx.set(idx, shuttleBetween);
    }
  }

  const gridLayout = computeSystemPeerLayout({
    canvasWidth: width,
    canvasHeight: height,
    peerCount: visiblePeers.length,
    shuttleCount: shuttleByPeerIdx.size,
  });
  const wrappedPeers =
    gridLayout.wrappedCount > 0 ? visiblePeers.slice(gridLayout.columnsPerRow) : [];
  const reserveModelSlot = shouldReservePlanetModelSlot(visiblePeers, scan);

  return (
    v_flex()
      .w_full()
      .flex_1()
      .min_h(0)
      .overflow_y_scrollbar()
      .px(gridLayout.padX)
      .py(14)
      .gap(14)
      // Explicit cue whenever narrow width wraps planets onto lower rows
      .when(wrappedPeers.length > 0, (el) =>
        el.child(
          h_flex()
            .id('system-below-fold-cue')
            .w_full()
            .flex_none()
            .flex_wrap()
            .items_center()
            .justify_between()
            .gap(8)
            .px(10)
            .py(6)
            .bg(t.panelDenseBg)
            .border(1)
            .border_color(t.hairline)
            .child(
              div()
                .text_size(12)
                .text_color(t.textMuted)
                .child(
                  `${formatCountNoun(peers.length, 'planet', 'planets')} · ${gridLayout.columnsPerRow} in first row · ↓ ${wrappedPeers.length} more below (scroll)`,
                ),
            )
            .child(
              h_flex()
                .flex_wrap()
                .items_center()
                .gap(6)
                .children(
                  wrappedPeers.slice(0, 3).map((peer) => {
                    const isSel = selection.kind === 'body' && selection.bodyId === peer.id;
                    return div()
                      .id(`system-below-jump-${peer.id}`)
                      .px(7)
                      .py(2)
                      .bg(isSel ? t.cyanFill : t.cardBg)
                      .border(1)
                      .border_color(
                        isSel ? t.cyan : hasWaitingInSubtree(peer, index) ? t.blocked : t.hairline,
                      )
                      .text_size(11)
                      .text_color(isSel ? t.cyan : t.link)
                      .cursor_pointer()
                      .hover((s) => s.border_color(t.cyan).bg(t.hoverBg))
                      .on_click((_e, cx) => {
                        cx.stop_propagation();
                        handlers.onSelectPlanet(peer.id, cx);
                      })
                      .child(peer.label);
                  }),
                )
                .when(wrappedPeers.length > 3, (more) =>
                  more.child(
                    div()
                      .text_size(11)
                      .text_color(t.textDim)
                      .child(`+${wrappedPeers.length - 3}`),
                  ),
                ),
            ),
        ),
      )
      // Planet columns + shuttle connectors between active pairs
      .child(
        h_flex()
          .w_full()
          .when(wrappedPeers.length === 0, (el) => el.items_center())
          .when(wrappedPeers.length > 0, (el) => el.items_start())
          .justify_center()
          .flex_grow(1)
          .flex_shrink(0)
          .flex_wrap()
          .gap(gridLayout.gap)
          .children(
            visiblePeers.length > 0
              ? [
                  ...visiblePeers.map((peer, idx) => {
                    const moons = index.moonsByParent.get(peer.id) ?? [];
                    const helperSubtree = summarizeHelpersBelow(peer.id, index);
                    const hasWaiting = hasWaitingInSubtree(peer, index);
                    const selected = selection.kind === 'body' && selection.bodyId === peer.id;
                    const selectedMoonId = selection.kind === 'body' ? selection.bodyId : null;
                    const shuttleBetween = shuttleByPeerIdx.get(idx);
                    const card = renderPeerColumn(t, peer, {
                      frameSize: gridLayout.frameSize,
                      cardWidth: gridLayout.cardWidth,
                      compactCard: gridLayout.compactCard,
                      reserveModelSlot,
                      selected,
                      selectedMoonId,
                      scan,
                      reducedMotion,
                      moons,
                      totalMoons: helperSubtree.total,
                      directMoons: helperSubtree.direct,
                      blockedMoons: helperSubtree.blocked,
                      blockedMoonsLastKnown: areAllHostsUnavailable(helperSubtree.blocked, index),
                      hasWaiting,
                      hostUnavailable: isHostUnavailable(peer, index),
                      isMoonWaiting: (moon) => hasWaitingInSubtree(moon, index),
                      moonWaitingCount: (moon) =>
                        summarizeHelpersBelow(moon.id, index).blocked.length,
                      nowMs,
                      handlers,
                    });

                    if (gridLayout.inlineShuttles && shuttleBetween) {
                      return h_flex()
                        .items_center()
                        .gap(10)
                        .child(card)
                        .child(
                          renderShuttleLink({
                            t,
                            exchange: shuttleBetween,
                            direction: shuttleBetween.toId === peer.id ? 'reverse' : 'forward',
                            selected:
                              selection.kind === 'exchange' &&
                              selection.exchangeId === shuttleBetween.id,
                            emphasized: scan === 'communication',
                            nowMs,
                            handlers,
                            variant: 'inline',
                          }),
                        );
                    }
                    return card;
                  }),
                  ...(hiddenPeers > 0
                    ? [
                        v_flex()
                          .id('system-peers-more')
                          .w(gridLayout.cardWidth)
                          .py(28)
                          .px(16)
                          .gap(6)
                          .items_center()
                          .justify_center()
                          .bg(t.panelBg)
                          .border(1)
                          .border_color(t.hairline)
                          .cursor_pointer()
                          .hover((s) => s.border_color(t.cyan).bg(t.hoverBg))
                          .on_click((_e, cx) => handlers.onToggleExpandedList('system-peers', cx))
                          .child(
                            div()
                              .text_size(22)
                              .font_semibold()
                              .text_color(t.link)
                              .child(`+${hiddenPeers}`),
                          )
                          .child(
                            div()
                              .text_size(12.5)
                              .text_color(t.textMuted)
                              .child(`Show all ${peers.length} agents`),
                          ),
                      ]
                    : showAllPeers && peers.length > MAX_SYSTEM_PEERS
                      ? [
                          v_flex()
                            .id('system-peers-fewer')
                            .px(14)
                            .py(10)
                            .items_center()
                            .justify_center()
                            .bg(t.panelBg)
                            .border(1)
                            .border_color(t.hairline)
                            .cursor_pointer()
                            .hover((s) => s.border_color(t.cyan).bg(t.hoverBg))
                            .on_click((_e, cx) => handlers.onToggleExpandedList('system-peers', cx))
                            .child(
                              div()
                                .text_size(12)
                                .text_color(t.textMuted)
                                .child(`Show top ${MAX_SYSTEM_PEERS}`),
                            ),
                        ]
                      : []),
                ]
              : [
                  div()
                    .p(20)
                    .bg(t.panelBg)
                    .border(1)
                    .border_color(t.hairline)
                    .text_size(13)
                    .text_color(t.textMuted)
                    .child('No active agents in this system.'),
                ],
          ),
      )
      // Compact shuttle strip on narrow widths so shuttles never crowd planets off row 1
      .when(!gridLayout.inlineShuttles && shuttleByPeerIdx.size > 0, (el) =>
        el.child(
          h_flex()
            .id('system-shuttle-strip')
            .w_full()
            .flex_none()
            .flex_wrap()
            .items_center()
            .justify_center()
            .gap(8)
            .children(
              [...shuttleByPeerIdx.values()].map((ex) =>
                renderShuttleLink({
                  t,
                  exchange: ex,
                  selected: selection.kind === 'exchange' && selection.exchangeId === ex.id,
                  emphasized: scan === 'communication',
                  nowMs,
                  handlers,
                  variant: 'strip',
                }),
              ),
            ),
        ),
      )
      // Prefer reported directories when cross-system links are unavailable.
      .child(separator(t))
      .child(
        props.preferDirectoriesWhenEmpty &&
          !sysExchanges.length &&
          !assignedPeers.length &&
          !sysWorkstations.length
          ? renderDirectories(t, visiblePeers, handlers)
          : renderSystemDemoDock({
              t,
              sysExchanges,
              assignedPeers,
              sysWorkstations,
              expandedLists: props.expandedLists,
              selection,
              nowMs,
              handlers,
            }),
      )
  );
}

function renderDirectories(
  t: UiTokens,
  peers: readonly Body[],
  handlers: UniverseViewHandlers,
): NativeElement {
  const located = peers.filter((p) => p.cwd || p.branch);
  return v_flex()
    .w_full()
    .gap(7)
    .child(sectionEyebrow(t, 'Working directories', String(located.length)))
    .when(!located.length, (el) =>
      el.child(div().text_size(12).text_color(t.textDim).child('No directory reported')),
    )
    .child(
      h_flex()
        .w_full()
        .flex_wrap()
        .gap(8)
        .children(
          located.map((p) => {
            const trimmedPath = p.cwd?.trim() ?? '';
            return v_flex()
              .id(`directory-${p.id}`)
              .min_w(0)
              .w(244)
              .flex_grow(1)
              .gap(4)
              .px(10)
              .py(8)
              .bg(t.panelBg)
              .border(1)
              .border_color(t.hairline)
              .cursor_pointer()
              .hover((st) => st.bg(t.hoverBg).border_color(t.cyan))
              .tooltip([p.cwd ?? '', p.branch].filter(Boolean).join(' · '))
              .on_click((_e, cx) => handlers.onSelectPlanet(p.id, cx))
              .child(
                div()
                  .text_size(12)
                  .text_color(t.cyanMuted)
                  .truncate()
                  .child([p.address, p.branch].filter(Boolean).join(' · ')),
              )
              .child(
                trimmedPath.length > 0
                  ? tailLine(t, trimmedPath, { size: 13, color: t.text })
                  : div()
                      .text_size(13)
                      .text_color(t.text)
                      .truncate()
                      .child('Directory unavailable'),
              );
          }),
        ),
    );
}

function renderPeerColumn(
  t: UiTokens,
  planet: Body,
  opts: {
    selected: boolean;
    selectedMoonId: string | null;
    scan: ScanMode;
    reducedMotion: boolean;
    moons: readonly Body[];
    totalMoons: number;
    directMoons: number;
    frameSize: number;
    cardWidth: number;
    compactCard: boolean;
    reserveModelSlot: boolean;
    blockedMoons: readonly Body[];
    blockedMoonsLastKnown: boolean;
    hasWaiting: boolean;
    hostUnavailable: boolean;
    isMoonWaiting: (moon: Body) => boolean;
    moonWaitingCount: (moon: Body) => number;
    nowMs: number;
    handlers: UniverseViewHandlers;
  },
): NativeElement {
  const opacity = SCAN_EMPHASIS_OPACITY[scanEmphasis(opts.scan, planet, opts.hasWaiting)];
  const borderColor = opts.selected
    ? t.cyan
    : opts.hasWaiting
      ? t.blocked
      : planet.status === 'error'
        ? t.error
        : t.transparent;

  const cardText = planetCardPresentation(planet);
  const blockedSuffix =
    planet.status === 'blocked' && planet.sinceMs !== null
      ? opts.compactCard
        ? (formatShortAge(planet.sinceMs, opts.nowMs, planet.sinceSource) ??
          formatAgeLabel(planet.sinceMs, opts.nowMs, planet.sinceSource))
        : formatAgeLabel(planet.sinceMs, opts.nowMs, planet.sinceSource)
      : null;

  return (
    v_flex()
      .id(`peer-col-${planet.id}`)
      .w(opts.cardWidth)
      .bg(opts.selected ? t.scrimPlanetSelected : t.scrimSoft)
      .border(1)
      .border_color(borderColor)
      .p(opts.compactCard ? 10 : 12)
      .gap(opts.compactCard ? 7 : 10)
      .items_center()
      .cursor_pointer()
      .opacity(opacity)
      .hover((s) => s.border_color(t.cyan).bg(t.panelDenseBg))
      .on_click((e, cx) => {
        opts.handlers.onClickPlanet(planet.id, e.click_count, cx);
      })
      // Centered title/role + software and terminal address
      .child(
        v_flex()
          .w_full()
          .items_center()
          .gap(2)
          .child(
            h_flex()
              .max_w_full()
              .items_center()
              .gap(5)
              .child(
                div()
                  .min_w(0)
                  .text_size(opts.compactCard ? 16 : 19)
                  .text_color(t.text)
                  .truncate()
                  .tooltip(cardText.heading)
                  .child(cardText.heading),
              )
              .when(planet.pinned === true, (el) =>
                el.child(div().flex_none().text_size(11).text_color(t.cyan).child('★')),
              ),
          )
          .child(
            div()
              .max_w_full()
              .text_size(11.5)
              .text_color(t.textDim)
              .truncate()
              .child(cardText.subtitle),
          ),
      )
      // Aligned compact metrics strip (reserves model-slot height across mixed systems; compact when all-unknown)
      .child(
        (() => {
          const topPlateLine =
            opts.scan === 'ownership' ? (planet.account ?? 'account unknown') : cardText.modelLine;
          const ageRow = h_flex()
            .w_full()
            .justify_between()
            .text_size(11)
            .child(
              div()
                .text_color(opts.scan === 'consumption' ? t.cyan : t.textDim)
                .truncate()
                .child(
                  planet.rateLabel ??
                    (planet.sinceSource === 'terminal' ? 'Terminal status' : 'In this state'),
                ),
            )
            .child(
              div()
                .text_color(t.textDim)
                .child(formatAgeLabel(planet.sinceMs, opts.nowMs, planet.sinceSource)),
            );
          const modelRow =
            topPlateLine !== null
              ? div()
                  .id(`planet-model-${planet.id}`)
                  .text_size(opts.compactCard ? 12 : 13)
                  .text_color(opts.scan === 'ownership' ? t.cyanMuted : t.textMuted)
                  .truncate()
                  .child(topPlateLine)
              : null;
          const headerBlock = opts.reserveModelSlot
            ? v_flex()
                .id(`planet-plate-header-${planet.id}`)
                .w_full()
                .h(opts.compactCard ? PLATE_HEADER_COMPACT_H : PLATE_HEADER_WIDE_H)
                .justify_center()
                .gap(5)
                .when(modelRow !== null, (el) => (modelRow !== null ? el.child(modelRow) : el))
                .child(ageRow)
            : ageRow;
          return v_flex()
            .w_full()
            .gap(5)
            .px(10)
            .py(6)
            .bg(t.scrimPlate)
            .child(headerBlock)
            .when(planet.contextCapacity !== null || opts.scan === 'context', (el) =>
              el.child(contextMeter(t, planet.contextUsed, planet.contextCapacity, true)),
            );
        })(),
      )
      // Planet artwork + moon / attention markers
      .child(
        planetVisual(t, planet, {
          scale: 'card',
          frameSize: opts.frameSize,
          selected: opts.selected,
          reducedMotion: opts.reducedMotion,
          moons: opts.moons,
          blockedMoons: opts.blockedMoons,
          blockedMoonsLastKnown: opts.blockedMoonsLastKnown,
          isMoonWaiting: opts.isMoonWaiting,
          moonWaitingCount: opts.moonWaitingCount,
          totalMoons: opts.totalMoons,
          directMoons: opts.directMoons,
          selectedMoonId: opts.selectedMoonId,
          onSelectMoon: (moonId, cx) => opts.handlers.onSelectPlanet(moonId, cx),
        }),
      )
      // Current task (2-line bounded area; quiet 'No task reported' when no task text is reported)
      .child(
        (() => {
          const taskPreview = formatPlanetCardTask(planet);
          return div()
            .id(`planet-task-${planet.id}`)
            .w_full()
            .h(44)
            .overflow_hidden()
            .text_size(13)
            .text_color(taskPreview.quiet ? t.textDim : t.text)
            .child(taskPreview.text);
        })(),
      )
      // Status row + explicit Zoom trigger
      .child(
        h_flex()
          .w_full()
          .items_center()
          .justify_between()
          .gap(4)
          .child(
            statusBadge(t, planet.status, {
              compact: true,
              lastKnown: opts.hostUnavailable,
              ...(blockedSuffix !== null ? { suffix: blockedSuffix } : {}),
            }),
          )
          .child(
            div()
              .id(`zoom-planet-${planet.id}`)
              .px(6)
              .py(2)
              .border(1)
              .border_color(t.borderStrong)
              .text_size(11)
              .text_color(t.cyanMuted)
              .hover((s) => s.border_color(t.cyan).bg(t.cyanFill))
              .on_click((_e, cx) => {
                cx.stop_propagation();
                opts.handlers.onZoomPlanet(planet.id, cx);
              })
              .child('Zoom'),
          ),
      )
  );
}
