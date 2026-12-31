import { h_flex, v_flex } from 'gpui-base';
import type { NativeElement } from 'gpui-kit';
import { shouldReservePlanetModelSlot } from '../../model/format/agent.ts';
import { computeSystemPeerLayout } from '../../model/geometry.ts';
import { areAllHostsUnavailable, isHostUnavailable } from '../../model/select/availability.ts';
import { sampleBodiesWithCap } from '../../model/select/sample.ts';
import { hasWaitingInSubtree, summarizeHelpersBelow } from '../../model/select/subtree.ts';
import type { Body, ExchangeItem, WorkstationItem } from '../../model/types.ts';
import { emptyState } from '../../ui/empty.ts';
import { scrollArea } from '../../ui/scroll-area.ts';
import { separator } from '../../ui/separator.ts';
import { SPACE } from '../../ui/tokens.ts';
import { renderSystemDemoDock } from './dock/index.ts';
import { renderShuttleLink } from './dock/shuttle.ts';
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
        emptyState(t, {
          variant: 'inline',
          tone: 'muted',
          size: 'md',
          description: 'Select a system to inspect its agents.',
        }),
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

  const itemZones: NativeElement[] = [];
  if (wrappedPeers.length > 0) {
    itemZones.push(
      renderBelowFoldCue({
        t,
        totalPeers: peers.length,
        columnsPerRow: gridLayout.columnsPerRow,
        wrappedPeers,
        selection,
        index,
        handlers,
      }),
    );
  }
  itemZones.push(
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
  );
  if (!gridLayout.inlineShuttles && shuttleByPeerIdx.size > 0) {
    itemZones.push(
      renderShuttleStrip({
        t,
        exchanges: [...shuttleByPeerIdx.values()],
        selection,
        scan,
        nowMs,
        handlers,
      }),
    );
  }
  itemZones.push(separator(t));
  itemZones.push(
    renderSystemFooterSection(props, visiblePeers, sysExchanges, assignedPeers, sysWorkstations),
  );

  return scrollArea({
    fill: true,
    padding: { x: gridLayout.padX, y: SPACE.s14 },
    gap: SPACE.s14,
    itemZones,
  });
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
      emptyState(t, {
        variant: 'card',
        tone: 'muted',
        size: 'md',
        description: 'No active agents in this system.',
      }),
    ];
  }

  const reserveAlert = visiblePeers.some(
    (peer) =>
      summarizeHelpersBelow(peer.id, index).blocked.length ||
      index.attention.failed.some((m) => m.id !== peer.id && m.rootPlanetId === peer.id),
  );
  const cards = visiblePeers.map((peer, idx) => {
    const moons = index.moonsByParent.get(peer.id) ?? [];
    const helperSubtree = summarizeHelpersBelow(peer.id, index);
    const hasWaiting = hasWaitingInSubtree(peer, index);
    const selected = selection.kind === 'body' && selection.bodyId === peer.id;
    const selectedMoonId = selection.kind === 'body' ? selection.bodyId : null;
    const shuttleBetween = shuttleByPeerIdx.get(idx);
    const card = renderPeerColumn(t, peer, {
      pictures: props.pictures,
      openTerminal: props.openTerminal,
      terminalAction: props.terminalAction,
      focusAgent: props.focusAgent,
      focusAction: props.focusAction,
      frameSize: gridLayout.frameSize,
      cardWidth: gridLayout.cardWidth,
      compactCard: gridLayout.compactCard,
      reserveModelSlot,
      reserveAlert,
      selected,
      selectedMoonId,
      scan,
      usage: props.snapshot.usage,
      reducedMotion,
      moons,
      totalMoons: helperSubtree.total,
      directMoons: helperSubtree.direct,
      blockedMoons: helperSubtree.blocked,
      alerts: helperSubtree.blocked.filter((m) => !isHostUnavailable(m, index)),
      failed: index.attention.failed.filter(
        (m) => m.rootPlanetId === peer.id && m.id !== peer.id && !isHostUnavailable(m, index),
      ),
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

function renderSystemFooterSection(
  props: UniverseCanvasProps,
  visiblePeers: readonly Body[],
  sysExchanges: readonly ExchangeItem[],
  assignedPeers: readonly Body[],
  sysWorkstations: readonly WorkstationItem[],
): NativeElement {
  const { t, selection, nowMs, handlers } = props;
  const showDirectories =
    props.preferDirectoriesWhenEmpty &&
    !sysExchanges.length &&
    !assignedPeers.length &&
    !sysWorkstations.length;
  if (showDirectories) {
    return renderDirectories(t, visiblePeers, handlers);
  }
  return renderSystemDemoDock({
    t,
    sysExchanges,
    assignedPeers,
    sysWorkstations,
    expandedLists: props.expandedLists,
    selection,
    nowMs,
    handlers,
  });
}
