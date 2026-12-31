/**
 * Kitchen-sink catalogue scenes for `tabs`, covering selected first and last
 * tabs, a disabled middle tab, automatic versus manual activation, vertical
 * orientation, and compact versus regular density.
 */

import { v_flex } from 'gpui-base';
import type { NativeElement } from 'gpui-kit';
import { type KitRenderContext, resolveRenderEnvironment } from '../../adapter/render-part.ts';
import type { KitCatalogueEntry } from '../scene-types.ts';
import { renderTabs, type TabsItemInput } from './tabs.ts';

const STANDARD_ITEMS: readonly TabsItemInput[] = [
  {
    value: 'overview',
    label: 'Overview',
    content: 'Primary telemetry overview aligned cleanly under the tab bar.',
  },
  {
    value: 'archived',
    label: 'Archived',
    disabled: true,
    content: 'Disabled middle tab skipped during roving arrow navigation.',
  },
  {
    value: 'events',
    label: 'Events',
    content: 'Chronological stream of system events and state transitions.',
  },
];

export const TABS_CATALOGUE_ENTRY: KitCatalogueEntry = {
  id: 'tabs',
  title: 'Tabs',
  category: 'basics',
  summary:
    'Roving-focus tab strip and aligned content panels supporting automatic or manual activation, horizontal or vertical orientation, and disabled items.',
  parts: ['root', 'list', 'trigger', 'indicator', 'panel'],
  scenes: [
    {
      id: 'tabs-selected-first-and-last',
      title: 'Selected First, Selected Last & Disabled Middle Tab',
      description:
        'Interactive horizontal tabs showing the active 2px accent underline on the first or last tab while skipping a disabled middle tab.',
      render: (ctx: KitRenderContext): NativeElement => {
        const { tokens } = resolveRenderEnvironment(ctx);
        return v_flex()
          .id('scene-tabs-edge-selection')
          .gap(tokens.space.s12)
          .w_full()
          .children([
            renderTabs(ctx, {
              id: 'sink-tabs-first',
              label: 'Selected first tab',
              defaultValue: 'overview',
              items: STANDARD_ITEMS,
            }),
            renderTabs(ctx, {
              id: 'sink-tabs-last',
              label: 'Selected last tab',
              defaultValue: 'events',
              items: [
                {
                  value: 'overview',
                  label: 'Overview',
                  content: 'Initial view.',
                },
                {
                  value: 'archived',
                  label: 'Archived',
                  disabled: true,
                  content: 'Disabled middle tab.',
                },
                {
                  value: 'events',
                  label: 'Events',
                  focused: true,
                  content: 'Selected last tab with reserved inset focus frame.',
                },
              ],
            }),
          ]);
      },
    },
    {
      id: 'tabs-activation-modes',
      title: 'Automatic vs Manual Activation',
      description:
        'Automatic mode selects as arrows move; manual mode moves roving focus only until Enter, Space, or click activates the tab.',
      render: (ctx: KitRenderContext): NativeElement => {
        const { tokens } = resolveRenderEnvironment(ctx);
        return v_flex()
          .id('scene-tabs-activation')
          .gap(tokens.space.s12)
          .w_full()
          .children([
            renderTabs(ctx, {
              id: 'sink-tabs-auto',
              label: 'Automatic activation tabs',
              activationMode: 'automatic',
              defaultValue: 'alpha',
              items: [
                {
                  value: 'alpha',
                  label: 'Automatic: Alpha',
                  content: 'ArrowLeft, ArrowRight, Home, and End select immediately.',
                },
                {
                  value: 'beta',
                  label: 'Beta',
                  content: 'Second automatic tab panel.',
                },
                {
                  value: 'gamma',
                  label: 'Gamma',
                  content: 'Third automatic tab panel.',
                },
              ],
            }),
            renderTabs(ctx, {
              id: 'sink-tabs-manual',
              label: 'Manual activation tabs',
              activationMode: 'manual',
              defaultValue: 'alpha',
              items: [
                {
                  value: 'alpha',
                  label: 'Manual: Alpha',
                  content: 'Arrows move focus without switching panels; press Enter or Space.',
                },
                {
                  value: 'beta',
                  label: 'Beta',
                  content: 'Second manual tab panel.',
                },
                {
                  value: 'gamma',
                  label: 'Gamma',
                  content: 'Third manual tab panel.',
                },
              ],
            }),
          ]);
      },
    },
    {
      id: 'tabs-vertical',
      title: 'Vertical Orientation',
      description:
        'Vertical tablist using ArrowDown, ArrowUp, Home, and End with a right-edge active accent rule and side-aligned panel.',
      render: (ctx: KitRenderContext): NativeElement =>
        renderTabs(ctx, {
          id: 'sink-tabs-vertical',
          label: 'Vertical sections',
          orientation: 'vertical',
          defaultValue: 'summary',
          items: [
            {
              value: 'summary',
              label: 'Summary',
              content: 'Vertical tab panel aligned beside the tab list.',
            },
            {
              value: 'locked',
              label: 'Restricted',
              disabled: true,
              content: 'Unavailable tab skipped by vertical arrow keys.',
            },
            {
              value: 'diagnostics',
              label: 'Diagnostics',
              content: 'Runtime diagnostics and counters.',
            },
          ],
        }),
    },
    {
      id: 'tabs-density',
      title: 'Compact vs Regular Density',
      description:
        'Compares 32px compact and 40px regular tab rows with independent spacing and aligned panels.',
      render: (ctx: KitRenderContext): NativeElement => {
        const { tokens } = resolveRenderEnvironment(ctx);
        return v_flex()
          .id('scene-tabs-density')
          .gap(tokens.space.s12)
          .w_full()
          .children([
            renderTabs(ctx, {
              id: 'sink-tabs-compact',
              label: 'Compact tabs',
              density: 'compact',
              defaultValue: 'one',
              items: [
                { value: 'one', label: 'Compact First', content: 'Compact 32px tab row.' },
                { value: 'two', label: 'Compact Second', content: 'Second compact tab.' },
              ],
            }),
            renderTabs(ctx, {
              id: 'sink-tabs-regular',
              label: 'Regular tabs',
              density: 'regular',
              defaultValue: 'one',
              items: [
                { value: 'one', label: 'Regular First', content: 'Regular 40px tab row.' },
                { value: 'two', label: 'Regular Second', content: 'Second regular tab.' },
              ],
            }),
          ]);
      },
    },
  ],
};
