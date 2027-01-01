/** Workspace shell chassis: mounts sky backdrop, persistent chrome zones, and caller content zones. */

import { v_flex } from 'gpui-base';
import type { Context, MouseButtonEvent, NativeElement } from 'gpui-kit';
import { div, image } from 'gpui-kit';
import type { KitRenderContext } from '../../../../lib/simian-herdr-ui/adapter/render-part.ts';
import {
  type ActiveShootingStar,
  renderGalacticBackdrop,
  type SkyBlendLayer,
  type StarRevealBreath,
} from '../../../../lib/simian-herdr-ui/components/galactic-backdrop/galactic-backdrop.ts';
import { computeSkyCoverBox } from '../../../../lib/simian-herdr-ui/components/galactic-backdrop/motion.ts';
import type { ShootingStarPalette } from '../../../../lib/simian-herdr-ui/components/galactic-backdrop/skies.ts';
import { renderPopover } from '../../../../lib/simian-herdr-ui/components/popover/popover.ts';
import type { FocusHintLine } from '../../model/focus/types.ts';
import { INSPECTOR_W } from '../../model/geometry.ts';
import { OPACITY, SPACE } from '../../ui/tokens.ts';
import { renderActionNoticeBar, renderBottomBar } from './bottom-bar.ts';
import { workspaceLayout } from './layout.ts';
import { renderFocusHintBar } from './parts/focus-hint-bar.ts';
import { renderLegendSummary } from './parts/universe-rail-cards.ts';
import { renderLeftRail } from './rail.ts';
import { renderTopBar } from './top-bar.ts';
import type { ShellProps } from './types.ts';

interface WorkspaceShellProps {
  shellProps: ShellProps;
  viewportWidth: number;
  viewportHeight: number;
  placeSky?: {
    scene?: 'cinder' | 'cygnus' | 'plain';
    palette?: ShootingStarPalette;
    overlays: readonly SkyBlendLayer[];
    starReveal?: StarRevealBreath | null;
    shootingStar?: ActiveShootingStar | null;
    path: string | null;
    customPicture?: boolean;
    topCustomPicture?: boolean;
    preload: string | null;
    loaded: (cx: Context) => void;
  } | null;
  backdropContext?: KitRenderContext | undefined;
  canvasZone: NativeElement;
  inspectorZone: NativeElement | null;
  actionNotice: string | null;
  onDismissActionNotice: (cx: Context) => void;
  focusHint: FocusHintLine | null;
  modalZone?: NativeElement | null;
  onInspectorMouseDown: (event: MouseButtonEvent, cx: Context) => void;
  /** Optional hook to time shell chrome zones and build the HUD overlay after all zones finish. */
  buildHudOverlay?: (chromeTimings: {
    readonly topBarMs: number;
    readonly railMs: number;
    readonly bottomBarMs: number;
  }) => NativeElement | null;
}

