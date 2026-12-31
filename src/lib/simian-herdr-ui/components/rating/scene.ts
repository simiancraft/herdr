/**
 * Kitchen-sink catalogue scenes for `rating`, comparing preview below committed
 * score against unrated, explicit zero, read-only, interactive clearable,
 * focused, pending, and disabled states.
 */

import { h_flex, v_flex } from 'gpui-base';
import type { NativeElement } from 'gpui-kit';
import { type KitRenderContext, resolveRenderEnvironment } from '../../adapter/render-part.ts';
import type { KitCatalogueEntry } from '../scene-types.ts';
import { renderRating } from './rating.ts';

export const RATING_CATALOGUE_ENTRY: KitCatalogueEntry = {
  id: 'rating',
  title: 'Rating',
  category: 'basics',
  summary: 'Preview a score before choosing it.',
  parts: ['root', 'marks', 'mark', 'glyph', 'caption', 'clear', 'spinner'],
  scenes: [
    {
      id: 'rating-comparison',
      title: 'Preview and saved score',
      description:
        'The first row previews two stars while four remain saved. Compare an unrated item with a score of zero.',
      render: (ctx: KitRenderContext): NativeElement => {
        const { tokens } = resolveRenderEnvironment(ctx);
        return v_flex()
          .id('scene-rating-comparison')
          .gap(tokens.space.s8)
          .children([
            renderRating(ctx, {
              id: 'sink-rating-preview-below',
              ariaLabel: 'Preview below committed score',
              value: 4,
              previewValue: 2,
            }),
            renderRating(ctx, {
              id: 'sink-rating-unrated',
              ariaLabel: 'Unrated score',
              value: null,
            }),
            renderRating(ctx, {
              id: 'sink-rating-zero',
              ariaLabel: 'Explicit zero score',
              allowZero: true,
              value: 0,
            }),
            renderRating(ctx, {
              id: 'sink-rating-readonly',
              ariaLabel: 'Read-only score',
              value: 3,
              readOnly: true,
            }),
          ]);
      },
    },
    {
      id: 'rating-interactive',
      title: 'Choose a score',
      description: 'Hover over a star to preview it. Click to save or choose Clear to reset.',
      render: (ctx: KitRenderContext): NativeElement => {
        const { tokens } = resolveRenderEnvironment(ctx);
        return h_flex()
          .id('scene-rating-interactive')
          .gap(tokens.space.s16)
          .items_center()
          .flex_wrap()
          .children([
            renderRating(ctx, {
              id: 'sink-rating-live',
              ariaLabel: 'Interactive rating',
              defaultValue: 3,
              clearable: true,
              showClear: true,
            }),
            renderRating(ctx, {
              id: 'sink-rating-compact',
              ariaLabel: 'Compact rating',
              defaultValue: 4,
              density: 'compact',
            }),
            renderRating(ctx, {
              id: 'sink-rating-focused',
              ariaLabel: 'Focused rating',
              value: 3,
              focusedIndex: 3,
            }),
          ]);
      },
    },
    {
      id: 'rating-states',
      title: 'Disabled and pending',
      description: 'The score stays visible while a change is pending.',
      render: (ctx: KitRenderContext): NativeElement => {
        const { tokens } = resolveRenderEnvironment(ctx);
        return h_flex()
          .id('scene-rating-states')
          .gap(tokens.space.s16)
          .items_center()
          .flex_wrap()
          .children([
            renderRating(ctx, {
              id: 'sink-rating-disabled',
              ariaLabel: 'Disabled rating',
              value: 4,
              disabled: true,
            }),
            renderRating(ctx, {
              id: 'sink-rating-pending',
              ariaLabel: 'Pending rating',
              value: 5,
              pending: true,
            }),
          ]);
      },
    },
  ],
};
