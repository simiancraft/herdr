/**
 * Kitchen-sink catalogue scenes for `collapsible`, covering interactive
 * disclosure toggling, collapsed vs expanded long cards with aligned trailing
 * counts, focused and disabled states, and compact vs regular density.
 */

import { v_flex } from 'gpui-base';
import type { NativeElement } from 'gpui-kit';
import { type KitRenderContext, resolveRenderEnvironment } from '../../adapter/render-part.ts';
import type { KitCatalogueEntry } from '../scene-types.ts';
import { renderCollapsible } from './collapsible.ts';

export const COLLAPSIBLE_CATALOGUE_ENTRY: KitCatalogueEntry = {
  id: 'collapsible',
  title: 'Collapsible',
  category: 'basics',
  summary:
    'Single-block disclosure with a persistent trigger, aligned trailing count and end chevron, optional mounted panel preservation, and keyboard activation.',
  parts: ['root', 'trigger', 'title', 'count', 'spinner', 'chevron', 'body'],
  scenes: [
    {
      id: 'collapsible-interactive',
      title: 'Interactive Disclosure',
      description: 'Click, Enter, or Space toggles the panel while keeping the heading visible.',
      render: (ctx: KitRenderContext): NativeElement =>
        renderCollapsible(ctx, {
          id: 'sink-col-interactive',
          title: 'Active Diagnostics',
          count: 4,
          defaultOpen: true,
          content:
            'Reveals one block beneath a persistent trigger with a hairline rule separating the open header from its body.',
        }),
    },
    {
      id: 'collapsible-long-card',
      title: 'Collapsed vs Expanded Long Card',
      description:
        'Long titles clip cleanly at the end so the trailing count and end chevron stay aligned across collapsed and expanded states.',
      render: (ctx: KitRenderContext): NativeElement => {
        const { tokens } = resolveRenderEnvironment(ctx);
        return v_flex()
          .id('scene-collapsible-long-card')
          .gap(tokens.space.s8)
          .w_full()
          .children([
            renderCollapsible(ctx, {
              id: 'sink-col-long-collapsed',
              title:
                'Regional Relay Telemetry And Historical Queue Latency Summary Requiring End Truncation',
              count: 128,
              defaultOpen: false,
              content: 'Hidden summary details rendered when the card expands.',
            }),
            renderCollapsible(ctx, {
              id: 'sink-col-long-expanded',
              title:
                'Regional Relay Telemetry And Historical Queue Latency Summary Requiring End Truncation',
              count: 128,
              defaultOpen: true,
              content:
                'Expanded card content remains inset below the open trigger rule while the title, count, and chevron keep exact horizontal alignment.',
            }),
          ]);
      },
    },
    {
      id: 'collapsible-states',
      title: 'Focused, Pending & Disabled States',
      description:
        'Keyboard focus frame on the trigger, busy indicator without geometry reflow, and disabled headers retaining their open or closed direction.',
      render: (ctx: KitRenderContext): NativeElement => {
        const { tokens } = resolveRenderEnvironment(ctx);
        return v_flex()
          .id('scene-collapsible-states')
          .gap(tokens.space.s8)
          .w_full()
          .children([
            renderCollapsible(ctx, {
              id: 'sink-col-focused',
              title: 'Focused Trigger',
              count: 9,
              defaultOpen: false,
              focused: true,
              content: 'Keyboard focus draws a reserved warm frame inside the trigger.',
            }),
            renderCollapsible(ctx, {
              id: 'sink-col-pending',
              title: 'Refreshing Snapshot',
              count: 3,
              defaultOpen: true,
              pending: true,
              content: 'Busy indicator renders beside the trailing count without moving text.',
            }),
            renderCollapsible(ctx, {
              id: 'sink-col-disabled-open',
              title: 'Disabled Open Section',
              count: 2,
              open: true,
              disabled: true,
              content: 'Disabled triggers retain their current state and chevron orientation.',
            }),
            renderCollapsible(ctx, {
              id: 'sink-col-disabled-closed',
              title: 'Disabled Closed Section',
              count: 0,
              open: false,
              disabled: true,
              content: 'Remains closed while disabled.',
            }),
          ]);
      },
    },
    {
      id: 'collapsible-density',
      title: 'Compact vs Regular Density',
      description:
        'Independent compact (28 px trigger, 10 px inset) and regular (32 px trigger, 12 px inset) metrics.',
      render: (ctx: KitRenderContext): NativeElement => {
        const { tokens } = resolveRenderEnvironment(ctx);
        return v_flex()
          .id('scene-collapsible-density')
          .gap(tokens.space.s8)
          .w_full()
          .children([
            renderCollapsible(ctx, {
              id: 'sink-col-compact',
              title: 'Compact Density Block',
              count: 16,
              defaultOpen: true,
              density: 'compact',
              content: 'Compact density uses a 28 px trigger, 12 px chevron, and 10 px body inset.',
            }),
            renderCollapsible(ctx, {
              id: 'sink-col-regular',
              title: 'Regular Density Block',
              count: 16,
              defaultOpen: true,
              density: 'regular',
              content: 'Regular density uses a 32 px trigger, 14 px chevron, and 12 px body inset.',
            }),
          ]);
      },
    },
  ],
};
