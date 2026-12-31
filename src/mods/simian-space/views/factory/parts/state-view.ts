/**
 * Per-state views and status banners for Factory load states
 * (`never-loaded`, `loading`, `failed`, `stale`, and empty `ready`).
 */

import { h_flex, v_flex } from 'gpui-base';
import type { NativeElement } from 'gpui-kit';
import { div } from 'gpui-kit';
import { formatAgeAgo } from '../../../model/format/time.ts';
import type { Factory } from '../../../model/types.ts';
import { alert } from '../../../ui/alert.ts';
import { button } from '../../../ui/button.ts';
import { emptyState } from '../../../ui/empty.ts';
import type { UiTokens } from '../../../ui/tokens.ts';
import { SPACE, TEXT_SIZE } from '../../../ui/tokens.ts';
import { factoryStateCardLayout } from '../layout.ts';
import type { FactoryViewHandlers } from '../types.ts';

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
export function renderInitialLoadingState(t: UiTokens, canvasHeight: number): NativeElement {
  return factoryStateCardLayout({
    t,
    contentZone: renderStateMessage(
      t,
      'Loading factory board...',
      'Fetching GitHub Projects v2 board columns and items.',
    ),
    canvasHeight,
  });
}

/** Renders the `failed` first-load card with a Retry action when registered. */
export function renderFailedState(
  t: UiTokens,
  failure: string,
  registered: boolean,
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
      .when(registered, (el) =>
        el.child(
          h_flex()
            .w_full()
            .gap(SPACE.s8)
            .child(
              button(t, {
                variant: 'action',
                id: 'factory-failed-retry',
                label: 'Retry',
                active: true,
                onClick: (cx) => handlers.onRefreshBoard(cx),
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
  registered: boolean,
  handlers: FactoryViewHandlers,
  canvasHeight: number,
): NativeElement {
  const refreshedClause =
    fetchedAtMs <= 0
      ? 'Not read yet'
      : `Refreshed ${formatAgeAgo(fetchedAtMs, nowMs) ?? 'Unknown'}`;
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
          `${factory.name} · ${refreshedClause}. No statuses or items were returned by the board.`,
        ),
      )
      .when(registered, (el) =>
        el.child(
          h_flex()
            .w_full()
            .gap(SPACE.s8)
            .child(
              button(t, {
                variant: 'action',
                id: 'factory-empty-refresh',
                label: 'Refresh',
                active: true,
                onClick: (cx) => handlers.onRefreshBoard(cx),
              }),
            ),
        ),
      ),
    canvasHeight,
  });
}

/** Renders the cyan inline banner shown above the previous snapshot during refresh. */
export function renderRefreshingBanner(t: UiTokens): NativeElement {
  return alert(t, {
    tone: 'cyan',
    variant: 'card',
    contentZone: div()
      .text_size(TEXT_SIZE.body)
      .font_medium()
      .text_color(t.cyan)
      .child('Refreshing board…'),
  });
}

/** Renders the error banner shown above the last complete snapshot when refresh fails. */
export function renderStaleBanner(
  t: UiTokens,
  failure: string,
  fetchedAtMs: number,
  nowMs: number,
  registered: boolean,
  handlers: FactoryViewHandlers,
): NativeElement {
  const snapshotAge =
    fetchedAtMs <= 0 ? 'Not read yet' : (formatAgeAgo(fetchedAtMs, nowMs) ?? 'Unknown');
  return alert(t, {
    tone: 'danger',
    variant: 'card',
    titleZone: div()
      .w_full()
      .min_w(SPACE.s0)
      .whitespace_normal()
      .text_size(TEXT_SIZE.body)
      .font_medium()
      .text_color(t.error)
      .tooltip(failure)
      .child(`Refresh failed: ${failure}`),
    contentZone: div()
      .min_w(SPACE.s0)
      .whitespace_normal()
      .text_size(TEXT_SIZE.compact)
      .text_color(t.textMuted)
      .child(`Showing last complete snapshot (${snapshotAge})`),
    actionZone: registered ? renderStaleActions(t, handlers) : null,
  });
}

function renderStaleActions(t: UiTokens, handlers: FactoryViewHandlers): NativeElement {
  return h_flex()
    .gap(SPACE.s6)
    .flex_none()
    .child(
      button(t, {
        variant: 'compact',
        id: 'factory-stale-retry',
        label: 'Retry',
        tone: 'danger',
        size: 'md',
        onClick: (cx) => handlers.onRefreshBoard(cx),
      }),
    );
}

function renderStateMessage(
  t: UiTokens,
  title: string,
  detail: string,
  tone: 'neutral' | 'error' = 'neutral',
): NativeElement {
  return emptyState(t, {
    variant: 'block',
    tone: tone === 'error' ? 'danger' : 'primary',
    size: 'md',
    title,
    description: detail,
  });
}
