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
    ariaLabel: 'Outer Rim, 1 of 4',
  },
  {
    id: 'planet-0',
    caption: 'Kepler Basin',
    src: 'mods/simian-space/planet-0.webp',
    ariaLabel: 'Kepler Basin, 2 of 4',
  },
  {
    id: 'planet-1',
    caption: 'Verdant Orbit',
    src: 'mods/simian-space/planet-1.webp',
    ariaLabel: 'Verdant Orbit, 3 of 4',
  },
  {
    id: 'planet-2',
    caption: 'Basalt Frontier',
    src: 'mods/simian-space/planet-2.webp',
    ariaLabel: 'Basalt Frontier, 4 of 4',
  },
];

export const CAROUSEL_CATALOGUE_ENTRY: KitCatalogueEntry = {
  id: 'carousel',
  title: 'Carousel',
  category: 'basics',
  summary:
    'Bounded landscape slide gallery with outside disc arrows, roving keyboard navigation across slides, cyan selected caption edges, and an end-aligned position readout.',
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
      title: 'Interactive Multi-Slide Gallery',
      description:
        'Landscape slides with real galaxy and planet art, cyan selected caption edge preserved through hover, outside disc arrows, and compact versus regular density.',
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
              items: GALLERY_SLIDES,
            }),
            renderCarousel(ctx, {
              id: 'sink-carousel-compact',
              label: 'Compact sector imagery',
              defaultIndex: 0,
              density: 'compact',
              items: GALLERY_SLIDES.slice(0, 3),
            }),
          ]);
      },
    },
    {
      id: 'carousel-boundaries-and-single',
      title: 'Single Item & Last-Page Boundary',
      description:
        'Verifies disabled previous and next disc arrows on a single-item collection and the disabled next arrow on the last slide with a reserved focus frame.',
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
              defaultIndex: 2,
              items: [
                {
                  id: 'bound-galaxy',
                  caption: 'Outer Rim',
                  src: 'mods/simian-space/galaxy.webp',
                },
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
      title: 'Unavailable Image Fallback',
      description:
        'Slides with a null source or failed image render a clean recessed placeholder while preserving selection and caption readability.',
      render: (ctx: KitRenderContext): NativeElement =>
        renderCarousel(ctx, {
          id: 'sink-carousel-unavailable',
          label: 'Survey imagery with missing frames',
          defaultIndex: 1,
          items: [
            {
              id: 'ready-galaxy',
              caption: 'Outer Rim',
              src: 'mods/simian-space/galaxy.webp',
            },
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
