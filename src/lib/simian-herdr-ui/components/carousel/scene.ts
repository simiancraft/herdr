/**
 * Kitchen-sink catalogue scenes for `carousel`, covering an interactive
 * multi-slide gallery with real galaxy and planet artwork, a single-item
 * carousel with both disc arrows disabled, a last-page boundary state, and an
 * unavailable-image slide fallback.
 */

import { v_flex } from 'gpui-base';
import type { NativeElement } from 'gpui-kit';
import { type KitRenderContext, resolveRenderEnvironment } from '../../adapter/render-part.ts';
import type { KitCatalogueEntry } from '../scene-types.ts';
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
              items: GALLERY_SLIDES.slice(0, 2),
            }),
            renderCarousel(ctx, {
              id: 'sink-carousel-compact',
              label: 'Compact sector imagery',
              defaultIndex: 0,
              density: 'compact',
              items: GALLERY_SLIDES.slice(2),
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
