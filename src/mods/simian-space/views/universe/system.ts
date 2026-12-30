import { h_flex, v_flex } from 'gpui-base';
import type { NativeElement } from 'gpui-kit';
import { div } from 'gpui-kit';
import { shouldReservePlanetModelSlot } from '../../model/format/agent.ts';
import { computeSystemPeerLayout } from '../../model/geometry.ts';
import { areAllHostsUnavailable, isHostUnavailable } from '../../model/select/availability.ts';
import { sampleBodiesWithCap } from '../../model/select/sample.ts';
import { hasWaitingInSubtree, summarizeHelpersBelow } from '../../model/select/subtree.ts';
import type { Body, ExchangeItem } from '../../model/types.ts';
import { separator } from '../../ui/separator.ts';
import { RULE, SPACE, TEXT_SIZE } from '../../ui/tokens.ts';
import { renderShuttleLink, renderSystemDemoDock } from '../demo/dock.ts';
import { renderDirectories } from './parts/directories-panel.ts';
import { renderPeerColumn } from './parts/peer-card.ts';
import {
  renderBelowFoldCue,
  renderPeerExpansionCards,
  renderShuttleStrip,
} from './parts/system-cue.ts';
import type { UniverseCanvasProps } from './types.ts';

const MAX_SYSTEM_PEERS = 12;

/** Renders the System scale showing peer planet columns, shuttle connectors, and directories or dock. */
export function renderSystemScale(props: UniverseCanvasProps): NativeElement {
  const { t, snapshot, index, systemId, selection, scan, nowMs, handlers } = props;
  const sys = systemId !== null ? index.systemById.get(systemId) : undefined;
  if (!sys) {
    return v_flex()
      .size_full()
      .items_center()
      .justify_center()
      .child(
        div()
          .text_size(TEXT_SIZE.subhead)
          .text_color(t.textMuted)
          .child('Select a system to inspect its agents.'),
      );
  }

  const peers = index.peersBySystem.get(sys.id) ?? [];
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

  const shuttleByPeerIdx = indexAdjacentShuttles(visiblePeers, sysExchanges);
  const gridLayout = computeSystemPeerLayout({
    canvasWidth: props.canvasWidth,
    canvasHeight: props.canvasHeight,
    peerCount: visiblePeers.length,
    shuttleCount: shuttleByPeerIdx.size,
  });
  const wrappedPeers =
    gridLayout.wrappedCount > 0 ? visiblePeers.slice(gridLayout.columnsPerRow) : [];
  const reserveModelSlot = shouldReservePlanetModelSlot(visiblePeers, scan);
  const peerItems = buildPeerGridItems(
    props,
    visiblePeers,
    hiddenPeers,
    showAllPeers,
    peers.length,
    shuttleByPeerIdx,
    gridLayout,
    reserveModelSlot,
  );

  return v_flex()
    .w_full()
    .flex_1()
    .min_h(SPACE.s0)
    .overflow_y_scrollbar()
    .px(gridLayout.padX)
    .py(SPACE.s14)
    .gap(SPACE.s14)
    .when(wrappedPeers.length > 0, (el) =>
      el.child(
        renderBelowFoldCue({
          t,
          totalPeers: peers.length,
          columnsPerRow: gridLayout.columnsPerRow,
          wrappedPeers,
          selection,
          index,
          handlers,
        }),
      ),
    )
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
        .children(peerItems),
    )
    .when(!gridLayout.inlineShuttles && shuttleByPeerIdx.size > 0, (el) =>
      el.child(
        renderShuttleStrip({
          t,
          exchanges: [...shuttleByPeerIdx.values()],
          selection,
          scan,
          nowMs,
          handlers,
        }),
      ),
    )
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
    );
}

function indexAdjacentShuttles(
  visiblePeers: readonly Body[],
  sysExchanges: readonly ExchangeItem[],
): Map<number, ExchangeItem> {
  const shuttleByPeerIdx = new Map<number, ExchangeItem>();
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
  return shuttleByPeerIdx;
}

function buildPeerGridItems(
  props: UniverseCanvasProps,
  visiblePeers: readonly Body[],
  hiddenPeers: number,
  showAllPeers: boolean,
  totalPeers: number,
  shuttleByPeerIdx: ReadonlyMap<number, ExchangeItem>,
  gridLayout: ReturnType<typeof computeSystemPeerLayout>,
  reserveModelSlot: boolean,
): NativeElement[] {
  const { t, index, selection, scan, reducedMotion, nowMs, handlers } = props;
  if (visiblePeers.length === 0) {
    return [
      div()
        .p(SPACE.s20)
        .bg(t.panelBg)
        .border(RULE.hairline)
        .border_color(t.hairline)
        .text_size(TEXT_SIZE.lead)
        .text_color(t.textMuted)
        .child('No active agents in this system.'),
    ];
  }

  const cards = visiblePeers.map((peer, idx) => {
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
      moonWaitingCount: (moon) => summarizeHelpersBelow(moon.id, index).blocked.length,
      nowMs,
      handlers,
    });

    if (gridLayout.inlineShuttles && shuttleBetween) {
      return h_flex()
        .items_center()
        .gap(SPACE.s10)
        .child(card)
        .child(
          renderShuttleLink({
            t,
            exchange: shuttleBetween,
            direction: shuttleBetween.toId === peer.id ? 'reverse' : 'forward',
            selected: selection.kind === 'exchange' && selection.exchangeId === shuttleBetween.id,
            emphasized: scan === 'communication',
            nowMs,
            handlers,
            variant: 'inline',
          }),
        );
    }
    return card;
  });

  return [
    ...cards,
    ...renderPeerExpansionCards({
      t,
      hiddenPeers,
      showAllPeers,
      totalPeers,
      maxVisiblePeers: MAX_SYSTEM_PEERS,
      cardWidth: gridLayout.cardWidth,
      handlers,
    }),
  ];
}
