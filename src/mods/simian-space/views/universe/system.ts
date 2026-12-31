import { h_flex, v_flex } from 'gpui-base';
import { div, type NativeElement } from 'gpui-kit';
import { shouldReservePlanetModelSlot } from '../../model/format/agent.ts';
import { computeSystemRowLayout, SYSTEM_SHUTTLE_SLOT_W } from '../../model/geometry.ts';
import { areAllHostsUnavailable, isHostUnavailable } from '../../model/select/availability.ts';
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
import { type RowPlanet, renderSystemButtons } from './parts/system-cue.ts';
import type { UniverseCanvasProps } from './types.ts';

/** Renders the System scale showing peer planet columns, shuttle connectors, and directories or dock. */
export function renderSystemScale(props: UniverseCanvasProps): NativeElement {
  const { t, snapshot, index, systemId } = props;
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

  const peers = props.systemScene?.planets ?? index.peersBySystem.get(sys.id) ?? [];
  const peerIds = new Set(peers.map((p) => p.id));
  const sysExchanges = snapshot.exchanges.filter((e) => e.systemId === sys.id);
  const sysWorkstations = snapshot.workstations.filter((ws) =>
    ws.bodyIds.some((bid) => peerIds.has(bid)),
  );
  const assignedPeers = peers.filter((p) => p.cardNumber !== null && p.factoryId !== null);

  const shuttleByPeerIdx = indexAdjacentShuttles(peers, sysExchanges);
  const layout = computeSystemRowLayout({
    canvasWidth: props.canvasWidth,
    canvasHeight: props.canvasHeight,
    peerCount: peers.length,
    shuttleCount: shuttleByPeerIdx.size,
  });

  const widths = peers.map((body, at) => ({
    body,
    width: layout.cardWidth + (shuttleByPeerIdx.has(at) ? SYSTEM_SHUTTLE_SLOT_W : 0),
  }));
  const viewWidth = props.canvasWidth - layout.padX * 2;
  const scroll = props.systemScene?.rowScroll ?? null;
  const offset = offsetShowing(
    widths,
    layout.gap,
    scroll?.offset().x ?? 0,
    viewWidth,
    props.systemScene?.rowTarget ?? null,
  );
  const { selection, handlers } = props;
  const cards = scrollArea({
    fill: true,
    padding: { x: layout.padX, top: SPACE.s6, bottom: SPACE.s14 },
    gap: SPACE.s14,
    itemZones: [
      renderPlanetRow(props, widths, shuttleByPeerIdx, layout, offset),
      separator(t),
      renderSystemFooterSection(props, peers, sysExchanges, assignedPeers, sysWorkstations),
    ],
  });
  return v_flex()
    .size_full()
    .child(
      renderSystemButtons({
        t,
        padX: layout.padX,
        places: props.places,
        planets: widths,
        gap: layout.gap,
        offset,
        viewWidth,
        selection,
        index,
        handlers,
        onReveal: (at) => scroll?.scroll_to_item(at),
      }),
    )
    .child(cards);
}

// Where the row stands once the host has moved it as little as it takes to show that card.
function offsetShowing(
  planets: readonly { readonly width: number }[],
  gap: number,
  offset: number,
  viewWidth: number,
  target: number | null,
): number {
  const card = target === null ? undefined : planets[target];
  if (target === null || card === undefined) return offset;
  const start = planets.slice(0, target).reduce((sum, { width }) => sum + width + gap, 0);
  if (start < offset) return start;
  return Math.max(offset, start + card.width - viewWidth);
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

// One row that scrolls sideways; what lies outside is named above it.
function renderPlanetRow(
  props: UniverseCanvasProps,
  planets: readonly RowPlanet[],
  shuttleByPeerIdx: ReadonlyMap<number, ExchangeItem>,
  layout: ReturnType<typeof computeSystemRowLayout>,
  offset: number,
): NativeElement {
  if (planets.length === 0) {
    return emptyState(props.t, {
      variant: 'card',
      tone: 'muted',
      size: 'md',
      description: 'No active agents in this system.',
    });
  }
  const total =
    planets.reduce((sum, planet) => sum + planet.width, 0) + (planets.length - 1) * layout.gap;
  const viewWidth = props.canvasWidth - layout.padX * 2;
  const row = h_flex()
    .id('system-planet-row')
    .w_full()
    .flex_none()
    .items_start()
    .gap(layout.gap)
    .overflow_x_scroll()
    .when(total <= viewWidth, (el) => el.justify_center())
    .children(
      renderPlanetCards(
        props,
        planets.map(({ body }) => body),
        shuttleByPeerIdx,
        layout,
        nearRow(planets, layout.gap, offset, viewWidth),
      ),
    );
  const scroll = props.systemScene?.rowScroll ?? null;
  if (scroll !== null) row.track_scroll(scroll);
  return row;
}

/** How far beside the row's view a card is still drawn, so a scroll meets no empty place. */
const DRAWN_AHEAD_PX = 240;

// Which cards are in or near view; the others only keep their place in the row.
function nearRow(
  planets: readonly { readonly width: number }[],
  gap: number,
  offset: number,
  viewWidth: number,
): readonly boolean[] {
  let start = 0;
  return planets.map(({ width }) => {
    const near =
      start + width > offset - DRAWN_AHEAD_PX && start < offset + viewWidth + DRAWN_AHEAD_PX;
    start += width + gap;
    return near;
  });
}

function renderPlanetCards(
  props: UniverseCanvasProps,
  peers: readonly Body[],
  shuttleByPeerIdx: ReadonlyMap<number, ExchangeItem>,
  layout: ReturnType<typeof computeSystemRowLayout>,
  near: readonly boolean[],
): NativeElement[] {
  const { t, index, selection, scan, reducedMotion, nowMs, handlers } = props;
  const reserveModelSlot = shouldReservePlanetModelSlot(peers, scan);
  const reserveAlert = peers.some(
    (peer) =>
      summarizeHelpersBelow(peer.id, index).blocked.length ||
      index.attention.failed.some((m) => m.id !== peer.id && m.rootPlanetId === peer.id),
  );
  return peers.map((peer, idx) => {
    if (near[idx] === false) {
      const inline = shuttleByPeerIdx.has(idx) ? SYSTEM_SHUTTLE_SLOT_W : 0;
      return div()
        .id(`planet-place-${peer.id}`)
        .flex_none()
        .w(layout.cardWidth + inline);
    }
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
      frameSize: layout.frameSize,
      cardWidth: layout.cardWidth,
      compactCard: layout.compactCard,
      lineStyle: props.systemScene?.styles.get(peer.id),
      facts: props.systemScene?.facts(peer),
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

    if (!shuttleBetween) return card.flex_none();
    return h_flex()
      .flex_none()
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
        }),
      );
  });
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
