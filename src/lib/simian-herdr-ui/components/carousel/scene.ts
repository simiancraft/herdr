/**
 * Kitchen-sink catalogue scenes for `carousel`, covering an interactive
 * multi-slide gallery with real galaxy and planet artwork, a single-item
 * carousel with both disc arrows disabled, a last-page boundary state, and an
 * unavailable-image slide fallback.
 */

import { h_flex, v_flex } from 'gpui-base';
import { div, type NativeElement } from 'gpui-kit';
import { type KitRenderContext, resolveRenderEnvironment } from '../../adapter/render-part.ts';
import type { KitCatalogueEntry } from '../scene-types.ts';
import { renderTabs } from '../tabs/tabs.ts';
import { type CarouselSlideInput, renderCarousel } from './carousel.ts';

const GALLERY_SLIDES: readonly CarouselSlideInput[] = [
  {
    id: 'galaxy',
    caption: 'Outer Rim',
    src: 'mods/simian-space/galaxy.webp',
    ariaLabel: 'Outer Rim',
  },
  {
    id: 'planet-0',
    caption: 'Kepler Basin',
    src: 'mods/simian-space/planet-0.webp',
    ariaLabel: 'Kepler Basin',
  },
  {
    id: 'planet-1',
    caption: 'Verdant Orbit',
    src: 'mods/simian-space/planet-1.webp',
    ariaLabel: 'Verdant Orbit',
  },
  {
    id: 'planet-2',
    caption: 'Basalt Frontier',
    src: 'mods/simian-space/planet-2.webp',
    ariaLabel: 'Basalt Frontier',
  },
];

