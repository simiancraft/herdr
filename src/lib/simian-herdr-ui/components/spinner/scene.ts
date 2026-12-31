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
  summary: 'Show that work is underway when the duration is unknown.',
  parts: ['root', 'arc', 'label'],
  scenes: [
    {
      id: 'spinner-verbs-and-reduced-motion',
      title: 'Motion and size',
      description: 'With reduced motion, the arc stays still beside the label.',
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
      title: 'Placement and color',
      description: 'Compare an inline spinner with a retry and a paused task.',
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
