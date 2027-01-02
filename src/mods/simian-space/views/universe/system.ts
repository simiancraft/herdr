import { h_flex, v_flex } from 'gpui-base';
import type { Context, NativeElement } from 'gpui-kit';
import { cardRowZones } from '../../../../lib/simian-herdr-ui/components/carousel/card-row.ts';
import { ICONS } from '../../model/assets.ts';
import { shouldReservePlanetModelSlot } from '../../model/format/agent.ts';
import { computeSystemRowLayout, SYSTEM_SHUTTLE_SLOT_W } from '../../model/geometry.ts';
import { type InSight, stretchInSight } from '../../model/in-sight.ts';
import { areAllHostsUnavailable, isHostUnavailable } from '../../model/select/availability.ts';
import { type Lens, lensNumber, lensReading } from '../../model/select/lens.ts';
import type { SnapshotIndex } from '../../model/select/snapshot-index.ts';
import {
  hasWaitingInSubtree,
  needsPerson,
  summarizeHelpersBelow,
} from '../../model/select/subtree.ts';
import type { Body, ExchangeItem, WorkstationItem } from '../../model/types.ts';
import { emptyState } from '../../ui/empty.ts';
import { scrollArea } from '../../ui/scroll-area.ts';
import { separator } from '../../ui/separator.ts';
import { SPACE } from '../../ui/tokens.ts';
import { renderSystemDemoDock } from './dock/index.ts';
import { renderShuttleLink } from './dock/shuttle.ts';
import { renderDirectories } from './parts/directories-panel.ts';
import { helperLinkLines } from './parts/helper-links.ts';
import { peerCardRoom, planetCenterInCard, renderPeerColumn } from './parts/peer-card.ts';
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

  const planets = peers.map((body, at) => ({
    body,
    width: layout.cardWidth + (shuttleByPeerIdx.has(at) ? SYSTEM_SHUTTLE_SLOT_W : 0),
  }));
  // On a narrow window the inspector lies over the row, which then ends where the inspector begins.
  const viewWidth = Math.max(
    layout.cardWidth,
    props.canvasWidth - layout.padX - Math.max(layout.padX, props.overlayWidth ?? 0),
  );
  const { rowZone, marksZone } = planetRow(props, planets, shuttleByPeerIdx, layout, viewWidth);
  const cards = scrollArea({
    // An area without a name loses its place, so that the wheel moves nothing.
    id: `system-page-${sys.id}`,
    fill: true,
    handle: props.systemScene?.scroll,
    padding: { x: layout.padX, top: SPACE.s6, bottom: SPACE.s14 },
    gap: SPACE.s14,
    itemZones: [
      rowZone,
      separator(t),
      renderSystemFooterSection(
        props,
        props.canvasWidth - 2 * layout.padX,
        peers,
        sysExchanges,
        assignedPeers,
        sysWorkstations,
      ),
    ],
  });
  const page = v_flex().size_full();
  // Without the marks nothing stands between the chart and the cards.
  if (marksZone !== null) page.child(marksRow(marksZone, layout.padX));
  return page.child(cards);
}

/** One mark per planet, beside the chart whose colors they share; those that do not fit wrap. */
const MARKS_ROW_H = 32;