export const CAROUSEL_CATALOGUE_ENTRY: KitCatalogueEntry = {
  id: 'carousel',
  title: 'Carousel',
  category: 'basics',
  summary: 'Browse images one slide at a time.',
  parts: [
    'root',
    'controls',
    'previous',
    'viewport',
    'track',
    'slide',
    'media',
    'caption',
    'next',
    'position',
  ],
  scenes: [
    {
      id: 'carousel-tiles',
      title: 'A row of tiles to choose from',
      description: 'Small pictures with the name beside them. The arrows choose the next one.',
      render: (ctx) =>
        renderCarousel(ctx, {
          id: 'scene-carousel-tiles',
          label: 'Workshops',
          captionPlacement: 'beside',
          slideSize: { width: 180, mediaWidth: 40, mediaHeight: 40 },
          showPosition: false,
          previousLabel: 'Previous workshop',
          nextLabel: 'Next workshop',
          items: ['Kiln', 'Loom', 'Forge', 'Press', 'Lathe'].map((name) => ({
            id: name.toLowerCase(),
            caption: name,
            unavailableLabel: name.slice(0, 1),
          })),
        }),
    },
    {
      id: 'carousel-missions',
      title: 'Mission log',
      description: 'Filter by status, then choose a mission or move with the arrows.',
      render: (ctx) => {
        const { tokens: t } = resolveRenderEnvironment(ctx);
        const logs = [
          ['First light', 'Survey', 'galaxy', 'Current'],
          ['Verdant orbit', 'Relay', 'planet-1', 'Current'],
          ['Blue corridor', 'Transit', 'galaxy-15', 'Current'],
          ['Ash fields', 'Survey', 'planet-2', 'Current'],
          ['South beacon', 'Relay', 'planet-4', 'Complete'],
          ['Twin signals', 'Transit', 'galaxy-16', 'Complete'],
          ['Lost contact', 'Relay', 'planet-0', 'Failed'],
        ] as const;
        const visibleSlides = (ctx.canvasWidth ?? 0) >= 800 ? 4 : 2;
        return v_flex()
          .w_full()
          .max_w(t.space.s32 * 21 + t.space.s8)
          .child(
            renderTabs(ctx, {
              id: 'sink-mission-tabs',
              label: 'Mission status',
              defaultValue: 'Current',
              density: 'compact',
              items: ['Current', 'Complete', 'Failed', 'All'].map((status) => ({
                value: status,
                label: status,
                contentZone: renderCarousel(ctx, {
                  id: `missions-${status}`,
                  label: `${status} missions`,
                  visibleSlides,
                  items: logs
                    .filter((item) => status === 'All' || status === item[3])
                    .map(([name, kind, src, state]) => ({
                      id: src,
                      caption: name,
                      ariaLabel: `${name}, ${kind}, ${state}`,
                      src: `mods/simian-space/${src}.webp`,
                      captionZone: h_flex()
                        .items_center()
                        .w_full()
                        .justify_between()
                        .child(
                          v_flex()
                            .min_w(t.space.s0)
                            .child(div().truncate().child(name))
                            .child(
                              div()
                                .text_size(t.fontSize.xs)
                                .text_color(t.colors.soft)
                                .child(kind.toUpperCase()),
                            ),
                        )
                        .child(
                          div()
                            .text_color(
                              state === 'Failed'
                                ? t.colors.danger
                                : state === 'Complete'
                                  ? t.colors.success
                                  : t.colors.accent,
                            )
                            .child(state === 'Complete' ? '✓' : state === 'Failed' ? '!' : '◎'),
                        ),
                    })),
                }),
              })),
            }),
          );
      },
    },
    {
      id: 'carousel-interactive-gallery',
      title: 'Gallery',
      description: 'Choose a slide. The cyan line stays under its title as you browse.',
      render: (ctx: KitRenderContext): NativeElement => {
        const { tokens } = resolveRenderEnvironment(ctx);
        return v_flex()
          .id('scene-carousel-gallery')
          .gap(tokens.space.s12)
          .w_full()
          .children([
            renderCarousel(ctx, {
              id: 'sink-carousel-regular',
              label: 'Sector imagery',
              defaultIndex: 1,
              density: 'regular',
              visibleSlides: 2,
              items: GALLERY_SLIDES,
            }),
            renderCarousel(ctx, {
              id: 'sink-carousel-compact',
              label: 'Compact sector imagery',
              defaultIndex: 0,
              density: 'compact',
              visibleSlides: 2,
              items: GALLERY_SLIDES,
            }),
          ]);
      },
    },
    {
      id: 'carousel-boundaries-and-single',
      title: 'First and last slides',
      description: 'Compare the arrows for a single image and the last image in a set.',
      render: (ctx: KitRenderContext): NativeElement => {
        const { tokens } = resolveRenderEnvironment(ctx);
        return v_flex()
          .id('scene-carousel-boundaries')
          .gap(tokens.space.s12)
          .w_full()
          .children([
            renderCarousel(ctx, {
              id: 'sink-carousel-single',
              label: 'Single survey slide',
              items: [
                {
                  id: 'solo-galaxy',
                  caption: 'Sole Beacon',
                  src: 'mods/simian-space/galaxy.webp',
                },
              ],
            }),
            renderCarousel(ctx, {
              id: 'sink-carousel-last',
              label: 'Last-page boundary',
              defaultIndex: 1,
              items: [
                {
                  id: 'bound-planet-0',
                  caption: 'Kepler Basin',
                  src: 'mods/simian-space/planet-0.webp',
                },
                {
                  id: 'bound-planet-1',
                  caption: 'Verdant Orbit',
                  src: 'mods/simian-space/planet-1.webp',
                  focused: true,
                },
              ],
            }),
          ]);
      },
    },
    {
      id: 'carousel-unavailable-image',
      title: 'Missing images',
      description: 'The title and position remain visible when an image is unavailable.',
      render: (ctx: KitRenderContext): NativeElement =>
        renderCarousel(ctx, {
          id: 'sink-carousel-unavailable',
          label: 'Survey imagery with missing frames',
          defaultIndex: 1,
          items: [
            {
              id: 'missing-null',
              caption: 'Signal Lost',
              src: null,
              unavailableLabel: 'Image unavailable',
            },
            {
              id: 'failed-frame',
              caption: 'Relay Offline',
              src: 'mods/simian-space/planet-1.webp',
              imageFailed: true,
              unavailableLabel: 'Load failed',
            },
          ],
        }),
    },
  ],
};
