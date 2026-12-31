/**
 * Kitchen-sink catalogue scenes for `galactic-backdrop`.
 *
 * Exercises interactive Cinder Veil <-> Cygnus Drift opacity crossfades,
 * host-driven asynchronous star twinkle controls with live telemetry, and
 * reduced-motion static framing.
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
    'Procedural SVG skies with staggered fog-to-star transitions, independent star glints, and palette-matched shooting stars.',
  parts: ['root', 'stage', 'outgoing', 'layer', 'shootingStars', 'veil', 'hud'],
  scenes: [
    {
      id: 'galactic-backdrop-interactive',
      title: 'Staggered transitions, twinkle & shooting stars',
      description:
        'Switch between Cinder Veil and Cygnus Drift to watch nebula fog emerge before distant and foreground stars, or launch a palette-matched shooting star.',
      render: (ctx: KitRenderContext): NativeElement => {
        const { tokens: t } = resolveRenderEnvironment(ctx);
        const stageW = t.space.s32 * 20;
        const stageH = t.space.s32 * 11 + t.space.s8;

        const instance =
          ctx.host !== undefined
            ? ctx.host.use(galacticBackdropPrimitive, {
                id: LIVE_BACKDROP_ID,
                defaultScene: 'cinder',
                defaultMotion: 'twinkle',
                variant: 'framed',
                showVeil: true,
                showInstrumentation: true,
                viewportWidth: stageW,
                viewportHeight: stageH,
              })
            : galacticBackdropPrimitive.create({
                id: LIVE_BACKDROP_ID,
                defaultScene: 'cinder',
                defaultMotion: 'twinkle',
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
                  id: 'sink-gb-motion-toggle',
                  label: telemetry.motion === 'twinkle' ? 'Pause twinkle' : 'Resume twinkle',
                  variant: 'subtle',
                  density: 'compact',
                  onPress: () => {
                    if (api.getTelemetry().motion === 'twinkle') {
                      api.pause();
                    } else {
                      api.play();
                    }
                  },
                }),
                renderButton(ctx, {
                  id: 'sink-gb-shooting-star',
                  label: 'Send shooting star',
                  variant: 'outline',
                  density: 'compact',
                  disabled: ctx.reducedMotion === true || telemetry.motion !== 'twinkle',
                  onPress: () => {
                    api.triggerShootingStar();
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
      title: 'Cinder Veil independent star glints',
      description:
        'Stationary dark nebula and copper remnant shell with independent localized glints pinned to real bright stars.',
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
              motion: 'twinkle',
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
      title: 'Reduced motion vs. live twinkle',
      description:
        'Compares static reduced-motion framing (zero animation loops) beside live star twinkle.',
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
                  scene: 'cinder',
                  motion: 'twinkle',
                  reducedMotion: true,
                  variant: 'framed',
                  density: 'compact',
                  showInstrumentation: true,
                  viewportWidth: halfW,
                  viewportHeight: halfH,
                }),
              ),
            div()
              .id('scene-galactic-backdrop-live-box')
              .w(halfW)
              .h(halfH)
              .child(
                renderGalacticBackdrop(ctx, {
                  id: 'sink-galactic-backdrop-quiet',
                  scene: 'cygnus',
                  motion: 'twinkle',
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
