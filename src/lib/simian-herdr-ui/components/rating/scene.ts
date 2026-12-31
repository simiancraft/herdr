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
  summary:
    'Discrete score control distinguishing unrated, explicit zero, committed marks, and independent hover preview with roving keyboard navigation.',
  parts: ['root', 'marks', 'mark', 'glyph', 'caption', 'clear', 'spinner'],
  scenes: [
    {
      id: 'rating-comparison',
      title: 'Preview Below Committed, Unrated, Zero, and Read-Only',
      description:
        'Side-by-side comparison of preview below a committed score (2 over 4), unrated (null), explicit zero (0), and read-only.',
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
      title: 'Interactive, Clearable, and Densities',
      description:
        'Live interactive ratings supporting click, hover preview, clearable reset, compact density, and keyboard focus.',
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
      title: 'Disabled and Pending States',
      description:
        'Disabled score preserves its measurement in muted ink; pending preserves the committed score beside a separate busy indicator.',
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
