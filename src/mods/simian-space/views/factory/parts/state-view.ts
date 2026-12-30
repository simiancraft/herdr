/**
 * Per-state views and status banners for Factory load states
 * (`never-loaded`, `loading`, `failed`, `stale`, and empty `ready`).
 */

import { h_flex, v_flex } from 'gpui-base';
import type { NativeElement } from 'gpui-kit';
import { div } from 'gpui-kit';
import { formatAgeAgo } from '../../../model/format/time.ts';
import type { Factory } from '../../../model/types.ts';
import { actionButton } from '../../../ui/action-button.ts';
import type { UiTokens } from '../../../ui/tokens.ts';
import { RULE, SPACE, TEXT_SIZE } from '../../../ui/tokens.ts';
import type { FactoryConfigControls, FactoryViewHandlers } from '../layout.ts';
import { factoryStateCardLayout } from '../layout.ts';

/** Renders the non-editable `never-loaded` placeholder card. */
export function renderNeverLoadedState(t: UiTokens, canvasHeight: number): NativeElement {
  return factoryStateCardLayout({
    t,
    contentZone: renderStateMessage(
      t,
      'No factory board configured',
      'No factory board is set for this workspace.',
    ),
    canvasHeight,
  });
}

/** Renders the initial `loading` card when no prior snapshot is available. */
export function renderInitialLoadingState(
  t: UiTokens,
  boardConfigControls: FactoryConfigControls | null,
  handlers: FactoryViewHandlers,
  canvasHeight: number,
): NativeElement {
  return factoryStateCardLayout({
    t,
    contentZone: v_flex()
      .w_full()
      .min_w(SPACE.s0)
      .gap(SPACE.s12)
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
            .gap(SPACE.s8)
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
  });
}

/** Renders the `failed` first-load card with Retry and Board settings actions. */
export function renderFailedState(
  t: UiTokens,
  failure: string,
  boardConfigControls: FactoryConfigControls | null,
  handlers: FactoryViewHandlers,
  canvasHeight: number,
): NativeElement {
  return factoryStateCardLayout({
    t,
    contentZone: v_flex()
      .w_full()
      .min_w(SPACE.s0)
      .gap(SPACE.s12)
      .child(renderStateMessage(t, 'Could not load factory board', failure, 'error'))
      .when(boardConfigControls !== null, (el) =>
        el.child(
          h_flex()
            .w_full()
            .gap(SPACE.s8)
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
  });
}

/** Renders the empty `ready` card when a loaded board has zero statuses and zero items. */
export function renderEmptyReadyState(
  t: UiTokens,
  factory: Factory,
  fetchedAtMs: number,
  nowMs: number,
  boardConfigControls: FactoryConfigControls | null,
  handlers: FactoryViewHandlers,
  canvasHeight: number,
): NativeElement {
  const refreshedAgo = formatAgeAgo(fetchedAtMs, nowMs) ?? 'Unknown';
  return factoryStateCardLayout({
    t,
    contentZone: v_flex()
      .w_full()
      .min_w(SPACE.s0)
      .gap(SPACE.s12)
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
            .gap(SPACE.s8)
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
  });
}

/** Renders the cyan inline banner shown above the previous snapshot during refresh. */
export function renderRefreshingBanner(t: UiTokens): NativeElement {
  return h_flex()
    .w_full()
    .px(SPACE.s12)
    .py(SPACE.s6)
    .bg(t.cyanFill)
    .border(RULE.hairline)
    .border_color(t.cyan)
    .items_center()
    .justify_between()
    .child(
      div().text_size(TEXT_SIZE.body).font_medium().text_color(t.cyan).child('Refreshing board…'),
    );
}

/** Renders the error banner shown above the last complete snapshot when refresh fails. */
export function renderStaleBanner(
  t: UiTokens,
  failure: string,
  fetchedAtMs: number,
  nowMs: number,
  boardConfigControls: FactoryConfigControls | null,
  handlers: FactoryViewHandlers,
): NativeElement {
  const snapshotAge = formatAgeAgo(fetchedAtMs, nowMs) ?? 'Unknown';
  return v_flex()
    .w_full()
    .min_w(SPACE.s0)
    .px(SPACE.s12)
    .py(SPACE.s8)
    .gap(SPACE.s6)
    .bg(t.errorFill)
    .border(RULE.hairline)
    .border_color(t.error)
    .child(
      div()
        .w_full()
        .min_w(SPACE.s0)
        .whitespace_normal()
        .text_size(TEXT_SIZE.body)
        .font_medium()
        .text_color(t.error)
        .tooltip(failure)
        .child(`Refresh failed: ${failure}`),
    )
    .child(
      h_flex()
        .w_full()
        .flex_wrap()
        .items_center()
        .justify_between()
        .gap(SPACE.s8)
        .child(
          div()
            .min_w(SPACE.s0)
            .whitespace_normal()
            .text_size(TEXT_SIZE.compact)
            .text_color(t.textMuted)
            .child(`Showing last complete snapshot (${snapshotAge})`),
        )
        .when(boardConfigControls !== null, (el) => el.child(renderStaleActions(t, handlers))),
    );
}

function renderStaleActions(t: UiTokens, handlers: FactoryViewHandlers): NativeElement {
  return h_flex()
    .gap(SPACE.s6)
    .flex_none()
    .child(
      div()
        .id('factory-stale-retry')
        .px(SPACE.s8)
        .py(SPACE.s3)
        .bg(t.panelDenseBg)
        .border(RULE.hairline)
        .border_color(t.error)
        .text_size(TEXT_SIZE.compact)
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
        .px(SPACE.s8)
        .py(SPACE.s3)
        .bg(t.panelDenseBg)
        .border(RULE.hairline)
        .border_color(t.hairline)
        .text_size(TEXT_SIZE.compact)
        .text_color(t.textMuted)
        .cursor_pointer()
        .hover((s) => s.bg(t.hoverBg).text_color(t.text))
        .on_click((_e, cx) => {
          cx.stop_propagation();
          handlers.onOpenBoardConfig(cx);
        })
        .child('Board settings'),
    );
}

function renderStateMessage(
  t: UiTokens,
  title: string,
  detail: string,
  tone: 'neutral' | 'error' = 'neutral',
): NativeElement {
  return v_flex()
    .w_full()
    .min_w(SPACE.s0)
    .gap(SPACE.s8)
    .child(
      div()
        .text_size(TEXT_SIZE.title)
        .font_semibold()
        .text_color(tone === 'error' ? t.error : t.text)
        .child(title),
    )
    .child(
      div()
        .w_full()
        .min_w(SPACE.s0)
        .whitespace_normal()
        .text_size(TEXT_SIZE.lead)
        .text_color(t.textMuted)
        .child(detail),
    );
}
