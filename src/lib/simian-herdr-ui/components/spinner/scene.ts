/**
 * Kitchen-sink catalogue scenes for `spinner`, checking the open arc beside
 * pending verbs, compact vs regular sizing, reduced-motion static fallback,
 * inline vs plate variants, and never implying a percentage.
 */

import { h_flex } from 'gpui-base';
import type { NativeElement } from 'gpui-kit';
import { type KitRenderContext, resolveRenderEnvironment } from '../../adapter/render-part.ts';
import type { KitCatalogueEntry } from '../scene-types.ts';
import { renderSpinner } from './spinner.ts';

export const SPINNER_CATALOGUE_ENTRY: KitCatalogueEntry = {
  id: 'spinner',
  title: 'Spinner',
  category: 'basics',
  summary:
    'Indeterminate open-arc pending cue beside an optional verb label with automatic static fallback under reduced motion and no percentage claim.',
  parts: ['root', 'arc', 'label'],
  scenes: [
    {
      id: 'spinner-verbs-and-reduced-motion',
      title: 'Pending Verbs & Reduced Motion',
      description:
        'Animated open arc beside a pending verb compared with the static arc and verb rendered when reduced motion is active.',
      render: (ctx: KitRenderContext): NativeElement => {
        const { tokens } = resolveRenderEnvironment(ctx);
        return h_flex()
          .id('scene-spinner-verbs')
          .gap(tokens.space.s12)
          .items_center()
          .flex_wrap()
          .children([
            renderSpinner(ctx, {
              id: 'sink-spinner-syncing',
              label: 'Syncing board',
            }),
            renderSpinner(ctx, {
              id: 'sink-spinner-reduced',
              label: 'Syncing board (reduced motion)',
              reducedMotion: true,
            }),
            renderSpinner(ctx, {
              id: 'sink-spinner-compact',
              label: 'Checking host',
              density: 'compact',
            }),
            renderSpinner(ctx, {
              id: 'sink-spinner-bare',
              ariaLabel: 'Loading status',
            }),
          ]);
      },
    },
    {
      id: 'spinner-variants-and-tones',
      title: 'Inline Variant, Tones, and Disabled',
      description:
        'Inline spinner without plate chrome, semantic tones, and disabled state keeping its verb label legible.',
      render: (ctx: KitRenderContext): NativeElement => {
        const { tokens } = resolveRenderEnvironment(ctx);
        return h_flex()
          .id('scene-spinner-variants')
          .gap(tokens.space.s12)
          .items_center()
          .flex_wrap()
          .children([
            renderSpinner(ctx, {
              id: 'sink-spinner-inline',
              label: 'Connecting',
              variant: 'inline',
            }),
            renderSpinner(ctx, {
              id: 'sink-spinner-warning',
              label: 'Retrying',
              tone: 'warning',
            }),
            renderSpinner(ctx, {
              id: 'sink-spinner-disabled',
              label: 'Paused',
              disabled: true,
            }),
          ]);
      },
    },
  ],
};
