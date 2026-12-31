/**
 * Kitchen-sink catalogue scenes for `galactic-backdrop`.
 *
 * Exercises interactive Cygnus Drift <-> Cinder Veil crossfade transitions,
 * camera bias and motion controls with live telemetry, the 6-plane Cinder Veil
 * copper shell and anchored lights, and reduced-motion / quiet-map framing.
 */

import { h_flex, v_flex } from 'gpui-base';
import { div, type NativeElement } from 'gpui-kit';
import { type KitRenderContext, resolveRenderEnvironment } from '../../adapter/render-part.ts';
import { renderButton } from '../button/button.ts';
import type { KitCatalogueEntry } from '../scene-types.ts';
import {
  type GalacticBackdropApi,
  galacticBackdropPrimitive,
  renderGalacticBackdrop,
} from './galactic-backdrop.ts';

const LIVE_BACKDROP_ID = 'sink-galactic-backdrop-live';

export const GALACTIC_BACKDROP_CATALOGUE_ENTRY: KitCatalogueEntry = {
  id: 'galactic-backdrop',
  title: 'Galactic Backdrop',
  category: 'canvas-and-charts',
  summary:
    'Layered procedural SVG skies with 48-second figure-eight parallax, preset crossfades, and telemetry.',
  parts: ['root', 'stage', 'outgoing', 'layer', 'veil', 'hud'],
  scenes: [
    {
      id: 'galactic-backdrop-interactive',
      title: 'Interactive transitions & telemetry',
      description:
        'Crossfade between Cygnus Drift and Cinder Veil, bias camera parallax, or pause motion while watching live telemetry.',
      render: (ctx: KitRenderContext): NativeElement => {
        const { tokens: t } = resolveRenderEnvironment(ctx);
        const stageW = t.space.s32 * 20;
        const stageH = t.space.s32 * 11 + t.space.s8;

        const instance =
          ctx.host !== undefined
            ? ctx.host.use(galacticBackdropPrimitive, {
                id: LIVE_BACKDROP_ID,
                defaultScene: 'cygnus',
                defaultMotion: 'auto',
                variant: 'framed',
                showVeil: true,
                showInstrumentation: true,
                viewportWidth: stageW,
                viewportHeight: stageH,
              })
            : galacticBackdropPrimitive.create({
                id: LIVE_BACKDROP_ID,
                defaultScene: 'cygnus',
                defaultMotion: 'auto',
                variant: 'framed',
                showVeil: true,
                showInstrumentation: true,
                viewportWidth: stageW,
                viewportHeight: stageH,
              });

        const telemetry = instance.api.getTelemetry();
        const api: GalacticBackdropApi = instance.api;

        return v_flex()
          .id('scene-galactic-backdrop-interactive')
          .gap(t.space.s8)
          .w_full()
          .child(
            h_flex()
              .id('scene-galactic-backdrop-controls')
              .gap(t.space.s6)
              .items_center()
              .children([
                renderButton(ctx, {
                  id: 'sink-gb-preset-cygnus',
                  label: 'Cygnus Drift',
                  variant: telemetry.scene === 'cygnus' ? 'solid' : 'outline',
                  tone: telemetry.scene === 'cygnus' ? 'accent' : 'neutral',
                  density: 'compact',
                  onPress: () => {
                    api.setScene('cygnus', { source: 'pointer' });
                  },
                }),
                renderButton(ctx, {
                  id: 'sink-gb-preset-cinder',
                  label: 'Cinder Veil',
                  variant: telemetry.scene === 'cinder' ? 'solid' : 'outline',
                  tone: telemetry.scene === 'cinder' ? 'accent' : 'neutral',
                  density: 'compact',
                  onPress: () => {
                    api.setScene('cinder', { source: 'pointer' });
                  },
                }),
                renderButton(ctx, {
                  id: 'sink-gb-motion-toggle',
                  label: telemetry.motion === 'auto' ? 'Pause drift' : 'Resume drift',
                  variant: 'subtle',
                  density: 'compact',
                  onPress: () => {
                    if (api.getTelemetry().motion === 'auto') {
                      api.pause();
                    } else {
                      api.play();
                    }
                  },
                }),
                renderButton(ctx, {
                  id: 'sink-gb-camera-left',
                  label: 'Pan left',
                  variant: 'ghost',
                  density: 'compact',
                  onPress: () => {
                    api.setCamera(-0.85, -0.35);
                  },
                }),
                renderButton(ctx, {
                  id: 'sink-gb-camera-center',
                  label: 'Center',
                  variant: 'ghost',
                  density: 'compact',
                  onPress: () => {
                    api.setCamera(0, 0);
                  },
                }),
                renderButton(ctx, {
                  id: 'sink-gb-camera-right',
                  label: 'Pan right',
                  variant: 'ghost',
                  density: 'compact',
                  onPress: () => {
                    api.setCamera(0.85, 0.35);
                  },
                }),
              ]),
          )
          .child(
            div()
              .id('scene-galactic-backdrop-stage-box')
              .w(stageW)
              .h(stageH)
              .child(
                renderGalacticBackdrop(ctx, {
                  id: LIVE_BACKDROP_ID,
                  instance,
                  variant: 'framed',
                  showVeil: true,
                  showInstrumentation: true,
                  viewportWidth: stageW,
                  viewportHeight: stageH,
                }),
              ),
          );
      },
    },
    {
      id: 'galactic-backdrop-cinder-veil',
      title: 'Cinder Veil six-plane stack',
      description:
        'Renders the dusty copper shell, distant and foreground starfields, and gas- and shell-anchored lights on separate depth planes.',
      render: (ctx: KitRenderContext): NativeElement => {
        const { tokens: t } = resolveRenderEnvironment(ctx);
        const stageW = t.space.s32 * 20;
        const stageH = t.space.s32 * 11 + t.space.s8;
        return div()
          .id('scene-galactic-backdrop-cinder-box')
          .w(stageW)
          .h(stageH)
          .child(
            renderGalacticBackdrop(ctx, {
              id: 'sink-galactic-backdrop-cinder',
              scene: 'cinder',
              motion: 'auto',
              variant: 'framed',
              showInstrumentation: true,
              viewportWidth: stageW,
              viewportHeight: stageH,
            }),
          );
      },
    },
    {
      id: 'galactic-backdrop-reduced-motion',
      title: 'Reduced motion & quiet map framing',
      description:
        'Compares static reduced-motion framing against half-amplitude drift suited to dense map views.',
      render: (ctx: KitRenderContext): NativeElement => {
        const { tokens: t } = resolveRenderEnvironment(ctx);
        const halfW = t.space.s32 * 10;
        const halfH = t.space.s32 * 6;
        return h_flex()
          .id('scene-galactic-backdrop-motion-compare')
          .gap(t.space.s12)
          .w_full()
          .children([
            div()
              .id('scene-galactic-backdrop-static-box')
              .w(halfW)
              .h(halfH)
              .child(
                renderGalacticBackdrop(ctx, {
                  id: 'sink-galactic-backdrop-static',
                  scene: 'cygnus',
                  motion: 'auto',
                  reducedMotion: true,
                  variant: 'framed',
                  density: 'compact',
                  showInstrumentation: true,
                  viewportWidth: halfW,
                  viewportHeight: halfH,
                }),
              ),
            div()
              .id('scene-galactic-backdrop-quiet-box')
              .w(halfW)
              .h(halfH)
              .child(
                renderGalacticBackdrop(ctx, {
                  id: 'sink-galactic-backdrop-quiet',
                  scene: 'cinder',
                  motion: 'auto',
                  motionScale: 0.5,
                  variant: 'framed',
                  density: 'compact',
                  showVeil: true,
                  showInstrumentation: true,
                  viewportWidth: halfW,
                  viewportHeight: halfH,
                }),
              ),
          ]);
      },
    },
  ],
};
