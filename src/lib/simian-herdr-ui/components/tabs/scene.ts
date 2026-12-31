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
  summary: 'Switch between related panels.',
  parts: ['root', 'list', 'trigger', 'indicator', 'panel'],
  scenes: [
    {
      id: 'tabs-selected-first-and-last',
      title: 'Selection and focus',
      description: 'Use the arrow keys to skip Archived.',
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
      title: 'Automatic and manual',
      description: 'In manual mode, press Enter or Space after moving focus.',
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
      title: 'Vertical tabs',
      description: 'Use the up and down arrows to change panels.',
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
      title: 'Compact and regular',
      description: 'Compare the space around each label.',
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
