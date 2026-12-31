import { h_flex } from 'gpui-base';
import type { NativeElement } from 'gpui-kit';
import { div } from 'gpui-kit';
import { HEADING_FONT } from '../../../../../lib/simian-herdr-ui/skins/tokens.ts';
import { formatCountNoun } from '../../../model/format/grammar.ts';
import type { SnapshotIndex } from '../../../model/select/snapshot-index.ts';
import { hasWaitingInSubtree } from '../../../model/select/subtree.ts';
import type { Body, ExchangeItem, ScanMode, SelectionTarget } from '../../../model/types.ts';
import { button } from '../../../ui/button.ts';
import { card } from '../../../ui/card.ts';
import { disclosureToggle } from '../../../ui/disclosure.ts';
import { panel } from '../../../ui/panel.ts';
import { SPACE, TEXT_SIZE, type UiTokens } from '../../../ui/tokens.ts';
import { renderShuttleLink } from '../dock/shuttle.ts';
import type { UniverseViewHandlers } from '../types.ts';

const BELOW_FOLD_JUMP_CAP = 3;

/** Explicit cue strip whenever narrow canvas width wraps planets onto lower rows. */
export function renderBelowFoldCue(opts: {
  t: UiTokens;
  totalPeers: number;
  columnsPerRow: number;
  wrappedPeers: readonly Body[];
  selection: SelectionTarget;
  index: SnapshotIndex;
  handlers: UniverseViewHandlers;
}): NativeElement {
  const { t, totalPeers, columnsPerRow, wrappedPeers, selection, index, handlers } = opts;
  return panel(t, {
    id: 'system-below-fold-cue',
    direction: 'row',
    surface: 'dense',
    flexNone: true,
    wrap: true,
    align: 'center',
    justify: 'between',
    padding: 'bar',
    gap: 'compact',
    itemZones: [
      div()
        .text_size(TEXT_SIZE.body)
        .text_color(t.textMuted)
        .child(
          `${formatCountNoun(totalPeers, 'planet', 'planets')} · ${columnsPerRow} in first row · ↓ ${wrappedPeers.length} more below (scroll)`,
        ),
      h_flex()
        .flex_wrap()
        .items_center()
        .gap(SPACE.s6)
        .children(
          wrappedPeers.slice(0, BELOW_FOLD_JUMP_CAP).map((peer) => {
            const isSel = selection.kind === 'body' && selection.bodyId === peer.id;
            return button(t, {
              variant: 'chip',
              id: `system-below-jump-${peer.id}`,
              label: peer.label,
              tone: hasWaitingInSubtree(peer, index) ? 'attention' : 'default',
              size: 'sm',
              selected: isSel,
              onClick: (cx) => handlers.onSelectPlanet(peer.id, cx),
            });
          }),
        )
        .when(wrappedPeers.length > BELOW_FOLD_JUMP_CAP, (more) =>
          more.child(
            div()
              .text_size(TEXT_SIZE.caption)
              .text_color(t.textDim)
              .child(`+${wrappedPeers.length - BELOW_FOLD_JUMP_CAP}`),
          ),
        ),
    ],
  });
}

/** Expand or collapse trigger card appended when a system holds more than the visible peer cap. */
export function renderPeerExpansionCards(opts: {
  t: UiTokens;
  hiddenPeers: number;
  showAllPeers: boolean;
  totalPeers: number;
  maxVisiblePeers: number;
  cardWidth: number;
  handlers: UniverseViewHandlers;
}): NativeElement[] {
  const { t, hiddenPeers, showAllPeers, totalPeers, maxVisiblePeers, cardWidth, handlers } = opts;
  if (hiddenPeers > 0) {
    return [
      card(t, {
        id: 'system-peers-more',
        surface: 'panel',
        fullWidth: false,
        width: cardWidth,
        padding: 'tall',
        gap: 'sm',
        align: 'center',
        justify: 'center',
        onClick: (cx) => handlers.onToggleExpandedList('system-peers', cx),
        headerZone: div()
          .font_family(HEADING_FONT)
          .text_size(TEXT_SIZE.displayLg)
          .font_semibold()
          .text_color(t.link)
          .child(`+${hiddenPeers}`),
        contentZone: div()
          .text_size(TEXT_SIZE.bodyLg)
          .text_color(t.textMuted)
          .child(`Show all ${totalPeers} agents`),
      }),
    ];
  }
  if (showAllPeers && totalPeers > maxVisiblePeers) {
    return [
      disclosureToggle(t, {
        id: 'system-peers-fewer',
        label: `Show top ${maxVisiblePeers}`,
        expanded: true,
        variant: 'button',
        tone: 'neutral',
        onToggle: (cx) => handlers.onToggleExpandedList('system-peers', cx),
      }),
    ];
  }
  return [];
}

/** Compact shuttle strip rendered on narrow widths so shuttles never crowd planets off row 1. */
export function renderShuttleStrip(opts: {
  t: UiTokens;
  exchanges: readonly ExchangeItem[];
  selection: SelectionTarget;
  scan: ScanMode;
  nowMs: number;
  handlers: UniverseViewHandlers;
}): NativeElement {
  const { t, exchanges, selection, scan, nowMs, handlers } = opts;
  return h_flex()
    .id('system-shuttle-strip')
    .w_full()
    .flex_none()
    .flex_wrap()
    .items_center()
    .justify_center()
    .gap(SPACE.s8)
    .children(
      exchanges.map((ex) =>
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
    );
}
