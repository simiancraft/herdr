import { h_flex, v_flex } from 'gpui-base';
import type { NativeElement } from 'gpui-kit';
import { div } from 'gpui-kit';
import { formatCountNoun } from '../../../model/format/grammar.ts';
import type { SnapshotIndex } from '../../../model/select/snapshot-index.ts';
import { hasWaitingInSubtree } from '../../../model/select/subtree.ts';
import type { Body, ExchangeItem, ScanMode, SelectionTarget } from '../../../model/types.ts';
import { RULE, SPACE, TEXT_SIZE, type UiTokens } from '../../../ui/tokens.ts';
import { renderShuttleLink } from '../../demo/dock.ts';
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
  return h_flex()
    .id('system-below-fold-cue')
    .w_full()
    .flex_none()
    .flex_wrap()
    .items_center()
    .justify_between()
    .gap(SPACE.s8)
    .px(SPACE.s10)
    .py(SPACE.s6)
    .bg(t.panelDenseBg)
    .border(RULE.hairline)
    .border_color(t.hairline)
    .child(
      div()
        .text_size(TEXT_SIZE.body)
        .text_color(t.textMuted)
        .child(
          `${formatCountNoun(totalPeers, 'planet', 'planets')} · ${columnsPerRow} in first row · ↓ ${wrappedPeers.length} more below (scroll)`,
        ),
    )
    .child(
      h_flex()
        .flex_wrap()
        .items_center()
        .gap(SPACE.s6)
        .children(
          wrappedPeers.slice(0, BELOW_FOLD_JUMP_CAP).map((peer) => {
            const isSel = selection.kind === 'body' && selection.bodyId === peer.id;
            return div()
              .id(`system-below-jump-${peer.id}`)
              .px(SPACE.s7)
              .py(SPACE.s2)
              .bg(isSel ? t.cyanFill : t.cardBg)
              .border(RULE.hairline)
              .border_color(
                isSel ? t.cyan : hasWaitingInSubtree(peer, index) ? t.blocked : t.hairline,
              )
              .text_size(TEXT_SIZE.caption)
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
        .when(wrappedPeers.length > BELOW_FOLD_JUMP_CAP, (more) =>
          more.child(
            div()
              .text_size(TEXT_SIZE.caption)
              .text_color(t.textDim)
              .child(`+${wrappedPeers.length - BELOW_FOLD_JUMP_CAP}`),
          ),
        ),
    );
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
      v_flex()
        .id('system-peers-more')
        .w(cardWidth)
        .py(SPACE.s28)
        .px(SPACE.s16)
        .gap(SPACE.s6)
        .items_center()
        .justify_center()
        .bg(t.panelBg)
        .border(RULE.hairline)
        .border_color(t.hairline)
        .cursor_pointer()
        .hover((s) => s.border_color(t.cyan).bg(t.hoverBg))
        .on_click((_e, cx) => handlers.onToggleExpandedList('system-peers', cx))
        .child(
          div()
            .text_size(TEXT_SIZE.displayLg)
            .font_semibold()
            .text_color(t.link)
            .child(`+${hiddenPeers}`),
        )
        .child(
          div()
            .text_size(TEXT_SIZE.bodyLg)
            .text_color(t.textMuted)
            .child(`Show all ${totalPeers} agents`),
        ),
    ];
  }
  if (showAllPeers && totalPeers > maxVisiblePeers) {
    return [
      v_flex()
        .id('system-peers-fewer')
        .px(SPACE.s14)
        .py(SPACE.s10)
        .items_center()
        .justify_center()
        .bg(t.panelBg)
        .border(RULE.hairline)
        .border_color(t.hairline)
        .cursor_pointer()
        .hover((s) => s.border_color(t.cyan).bg(t.hoverBg))
        .on_click((_e, cx) => handlers.onToggleExpandedList('system-peers', cx))
        .child(
          div()
            .text_size(TEXT_SIZE.body)
            .text_color(t.textMuted)
            .child(`Show top ${maxVisiblePeers}`),
        ),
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