function marksRow(marksZone: NativeElement, padX: number): NativeElement {
  return h_flex()
    .id('system-buttons')
    .w_full()
    .min_h(MARKS_ROW_H)
    .flex_none()
    .items_center()
    .gap(SPACE.s10)
    .px(padX)
    .child(marksZone);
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

// One row that moves sideways; its marks stand above it and lead to what lies outside.
function planetRow(
  props: UniverseCanvasProps,
  planets: readonly { readonly body: Body; readonly width: number }[],
  shuttleByPeerIdx: ReadonlyMap<number, ExchangeItem>,
  layout: ReturnType<typeof computeSystemRowLayout>,
  viewWidth: number,
): ReturnType<typeof cardRowZones> {
  const { t, index, scan, systemScene } = props;
  if (planets.length === 0) {
    return {
      rowZone: emptyState(t, {
        variant: 'card',
        tone: 'muted',
        size: 'md',
        description: 'No active agents in this system.',
      }),
      marksZone: null,
    };
  }
  const row = systemScene?.row;
  const center = planetCenterInCard(
    layout,
    shouldReservePlanetModelSlot(
      planets.map(({ body }) => body),
      scan,
    ),
  );
  const middle = SPACE.s6 + center;
  const inSight = stretchInSight(
    systemScene?.scroll,
    middle - layout.frameSize / 2,
    middle + layout.frameSize / 2,
  );
  const cardOf = planetCards(
    props,
    planets.map(({ body }) => body),
    shuttleByPeerIdx,
    layout,
    inSight,
  );
  return cardRowZones(row?.context, {
    id: row?.id ?? 'system-row',
    label: 'Planets of this system',
    previousLabel: 'Show the planets before these',
    nextLabel: 'Show more planets',
    previousIcon: ICONS.chevronLeft,
    nextIcon: ICONS.chevronRight,
    arrowCenter: center,
    // No moon comes nearer than this to the side of its frame.
    cardEdge: (layout.cardWidth - layout.frameSize) / 2 + SPACE.s1,
    gap: layout.gap,
    viewWidth,
    marksVariant: 'line',
    reveal: row?.reveal ?? undefined,
    onMove: row?.onMove,
    onMarkPress: (planetId, cx) => props.handlers.onSelectPlanet(planetId, cx as Context),
    items: planets.map(({ body, width }, at) => {
      const style = systemScene?.styles.get(body.id);
      const ink = style === undefined ? undefined : row?.ink(style);
      return {
        id: body.id,
        width,
        label: body.label,
        mark: style?.mark ?? 'circle',
        color: ink?.color ?? t.text,
        quietColor: ink?.faintColor ?? t.textMuted,
        flag: hasWaitingInSubtree(body, index)
          ? { icon: ICONS.attention, color: t.blocked, label: 'needs you' }
          : needsPerson(body, index)
            ? { icon: ICONS.failed, color: t.error, label: 'failed' }
            : undefined,
        cardZone: (isSeen) => cardOf(body, at, isSeen),
      };
    }),
  });
}

// What all cards share is found once; a card itself is drawn only where the row asks for it.
function planetCards(
  props: UniverseCanvasProps,
  peers: readonly Body[],
  shuttleByPeerIdx: ReadonlyMap<number, ExchangeItem>,
  layout: ReturnType<typeof computeSystemRowLayout>,
  inSight: InSight | undefined,
): (peer: Body, idx: number, isSeen: boolean) => NativeElement {
  const { t, index, selection, scan, reducedMotion, nowMs, handlers } = props;
  const reserveModelSlot = shouldReservePlanetModelSlot(peers, scan);
  const helpersOf = (peer: Body) => ({
    alerts: summarizeHelpersBelow(peer.id, index).blocked.filter(
      (m) => !isHostUnavailable(m, index),
    ),
    failed: index.attention.failed.filter(
      (m) => m.rootPlanetId === peer.id && m.id !== peer.id && !isHostUnavailable(m, index),
    ),
  });
  const room = peerCardRoom(layout);
  const alertLines = Math.max(0, ...peers.map((peer) => helperLinkLines(helpersOf(peer), room)));
  const { pictures } = props;
  const seen = pictures?.within?.(inSight) ?? pictures;
  // The planet of a card that only stands ready beside the view rests.
  const unseen = pictures?.within?.(() => false) ?? pictures;
  return (peer, idx, isSeen) => {
    const moons = index.moonsByParent.get(peer.id) ?? [];
    const helperSubtree = summarizeHelpersBelow(peer.id, index);
    const hasWaiting = hasWaitingInSubtree(peer, index);
    const selected = selection.kind === 'body' && selection.bodyId === peer.id;
    const selectedMoonId = selection.kind === 'body' ? selection.bodyId : null;
    const shuttleBetween = shuttleByPeerIdx.get(idx);
    const card = renderPeerColumn(t, peer, {
      pictures: isSeen ? seen : unseen,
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
      alertLines,
      selected,
      selectedMoonId,
      scan,
      answer: props.lens
        ? {
            stepsBack: !(selected || props.lens.answers.has(peer.id)),
            ...numberOf(props.lens, peer, index, props.nowMs),
          }
        : undefined,
      usage: props.snapshot.usage,
      reducedMotion,
      moons,
      totalMoons: helperSubtree.total,
      directMoons: helperSubtree.direct,
      blockedMoons: helperSubtree.blocked,
      ...helpersOf(peer),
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
  };
}

function renderSystemFooterSection(
  props: UniverseCanvasProps,
  width: number,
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
    width,
    sysExchanges,
    assignedPeers,
    sysWorkstations,
    expandedLists: props.expandedLists,
    selection,
    nowMs,
    handlers,
  });
}

/** The number beside the name of a planet, and its tooltip where the unit is left out. */
function numberOf(
  { question, unit }: Lens,
  peer: Body,
  index: SnapshotIndex,
  nowMs: number,
): { readonly number: string | null; readonly numberTip: string | null } {
  const text = lensReading(question, peer, index, nowMs)?.text;
  if (text === undefined) return { number: null, numberTip: null };
  const number = `${text}${unit}`;
  const full = lensNumber(question, text);
  return { number, numberTip: full === number ? null : full };
}
