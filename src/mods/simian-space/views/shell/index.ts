/** Workspace shell chassis: mounts sky backdrop, persistent chrome zones, and caller content zones. */

import type { Context, MouseButtonEvent, NativeElement } from 'gpui-kit';
import { div } from 'gpui-kit';
import type { KitRenderContext } from '../../../../lib/simian-herdr-ui/adapter/render-part.ts';
import { renderGalacticBackdrop } from '../../../../lib/simian-herdr-ui/components/galactic-backdrop/galactic-backdrop.ts';
import { INSPECTOR_W } from '../../model/geometry.ts';
import { renderActionNoticeBar, renderBottomBar } from './bottom-bar.ts';
import { workspaceLayout } from './layout.ts';
import { renderFocusHintBar } from './parts/focus-hint-bar.ts';
import { renderLeftRail } from './rail.ts';
import { renderTopBar } from './top-bar.ts';
import type { ShellProps } from './types.ts';

interface WorkspaceShellProps {
  shellProps: ShellProps;
  viewportWidth: number;
  viewportHeight: number;
  backdropContext?: KitRenderContext | undefined;
  canvasZone: NativeElement;
  inspectorZone: NativeElement | null;
  actionNotice: string | null;
  onDismissActionNotice: (cx: Context) => void;
  focusHintText: string | null;
  modalZone?: NativeElement | null;
  onInspectorMouseDown: (event: MouseButtonEvent, cx: Context) => void;
}

/** Composes the full workspace shell around the active screen canvas and optional inspector. */
export function renderWorkspaceShell(props: WorkspaceShellProps): NativeElement {
  const { shellProps, viewportWidth, viewportHeight } = props;
  const { t, narrowWindow } = shellProps;
  const focusedMemberId = shellProps.focusedMemberId ?? null;

  const skyZone = div()
    .id('simian-space-sky')
    .absolute()
    .inset_0()
    .overflow_hidden()
    .child(
      renderGalacticBackdrop(
        props.backdropContext ?? {
          reducedMotion: shellProps.reducedMotion,
          canvasWidth: viewportWidth,
        },
        {
          id: 'simian-space-galactic-backdrop',
          scene: 'cinder',
          motion: 'auto',
          variant: 'ambient',
          reducedMotion: shellProps.reducedMotion,
          viewportWidth,
          viewportHeight,
        },
      ),
    );

  const actionNoticeZone =
    props.actionNotice !== null
      ? renderActionNoticeBar(
          t,
          props.actionNotice,
          props.onDismissActionNotice,
          focusedMemberId === 'action-notice-dismiss',
        )
      : null;

  const focusHintZone =
    props.focusHintText !== null ? renderFocusHintBar(t, props.focusHintText) : null;

  return workspaceLayout({
    t,
    narrowWindow,
    inspectorWidth: INSPECTOR_W,
    skyZone,
    topBarZone: renderTopBar(shellProps),
    railZone: renderLeftRail(shellProps),
    canvasZone: props.canvasZone,
    inspectorZone: props.inspectorZone,
    actionNoticeZone,
    focusHintZone,
    bottomBarZone: renderBottomBar(shellProps),
    modalZone: props.modalZone ?? null,
    onInspectorMouseDown: props.onInspectorMouseDown,
  });
}
