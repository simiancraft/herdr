/**
 * Kitchen-sink catalogue scenes for `navigation-menu`, covering a horizontal
 * destination bar preserving a committed current location while previewing
 * sub-destinations, a vertical rail with glyphs, badges, and a disabled entry,
 * and a compact density sub-navigation strip.
 */

import type { NativeElement } from 'gpui-kit';
import type { KitRenderContext } from '../../adapter/render-part.ts';
import type { KitCatalogueEntry } from '../scene-types.ts';
import { type NavigationMenuItem, renderNavigationMenu } from './navigation-menu.ts';

const HORIZONTAL_ITEMS: readonly NavigationMenuItem[] = [
  { id: 'universe', label: 'Universe', glyph: '◎' },
  { id: 'fleet', label: 'Fleet', glyph: '◈', badge: 4 },
  {
    id: 'diagnostics',
    label: 'Diagnostics',
    glyph: '△',
    focused: true,
    items: [
      {
        id: 'diag-telemetry',
        label: 'Telemetry',
        description: 'Live frame timings and event throughput.',
      },
      {
        id: 'diag-logs',
        label: 'Event Log',
        description: 'Structured runtime logs and warnings.',
        badge: 12,
      },
      {
        id: 'diag-traces',
        label: 'Traces',
        description: 'Captured spans currently paused.',
        disabled: true,
      },
    ],
  },
  { id: 'settings', label: 'Settings', glyph: '⚙' },
];

const VERTICAL_RAIL_ITEMS: readonly NavigationMenuItem[] = [
  { id: 'nodes', label: 'Nodes', glyph: '◉', badge: 6 },
  { id: 'queues', label: 'Queues', glyph: '≡', badge: 18 },
  {
    id: 'observability',
    label: 'Observability',
    glyph: '◈',
    items: [
      {
        id: 'obs-metrics',
        label: 'Metrics',
        description: 'Rolling latency and queue depth.',
      },
      {
        id: 'obs-alerts',
        label: 'Alerts',
        description: 'Threshold rules and escalations.',
        badge: 2,
      },
    ],
  },
  { id: 'archived', label: 'Archived', glyph: '◌', disabled: true },
  { id: 'preferences', label: 'Preferences', glyph: '⚙' },
];

const COMPACT_STRIP_ITEMS: readonly NavigationMenuItem[] = [
  { id: 'overview', label: 'Overview' },
  { id: 'topology', label: 'Topology' },
  { id: 'quotas', label: 'Quotas', badge: 3 },
  { id: 'legacy', label: 'Legacy', disabled: true },
  { id: 'exports', label: 'Exports' },
];

export const NAVIGATION_MENU_CATALOGUE_ENTRY: KitCatalogueEntry = {
  id: 'navigation-menu',
  title: 'Navigation Menu',
  category: 'layers-and-collections',
  summary: 'Move among destinations and preserve a distinct current location.',
  parts: [
    'root',
    'list',
    'item',
    'link',
    'trigger',
    'glyph',
    'label',
    'badge',
    'indicator',
    'viewport',
    'subList',
    'subItem',
    'subLink',
    'subDescription',
  ],
  scenes: [
    {
      id: 'navigation-menu-horizontal-preview',
      title: 'Horizontal bar and sub-route preview',
      description:
        'Universe stays committed as current location while Diagnostics previews sub-routes.',
      render: (ctx: KitRenderContext): NativeElement =>
        renderNavigationMenu(ctx, {
          id: 'sink-nav-horizontal',
          ariaLabel: 'Primary destinations',
          orientation: 'horizontal',
          defaultValue: 'universe',
          defaultOpenId: 'diagnostics',
          items: HORIZONTAL_ITEMS,
        }),
    },
    {
      id: 'navigation-menu-vertical-rail',
      title: 'Vertical rail with glyphs and badges',
      description: 'Vertical navigation rail with glyphs, badge counts, and a disabled entry.',
      render: (ctx: KitRenderContext): NativeElement =>
        renderNavigationMenu(ctx, {
          id: 'sink-nav-vertical',
          ariaLabel: 'Section rail',
          orientation: 'vertical',
          defaultValue: 'nodes',
          defaultOpenId: 'observability',
          items: VERTICAL_RAIL_ITEMS,
        }),
    },
    {
      id: 'navigation-menu-compact-strip',
      title: 'Compact sub-navigation strip',
      description: 'Compact density horizontal strip for secondary workspace views.',
      render: (ctx: KitRenderContext): NativeElement =>
        renderNavigationMenu(ctx, {
          id: 'sink-nav-compact',
          ariaLabel: 'Secondary views',
          orientation: 'horizontal',
          density: 'compact',
          defaultValue: 'overview',
          items: COMPACT_STRIP_ITEMS,
        }),
    },
  ],
};
