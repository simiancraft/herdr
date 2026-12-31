/**
 * Kitchen-sink catalogue scenes for `breadcrumb`, demonstrating a normal
 * ancestor trail, deep trails under pressure with collapsed middle ancestors,
 * focused and disabled link states, and compact versus regular density.
 */

import { v_flex } from 'gpui-base';
import { div, type NativeElement } from 'gpui-kit';
import { type KitRenderContext, resolveRenderEnvironment } from '../../adapter/render-part.ts';
import type { KitCatalogueEntry } from '../scene-types.ts';
import { type BreadcrumbItem, renderBreadcrumb } from './breadcrumb.ts';

const NORMAL_TRAIL_ITEMS: readonly BreadcrumbItem[] = [
  { id: 'workspaces', label: 'Workspaces' },
  { id: 'core-kit', label: 'Core Kit' },
  { id: 'primitives', label: 'Primitives' },
  { id: 'breadcrumb-spec', label: 'Breadcrumb' },
];

const DEEP_PRESSURE_ITEMS: readonly BreadcrumbItem[] = [
  { id: 'org', label: 'Workspace' },
  { id: 'platform-architecture', label: 'Platform Architecture Archive' },
  { id: 'distributed-storage', label: 'Distributed Storage Pipelines' },
  { id: 'replication-shards', label: 'Replication Shard Monitors' },
  { id: 'diagnostics', label: 'Diagnostics' },
  { id: 'active-ledger', label: 'Active Ledger View' },
];

const STATE_TRAIL_ITEMS: readonly BreadcrumbItem[] = [
  { id: 'root', label: 'Root' },
  { id: 'projects', label: 'Projects', focused: true },
  { id: 'archived-branch', label: 'Archived Branch', disabled: true },
  { id: 'release-notes', label: 'Release Notes' },
];

const DENSITY_TRAIL_ITEMS: readonly BreadcrumbItem[] = [
  { id: 'fleet', label: 'Fleet' },
  { id: 'clusters', label: 'Clusters' },
  { id: 'node-status', label: 'Node Status' },
];

export const BREADCRUMB_CATALOGUE_ENTRY: KitCatalogueEntry = {
  id: 'breadcrumb',
  title: 'Breadcrumb',
  category: 'basics',
  summary:
    'Ancestor trail with soft interactive links, 12px muted chevrons, middle-ancestor collapsing, and a legible current subject.',
  parts: ['root', 'list', 'item', 'link', 'ellipsis', 'divider', 'current'],
  scenes: [
    {
      id: 'breadcrumb-normal',
      title: 'Normal Trail',
      description: 'Standard ancestor trail with soft links, muted chevrons, and current subject.',
      render: (ctx: KitRenderContext): NativeElement => {
        const { tokens, host } = resolveRenderEnvironment(ctx);
        const liveInst = host?.getInstance('breadcrumb', 'sink-bc-normal');
        const lastActivated =
          (liveInst?.getState() as { lastActivatedId?: string | null } | undefined)
            ?.lastActivatedId ?? null;

        return v_flex()
          .id('scene-breadcrumb-normal')
          .w_full()
          .gap(tokens.space.s8)
          .p(tokens.space.s12)
          .bg(tokens.colors.surface)
          .border(tokens.stroke.hairline)
          .border_color(tokens.colors.border)
          .rounded(tokens.radius.sm)
          .children([
            renderBreadcrumb(ctx, {
              id: 'sink-bc-normal',
              items: NORMAL_TRAIL_ITEMS,
            }),
            div()
              .id('sink-bc-normal-status')
              .text_size(tokens.fontSize.xs)
              .text_color(tokens.colors.muted)
              .child(
                lastActivated !== null
                  ? `Last activated ancestor: ${lastActivated}`
                  : 'Click an ancestor or press Enter on a focused link',
              ),
          ]);
      },
    },
    {
      id: 'breadcrumb-collapsed-pressure',
      title: 'Collapsed Deep Trail Under Pressure',
      description:
        'Middle ancestors collapse into an ellipsis with a full-path tooltip while the root and current subject remain legible.',
      render: (ctx: KitRenderContext): NativeElement => {
        const { tokens } = resolveRenderEnvironment(ctx);
        return v_flex()
          .id('scene-breadcrumb-collapsed-pressure')
          .w_full()
          .gap(tokens.space.s10)
          .p(tokens.space.s12)
          .bg(tokens.colors.surface)
          .border(tokens.stroke.hairline)
          .border_color(tokens.colors.border)
          .rounded(tokens.radius.sm)
          .children([
            renderBreadcrumb(ctx, {
              id: 'sink-bc-pressure-four',
              ariaLabel: 'Deep workspace path',
              items: DEEP_PRESSURE_ITEMS,
              maxItems: 4,
            }),
            renderBreadcrumb(ctx, {
              id: 'sink-bc-pressure-three',
              ariaLabel: 'Tight workspace path',
              items: DEEP_PRESSURE_ITEMS,
              maxItems: 3,
            }),
          ]);
      },
    },
    {
      id: 'breadcrumb-states',
      title: 'Focused Link and Disabled Ancestor',
      description:
        'Warm inset keyboard focus frame belongs to one link while disabled ancestors keep their label in disabled ink.',
      render: (ctx: KitRenderContext): NativeElement => {
        const { tokens } = resolveRenderEnvironment(ctx);
        return v_flex()
          .id('scene-breadcrumb-states')
          .w_full()
          .gap(tokens.space.s8)
          .p(tokens.space.s12)
          .bg(tokens.colors.surface)
          .border(tokens.stroke.hairline)
          .border_color(tokens.colors.border)
          .rounded(tokens.radius.sm)
          .children([
            renderBreadcrumb(ctx, {
              id: 'sink-bc-states',
              items: STATE_TRAIL_ITEMS,
            }),
          ]);
      },
    },
    {
      id: 'breadcrumb-density',
      title: 'Compact and Regular Density',
      description: 'Compare 28px compact and 32px regular hit heights on the same ancestor trail.',
      render: (ctx: KitRenderContext): NativeElement => {
        const { tokens } = resolveRenderEnvironment(ctx);
        return v_flex()
          .id('scene-breadcrumb-density')
          .w_full()
          .gap(tokens.space.s10)
          .p(tokens.space.s12)
          .bg(tokens.colors.surface)
          .border(tokens.stroke.hairline)
          .border_color(tokens.colors.border)
          .rounded(tokens.radius.sm)
          .children([
            renderBreadcrumb(ctx, {
              id: 'sink-bc-compact',
              ariaLabel: 'Compact breadcrumb',
              items: DENSITY_TRAIL_ITEMS,
              density: 'compact',
            }),
            renderBreadcrumb(ctx, {
              id: 'sink-bc-regular',
              ariaLabel: 'Regular breadcrumb',
              items: DENSITY_TRAIL_ITEMS,
              density: 'regular',
            }),
          ]);
      },
    },
  ],
};