/** Composes the full workspace shell around the active screen canvas and optional inspector. */
export function renderWorkspaceShell(props: WorkspaceShellProps): NativeElement {
  const { shellProps, viewportWidth, viewportHeight, buildHudOverlay } = props;
  const { t, narrowWindow } = shellProps;
  const focusedMemberId = shellProps.focusedMemberId ?? null;

  const placeSky = props.placeSky?.path;
  const skyZone = div().id('simian-space-sky').absolute().inset_0().overflow_hidden();
  const scene = props.placeSky?.scene ?? 'cinder';
  const customPicture =
    props.placeSky?.customPicture === true || props.placeSky?.topCustomPicture === true;
  if (scene !== 'plain') {
    if (customPicture) {
      // User own picture: no procedural star layers, no glints, and no shooting stars.
      const cover = computeSkyCoverBox(viewportWidth, viewportHeight);
      const baseSrc = placeSky ?? `mods/simian-space/sky-${scene}-base.svg`;
      skyZone.child(
        image(baseSrc)
          .absolute()
          .left(cover.centerLeft)
          .top(cover.centerTop)
          .w(cover.width)
          .h(cover.height),
      );
      if (!shellProps.reducedMotion) {
        for (const overlay of props.placeSky?.overlays ?? []) {
          const overlaySrc = overlay.path ?? `mods/simian-space/sky-${scene}-base.svg`;
          const layer = div()
            .id(`simian-space-own-blend-${overlay.id}`)
            .absolute()
            .inset_0()
            .overflow_hidden()
            .opacity(overlay.active ? OPACITY.full : SPACE.s0)
            .transition('opacity', {
              duration: overlay.duration,
              ...(overlay.delay !== undefined ? { delay: overlay.delay } : {}),
              easing: overlay.easing ?? 'ease-out',
            })
            .child(
              image(overlaySrc)
                .absolute()
                .left(cover.centerLeft)
                .top(cover.centerTop)
                .w(cover.width)
                .h(cover.height),
            );
          if (!overlay.active) {
            layer.on_size_change((size, cx) => {
              if (size.width > 0) overlay.mounted(cx);
            });
          }
          skyZone.child(layer);
        }
      }
      skyZone.child(div().id('simian-space-sky-scrim').absolute().inset_0().bg(t.panelDenseBg));
    } else {
      skyZone.child(
        renderGalacticBackdrop(
          props.backdropContext ?? {
            reducedMotion: shellProps.reducedMotion,
            canvasWidth: viewportWidth,
          },
          {
            id: 'simian-space-galactic-backdrop',
            scene,
            baseOverlays: props.placeSky?.overlays,
            starReveal: props.placeSky?.starReveal,
            shootingStarPalette: props.placeSky?.palette,
            activeShootingStar: props.placeSky?.shootingStar,
            resolveLayerSrc: placeSky
              ? (_scene, plane) =>
                  plane.id === 'base'
                    ? placeSky
                    : `mods/simian-space/sky-${scene}-${plane.assetSuffix}.svg`
              : undefined,
            motion: 'twinkle',
            variant: 'ambient',
            reducedMotion: shellProps.reducedMotion,
            viewportWidth,
            viewportHeight,
          },
        ),
      );
    }
  }

  const pending = props.placeSky?.preload;
  if (pending) {
    const hidden = 0;
    skyZone.child(
      div()
        .id(`sky-preload-${pending}`)
        .absolute()
        .on_size_change((size, cx) => {
          if (size.width > 0) props.placeSky?.loaded(cx);
        })
        .child(image(pending))
        .opacity(hidden),
    );
  }
  const actionNoticeZone =
    props.actionNotice !== null
      ? renderActionNoticeBar(
          t,
          props.actionNotice,
          props.onDismissActionNotice,
          focusedMemberId === 'action-notice-dismiss',
        )
      : null;

  const focusHintZone = props.focusHint !== null ? renderFocusHintBar(t, props.focusHint) : null;

  let topBarZone: NativeElement;
  let railZone: NativeElement;
  let bottomBarZone: NativeElement;
  let hudOverlayZone: NativeElement | null = null;

  if (buildHudOverlay !== undefined) {
    const tTop0 = Date.now();
    topBarZone = renderTopBar(shellProps);
    const tTop1 = Date.now();
    railZone = renderLeftRail(shellProps);
    const tRail1 = Date.now();
    bottomBarZone = renderBottomBar(shellProps);
    const tBot1 = Date.now();
    hudOverlayZone = buildHudOverlay({
      topBarMs: tTop1 - tTop0,
      railMs: tRail1 - tTop1,
      bottomBarMs: tBot1 - tRail1,
    });
  } else {
    topBarZone = renderTopBar(shellProps);
    railZone = renderLeftRail(shellProps);
    bottomBarZone = renderBottomBar(shellProps);
  }

  let canvasZone = props.canvasZone;
  if (
    shellProps.tab === 'universe' &&
    shellProps.compactMap &&
    !shellProps.inspectorOpen &&
    props.backdropContext
  ) {
    const legend = renderPopover(props.backdropContext, {
      id: 'universe-legend',
      triggerLabel: 'Legend',
      title: 'Legend & Signals',
      anchor: 'bottom_right',
      contentZone: renderLegendSummary(t, shellProps.index.hasUnknownStatus),
    });
    canvasZone = v_flex()
      .size_full()
      .relative()
      .child(canvasZone)
      .child(
        div()
          .absolute()
          .right(SPACE.s12)
          .bottom(SPACE.s24 * 2)
          .child(legend),
      );
  }
  return workspaceLayout({
    t,
    narrowWindow,
    inspectorWidth: INSPECTOR_W,
    skyZone,
    topBarZone,
    railZone,
    canvasZone,
    inspectorZone: props.inspectorZone,
    actionNoticeZone,
    focusHintZone,
    bottomBarZone,
    ...(hudOverlayZone !== null ? { hudOverlayZone } : {}),
    modalZone: props.modalZone ?? null,
    onInspectorMouseDown: props.onInspectorMouseDown,
  });
}
