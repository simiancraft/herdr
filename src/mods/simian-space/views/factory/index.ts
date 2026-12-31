/**
 * Factory screen chassis: flat-branches board configuration and load states
 * (`editing`, `never-loaded`, `loading`, `failed`, `stale`, and `ready`),
 * delegating rendering to focused part builders.
 */

import { v_flex } from 'gpui-base';
import type { NativeElement } from 'gpui-kit';
import { div } from 'gpui-kit';
import { BURNDOWN_BLUEPRINT } from '../../model/blueprint.data.ts';
import { estimateConfigNoticeHeight } from '../../model/factory/layout.ts';
import { previewFactory } from '../../model/factory/snapshot.ts';
import { alert } from '../../ui/alert.ts';
import type { UiTokens } from '../../ui/tokens.ts';
import { SPACE, TEXT_SIZE } from '../../ui/tokens.ts';
import { renderBoardConfigForm } from './parts/board-config-form.ts';
import { renderReadyFactory } from './parts/ready-canvas.ts';
import {
  renderEmptyReadyState,
  renderFailedState,
  renderInitialLoadingState,
  renderNeverLoadedState,
  renderRefreshingBanner,
  renderStaleBanner,
} from './parts/state-view.ts';
import type { FactoryViewProps } from './types.ts';

/** Entry point for the Factory screen canvas. */
export function renderFactoryCanvas(props: FactoryViewProps): NativeElement {
  const configNotice = props.configNotice ?? null;
  const noticeHeight = estimateConfigNoticeHeight(configNotice, props.canvasWidth);
  const effectiveCanvasHeight = Math.max(0, props.canvasHeight - noticeHeight);
  const stateBody = dispatchFactoryState(props, effectiveCanvasHeight);

  if (configNotice === null || configNotice.trim().length === 0) {
    return stateBody;
  }

  return v_flex()
    .size_full()
    .min_h(SPACE.s0)
    .child(renderConfigNoticeBanner(props.t, configNotice))
    .child(v_flex().w_full().flex_1().min_h(SPACE.s0).child(stateBody));
}

function dispatchFactoryState(props: FactoryViewProps, canvasHeight: number): NativeElement {
  const { t, loadState, boardConfigControls, nowMs, handlers } = props;

  if (boardConfigControls?.editing) {
    return renderBoardConfigForm(t, boardConfigControls, handlers, canvasHeight);
  }

  if (loadState.kind === 'never-loaded') {
    return boardConfigControls !== null
      ? renderBoardConfigForm(t, boardConfigControls, handlers, canvasHeight)
      : renderNeverLoadedState(t, canvasHeight);
  }

  const row = props.summaryFactory;
  if (
    row?.summary &&
    ((loadState.kind === 'loading' && !loadState.previous) || loadState.kind === 'failed')
  ) {
    const preview = previewFactory(row, BURNDOWN_BLUEPRINT);
    return renderReadyFactory(props, preview, row.refreshedAtMs, null, true);
  }

  if (loadState.kind === 'loading') {
    if (loadState.previous !== null) {
      return renderReadyFactory(
        props,
        loadState.previous.factory,
        loadState.previous.fetchedAtMs,
        renderRefreshingBanner(t),
      );
    }
    return renderInitialLoadingState(t, boardConfigControls, handlers, canvasHeight);
  }

  if (loadState.kind === 'failed') {
    return renderFailedState(t, loadState.failure, boardConfigControls, handlers, canvasHeight);
  }

  if (loadState.kind === 'stale') {
    const staleBanner = renderStaleBanner(
      t,
      loadState.failure,
      loadState.current.fetchedAtMs,
      nowMs,
      boardConfigControls,
      handlers,
    );
    return renderReadyFactory(
      props,
      loadState.current.factory,
      loadState.current.fetchedAtMs,
      staleBanner,
    );
  }

  const { factory, fetchedAtMs } = loadState.current;
  if (factory.stations.length === 0 && factory.cards.length === 0) {
    return renderEmptyReadyState(
      t,
      factory,
      fetchedAtMs,
      nowMs,
      boardConfigControls,
      handlers,
      canvasHeight,
    );
  }
  return renderReadyFactory(props, factory, fetchedAtMs, null);
}

function renderConfigNoticeBanner(t: UiTokens, configNotice: string): NativeElement {
  return alert(t, {
    id: 'factory-config-notice',
    tone: 'danger',
    variant: 'strip',
    contentZone: div()
      .w_full()
      .min_w(SPACE.s0)
      .whitespace_normal()
      .text_size(TEXT_SIZE.body)
      .text_color(t.error)
      .child(configNotice),
  });
}
